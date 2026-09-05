import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { REPO_ROOT } from './drogon-mentu-session/paths.mjs'
import { SESSION_POLICY } from './drogon-mentu-session/policy.mjs'
import {
  buildPiChildEnvironment,
  createPiProfileDirectory,
  writePiLauncher
} from './drogon-mentu-session/pi-isolation.mjs'
import { assertPiCompleted } from './drogon-mentu-session/live-proof.mjs'
import { isSuccessfulProcess, runBounded } from './drogon-mentu-session/bounded-process.mjs'
import { resolveRealPi } from './drogon-mentu-session/live.mjs'
import { startCountedSparkProxy } from './drogon-mentu-session/spark-proxy.mjs'
import {
  formatModelCatalog,
  startSparkGenerationFixtureProvider
} from './drogon-spark-generation-preflight-fixture.mjs'
import { proveGenerationToolChain } from './drogon-spark-generation-tool-chain-proof.mjs'
import {
  PRE_FLIGHT_COMPLETION,
  PRE_FLIGHT_CONTEXT_FALLBACK,
  PRE_FLIGHT_CONTEXT_PREFERRED,
  PRE_FLIGHT_MAX_OUTPUT_TOKENS
} from './drogon-spark-generation-preflight-constants.mjs'

export {
  PRE_FLIGHT_COMPLETION,
  PRE_FLIGHT_CONTEXT_FALLBACK,
  PRE_FLIGHT_CONTEXT_PREFERRED,
  PRE_FLIGHT_MAX_OUTPUT_TOKENS
}

const PRE_FLIGHT_MAX_REQUESTS = 8
const PRE_FLIGHT_MAX_REQUEST_INPUT_BYTES = 64 * 1024

export function pickContextWindowFromCatalog(
  catalog,
  model = SESSION_POLICY.model,
  fallback = PRE_FLIGHT_CONTEXT_FALLBACK
) {
  if (!catalog || !Array.isArray(catalog.data)) {
    return fallback
  }
  const match = catalog.data.find((entry) => entry?.id === model)
  if (!match) {
    return fallback
  }
  for (const key of [
    'context_window',
    'contextWindow',
    'context_window_tokens',
    'max_context_length'
  ]) {
    const candidate = Number(match[key])
    if (Number.isSafeInteger(candidate) && candidate > 0) {
      return candidate
    }
  }
  return fallback
}

export function buildSparkGenerationModelsConfig({
  proxyBaseUrl,
  model = SESSION_POLICY.model,
  maxOutputTokens = PRE_FLIGHT_MAX_OUTPUT_TOKENS,
  contextWindow = PRE_FLIGHT_CONTEXT_FALLBACK,
  explicitQwenControl = true
}) {
  if (!proxyBaseUrl) {
    throw new Error('sparkGeneration preflight requires a proxy base URL')
  }
  if (!Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 1) {
    throw new Error('maxOutputTokens must be a positive integer.')
  }
  if (!Number.isSafeInteger(contextWindow) || contextWindow < 1) {
    throw new Error('contextWindow must be a positive integer.')
  }

  const compat = {
    maxTokensField: 'max_tokens',
    supportsDeveloperRole: false,
    supportsReasoningEffort: false,
    supportsStore: false,
    supportsUsageInStreaming: true
  }
  if (explicitQwenControl) {
    compat.thinkingFormat = 'qwen-chat-template'
  }

  return {
    providers: {
      spark: {
        api: 'openai-completions',
        baseUrl: `${proxyBaseUrl}/v1`,
        apiKey: '$DROGON_SPARK_TRANSPORT_KEY',
        compat,
        models: [
          {
            id: model,
            name: model,
            reasoning: true,
            input: ['text'],
            contextWindow,
            maxTokens: maxOutputTokens,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
          }
        ]
      }
    }
  }
}

export function freshRunId(prefix) {
  return `${prefix}_${new Date().toISOString().replace(/[^0-9]/g, '')}_${crypto.randomUUID().slice(0, 8)}`
}

export async function runSparkGenerationPreflight({
  model = SESSION_POLICY.model,
  reportRoot = path.join(REPO_ROOT, '.mentu', 'reports', 'spark-generation-preflight'),
  // Every call gets its own fresh, never-reused subdirectory: prior attempts,
  // passing or failing, are never overwritten or deleted by a later run.
  artifactDirectory = path.join(reportRoot, freshRunId('run')),
  completionKeyword = PRE_FLIGHT_COMPLETION,
  policy = {
    ...SESSION_POLICY,
    maxOutputTokens: PRE_FLIGHT_MAX_OUTPUT_TOKENS,
    maxRequests: PRE_FLIGHT_MAX_REQUESTS,
    maxRequestInputBytes: PRE_FLIGHT_MAX_REQUEST_INPUT_BYTES
  }
} = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-spark-preflight-'))
  const workspace = await mkdtemp(path.join(root, 'workspace-'))
  const solverRoot = path.join(workspace, 'solver')
  const profileDirectory = await createPiProfileDirectory()
  const fixture = `fixture-${crypto.randomUUID()}`
  const readFixturePath = 'input/fixture.txt'
  const writeFixturePath = 'generation-output.txt'
  const requests = []
  const exchanges = []
  const fixtureErrors = []
  let proxy
  let fixtureStop
  let invocationLog
  let launcherCleanup

  try {
    await mkdir(path.join(solverRoot, 'tmp'), { recursive: true })
    await mkdir(path.join(solverRoot, 'input'), { recursive: true })
    await writeFile(path.join(solverRoot, readFixturePath), fixture, {
      mode: 0o600
    })

    const modelCatalog = formatModelCatalog({
      model,
      contextWindow: PRE_FLIGHT_CONTEXT_PREFERRED
    })
    const catalogContextWindow = pickContextWindowFromCatalog(modelCatalog, model)
    const effectiveContextWindow =
      catalogContextWindow >= PRE_FLIGHT_CONTEXT_PREFERRED
        ? PRE_FLIGHT_CONTEXT_PREFERRED
        : PRE_FLIGHT_CONTEXT_FALLBACK

    const fixtureServer = await startSparkGenerationFixtureProvider({
      expectedModel: model,
      expectedMaxOutputTokens: PRE_FLIGHT_MAX_OUTPUT_TOKENS,
      completionText: completionKeyword,
      readFixturePath,
      readFixtureValue: fixture,
      writeFixturePath,
      requests,
      exchanges,
      errors: fixtureErrors
    })
    fixtureStop = fixtureServer.close

    proxy = await startCountedSparkProxy({
      upstreamBaseUrl: `${fixtureServer.endpoint}/v1`,
      upstreamApiKey: 'fixture',
      model,
      policy: {
        ...policy,
        allowedModelPath: '/v1/models',
        allowedInferencePath: '/v1/chat/completions',
        model
      }
    })

    // Pi's model config must point at the counted proxy this run actually started,
    // not a placeholder; the proxy's port is only known after it is listening.
    const modelConfig = buildSparkGenerationModelsConfig({
      proxyBaseUrl: proxy.baseUrl,
      model,
      maxOutputTokens: PRE_FLIGHT_MAX_OUTPUT_TOKENS,
      contextWindow: effectiveContextWindow,
      explicitQwenControl: true
    })

    const pi = await resolveRealPi(process.env)
    const launcherDirectory = path.join(workspace, 'launcher')
    invocationLog = path.join(workspace, 'invocations.jsonl')

    await writeFile(
      path.join(profileDirectory, 'models.json'),
      `${JSON.stringify(modelConfig, null, 2)}\n`,
      { mode: 0o600 }
    )
    await writeFile(
      path.join(profileDirectory, 'settings.json'),
      `${JSON.stringify(
        {
          retry: {
            enabled: false,
            maxRetries: 0,
            provider: { maxRetries: 0, timeoutMs: 900_000 }
          },
          compaction: { enabled: false },
          packages: [],
          extensions: [],
          skills: []
        },
        null,
        2
      )}\n`,
      { mode: 0o600 }
    )
    await writeFile(path.join(profileDirectory, 'auth.json'), '{}\n', {
      mode: 0o600
    })

    const { launcher } = await writePiLauncher({
      launcherDirectory,
      piExecutable: pi.executable,
      piRoot: pi.packageRoot,
      solverRoot,
      profileDirectory,
      proxyPort: Number(new URL(proxy.baseUrl).port),
      invocationLog
    })
    launcherCleanup = launcher

    const environment = buildPiChildEnvironment({
      profileDirectory,
      solverRoot,
      launcherDirectory,
      transportSecret: proxy.clientSecret,
      proxyBaseUrl: proxy.baseUrl
    })

    const processResult = await runBounded(
      launcherCleanup,
      [
        '--mode',
        'json',
        '--print',
        '--provider',
        'spark',
        '--model',
        model,
        '--no-session',
        '--no-extensions',
        '--no-skills',
        '--no-context-files',
        '--no-prompt-templates',
        '--no-approve',
        '--no-themes',
        '--thinking',
        'off',
        '--tools',
        'read,write',
        `Read ${JSON.stringify(readFixturePath)}. Write its exact content to ${JSON.stringify(writeFixturePath)}. Read ${JSON.stringify(writeFixturePath)} back to confirm it matches exactly. Then, with no acknowledgement, preamble, or explanation before or after it, reply with exactly ${JSON.stringify(completionKeyword)}.`
      ],
      {
        cwd: solverRoot,
        env: environment,
        timeoutMs: 90_000,
        maxOutputBytes: 1024 * 1024
      }
    )

    const completion = assertPiCompleted(processResult, completionKeyword, {
      exact: true
    })

    const proof = proveGenerationToolChain({
      exchanges,
      piStdout: processResult.stdout,
      expectedReadPath: readFixturePath,
      expectedWritePath: writeFixturePath,
      expectedValue: fixture
    })

    assert.equal(
      fixtureErrors.length,
      0,
      `Fixture provider rejected a request: ${fixtureErrors.join('; ')}`
    )
    assert.ok(
      proof.complete,
      `The read(input)->write(output)->read(output)->final chain was not fully proven: ${proof.reasons.join('; ')}`
    )
    assert.equal(await readFile(path.join(solverRoot, writeFixturePath), 'utf8'), fixture)
    assert.ok(isSuccessfulProcess(processResult))

    // Final structural assertion: the last turn must be a plain-text completion with
    // no further tool calls, immediately following the successful readback tool result.
    const finalRequest = requests.at(-1)
    const finalMessages = finalRequest?.messages ?? []
    assert.equal(
      finalMessages.at(-1)?.role,
      'tool',
      'The final turn must follow the readback tool result'
    )
    assert.equal(finalMessages.at(-1)?.tool_call_id, proof.readOutputCall?.id)
    assert.equal(completion.text.trim(), completionKeyword)

    for (const request of requests) {
      assert.equal(request.stream, true)
      assert.equal(request.stream_options?.include_usage, true)
      assert.equal(request.chat_template_kwargs?.enable_thinking, false)
    }

    const snapshot = proxy.snapshot()
    assert.equal(requests.length, 4)
    assert.equal(snapshot.attempts, 4)
    assert.equal(snapshot.forwardedAttempts, 4)
    assert.equal(snapshot.unknownUsageAttempts, 0)
    assert.equal(snapshot.usage.known, true)

    const receipt = {
      mode: 'mock-fixture',
      model,
      artifactDirectory,
      completion,
      proof,
      catalogContextWindow,
      configuredContextWindow: effectiveContextWindow,
      proxyBaseUrl: proxy.baseUrl,
      preflightPolicy: {
        maxOutputTokens: PRE_FLIGHT_MAX_OUTPUT_TOKENS,
        maxRequests: PRE_FLIGHT_MAX_REQUESTS
      },
      snapshot,
      fixtureErrors,
      process: {
        exitCode: processResult.exitCode,
        signal: processResult.signal,
        timedOut: processResult.timedOut,
        durationMs: processResult.durationMs,
        stdoutTruncated: processResult.stdoutTruncated,
        stderrTruncated: processResult.stderrTruncated
      },
      requestLog: requests.map(({ model, max_tokens, messages, chat_template_kwargs }) => ({
        model,
        max_tokens,
        messages,
        chat_template_kwargs
      }))
    }
    await mkdir(artifactDirectory, { recursive: true })
    await Promise.all([
      writeFile(
        path.join(artifactDirectory, 'preflight-receipt.json'),
        JSON.stringify(receipt, null, 2)
      ),
      cp(invocationLog, path.join(artifactDirectory, 'pi-invocations.jsonl'), {
        errorOnExist: false,
        force: false
      })
    ])

    return receipt
  } finally {
    const cleanupErrors = []
    for (const step of [fixtureStop, proxy?.close]) {
      if (!step) {
        continue
      }
      try {
        await step()
      } catch (error) {
        cleanupErrors.push(String(error))
      }
    }
    for (const directory of [profileDirectory, workspace, root]) {
      try {
        await rm(directory, { recursive: true, force: true })
      } catch (error) {
        cleanupErrors.push(String(error))
      }
    }
    if (cleanupErrors.length) {
      console.error(`Spark generation mock preflight cleanup errors: ${cleanupErrors.join('; ')}`)
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runSparkGenerationPreflight()
    .then(() => {
      process.exitCode = 0
    })
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })
}
