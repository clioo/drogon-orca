import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { runComparison } from './drogon-spark-mentu-comparison.mjs'
import {
  assertComparisonBudgetSnapshot,
  BudgetViolation,
  createComparisonBudget
} from './drogon-spark-mentu-comparison/budget.mjs'
import {
  COMPARISON_POLICY,
  assertComparisonPolicy
} from './drogon-spark-mentu-comparison/policy.mjs'
import {
  fixtureDigest,
  materializeSolverWorkspace,
  scoreArm,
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

test('enforces one concurrent request, no retries, exact model, and arm ceilings', () => {
  const policy = { ...COMPARISON_POLICY, maxRequestsPerArm: 1, maxTotalRequests: 2 }
  const budget = createComparisonBudget(policy)
  const args = {
    arm: 'baseline',
    requestId: 'a',
    model: policy.model,
    provider: policy.provider,
    inputBytes: 5,
    outputTokens: 1
  }
  const first = budget.admit(args)
  assert.throws(
    () => budget.admit({ ...args, requestId: 'b' }),
    (error) => error.code === 'concurrency'
  )
  first.finish({ status: 'forwarded' })
  assert.throws(() => budget.admit({ ...args, requestId: 'b', retryOf: 'a' }), BudgetViolation)
  assert.throws(
    () => budget.admit({ ...args, requestId: 'a' }),
    (error) => error.code === 'duplicate'
  )
  const second = budget.admit({ ...args, requestId: 'c', arm: 'mentu', inputBytes: 5 })
  second.finish({ status: 'forwarded' })
  assert.throws(
    () => budget.admit({ ...args, requestId: 'd', arm: 'baseline' }),
    (error) => error.code === 'count'
  )
  assert.equal(budget.snapshot().attempts, 2)
  assertComparisonBudgetSnapshot(budget.snapshot(), policy)
})

test('retains unknown usage and does not double-count duplicate arm receipts', () => {
  const budget = createComparisonBudget(COMPARISON_POLICY)
  const first = budget.admit({
    arm: 'baseline',
    requestId: 'one',
    model: COMPARISON_POLICY.model,
    provider: 'spark',
    inputBytes: 1,
    outputTokens: 1
  })
  first.finish({ status: 'forwarded' })
  const snapshot = budget.snapshot()
  assert.equal(snapshot.unknownUsageAttempts, 1)
  assert.equal(snapshot.usage.totalTokens, null)
  assert.equal(new Set(snapshot.receipts.map((entry) => entry.attemptId)).size, snapshot.attempts)
})

test('restores the comparison budget ledger without resetting its count or clock', () => {
  let clock = 10_000
  const budget = createComparisonBudget(COMPARISON_POLICY, { now: () => clock })
  const attempt = budget.admit({
    arm: 'baseline',
    requestId: 'persisted',
    model: COMPARISON_POLICY.model,
    provider: COMPARISON_POLICY.provider,
    inputBytes: 1,
    outputTokens: 1
  })
  attempt.finish({ status: 'forwarded' })
  const snapshot = budget.snapshot()
  clock += 1
  const restored = createComparisonBudget(COMPARISON_POLICY, {
    now: () => clock,
    startedAt: snapshot.startedAt,
    initialReceipts: snapshot.receipts
  })
  assert.equal(restored.snapshot().attempts, 1)
  assert.equal(restored.snapshot().startedAt, snapshot.startedAt)
  assert.throws(
    () =>
      restored.admit({
        arm: 'baseline',
        requestId: 'persisted',
        model: COMPARISON_POLICY.model,
        provider: COMPARISON_POLICY.provider,
        inputBytes: 1,
        outputTokens: 1
      }),
    (error) => error.code === 'duplicate'
  )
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
