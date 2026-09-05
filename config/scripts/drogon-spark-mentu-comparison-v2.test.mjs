import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  COMPARISON_POLICY,
  COMPARISON_POLICY_V2,
  COMPARISON_GENERATION_PROFILE_V2,
  COMPARISON_PINNED_RUNTIME_V2,
  assertComparisonPolicy,
  assertPinnedRuntimeIdentity,
  comparisonReportRoot
} from './drogon-spark-mentu-comparison/policy.mjs'
import {
  fixtureDigest,
  materializeSolverWorkspace,
  verifyPrepared,
  SHARED_COMPARISON_PROMPT
} from './drogon-spark-mentu-comparison/fairness.mjs'
import { providerRecipe } from './drogon-spark-mentu-comparison/arm-execution.mjs'
import { writeComparisonGenerationProfile } from './drogon-spark-mentu-comparison/generation-profile.mjs'
import {
  createPiProfileDirectory,
  validatePiProfileDirectory
} from './drogon-mentu-session/pi-isolation.mjs'
import {
  runComparison,
  reportComparison,
  verifyComparison
} from './drogon-spark-mentu-comparison.mjs'
import { writeComparisonFixture } from '../../tests/fixtures/drogon-review-events/generator.mjs'

test('v2 policy freezes the explicit Qwen generation profile and stays isolated from v1', () => {
  assertComparisonPolicy(COMPARISON_POLICY)
  assertComparisonPolicy(COMPARISON_POLICY_V2)
  assert.equal(COMPARISON_POLICY_V2.schemaVersion, 2)
  assert.equal(COMPARISON_POLICY_V2.model, COMPARISON_POLICY.model)
  assert.equal(COMPARISON_POLICY_V2.maxRequestsPerArm, COMPARISON_POLICY.maxRequestsPerArm)
  assert.equal(COMPARISON_POLICY_V2.maxTotalRequests, COMPARISON_POLICY.maxTotalRequests)
  assert.equal(COMPARISON_POLICY_V2.maxConcurrent, 1)
  assert.equal(COMPARISON_POLICY_V2.maxRetries, 0)
  assert.equal(COMPARISON_POLICY_V2.maxRequestInputBytes, COMPARISON_POLICY.maxRequestInputBytes)
  assert.equal(
    COMPARISON_POLICY_V2.maxCumulativeInputBytes,
    COMPARISON_POLICY.maxCumulativeInputBytes
  )
  assert.equal(COMPARISON_POLICY_V2.maxDurationMs, COMPARISON_POLICY.maxDurationMs)
  assert.notEqual(COMPARISON_POLICY_V2.maxOutputTokens, COMPARISON_POLICY.maxOutputTokens)
  assert.equal(COMPARISON_POLICY_V2.generationProfile.contextWindow, 131_072)
  assert.equal(COMPARISON_POLICY_V2.generationProfile.maxOutputTokens, 32_768)
  assert.equal(COMPARISON_POLICY_V2.generationProfile.reasoning, true)
  assert.equal(COMPARISON_POLICY_V2.generationProfile.thinkingFormat, 'qwen-chat-template')
  assert.equal(COMPARISON_POLICY_V2.generationProfile.thinkingCli, 'off')
  assert.equal(COMPARISON_POLICY_V2.pinnedRuntime.pi, '0.84.1')
  assert.equal(COMPARISON_POLICY_V2.pinnedRuntime.mentu, '0.4.0')
  assert.equal(
    COMPARISON_POLICY_V2.pinnedRuntime.runtimeRevision,
    'b72a1203d46c1d930be1aead65388ddfbe9a8fc4'
  )
  assert.equal(
    COMPARISON_POLICY_V2.pinnedRuntime.runtimeSha256,
    '124ef7391cf060051f45307c88bb10509f5fd9e7d7a10e66516b3bdaf14aa504'
  )
  assert.notEqual(
    comparisonReportRoot(COMPARISON_POLICY),
    comparisonReportRoot(COMPARISON_POLICY_V2)
  )
  assert.ok(comparisonReportRoot(COMPARISON_POLICY_V2).endsWith('spark-mentu-comparison-v2'))
})

test('missing or mismatched v2 generation config is rejected', () => {
  assert.throws(
    () => assertComparisonPolicy({ ...COMPARISON_POLICY_V2, generationProfile: undefined }),
    /generation profile is missing/
  )
  assert.throws(
    () =>
      assertComparisonPolicy({
        ...COMPARISON_POLICY_V2,
        generationProfile: { ...COMPARISON_GENERATION_PROFILE_V2, contextWindow: 32_768 }
      }),
    /generation profile is missing or does not match/
  )
  assert.throws(
    () =>
      assertComparisonPolicy({
        ...COMPARISON_POLICY_V2,
        generationProfile: { ...COMPARISON_GENERATION_PROFILE_V2, reasoning: false }
      }),
    /generation profile is missing or does not match/
  )
  assert.throws(
    () => assertComparisonPolicy({ ...COMPARISON_POLICY_V2, model: 'some-other-model' }),
    /not pinned to its own generation profile/
  )
  assert.throws(() => assertComparisonPolicy({ schemaVersion: 3 }), /Unknown comparison policy/)
})

test('a tampered or missing v2 pinned runtime identity is rejected', () => {
  assert.throws(
    () => assertComparisonPolicy({ ...COMPARISON_POLICY_V2, pinnedRuntime: undefined }),
    /pinned runtime identity was altered/
  )
  assert.throws(
    () =>
      assertComparisonPolicy({
        ...COMPARISON_POLICY_V2,
        pinnedRuntime: { ...COMPARISON_PINNED_RUNTIME_V2, pi: '9.9.9' }
      }),
    /pinned runtime identity was altered/
  )
  assert.throws(
    () =>
      assertComparisonPolicy({
        ...COMPARISON_POLICY_V2,
        pinnedRuntime: { ...COMPARISON_PINNED_RUNTIME_V2, runtimeSha256: 'deadbeef' }
      }),
    /pinned runtime identity was altered/
  )
})

test('the v2 private generation profile is byte-identical whether written for baseline or mentu', async (t) => {
  const proxyBaseUrl = 'http://127.0.0.1:65535'
  const a = await createPiProfileDirectory()
  const b = await createPiProfileDirectory()
  t.after(async () => {
    await rm(a, { recursive: true, force: true })
    await rm(b, { recursive: true, force: true })
  })
  await writeComparisonGenerationProfile({ profileDirectory: a, proxyBaseUrl })
  await writeComparisonGenerationProfile({ profileDirectory: b, proxyBaseUrl })
  const [modelsA, modelsB] = await Promise.all([
    readFile(path.join(a, 'models.json'), 'utf8'),
    readFile(path.join(b, 'models.json'), 'utf8')
  ])
  assert.equal(modelsA, modelsB)
  const parsed = JSON.parse(modelsA)
  const model = parsed.providers.spark.models[0]
  assert.equal(model.id, 'qwen3.6-35b-a3b-nvfp4-fast')
  assert.equal(model.reasoning, true)
  assert.equal(model.contextWindow, 131_072)
  assert.equal(model.maxTokens, 32_768)
  assert.equal(parsed.providers.spark.compat.thinkingFormat, 'qwen-chat-template')
  await validatePiProfileDirectory(a)
})

test('the private v2 profile writer refuses an unapproved generation profile', async (t) => {
  const directory = await createPiProfileDirectory()
  t.after(() => rm(directory, { recursive: true, force: true }))
  await assert.rejects(
    writeComparisonGenerationProfile({
      profileDirectory: directory,
      proxyBaseUrl: 'http://127.0.0.1:65535',
      profile: { ...COMPARISON_GENERATION_PROFILE_V2, maxOutputTokens: 8192 }
    }),
    /unapproved generation profile/
  )
  await assert.rejects(
    writeComparisonGenerationProfile({
      profileDirectory: directory,
      proxyBaseUrl: 'http://127.0.0.1:65535',
      profile: { ...COMPARISON_GENERATION_PROFILE_V2, reasoning: false }
    }),
    /unapproved generation profile/
  )
  await assert.rejects(
    writeComparisonGenerationProfile({
      profileDirectory: directory,
      proxyBaseUrl: 'http://127.0.0.1:65535',
      profile: { ...COMPARISON_GENERATION_PROFILE_V2, thinkingCli: 'on' }
    }),
    /unapproved generation profile/
  )
})

test('assertPinnedRuntimeIdentity is a no-op for v1 and rejects any v2 mismatch before transport starts', () => {
  assertPinnedRuntimeIdentity(COMPARISON_POLICY, { pi: 'anything' })
  assertPinnedRuntimeIdentity(COMPARISON_POLICY_V2, COMPARISON_PINNED_RUNTIME_V2)
  assert.throws(
    () => assertPinnedRuntimeIdentity(COMPARISON_POLICY_V2, undefined),
    /does not match the pinned v2 environment/
  )
  assert.throws(
    () =>
      assertPinnedRuntimeIdentity(COMPARISON_POLICY_V2, {
        ...COMPARISON_PINNED_RUNTIME_V2,
        pi: '9.9.9'
      }),
    /does not match the pinned v2 environment/
  )
  assert.throws(
    () =>
      assertPinnedRuntimeIdentity(COMPARISON_POLICY_V2, {
        ...COMPARISON_PINNED_RUNTIME_V2,
        runtimeSha256: 'deadbeef'
      }),
    /does not match the pinned v2 environment/
  )
})

test('runComparison enforces the pinned v2 runtime identity before starting the transport proxy', async () => {
  const source = await readFile(
    new URL('./drogon-spark-mentu-comparison.mjs', import.meta.url),
    'utf8'
  )
  const identityIndex = source.indexOf('assertPinnedRuntimeIdentity(policy')
  const proxyIndex = source.indexOf('proxy = await startComparisonProxy(')
  assert.ok(identityIndex !== -1, 'runComparison must call assertPinnedRuntimeIdentity')
  assert.ok(proxyIndex !== -1, 'runComparison must call startComparisonProxy')
  assert.ok(
    identityIndex < proxyIndex,
    'the pinned identity gate must run before the transport proxy starts'
  )
})

test('v2 recipe steps carry the frozen output-token ceiling and model, not the v1 constants', () => {
  const recipe = providerRecipe('http://127.0.0.1:65535', "'/bin/true'", COMPARISON_POLICY_V2)
  assert.equal(recipe.providers.spark.model, COMPARISON_POLICY_V2.model)
  for (const step of recipe.steps) {
    assert.equal(step.max_output_tokens, COMPARISON_POLICY_V2.maxOutputTokens)
  }
})

test('old v1 evidence still verifies under the original frozen schema', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-v1-legacy-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const baseline = await materializeSolverWorkspace({ parentDirectory: root, arm: 'baseline' })
  const mentu = await materializeSolverWorkspace({ parentDirectory: root, arm: 'mentu' })
  const reference = await writeComparisonFixture(path.join(root, 'reference'), {
    variant: 'reference'
  })
  const manifest = {
    status: 'PREPARED',
    order: ['baseline', 'mentu'],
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
  const text = JSON.stringify(manifest)
  await writeFile(file, text)
  await writeFile(`${file}.sha256`, createHash('sha256').update(text).digest('hex'))
  assert.deepEqual(await verifyPrepared(file, { expectedPolicy: COMPARISON_POLICY }), [])
  assert.deepEqual(await verifyPrepared(file), [])
})

test('a v1 manifest is refused as v2 evidence and vice versa', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-cross-version-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const baseline = await materializeSolverWorkspace({ parentDirectory: root, arm: 'baseline' })
  const mentu = await materializeSolverWorkspace({ parentDirectory: root, arm: 'mentu' })
  const reference = await writeComparisonFixture(path.join(root, 'reference'), {
    variant: 'reference'
  })
  const fixture = Object.fromEntries(
    await Promise.all(
      Object.entries({ baseline, mentu, reference }).map(async ([arm, value]) => [
        arm,
        { root: value.root, digest: await fixtureDigest(value.root) }
      ])
    )
  )
  const manifest = {
    status: 'PREPARED',
    order: ['baseline', 'mentu'],
    sharedPrompt: SHARED_COMPARISON_PROMPT,
    policy: COMPARISON_POLICY_V2,
    visibleTotal: 12,
    hiddenTotal: 32,
    fixture
  }
  const file = path.join(root, 'manifest.json')
  const text = JSON.stringify(manifest)
  await writeFile(file, text)
  await writeFile(`${file}.sha256`, createHash('sha256').update(text).digest('hex'))
  assert.deepEqual(await verifyPrepared(file, { expectedPolicy: COMPARISON_POLICY_V2 }), [])
  const failures = await verifyPrepared(file, { expectedPolicy: COMPARISON_POLICY })
  assert.ok(failures.includes('pre-registration is not frozen'))
})

test('a tampered frozen v2 profile inside the policy is refused', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-v2-tamper-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const baseline = await materializeSolverWorkspace({ parentDirectory: root, arm: 'baseline' })
  const mentu = await materializeSolverWorkspace({ parentDirectory: root, arm: 'mentu' })
  const reference = await writeComparisonFixture(path.join(root, 'reference'), {
    variant: 'reference'
  })
  const fixture = Object.fromEntries(
    await Promise.all(
      Object.entries({ baseline, mentu, reference }).map(async ([arm, value]) => [
        arm,
        { root: value.root, digest: await fixtureDigest(value.root) }
      ])
    )
  )
  const tamperedPolicy = {
    ...COMPARISON_POLICY_V2,
    generationProfile: { ...COMPARISON_GENERATION_PROFILE_V2, maxOutputTokens: 4096 }
  }
  const manifest = {
    status: 'PREPARED',
    order: ['baseline', 'mentu'],
    sharedPrompt: SHARED_COMPARISON_PROMPT,
    policy: tamperedPolicy,
    visibleTotal: 12,
    hiddenTotal: 32,
    fixture
  }
  const file = path.join(root, 'manifest.json')
  const text = JSON.stringify(manifest)
  await writeFile(file, text)
  await writeFile(`${file}.sha256`, createHash('sha256').update(text).digest('hex'))
  assert.throws(() => assertComparisonPolicy(manifest.policy), /generation profile/)
  const failures = await verifyPrepared(file, { expectedPolicy: COMPARISON_POLICY_V2 })
  assert.ok(failures.includes('pre-registration is not frozen'))
})

test('run/report/verify reject unknown comparison policy versions before touching disk or network', async () => {
  const bogus = { ...COMPARISON_POLICY_V2, schemaVersion: 99 }
  await assert.rejects(
    runComparison({ policy: bogus, environment: {} }),
    /Unknown comparison policy/
  )
  await assert.rejects(verifyComparison({ policy: bogus }), /Unknown comparison policy/)
  await assert.rejects(reportComparison({ policy: bogus }), (error) => {
    assert.ok(error instanceof Error)
    return true
  })
})

test('verifyComparison rejects v2 run evidence with a wrong or missing pinned runtime identity', async (t) => {
  const reportRoot = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-v2-runtime-'))
  t.after(() => rm(reportRoot, { recursive: true, force: true }))
  const runDir = path.join(reportRoot, 'run', 'attempt-1')
  await mkdir(runDir, { recursive: true })
  const runManifest = {
    schemaVersion: 1,
    harness: 'drogon-spark-mentu-comparison',
    phase: 'run',
    attemptId: 'attempt-1',
    status: 'PASSED',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    root: process.cwd(),
    sourceTreeDigest: 'not-the-real-digest',
    buildTreeDigest: 'not-the-real-digest',
    exactModel: COMPARISON_POLICY_V2.model,
    exactVersions: {
      pi: '9.9.9',
      mentu: COMPARISON_PINNED_RUNTIME_V2.mentu,
      runtimeRevision: 'wrong-revision',
      runtimeSha256: 'wrong-sha256'
    },
    policy: COMPARISON_POLICY_V2,
    preparedManifest: null,
    commands: [],
    cases: [],
    artifacts: [],
    arms: {
      baseline: { workspace: reportRoot, finalDigest: null, runtime: null },
      mentu: { workspace: reportRoot, finalDigest: null, runtime: null }
    },
    inference: null,
    evidenceRoot: runDir
  }
  await writeFile(path.join(runDir, 'manifest.json'), JSON.stringify(runManifest, null, 2))
  const result = await verifyComparison({ policy: COMPARISON_POLICY_V2, reportRoot })
  assert.equal(result.status, 'FAILED')
  assert.ok(
    result.failures.includes('comparison runtime identity does not match the pinned v2 environment')
  )
  assert.ok(
    result.failures.includes('baseline runtime identity does not match the pinned v2 environment')
  )
  assert.ok(
    result.failures.includes('mentu runtime identity does not match the pinned v2 environment')
  )
})

test('the comparison entrypoint never contains a third arm, a retry loop, or a budget reset', async () => {
  const source = await readFile(
    new URL('./drogon-spark-mentu-comparison.mjs', import.meta.url),
    'utf8'
  )
  assert.doesNotMatch(source, /['"]third['"]/)
  assert.doesNotMatch(source, /retry/i)
  assert.doesNotMatch(source, /resetBudget|resetLedger|clearReceipts/)
  const armExecutionSource = await readFile(
    new URL('./drogon-spark-mentu-comparison/arm-execution.mjs', import.meta.url),
    'utf8'
  )
  assert.doesNotMatch(armExecutionSource, /maxRetries:\s*[1-9]/)
})
