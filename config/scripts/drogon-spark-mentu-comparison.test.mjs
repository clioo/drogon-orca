import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import test from 'node:test'
import { runComparison } from './drogon-spark-mentu-comparison.mjs'
import { assertComparisonBudgetSnapshot } from './drogon-spark-mentu-comparison/budget.mjs'
import { startComparisonProxy } from './drogon-spark-mentu-comparison/transport.mjs'
import {
  COMPARISON_POLICY,
  assertComparisonPolicy
} from './drogon-spark-mentu-comparison/policy.mjs'
import {
  fixtureDigest,
  materializeSolverWorkspace,
  scoreArm,
  SHARED_COMPARISON_PROMPT,
  verifyPrepared
} from './drogon-spark-mentu-comparison/fairness.mjs'
import {
  HIDDEN_CASES,
  VISIBLE_CASES,
  brokenModules,
  fixtureManifest,
  writeComparisonFixture
} from '../../tests/fixtures/drogon-review-events/generator.mjs'

test('keeps the comparison policy separate from the 16-call session smoke budget', () => {
  assertComparisonPolicy()
  assert.equal(COMPARISON_POLICY.maxRequestsPerArm, 128)
  assert.equal(COMPARISON_POLICY.maxTotalRequests, 257)
  assert.equal(COMPARISON_POLICY.maxConcurrent, 1)
  assert.equal(COMPARISON_POLICY.maxRetries, 0)
  assert.equal(VISIBLE_CASES.length, 12)
  assert.equal(HIDDEN_CASES.length, 32)
})

test('loads the comparison command without opening a transport', () => {
  assert.equal(typeof runComparison, 'function')
})

test('reference solution passes all fixture cases while the seeded broken fixture fails', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-fixture-'))
  const reference = await writeComparisonFixture(path.join(root, 'reference'), {
    variant: 'reference'
  })
  const broken = await writeComparisonFixture(path.join(root, 'broken'), { variant: 'broken' })
  const referenceScore = await scoreArm(reference.root)
  const brokenScore = await scoreArm(broken.root)
  assert.equal(referenceScore.allPassed, true)
  assert.equal(referenceScore.visible.total, 12)
  assert.equal(referenceScore.hidden.total, 32)
  assert.equal(brokenScore.allPassed, false)
  assert.ok(brokenScore.failed > 0)
  await rm(root, { recursive: true, force: true })
})

test('materialized solver workspaces exclude evaluator and reference material', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-materialized-'))
  const workspace = await materializeSolverWorkspace({ parentDirectory: root, arm: 'baseline' })
  const entries = await readdir(workspace.root)
  assert.equal(entries.includes('hidden-evaluator.mjs'), false)
  assert.equal(entries.includes('reference-solution.mjs'), false)
  assert.equal(entries.includes('fixture-manifest.json'), false)
  assert.equal(entries.includes('tests'), true)
  assert.match(
    await readFile(path.join(workspace.root, 'tests', 'visible-tests.mjs'), 'utf8'),
    /createProcessor/
  )
  assert.match(
    await readFile(path.join(workspace.root, 'TASK.md'), 'utf8'),
    /Do not access evaluator/
  )
  const before = await fixtureDigest(workspace.root)
  const sourcePath = path.join(workspace.root, 'src', 'index.mjs')
  await writeFile(sourcePath, `${await readFile(sourcePath, 'utf8')}\n// repaired\n`)
  assert.notEqual(await fixtureDigest(workspace.root), before)
  await rm(root, { recursive: true, force: true })
})

test('native Pi transport owns arm identity, streaming usage, independent limits and route normalization', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-proxy-'))
  const requests = []
  const server = http.createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) {
      chunks.push(chunk)
    }
    requests.push({ path: request.url, body: Buffer.concat(chunks).toString() })
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    response.end(
      'data: {"usage":{"prompt_tokens":5,"completion_tokens":2,"total_tokens":7}}\n\ndata: [DONE]\n\n'
    )
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const policy = { ...COMPARISON_POLICY, maxRequestsPerArm: 1, maxCumulativeInputBytes: 180 }
  const options = {
    upstreamBaseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    upstreamApiKey: 'test-only',
    model: policy.model,
    policy,
    ledgerPath: path.join(root, 'ledger.json')
  }
  const proxy = await startComparisonProxy(options)
  t.after(async () => {
    await proxy.close()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  })
  const body = JSON.stringify({
    model: policy.model,
    messages: [{ role: 'user', content: 'hello' }],
    max_tokens: 12
  })
  const send = (route, extraHeaders = {}) =>
    fetch(`${route.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${route.secret}`,
        'content-type': 'application/json',
        ...extraHeaders
      },
      body
    })
  const baseline = await proxy.openArm('baseline')
  await assert.rejects(proxy.openArm('mentu'), /serially/)
  assert.equal((await send(baseline, { 'x-drogon-comparison-arm': 'mentu' })).status, 200)
  assert.equal((await send(baseline)).status, 429)
  await proxy.closeArm()
  const mentu = await proxy.openArm('mentu')
  assert.notEqual(mentu.secret, baseline.secret)
  assert.equal((await send(mentu, { authorization: `Bearer ${baseline.secret}` })).status, 403)
  assert.equal((await send(mentu)).status, 200)
  await proxy.closeArm()
  await assert.rejects(proxy.openArm('baseline'), /once each/)
  const snapshot = proxy.snapshot()
  assert.deepEqual(snapshot.byArm, { baseline: 1, mentu: 1 })
  assert.deepEqual(snapshot.usage, {
    known: true,
    promptTokens: 10,
    completionTokens: 4,
    totalTokens: 14
  })
  assert.ok(
    snapshot.receipts.reduce((sum, entry) => sum + entry.inputBytes, 0) >
      policy.maxCumulativeInputBytes
  )
  assertComparisonBudgetSnapshot(snapshot, policy)
  assert.deepEqual(
    requests.map((entry) => entry.path),
    ['/v1/chat/completions', '/v1/chat/completions']
  )
  const exchanges = await readFile(path.join(root, 'baseline-exchanges.jsonl'), 'utf8')
  assert.equal(JSON.parse(exchanges).arm, 'baseline')
  assert.ok(!exchanges.includes('test-only'))
  const second = await startComparisonProxy(options)
  await assert.rejects(second.openArm('baseline'), /EEXIST/)
  await second.close()
})

test('comparison shutdown joins in-flight inference and preserves unknown usage without retry', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-shutdown-'))
  let received
  const admitted = new Promise((resolve) => {
    received = resolve
  })
  const server = http.createServer(() => received())
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const proxy = await startComparisonProxy({
    upstreamBaseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    upstreamApiKey: 'test-only',
    model: COMPARISON_POLICY.model,
    policy: COMPARISON_POLICY,
    ledgerPath: path.join(root, 'ledger.json')
  })
  t.after(async () => {
    await proxy.close()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  })
  const route = await proxy.openArm('mentu')
  const request = fetch(`${route.baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${route.secret}` },
    body: JSON.stringify({ model: COMPARISON_POLICY.model, messages: [], max_tokens: 10 })
  }).catch(() => null)
  await admitted
  await proxy.close()
  await request
  const result = proxy.snapshot()
  assert.equal(result.attempts, 1)
  assert.equal(result.unknownUsageAttempts, 1)
  assert.equal(result.usage.known, false)
  assert.equal(result.usage.totalTokens, null)
  assert.equal(result.receipts[0].arm, 'mentu')
  const records = (await readFile(path.join(root, 'mentu-attempts.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map(JSON.parse)
  assert.deepEqual(
    records.map((record) => record.event),
    ['admitted', 'finished']
  )
  assert.equal(records[1].receipt.status, 'transport-error')
})

test('fixture replacement contract stays tied to all ten declared defects', () => {
  const modules = brokenModules()
  const manifest = fixtureManifest('broken')
  assert.equal(manifest.moduleCount, 13)
  assert.equal(manifest.defectIds.length, 10)
  assert.ok(
    Object.values(modules).every((source) => typeof source === 'string' && source.length > 0)
  )
})

test('prepared manifests reject tampering and stale fixture digests without network access', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-prepared-'))
  const fixture = await writeComparisonFixture(path.join(root, 'fixture'), { variant: 'reference' })
  const manifestPath = path.join(root, 'manifest.json')
  const manifest = {
    status: 'PREPARED',
    order: ['baseline', 'mentu'],
    visibleTotal: 12,
    hiddenTotal: 32,
    fixture: {
      reference: { root: fixture.root, digest: await fixtureDigest(fixture.root) },
      baseline: { root: fixture.root, digest: 'wrong' },
      mentu: { root: fixture.root, digest: 'wrong' }
    }
  }
  await writeFile(manifestPath, JSON.stringify(manifest))
  const failures = await verifyPrepared(manifestPath)
  assert.ok(failures.some((failure) => failure.includes('baseline fixture digest changed')))
  assert.ok(failures.some((failure) => failure.includes('mentu fixture digest changed')))
  await rm(root, { recursive: true, force: true })
})

test('pre-registration accepts either frozen order and rejects changed inputs, policy or bytes', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-registration-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const baseline = await materializeSolverWorkspace({ parentDirectory: root, arm: 'baseline' })
  const mentu = await materializeSolverWorkspace({ parentDirectory: root, arm: 'mentu' })
  const reference = await writeComparisonFixture(path.join(root, 'reference'), {
    variant: 'reference'
  })
  const manifest = {
    status: 'PREPARED',
    order: ['mentu', 'baseline'],
    sharedPrompt: SHARED_COMPARISON_PROMPT,
    policy: COMPARISON_POLICY,
    visibleTotal: 12,
    hiddenTotal: 32,
    fixture: Object.fromEntries(
      await Promise.all(
        Object.entries({ baseline, mentu, reference }).map(async ([arm, value]) => [
          arm,
          { root: value.root, digest: await fixtureDigest(value.root) }
        ])
      )
    )
  }
  const file = path.join(root, 'manifest.json')
  const save = async () => {
    const text = JSON.stringify(manifest)
    await writeFile(file, text)
    await writeFile(`${file}.sha256`, createHash('sha256').update(text).digest('hex'))
  }
  await save()
  assert.deepEqual(await verifyPrepared(file), [])
  manifest.order = ['baseline', 'mentu']
  await save()
  assert.deepEqual(await verifyPrepared(file), [])
  await writeFile(file, JSON.stringify({ ...manifest, seed: 'changed' }))
  assert.ok((await verifyPrepared(file)).includes('pre-registration digest changed or missing'))
  manifest.policy = { ...COMPARISON_POLICY, maxRequestsPerArm: 129 }
  await save()
  assert.ok((await verifyPrepared(file)).includes('pre-registration is not frozen'))
  manifest.policy = COMPARISON_POLICY
  manifest.fixture.mentu = manifest.fixture.baseline
  await save()
  assert.ok((await verifyPrepared(file)).includes('comparison arms or reference share a workspace'))
})

test('comparison transport code is not invoked by deterministic fixture scoring', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new Error('network access is forbidden in this test')
  }
  try {
    const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-no-network-'))
    await writeComparisonFixture(root, { variant: 'reference' })
    const score = await scoreArm(root)
    assert.equal(score.allPassed, true)
    await rm(root, { recursive: true, force: true })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('scoring candidate code cannot write into coordinator-owned files', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-scoring-isolation-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const fixture = await writeComparisonFixture(path.join(root, 'candidate'), {
    variant: 'reference'
  })
  const sentinel = path.join(root, 'coordinator-only.txt')
  await writeFile(sentinel, 'unchanged')
  const sourcePath = path.join(fixture.root, 'src', 'config.mjs')
  await writeFile(
    sourcePath,
    `${await readFile(sourcePath, 'utf8')}\nimport { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(sentinel)}, 'escaped');\n`
  )
  const score = await scoreArm(fixture.root)
  assert.equal(score.failed, 44)
  assert.equal(score.allPassed, false)
  assert.equal(await readFile(sentinel, 'utf8'), 'unchanged')
})
