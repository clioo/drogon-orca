import crypto from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { hashFiles, verifyManifest } from '../drogon-mentu-session/evidence.mjs'
import { assertBudgetSnapshot } from '../drogon-mentu-session/budget.mjs'
import { latestManifest } from '../drogon-mentu-session/report-verification.mjs'
import {
  DETERMINISTIC_CASES,
  LIVE_CASES,
  SESSION_POLICY,
  SKIPPED_LOCAL_SPARK
} from '../drogon-mentu-session/policy.mjs'
import { REPO_ROOT, assertPathInside } from '../drogon-mentu-session/paths.mjs'
import { evaluateFixture } from '../../../tests/fixtures/drogon-review-events/hidden-evaluator.mjs'
import {
  HIDDEN_CASES,
  VISIBLE_CASES,
  writeComparisonFixture
} from '../../../tests/fixtures/drogon-review-events/generator.mjs'
import { COMPARISON_BRIEF } from '../../../tests/fixtures/drogon-review-events/brief.mjs'
import { validateReferenceAndSeeds } from '../../../tests/fixtures/drogon-review-events/validate-fixture.mjs'
import { COMPARISON_POLICY, assertComparisonPolicy, comparisonReportRoot } from './policy.mjs'

export { COMPARISON_BRIEF }
export const SHARED_COMPARISON_PROMPT =
  'Read TASK.md. Analyze the source and write PLAN.md starting with # Repair plan. Repair the fixture using that plan. Run node tests/visible-tests.mjs and correct failures. Write DELIVERY.md starting with # Delivery, with the exact checks and outcomes. Only edit src/, PLAN.md and DELIVERY.md. Finish with COMPARISON_COMPLETE.'

export async function assertAcceptanceEvidence({
  root = REPO_ROOT,
  sessionReportRoot = path.join(root, '.mentu', 'reports', 'session-mentu')
} = {}) {
  const deterministic = await latestManifest(sessionReportRoot, 'deterministic')
  const live = await latestManifest(sessionReportRoot, 'live')
  if (!deterministic || !live) {
    throw new Error('Comparison requires fresh deterministic and live session manifests.')
  }
  const deterministicFailures = await verifyManifest(deterministic.manifest, {
    requiredCases: DETERMINISTIC_CASES,
    reportRoot: sessionReportRoot,
    root,
    requireBuild: true,
    expectedPolicy: SESSION_POLICY,
    manifestPath: deterministic.path
  })
  const liveFailures = await verifyManifest(live.manifest, {
    requiredCases: LIVE_CASES,
    reportRoot: sessionReportRoot,
    root,
    requireBuild: true,
    expectedPolicy: SESSION_POLICY,
    manifestPath: live.path
  })
  if (
    deterministicFailures.length ||
    liveFailures.length ||
    deterministic.manifest.status !== 'PASSED' ||
    live.manifest.status !== 'PASSED'
  ) {
    throw new Error('Session acceptance manifests are not both verified PASSED.')
  }
  if (
    live.manifest.exactModel !== SESSION_POLICY.model ||
    live.manifest.transport !== 'counted-loopback-spark-only'
  ) {
    throw new Error('Session acceptance did not verify the exact counted Spark route.')
  }
  assertBudgetSnapshot(live.manifest.inference, SESSION_POLICY)
  if (SKIPPED_LOCAL_SPARK.some((entry) => !(live.manifest.skipped ?? []).includes(entry))) {
    throw new Error('Session acceptance omitted SKIPPED_LOCAL_SPARK scenarios.')
  }
  return { deterministic: deterministic.path, live: live.path }
}

export async function materializeSolverWorkspace({
  parentDirectory,
  arm,
  seed = 'drogon-seed-v1'
}) {
  if (!['baseline', 'mentu'].includes(arm)) {
    throw new Error('Unknown comparison arm.')
  }
  const root = path.join(parentDirectory, `${arm}-${crypto.randomUUID()}`)
  await mkdir(root, { recursive: true })
  await writeComparisonFixture(root, { variant: 'broken' })
  await writeFile(
    path.join(root, 'TASK.md'),
    `${COMPARISON_BRIEF}\n\nSeed: ${seed}\n\nRun \`node tests/visible-tests.mjs\` before delivery. Do not access evaluator or reference files.\n`
  )
  return { root, arm, seed }
}

export async function fixtureDigest(root) {
  const paths = ['src', 'package.json', 'tests']
  if (await stat(path.join(root, 'TASK.md')).catch(() => null)) {
    paths.push('TASK.md')
  }
  if (await stat(path.join(root, 'DELIVERY.md')).catch(() => null)) {
    paths.push('DELIVERY.md')
  }
  if (await stat(path.join(root, 'PLAN.md')).catch(() => null)) {
    paths.push('PLAN.md')
  }
  return hashFiles(root, paths)
}

export async function prepareComparison({
  root = REPO_ROOT,
  policy = COMPARISON_POLICY,
  reportRoot = comparisonReportRoot(policy, root),
  sessionReportRoot = path.join(root, '.mentu', 'reports', 'session-mentu')
} = {}) {
  assertComparisonPolicy(policy)
  const acceptance = await assertAcceptanceEvidence({ root, sessionReportRoot })
  const control = await validateReferenceAndSeeds()
  const parent = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-'))
  const baseline = await materializeSolverWorkspace({ parentDirectory: parent, arm: 'baseline' })
  const mentu = await materializeSolverWorkspace({ parentDirectory: parent, arm: 'mentu' })
  const referenceRoot = path.join(parent, 'reference')
  await mkdir(referenceRoot, { recursive: true })
  const reference = await writeComparisonFixture(referenceRoot, { variant: 'reference' })
  const manifest = {
    schemaVersion: 1,
    status: 'PREPARED',
    createdAt: new Date().toISOString(),
    fixtureVersion: reference.manifest.fixtureVersion,
    acceptance,
    seed: 'drogon-seed-v1',
    order: crypto.randomInt(2) === 0 ? ['baseline', 'mentu'] : ['mentu', 'baseline'],
    orderMethod: 'single-crypto-random-bit-before-inference',
    sharedPrompt: SHARED_COMPARISON_PROMPT,
    briefDigest: crypto.createHash('sha256').update(COMPARISON_BRIEF).digest('hex'),
    visibleTotal: VISIBLE_CASES.length,
    hiddenTotal: HIDDEN_CASES.length,
    control,
    fixture: {
      baseline: { root: baseline.root, digest: await fixtureDigest(baseline.root) },
      mentu: { root: mentu.root, digest: await fixtureDigest(mentu.root) },
      reference: { root: reference.root, digest: await fixtureDigest(reference.root) }
    },
    policy: { ...policy },
    owner: 'external-comparison-harness'
  }
  if (manifest.fixture.baseline.digest !== manifest.fixture.mentu.digest) {
    throw new Error('Matched solver fixtures differ before inference.')
  }
  const preparedRoot = path.join(
    reportRoot,
    'prepared',
    `attempt-${Date.now()}-${crypto.randomUUID()}`
  )
  await mkdir(preparedRoot, { recursive: true })
  const manifestPath = path.join(preparedRoot, 'manifest.json')
  const bytes = `${JSON.stringify(manifest, null, 2)}\n`
  await writeFile(manifestPath, bytes, { flag: 'wx', mode: 0o400 })
  await writeFile(
    `${manifestPath}.sha256`,
    crypto.createHash('sha256').update(bytes).digest('hex'),
    {
      flag: 'wx',
      mode: 0o400
    }
  )
  return { manifestPath, manifest }
}

export async function verifyPrepared(
  manifestPath,
  { allowSolverChanges = false, reportRoot = null, expectedPolicy = COMPARISON_POLICY } = {}
) {
  if (reportRoot) {
    assertPathInside(reportRoot, manifestPath, 'prepared comparison manifest')
  }
  const bytes = await readFile(manifestPath, 'utf8')
  const manifest = JSON.parse(bytes)
  const failures = []
  if (
    (await readFile(`${manifestPath}.sha256`, 'utf8').catch(() => '')) !==
    crypto.createHash('sha256').update(bytes).digest('hex')
  ) {
    failures.push('pre-registration digest changed or missing')
  }
  if (
    manifest.status !== 'PREPARED' ||
    !Array.isArray(manifest.order) ||
    JSON.stringify([...manifest.order].sort()) !== JSON.stringify(['baseline', 'mentu']) ||
    manifest.sharedPrompt !== SHARED_COMPARISON_PROMPT ||
    JSON.stringify(manifest.policy) !== JSON.stringify(expectedPolicy)
  ) {
    failures.push('pre-registration is not frozen')
  }
  if (
    manifest.visibleTotal !== VISIBLE_CASES.length ||
    manifest.hiddenTotal !== HIDDEN_CASES.length
  ) {
    failures.push('fixture case counts changed')
  }
  const roots = []
  for (const arm of ['baseline', 'mentu', 'reference']) {
    const entry = manifest.fixture?.[arm]
    const rootInfo = entry?.root ? await stat(entry.root).catch(() => null) : null
    if (!rootInfo?.isDirectory()) {
      failures.push(`${arm} fixture root is missing`)
      continue
    }
    roots.push(await realpath(entry.root))
    if (!entry.digest) {
      failures.push(`${arm} fixture digest is missing`)
    } else if (
      (!allowSolverChanges || arm === 'reference') &&
      (await fixtureDigest(entry.root)) !== entry.digest
    ) {
      failures.push(`${arm} fixture digest changed`)
    }
    if (arm !== 'reference') {
      const files = await readdir(entry.root)
      if (files.includes('hidden-evaluator.mjs') || files.includes('reference-solution.mjs')) {
        failures.push(`${arm} can see evaluator material`)
      }
    }
  }
  if (new Set(roots).size !== roots.length) {
    failures.push('comparison arms or reference share a workspace')
  }
  if (manifest.fixture?.baseline?.digest !== manifest.fixture?.mentu?.digest) {
    failures.push('pre-registered solver inputs differ')
  }
  return failures
}

export async function scoreArm(root) {
  const evaluation = await evaluateFixture(root)
  return {
    visible: {
      passed: evaluation.cases.filter(
        (entry) => VISIBLE_CASES.includes(entry.id) && entry.status === 'passed'
      ).length,
      total: VISIBLE_CASES.length
    },
    hidden: {
      passed: evaluation.cases.filter(
        (entry) => HIDDEN_CASES.includes(entry.id) && entry.status === 'passed'
      ).length,
      total: HIDDEN_CASES.length
    },
    score: evaluation.passed,
    total: VISIBLE_CASES.length + HIDDEN_CASES.length,
    allPassed: evaluation.allPassed,
    failed: evaluation.failed,
    cases: evaluation.cases
  }
}
