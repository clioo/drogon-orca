import { copyFile, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import {
  createComparisonAttempt,
  readComparisonManifest,
  verifyComparisonManifest
} from './drogon-spark-mentu-comparison/evidence.mjs'
import {
  fixtureDigest,
  assertAcceptanceEvidence,
  prepareComparison,
  scoreArm,
  SHARED_COMPARISON_PROMPT,
  verifyPrepared
} from './drogon-spark-mentu-comparison/fairness.mjs'
import {
  COMPARISON_POLICY,
  assertComparisonPolicy
} from './drogon-spark-mentu-comparison/policy.mjs'
import { startComparisonProxy } from './drogon-spark-mentu-comparison/transport.mjs'
import { isSuccessfulProcess } from './drogon-mentu-session/bounded-process.mjs'
import {
  createPiProfileDirectory,
  stripProviderCredentials
} from './drogon-mentu-session/pi-isolation.mjs'
import { resolveRealPi } from './drogon-mentu-session/live.mjs'
import {
  assertPathInside,
  COMPARISON_REPORT_ROOT,
  REPO_ROOT
} from './drogon-mentu-session/paths.mjs'

import { runComparisonArm } from './drogon-spark-mentu-comparison/arm-execution.mjs'

async function copyPrepared(source, targetDirectory) {
  const target = path.join(targetDirectory, 'prepared-manifest.json')
  await copyFile(source, target)
  return target
}

function requireComparisonGate(environment) {
  if (environment.DROGON_SPARK_MENTU_COMPARISON_APPROVED !== 'yes') {
    throw new Error('Comparison requires DROGON_SPARK_MENTU_COMPARISON_APPROVED=yes.')
  }
  if (environment.DROGON_MENTU_SESSION_APPROVED !== 'yes') {
    throw new Error('Comparison requires the reviewed session approval gate.')
  }
  if (!environment.DROGON_SPARK_UPSTREAM_URL || !environment.DROGON_SPARK_API_KEY) {
    throw new Error('Comparison requires explicit local Spark endpoint credentials.')
  }
  if (
    environment.DROGON_SPARK_MODEL &&
    environment.DROGON_SPARK_MODEL !== COMPARISON_POLICY.model
  ) {
    throw new Error('Comparison model override is not exact.')
  }
}

async function latestPrepared(reportRoot) {
  const prepared = path.join(reportRoot, 'prepared')
  const entries = await readdir(prepared, { withFileTypes: true }).catch(() => [])
  const candidates = []
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue
    }
    const manifestPath = path.join(prepared, entry.name, 'manifest.json')
    if (await stat(manifestPath).catch(() => null)) {
      candidates.push(manifestPath)
    }
  }
  return candidates.sort().at(-1) ?? null
}

function safeProxySnapshot(proxy) {
  try {
    return proxy?.snapshot?.() ?? null
  } catch {
    return null
  }
}

async function recordArmFailure({ arm, kind, workspace, attemptRoot, error }) {
  const resultPath = path.join(attemptRoot, `${arm}-result.json`)
  const finalDigest = null
  await writeFile(
    resultPath,
    `${JSON.stringify({ arm, kind, stage: 'infrastructure-failure', exitCode: null, signal: null, timedOut: false, error: String(error), workspace, finalDigest }, null, 2)}\n`
  )
  return {
    result: { exitCode: null, signal: null, timedOut: false },
    resultPath,
    finalDigest,
    stage: 'infrastructure-failure',
    workspace,
    runId: null
  }
}

async function recordComparisonArmEvidence(attempt, arm, label) {
  const capture = async (directory) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        await capture(target)
      } else if (entry.isFile()) {
        await attempt.artifact(`${label}-${path.relative(attempt.attemptRoot, target)}`, target)
      } else {
        throw new Error('Comparison evidence must not contain symbolic links.')
      }
    }
  }
  if (arm.outputRoot) {
    await capture(arm.outputRoot)
  }
  const launcherPath = typeof arm.launcher === 'string' ? arm.launcher : arm.launcher?.launcher
  if (launcherPath) {
    await capture(path.dirname(launcherPath))
  }
  const candidates = [
    [`${label}-result`, arm.resultPath],
    [`${label}-e2e-result`, arm.e2eResultPath],
    [`${label}-launcher`, launcherPath],
    [`${label}-invocation-log`, arm.invocationLog],
    ...(arm.e2eEvidence?.screenshots ?? []).map((filePath, index) => [
      `${label}-screenshot-${index}`,
      filePath
    ])
  ]
  for (const [artifactLabel, filePath] of candidates) {
    if (typeof filePath !== 'string' || !(await stat(filePath).catch(() => null))) {
      continue
    }
    try {
      await attempt.artifact(artifactLabel, filePath)
    } catch (error) {
      await attempt.command({
        command: ['artifact-hash', artifactLabel],
        exitCode: 1,
        stdout: '',
        stderr: String(error)
      })
    }
  }
}

export async function runComparison({
  root = REPO_ROOT,
  reportRoot = COMPARISON_REPORT_ROOT,
  environment = process.env
} = {}) {
  assertComparisonPolicy()
  requireComparisonGate(environment)
  const preparedPath = await latestPrepared(reportRoot)
  if (!preparedPath) {
    throw new Error('Comparison has no prepared frozen manifest.')
  }
  const prepared = JSON.parse(await readFile(preparedPath, 'utf8'))
  const acceptance = await assertAcceptanceEvidence({ root })
  if (JSON.stringify(acceptance) !== JSON.stringify(prepared.acceptance)) {
    throw new Error('Session acceptance changed after pre-registration; prepare a new comparison.')
  }
  const preparedFailures = await verifyPrepared(preparedPath, { reportRoot })
  if (preparedFailures.length) {
    throw new Error(preparedFailures.join('; '))
  }
  const attempt = await createComparisonAttempt({
    phase: 'run',
    root,
    reportRoot,
    policy: COMPARISON_POLICY,
    preparedManifest: preparedPath
  })
  const isolatedEnvironment = stripProviderCredentials(environment)
  let proxy = null
  const profiles = []
  try {
    const runtime = await (
      await import('./drogon-mentu-session/runtime.mjs')
    ).resolveApprovedRuntime({ root })
    const pi = await resolveRealPi({ ...isolatedEnvironment, PATH: environment.PATH })
    attempt.manifest.exactVersions = {
      node: process.version,
      mentu: runtime.version,
      pi: pi.version,
      runtimeRevision: runtime.revision
    }
    await attempt.command({ command: ['runtime-identities'], exitCode: 0, stdout: '', stderr: '' })
    proxy = await startComparisonProxy({
      upstreamBaseUrl: environment.DROGON_SPARK_UPSTREAM_URL,
      upstreamApiKey: environment.DROGON_SPARK_API_KEY,
      model: COMPARISON_POLICY.model,
      policy: COMPARISON_POLICY,
      ledgerPath: path.join(attempt.attemptRoot, 'comparison-budget-ledger.json')
    })
    const promptPath = path.join(attempt.attemptRoot, 'comparison-prompts.json')
    await writeFile(
      promptPath,
      JSON.stringify(
        {
          shared: SHARED_COMPARISON_PROMPT,
          order: prepared.order
        },
        null,
        2
      ),
      { flag: 'wx' }
    )
    await attempt.artifact('comparison-prompts', promptPath)
    await attempt.artifact(
      'prepared-manifest',
      await copyPrepared(preparedPath, attempt.attemptRoot)
    )
    const arms = {}
    for (const arm of prepared.order) {
      const workspace = prepared.fixture[arm].root
      let result
      try {
        const armProxy = await proxy.openArm(arm)
        const profileDirectory = await createPiProfileDirectory()
        profiles.push(profileDirectory)
        const launcherDirectory = path.join(attempt.attemptRoot, `${arm}-launcher`)
        result = await runComparisonArm({
          arm,
          workspace,
          pi,
          profileDirectory,
          launcherDirectory,
          proxy: armProxy,
          environment: isolatedEnvironment,
          runtime,
          attemptRoot: attempt.attemptRoot
        })
      } catch (error) {
        result = await recordArmFailure({
          arm,
          kind: arm === 'baseline' ? 'direct-pi' : 'mentu-native-run',
          workspace,
          attemptRoot: attempt.attemptRoot,
          error
        })
      } finally {
        await proxy.closeArm()
      }
      arms[arm] = { ...result, workspace }
      await recordComparisonArmEvidence(attempt, result, arm)
      await attempt.command({
        command: [`${arm}-electron`],
        ...result.result
      })
      for (const suffix of ['attempts', 'exchanges']) {
        const journalPath = path.join(attempt.attemptRoot, `${arm}-${suffix}.jsonl`)
        if (await stat(journalPath).catch(() => null)) {
          await attempt.artifact(`${arm}-${suffix}`, journalPath)
        }
      }
    }
    await proxy.close()
    const inference = proxy.snapshot()
    const ledgerPath = path.join(attempt.attemptRoot, 'comparison-budget-ledger.json')
    await writeFile(ledgerPath, JSON.stringify(inference, null, 2), { flag: 'wx' })
    await attempt.artifact('comparison-budget-ledger', ledgerPath)
    const armSummaries = Object.fromEntries(
      Object.entries(arms).map(([arm, value]) => [
        arm,
        {
          workspace: value.workspace,
          launcher: value.launcher,
          runId: value.runId ?? null,
          exitCode: value.result?.exitCode ?? null,
          solverSucceeded: value.solverSucceeded ?? false,
          solverOutcome: value.solverOutcome ?? null,
          finalDigest: value.finalDigest
        }
      ])
    )
    const status = Object.values(arms).every(
      (value) => value.stage !== 'preflight' && isSuccessfulProcess(value.result)
    )
      ? 'PASSED'
      : 'PARTIAL'
    await attempt.command({
      command: ['comparison-arms'],
      exitCode: status === 'PASSED' ? 0 : 1,
      stdout: '',
      stderr:
        status === 'PASSED' ? '' : 'One or more solver arms produced partial or failed execution.'
    })
    await attempt.finalize(status, {
      arms: armSummaries,
      inference,
      actualRunIds: Object.values(arms)
        .map((value) => value.runId)
        .filter(Boolean)
    })
  } catch (error) {
    await proxy?.close()
    await attempt.command({
      command: ['comparison-run'],
      exitCode: 1,
      stdout: '',
      stderr: String(error)
    })
    await attempt.finalize('FAILED', { error: String(error), inference: safeProxySnapshot(proxy) })
  } finally {
    if (proxy) {
      await proxy.close()
    }
    for (const profile of profiles) {
      await rm(profile, { recursive: true, force: true }).catch(() => {})
    }
  }
  return {
    status: attempt.manifest.status,
    attemptRoot: attempt.attemptRoot,
    manifest: attempt.manifest
  }
}

export async function reportComparison({ reportRoot = COMPARISON_REPORT_ROOT } = {}) {
  const runPath = await latestAttemptManifest(reportRoot, 'run')
  if (!runPath) {
    throw new Error('No comparison run manifest exists.')
  }
  const runManifest = await readComparisonManifest(runPath, reportRoot)
  const reportAttempt = await createComparisonAttempt({
    phase: 'report',
    reportRoot,
    policy: COMPARISON_POLICY,
    preparedManifest: runManifest.preparedManifest
  })
  const prepared = JSON.parse(await readFile(runManifest.preparedManifest, 'utf8'))
  const baseline = await scoreArm(prepared.fixture.baseline.root)
  const mentu = await scoreArm(prepared.fixture.mentu.root)
  const reference = await scoreArm(prepared.fixture.reference.root)
  const baselineDigest = await fixtureDigest(prepared.fixture.baseline.root)
  const mentuDigest = await fixtureDigest(prepared.fixture.mentu.root)
  const armDigestsMatch =
    runManifest.arms?.baseline?.finalDigest === baselineDigest &&
    runManifest.arms?.mentu?.finalDigest === mentuDigest
  const complete =
    runManifest.status === 'PASSED' && Boolean(runManifest.arms?.mentu?.runId) && armDigestsMatch
  const report = {
    schemaVersion: 1,
    status: !reference.allPassed ? 'FAILED' : complete ? 'REPORTED' : 'PARTIAL',
    complete,
    interpretation:
      'Completion means both controlled attempts were collected, not that either solver passed the task.',
    createdAt: new Date().toISOString(),
    policy: COMPARISON_POLICY,
    expected: {
      referencePasses: true,
      initialBrokenFixtureFails: !prepared.control.broken.allPassed
    },
    reference,
    baseline,
    mentu,
    solverOutcomes: Object.fromEntries(
      Object.entries(runManifest.arms ?? {}).map(([arm, value]) => [
        arm,
        { succeeded: value.solverSucceeded, outcome: value.solverOutcome }
      ])
    ),
    inference: runManifest.inference,
    actualRunIds: runManifest.actualRunIds ?? []
  }
  const reportPath = path.join(reportAttempt.attemptRoot, 'comparison-report.json')
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)
  await reportAttempt.artifact('comparison-report', reportPath)
  await reportAttempt.finalize(report.status === 'REPORTED' ? 'PASSED' : 'FAILED', {
    reportPath: path.relative(reportAttempt.attemptRoot, reportPath),
    inference: runManifest.inference,
    arms: { baseline, mentu, reference }
  })
  return { status: report.status === 'REPORTED' ? 'PASSED' : 'FAILED', reportPath, report }
}

async function latestAttemptManifest(reportRoot, phase) {
  const root = path.join(reportRoot, phase)
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  const candidates = []
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue
    }
    const candidate = path.join(root, entry.name, 'manifest.json')
    if (await stat(candidate).catch(() => null)) {
      candidates.push(candidate)
    }
  }
  return candidates.sort().at(-1) ?? null
}

export async function verifyComparison({
  root = REPO_ROOT,
  reportRoot = COMPARISON_REPORT_ROOT
} = {}) {
  assertComparisonPolicy()
  const attempt = await createComparisonAttempt({
    phase: 'verify',
    root,
    reportRoot,
    policy: COMPARISON_POLICY
  })
  const failures = []
  const preparedPath = await latestPrepared(reportRoot)
  const runPath = await latestAttemptManifest(reportRoot, 'run')
  const reportPath = await latestAttemptManifest(reportRoot, 'report')
  let report = null
  try {
    if (!preparedPath) {
      failures.push('missing prepared comparison manifest')
    }
    if (!runPath) {
      failures.push('missing comparison run manifest')
    }
    if (!reportPath) {
      failures.push('missing comparison report manifest')
    }
    if (preparedPath) {
      failures.push(
        ...(await verifyPrepared(preparedPath, { allowSolverChanges: true, reportRoot }))
      )
    }
    if (runPath) {
      const run = await readComparisonManifest(runPath, reportRoot)
      failures.push(
        ...(await verifyComparisonManifest(run, {
          root,
          reportRoot,
          expectedPhase: 'run',
          expectedStatus: 'PASSED'
        }))
      )
      if (run.status !== 'PASSED') {
        failures.push('comparison run is partial or failed')
      }
      if (run.exactModel !== COMPARISON_POLICY.model) {
        failures.push('comparison model is not exact')
      }
      if (run.exactVersions?.pi !== '0.84.1' || run.exactVersions?.mentu !== '0.4.0') {
        failures.push('comparison runtime versions are not the tested pinned versions')
      }
      if (JSON.stringify(run.policy) !== JSON.stringify(COMPARISON_POLICY)) {
        failures.push('comparison budget or route policy was changed')
      }
      try {
        const { assertComparisonBudgetSnapshot } =
          await import('./drogon-spark-mentu-comparison/budget.mjs')
        assertComparisonBudgetSnapshot(run.inference, COMPARISON_POLICY)
      } catch (error) {
        failures.push(String(error))
      }
      for (const [arm, entry] of Object.entries(run.arms ?? {})) {
        if (!entry.workspace || !entry.finalDigest) {
          failures.push(`${arm} final fixture digest is stale or missing`)
          continue
        }
        const currentDigest = await fixtureDigest(entry.workspace).catch(() => null)
        if (!currentDigest || entry.finalDigest !== currentDigest) {
          failures.push(`${arm} final fixture digest is stale or missing`)
        }
      }
      if (!run.arms?.mentu?.runId) {
        failures.push('Mentu arm has no actual run id')
      }
    }
    if (reportPath) {
      const reportManifest = await readComparisonManifest(reportPath, reportRoot)
      failures.push(
        ...(await verifyComparisonManifest(reportManifest, {
          root,
          reportRoot,
          expectedPhase: 'report',
          expectedStatus: 'PASSED'
        }))
      )
      const reportFile = assertPathInside(
        reportManifest.evidenceRoot,
        path.join(
          reportManifest.evidenceRoot,
          reportManifest.reportPath ?? 'comparison-report.json'
        ),
        'comparison report file'
      )
      report = JSON.parse(await readFile(reportFile, 'utf8'))
      if (report.status !== 'REPORTED' || report.complete !== true) {
        failures.push('comparison report is incomplete')
      }
      if (!report.reference?.allPassed) {
        failures.push('reference solution did not pass all evaluator cases')
      }
      if (report.expected?.initialBrokenFixtureFails !== true) {
        failures.push('initial broken fixture control did not fail as expected')
      }
      if (report.inference?.unknownUsageAttempts > 0 && report.inference.usage?.known === true) {
        failures.push('report fabricated token totals')
      }
    }
  } catch (error) {
    failures.push(String(error))
  }
  const status = failures.length ? 'FAILED' : 'PASSED'
  await attempt.command({
    command: ['comparison-verify'],
    exitCode: status === 'PASSED' ? 0 : 1,
    stdout: '',
    stderr: failures.join('; ')
  })
  const proofPath = path.join(attempt.attemptRoot, 'verification.json')
  await writeFile(
    proofPath,
    `${JSON.stringify({ preparedPath, runPath, reportPath, failures }, null, 2)}\n`
  )
  await attempt.artifact('comparison-verification', proofPath)
  await attempt.caseResult('comparison-evidence', status === 'PASSED' ? 'passed' : 'failed', {
    failures
  })
  await attempt.finalize(status, { preparedPath, runPath, reportPath, report })
  return {
    status,
    failures,
    preparedPath,
    runPath,
    reportPath,
    report,
    attemptRoot: attempt.attemptRoot
  }
}

async function main() {
  const command = process.argv[2]
  const result =
    command === 'prepare'
      ? await prepareComparison()
      : command === 'run'
        ? await runComparison()
        : command === 'report'
          ? await reportComparison()
          : command === 'verify'
            ? await verifyComparison()
            : (() => {
                throw new Error(
                  'Usage: node config/scripts/drogon-spark-mentu-comparison.mjs <prepare|run|report|verify>'
                )
              })()
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  if (result.status && result.status !== 'PASSED' && result.status !== 'REPORTED') {
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
