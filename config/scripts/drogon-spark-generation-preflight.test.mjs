import assert from 'node:assert/strict'
import test from 'node:test'

import {
  PRE_FLIGHT_CONTEXT_PREFERRED,
  buildSparkGenerationModelsConfig,
  pickContextWindowFromCatalog,
  runSparkGenerationPreflight
} from './drogon-spark-generation-preflight.mjs'
import { runSparkGenerationLivePreflight } from './drogon-spark-generation-live.mjs'
import {
  buildGenerationParameters,
  summarizeCatalog
} from './drogon-spark-generation-live-evidence.mjs'
import { SESSION_POLICY } from './drogon-mentu-session/policy.mjs'
import { startCountedSparkProxy } from './drogon-mentu-session/spark-proxy.mjs'
import { assertPiCompleted } from './drogon-mentu-session/live-proof.mjs'

const MODEL = SESSION_POLICY.model

test('pickContextWindowFromCatalog resolves the exact model across known catalog key names', () => {
  for (const key of [
    'context_window',
    'contextWindow',
    'context_window_tokens',
    'max_context_length'
  ]) {
    const catalog = { data: [{ id: MODEL, [key]: 65_536 }] }
    assert.equal(pickContextWindowFromCatalog(catalog, MODEL), 65_536, `key ${key} must be honored`)
  }
})

test('pickContextWindowFromCatalog falls back when the catalog, model, or window is missing/invalid', () => {
  assert.equal(pickContextWindowFromCatalog(null, MODEL, 4096), 4096)
  assert.equal(pickContextWindowFromCatalog({ data: [] }, MODEL, 4096), 4096)
  assert.equal(
    pickContextWindowFromCatalog(
      { data: [{ id: 'other-model', context_window: 999 }] },
      MODEL,
      4096
    ),
    4096
  )
  assert.equal(
    pickContextWindowFromCatalog({ data: [{ id: MODEL, context_window: -1 }] }, MODEL, 4096),
    4096
  )
  assert.equal(
    pickContextWindowFromCatalog(
      { data: [{ id: MODEL, context_window: 'not-a-number' }] },
      MODEL,
      4096
    ),
    4096
  )
  assert.equal(pickContextWindowFromCatalog({ data: [{ id: MODEL }] }, MODEL, 4096), 4096)
})

test('buildSparkGenerationModelsConfig requires a real proxy base URL and positive integer budgets', () => {
  assert.throws(() => buildSparkGenerationModelsConfig({ proxyBaseUrl: '', model: MODEL }))
  assert.throws(() =>
    buildSparkGenerationModelsConfig({
      proxyBaseUrl: 'http://127.0.0.1:1',
      model: MODEL,
      maxOutputTokens: 0
    })
  )
  assert.throws(() =>
    buildSparkGenerationModelsConfig({
      proxyBaseUrl: 'http://127.0.0.1:1',
      model: MODEL,
      contextWindow: -5
    })
  )
})

test('buildSparkGenerationModelsConfig applies explicit Qwen thinking control only when requested', () => {
  const withControl = buildSparkGenerationModelsConfig({
    proxyBaseUrl: 'http://127.0.0.1:9',
    model: MODEL,
    explicitQwenControl: true
  })
  assert.equal(withControl.providers.spark.compat.thinkingFormat, 'qwen-chat-template')
  assert.equal(withControl.providers.spark.baseUrl, 'http://127.0.0.1:9/v1')
  assert.equal(withControl.providers.spark.models[0].id, MODEL)

  const withoutControl = buildSparkGenerationModelsConfig({
    proxyBaseUrl: 'http://127.0.0.1:9',
    model: MODEL,
    explicitQwenControl: false
  })
  assert.equal(withoutControl.providers.spark.compat.thinkingFormat, undefined)
})

test('the counted proxy refuses non-allowlisted paths and methods without contacting any upstream', async () => {
  // This port is never dialed: every case below is rejected before forward() runs.
  const proxy = await startCountedSparkProxy({
    upstreamBaseUrl: 'http://127.0.0.1:1/v1',
    upstreamApiKey: 'unused',
    model: MODEL,
    policy: SESSION_POLICY
  })
  try {
    const disallowedPath = await fetch(`${proxy.baseUrl}/v1/completions`, {
      method: 'GET'
    })
    assert.equal(disallowedPath.status, 404)

    const wrongMethod = await fetch(`${proxy.baseUrl}/v1/chat/completions`, {
      method: 'GET'
    })
    assert.equal(wrongMethod.status, 405)

    const noAuth = await fetch(`${proxy.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, messages: [], max_tokens: 16 })
    })
    assert.equal(noAuth.status, 403)

    const malformedJson = await fetch(`${proxy.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${proxy.clientSecret}`,
        'content-type': 'application/json'
      },
      body: '{not json'
    })
    assert.equal(malformedJson.status, 400)

    const wrongModel = await fetch(`${proxy.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${proxy.clientSecret}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: 'not-the-approved-model',
        messages: [],
        max_tokens: 16
      })
    })
    assert.equal(
      wrongModel.status,
      429,
      'a non-approved model must be rejected by the budget guard'
    )

    const snapshot = proxy.snapshot()
    assert.equal(
      snapshot.attempts,
      0,
      'every case above must be rejected before admission (and before any upstream is dialed)'
    )
  } finally {
    await proxy.close()
  }
})

test('assertPiCompleted rejects missing, malformed, or error-carrying results', () => {
  const base = {
    exitCode: 0,
    timedOut: false,
    stdoutTruncated: false,
    stderrTruncated: false,
    stderr: ''
  }

  assert.throws(() => assertPiCompleted({ ...base, stdout: '' }, 'READY'), /agent_end/)
  assert.throws(() => assertPiCompleted({ ...base, stdout: 'not json at all' }, 'READY'))
  assert.throws(
    () => assertPiCompleted({ ...base, exitCode: 1 }, 'READY'),
    (error) => error.code === 'ERR_ASSERTION'
  )
  assert.throws(() => assertPiCompleted({ ...base, timedOut: true }, 'READY'))

  const providerError = JSON.stringify({
    type: 'agent_end',
    messages: [
      {
        role: 'assistant',
        stopReason: 'error',
        content: [{ type: 'text', text: 'boom' }]
      }
    ]
  })
  assert.throws(
    () => assertPiCompleted({ ...base, stdout: `${providerError}\n` }, 'READY'),
    /provider error/
  )

  const wrongText = JSON.stringify({
    type: 'agent_end',
    messages: [
      {
        role: 'assistant',
        stopReason: 'stop',
        content: [{ type: 'text', text: 'NOT-READY' }]
      }
    ]
  })
  assert.throws(() => assertPiCompleted({ ...base, stdout: `${wrongText}\n` }, 'READY'))
})

test('assertPiCompleted reports every assistant finish reason, not just the last', () => {
  const stdout = `${JSON.stringify({
    type: 'agent_end',
    messages: [
      { role: 'assistant', stopReason: 'tool_calls', content: [{ type: 'text', text: '' }] },
      { role: 'assistant', stopReason: 'tool_calls', content: [{ type: 'text', text: '' }] },
      { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: 'READY' }] }
    ]
  })}\n`
  const result = assertPiCompleted(
    {
      exitCode: 0,
      timedOut: false,
      stdoutTruncated: false,
      stderrTruncated: false,
      stderr: '',
      stdout
    },
    'READY'
  )
  assert.deepEqual(result.finishReasons, ['tool_calls', 'tool_calls', 'stop'])
})

test('buildGenerationParameters records the exact generation-time controls, and summarizeCatalog finds the exact model', () => {
  const parameters = buildGenerationParameters({
    model: MODEL,
    maxOutputTokens: 32_768,
    contextWindow: 131_072,
    explicitQwenControl: true
  })
  assert.equal(parameters.stream, true)
  assert.equal(parameters.streamOptions.includeUsage, true)
  assert.equal(parameters.chatTemplateKwargs.enableThinking, false)
  assert.equal(parameters.thinkingCliFlag, 'off')

  const withoutControl = buildGenerationParameters({ model: MODEL, explicitQwenControl: false })
  assert.equal(withoutControl.chatTemplateKwargs, null)

  const catalog = { data: [{ id: MODEL, context_window: 131_072 }, { id: 'other-model' }] }
  const summary = summarizeCatalog(catalog, MODEL)
  assert.deepEqual(summary.modelIds, [MODEL, 'other-model'])
  assert.equal(summary.matched.id, MODEL)
  assert.equal(summarizeCatalog(null, MODEL).modelIds.length, 0)
  assert.equal(summarizeCatalog({ data: [] }, MODEL).matched, null)
})

test('the live Spark preflight refuses to run without explicit dual approval, before any network call', async () => {
  await assert.rejects(
    () => runSparkGenerationLivePreflight({ environment: {} }),
    /DROGON_MENTU_LIVE_APPROVED/
  )
  await assert.rejects(
    () =>
      runSparkGenerationLivePreflight({
        environment: {
          DROGON_MENTU_LIVE_APPROVED: 'yes',
          DROGON_MENTU_SESSION_APPROVED: 'no'
        }
      }),
    /DROGON_MENTU_LIVE_APPROVED/
  )
})

test('the mock-fixture preflight proves read, readback, write, and a clean final turn through the real counted transport and real Pi', async () => {
  const receipt = await runSparkGenerationPreflight()

  assert.equal(receipt.mode, 'mock-fixture')
  assert.equal(receipt.model, MODEL)
  assert.equal(receipt.completion.text.trim(), 'SPARK_GENERATION_PREFLIGHT_OK')
  assert.notEqual(
    receipt.proxyBaseUrl,
    'http://127.0.0.1:1',
    'must use the actual started proxy, not a placeholder'
  )
  assert.match(receipt.proxyBaseUrl, /^http:\/\/127\.0\.0\.1:\d+$/)

  assert.equal(receipt.catalogContextWindow, PRE_FLIGHT_CONTEXT_PREFERRED)
  assert.equal(receipt.configuredContextWindow, PRE_FLIGHT_CONTEXT_PREFERRED)

  assert.equal(receipt.fixtureErrors.length, 0)
  assert.equal(receipt.snapshot.attempts, 4)
  assert.equal(receipt.snapshot.forwardedAttempts, 4)
  assert.equal(receipt.snapshot.unknownUsageAttempts, 0)
  assert.equal(receipt.snapshot.usage.known, true)
  assert.ok(receipt.snapshot.usage.totalTokens > 0, 'reported usage must be a real positive total')

  assert.equal(receipt.requestLog.length, 4)
  for (const request of receipt.requestLog) {
    assert.equal(request.model, MODEL)
    assert.equal(request.max_tokens, 32_768)
    assert.equal(
      request.chat_template_kwargs?.enable_thinking,
      false,
      'every request must carry explicit Qwen thinking control'
    )
  }

  assert.equal(receipt.process.exitCode, 0)
  assert.equal(receipt.process.timedOut, false)

  assert.equal(receipt.proof.complete, true, receipt.proof.reasons.join('; '))
  assert.ok(receipt.proof.readInputCall)
  assert.ok(receipt.proof.writeCall)
  assert.ok(receipt.proof.readOutputCall)
  assert.notEqual(
    receipt.proof.readInputCall.id,
    receipt.proof.readOutputCall.id,
    'the output readback must be a distinct call from the input read'
  )
})
