import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createAttempt } from './evidence.mjs'
import { runLiveElectron } from './live-electron.mjs'
import { startCountedSparkProxy } from './spark-proxy.mjs'
import { streamFixture } from './pi-fixture-provider.mjs'
import { stripProviderCredentials } from './pi-isolation.mjs'
import { createAttemptJournal } from './attempt-journal.mjs'
import { SESSION_POLICY } from './policy.mjs'
import { REPO_ROOT } from './paths.mjs'

export async function runLiveFixtureCheck(reportRoot) {
  const attempt = await createAttempt({
    phase: 'live-fixture',
    root: REPO_ROOT,
    reportRoot,
    transport: 'deterministic-fixture-no-inference',
    policy: SESSION_POLICY
  })
  const exchanges = []
  const errors = []
  let count = 0
  const journal = createAttemptJournal(path.join(attempt.attemptRoot, 'fixture-exchanges.jsonl'))
  const server = http.createServer(async (request, response) => {
    try {
      assert.equal(request.method, 'POST')
      assert.equal(request.url, '/v1/chat/completions')
      const chunks = []
      let bytes = 0
      for await (const chunk of request) {
        bytes += chunk.length
        assert.ok(bytes <= SESSION_POLICY.maxRequestInputBytes)
        chunks.push(chunk)
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      count += 1
      assert.ok(count <= 2)
      assert.equal(body.model, SESSION_POLICY.model)
      assert.deepEqual(
        body.tools.map((tool) => tool.function.name),
        ['read']
      )
      const result = body.messages.findLast((message) => message.role === 'tool')
      const action = result
        ? null
        : { id: 'live-read-fixture', name: 'read', args: { path: 'drogon-live-input.txt' } }
      streamFixture(response, action, {
        model: SESSION_POLICY.model,
        content: `${result?.content ?? ''}\nLIVE_READ_COMPLETE`
      })
    } catch (error) {
      errors.push(String(error))
      response.writeHead(400)
      response.end('fixture-failed')
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const proxy = await startCountedSparkProxy({
    upstreamBaseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    upstreamApiKey: 'synthetic-no-inference',
    model: SESSION_POLICY.model,
    policy: SESSION_POLICY,
    journalPath: path.join(attempt.attemptRoot, 'attempts.jsonl'),
    onFixtureExchange: (exchange) => {
      journal.append(exchange)
      exchanges.push(exchange)
    }
  })
  let passed = false
  try {
    await runLiveElectron({
      attempt,
      root: REPO_ROOT,
      environment: stripProviderCredentials(process.env),
      proxy,
      timeoutMs: 300_000,
      exchanges
    })
    assert.equal(count, 2)
    assert.deepEqual(errors, [])
    passed = true
  } catch (error) {
    await attempt.caseResult('fixture-journey', 'failed', { error: String(error) })
  } finally {
    await proxy.close()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    journal.close()
    await attempt.artifact(
      'fixture-exchanges',
      path.join(attempt.attemptRoot, 'fixture-exchanges.jsonl')
    )
    await attempt.artifact(
      'fixture-http-attempts',
      path.join(attempt.attemptRoot, 'attempts.jsonl')
    )
    attempt.manifest.deterministicHttpRequests = count
    await attempt.finalize(passed ? 'PASSED' : 'FAILED')
  }
  return {
    status: passed ? 'PASSED' : 'FAILED',
    attemptRoot: attempt.attemptRoot,
    deterministicHttpRequests: count,
    inferenceRequests: 0,
    cases: attempt.manifest.cases
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runLiveFixtureCheck(
    process.argv[2] ?? path.join(REPO_ROOT, '.mentu', 'cache', 'live-fixture-check')
  )
  process.stdout.write(JSON.stringify(result, null, 2))
  if (result.status !== 'PASSED') {
    process.exitCode = 1
  }
}
