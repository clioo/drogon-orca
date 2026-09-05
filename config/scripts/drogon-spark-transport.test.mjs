import assert from 'node:assert/strict'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import test from 'node:test'
import { startCountedSparkProxy } from './drogon-mentu-session/spark-proxy.mjs'
import { SESSION_POLICY } from './drogon-mentu-session/policy.mjs'
import { createBudgetController } from './drogon-mentu-session/budget.mjs'

async function fixture(
  t,
  respond,
  policy = SESSION_POLICY,
  journalPath = null,
  onFixtureExchange = null
) {
  const requests = []
  const upstream = http.createServer((request, response) => {
    requests.push({ method: request.method, path: request.url })
    respond(request, response)
  })
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve))
  const proxy = await startCountedSparkProxy({
    upstreamBaseUrl: `http://127.0.0.1:${upstream.address().port}/v1`,
    upstreamApiKey: 'simulated-provider',
    model: SESSION_POLICY.model,
    policy,
    journalPath,
    onFixtureExchange
  })
  t.after(async () => {
    upstream.closeAllConnections()
    proxy.server.closeAllConnections()
    await Promise.all([proxy.close(), new Promise((resolve) => upstream.close(resolve))])
  })
  const chat = (signal) =>
    fetch(`${proxy.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        authorization: `Bearer ${proxy.clientSecret}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ model: SESSION_POLICY.model, messages: [], max_tokens: 1 })
    })
  return { proxy, requests, chat }
}

test('rejects unsupported route methods before contacting the provider', async (t) => {
  const { proxy, requests } = await fixture(t, (_request, response) => response.end('{}'))
  for (const [method, route] of [
    ['GET', '/v1/chat/completions'],
    ['POST', '/v1/models'],
    ['DELETE', '/health']
  ]) {
    const response = await fetch(proxy.baseUrl + route, { method })
    await response.text()
    assert.equal(response.status, 405)
  }
  assert.deepEqual(requests, [])
})

test('explicit fixture capture preserves the exchange but never transport headers', async (t) => {
  const exchanges = []
  const { chat } = await fixture(
    t,
    (_request, response) => {
      response.setHeader('content-type', 'application/json')
      response.end(
        JSON.stringify({
          choices: [{ message: { content: 'fixture' } }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
        })
      )
    },
    SESSION_POLICY,
    null,
    (exchange) => exchanges.push(exchange)
  )
  assert.equal((await chat()).status, 200)
  assert.equal(exchanges.length, 1)
  assert.equal(exchanges[0].request.model, SESSION_POLICY.model)
  assert.match(exchanges[0].responseText, /fixture/)
  assert.ok(!JSON.stringify(exchanges).includes('simulated-provider'))
  assert.equal(exchanges[0].headers, undefined)
})

test('the agent credential cannot read coordinator transport receipts', async (t) => {
  const { proxy } = await fixture(t, (_request, response) => response.end('{}'))
  const response = await fetch(`${proxy.baseUrl}/__drogon_transport__/snapshot`, {
    headers: { authorization: `Bearer ${proxy.clientSecret}` }
  })
  await response.text()
  assert.equal(response.status, 404)
})

test(
  'keeps the deadline active after upstream response headers arrive',
  { timeout: 4000 },
  async (t) => {
    const { proxy, chat } = await fixture(
      t,
      (_request, response) => {
        response.writeHead(200, { 'content-type': 'text/event-stream' })
        response.write('data: {"choices":[]}\n\n')
      },
      { ...SESSION_POLICY, deadlineMs: 150 }
    )
    const controller = new AbortController()
    const cutoff = setTimeout(() => controller.abort(), 1200)
    t.after(() => clearTimeout(cutoff))
    const response = await chat(controller.signal)
    await response.text()
    assert.equal(response.status, 502)
    assert.equal(proxy.snapshot().unknownUsageAttempts, 1)
  }
)

test(
  'disconnecting the client cancels its held upstream response',
  { timeout: 4000 },
  async (t) => {
    let closed = false
    let received
    const started = new Promise((resolve) => {
      received = resolve
    })
    const { chat } = await fixture(t, (_request, response) => {
      response.on('close', () => {
        closed = true
      })
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.write('data: {"choices":[]}\n\n')
      received()
    })
    const controller = new AbortController()
    const pending = chat(controller.signal).catch((error) => error)
    await started
    controller.abort()
    await pending
    const deadline = Date.now() + 1000
    while (!closed && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.equal(closed, true)
  }
)

test('an unfinished request is already counted and has unknown token usage', () => {
  const counter = createBudgetController(SESSION_POLICY)
  const admission = counter.beginAttempt({
    provider: 'spark',
    model: SESSION_POLICY.model,
    targetUrl: 'http://127.0.0.1/v1/chat/completions',
    input: 20,
    maxOutputTokens: 1
  })
  assert.equal(counter.snapshot().attempts, 1)
  assert.equal(counter.snapshot().active, 1)
  assert.equal(counter.snapshot().unknownUsageAttempts, 1)
  admission.finish({ status: 'transport-error' })
  assert.equal(counter.snapshot().attempts, 1)
  assert.equal(counter.snapshot().active, 0)
})

test('persists admission before forwarding and final reported usage without request contents', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'spark-transport-journal-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const journalPath = path.join(directory, 'attempts.jsonl')
  let observedAdmission
  const { chat, proxy } = await fixture(
    t,
    (_request, response) => {
      observedAdmission = JSON.parse(readFileSync(journalPath, 'utf8').trim())
      response.setHeader('content-type', 'application/json')
      response.end(
        JSON.stringify({ usage: { prompt_tokens: 2, completion_tokens: 3, total_tokens: 5 } })
      )
    },
    SESSION_POLICY,
    journalPath
  )
  await (await chat()).text()
  await proxy.close()
  const journalText = await readFile(journalPath, 'utf8')
  const events = journalText
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert.equal(observedAdmission.event, 'admitted')
  assert.equal(observedAdmission.receipt.status, 'in-flight')
  assert.deepEqual(
    events.map((event) => event.event),
    ['admitted', 'finished']
  )
  assert.equal(events[1].receipt.usage.totalTokens, 5)
  assert.equal(proxy.snapshot().attempts, 1)
  assert.equal(journalText.includes('simulated-provider'), false)
  assert.equal(journalText.includes('messages'), false)
  await assert.rejects(
    startCountedSparkProxy({
      upstreamBaseUrl: 'http://127.0.0.1:1/v1',
      upstreamApiKey: 'fixture',
      model: SESSION_POLICY.model,
      policy: SESSION_POLICY,
      journalPath
    }),
    (error) => error.code === 'EEXIST'
  )
})

test('oversized upstream responses terminate with unknown usage', async (t) => {
  const { chat, proxy } = await fixture(t, (_request, response) => {
    response.end(Buffer.alloc(4 * 1024 * 1024 + 1, 'x'))
  })
  const response = await chat()
  await response.text()
  assert.equal(response.status, 502)
  assert.equal(proxy.snapshot().unknownUsageAttempts, 1)
})

test(
  'closing the proxy joins a held request and releases its active count',
  { timeout: 4000 },
  async (t) => {
    let received
    const started = new Promise((resolve) => {
      received = resolve
    })
    const { chat, proxy } = await fixture(t, (_request, response) => {
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.write('data: {"choices":[]}\n\n')
      received()
    })
    const pending = chat().catch((error) => error)
    await started
    await proxy.close()
    await pending
    assert.equal(proxy.snapshot().active, 0)
    assert.equal(proxy.snapshot().attempts, 1)
  }
)
