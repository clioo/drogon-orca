import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { createComparisonAttempt, readComparisonManifest, verifyComparisonManifest } from './drogon-spark-mentu-comparison/evidence.mjs'
import { fixtureDigest, prepareComparison, scoreArm, SHARED_COMPARISON_PROMPT, verifyPrepared } from './drogon-spark-mentu-comparison/fairness.mjs'
import { COMPARISON_POLICY, assertComparisonPolicy } from './drogon-spark-mentu-comparison/policy.mjs'
import { startComparisonProxy } from './drogon-spark-mentu-comparison/transport.mjs'
import { runBounded, isSuccessfulProcess } from './drogon-mentu-session/bounded-process.mjs'
import { assertPiUsesApprovedAdapter, buildPiChildEnvironment, createPiProfileDirectory, stripProviderCredentials, writePiLauncher, writePiProfile } from './drogon-mentu-session/pi-isolation.mjs'
import { resolveRealPi } from './drogon-mentu-session/live.mjs'
import { assertPathInside, COMPARISON_REPORT_ROOT, REPO_ROOT } from './drogon-mentu-session/paths.mjs'

function requireComparisonGate(environment) {
  if (environment.DROGON_SPARK_MENTU_COMPARISON_APPROVED !== 'yes') throw new Error('Comparison requires DROGON_SPARK_MENTU_COMPARISON_APPROVED=yes.')
  if (environment.DROGON_MENTU_SESSION_APPROVED !== 'yes') throw new Error('Comparison requires the reviewed session approval gate.')
  if (!environment.DROGON_SPARK_UPSTREAM_URL || !environment.DROGON_SPARK_API_KEY) throw new Error('Comparison requires explicit local Spark endpoint credentials.')
  if (environment.DROGON_SPARK_MODEL && environment.DROGON_SPARK_MODEL !== COMPARISON_POLICY.model) throw new Error('Comparison model override is not exact.')
}

async function latestPrepared(reportRoot) {
  const prepared = path.join(reportRoot, 'prepared')
  const entries = await readdir(prepared, { withFileTypes: true }).catch(() => [])
  const candidates = []
  for (const entry of await entries) {
    if (!entry.isDirectory()) continue
    const manifestPath = path.join(prepared, entry.name, 'manifest.json')
    if (await stat(manifestPath).catch(() => null)) candidates.push(manifestPath)
  }
  return candidates.sort().at(-1) ?? null
}

function providerRecipe(proxyBaseUrl, workspaceRoot) {
  const route = {
    api: 'pi',
    base_url: `${proxyBaseUrl}/v1`,
    api_key_env: 'DROGON_SPARK_TRANSPORT_KEY',
    model: COMPARISON_POLICY.model
  }
  assertPiUsesApprovedAdapter(route)
  return {
    name: 'Drogon Spark Mentu Comparison',
    type: 'sequence',
    cloud: { enabled: false },
    providers: { spark: route },
    steps: [
      { label: 'analyze', backend: 'spark', ...(workspaceRoot ? { dir: workspaceRoot } : {}), prompt: 'Read TASK.md and inspect the source modules. Return a short repair plan.', allowed_tools: ['read', 'write', 'edit', 'bash'], max_output_tokens: COMPARISON_POLICY.maxOutputTokens, timeout: 900 },
      { label: 'repair', backend: 'spark', ...(workspaceRoot ? { dir: workspaceRoot } : {}), depends_on: ['analyze'], prompt: 'Repair the source modules for the task in TASK.md. Work only in this fixture.', allowed_tools: ['read', 'write', 'edit', 'bash'], max_output_tokens: COMPARISON_POLICY.maxOutputTokens, timeout: 1800 },
      { label: 'verify', backend: 'spark', ...(workspaceRoot ? { dir: workspaceRoot } : {}), depends_on: ['repair'], prompt: 'Run the visible checks and correct remaining failures.', allowed_tools: ['read', 'write', 'edit', 'bash'], max_output_tokens: COMPARISON_POLICY.maxOutputTokens, timeout: 1800 },
      { label: 'deliver', backend: 'spark', ...(workspaceRoot ? { dir: workspaceRoot } : {}), depends_on: ['verify'], prompt: 'Write DELIVERY.md with the exact checks you ran and their outcomes.', allowed_tools: ['read', 'write', 'edit', 'bash'], max_output_tokens: COMPARISON_POLICY.maxOutputTokens, timeout: 900 }
    ]
  }
}

function processSummary(result) {
  return { exitCode: result.exitCode, signal: result.signal, timedOut: result.timedOut, durationMs: result.durationMs }
}

function safeProxySnapshot(proxy) {
  try {
    return proxy?.snapshot?.() ?? null
  } catch {
    return null
  }
}

async function runComparisonE2E({ arm, workspace, profileDirectory, launcherDirectory, proxy, environment, attemptRoot, recipeSource = null, baselinePrompt = SHARED_COMPARISON_PROMPT }) {
  const e2eResultPath = path.join(attemptRoot, `${arm}-e2e-result.json`)
  const childEnvironment = buildPiChildEnvironment({
    baseEnvironment: environment,
    profileDirectory,
    solverRoot: workspace,
    launcherDirectory,
    transportSecret: proxy.secret,
    proxyBaseUrl: proxy.baseUrl
  })
  const e2e = await runBounded('pnpm', [
    'exec', 'playwright', 'test', 'tests/e2e/drogon-spark-mentu-comparison.spec.ts',
    '--config', 'tests/playwright.config.ts', '--project=electron-headless', '--workers=1'
  ], {
    cwd: REPO_ROOT,
    timeoutMs: COMPARISON_POLICY.maxDurationMs,
    env: {
      ...childEnvironment,
      DROGON_SPARK_MENTU_COMPARISON_E2E: '1',
      DROGON_COMPARISON_ARM: arm,
      DROGON_COMPARISON_BASELINE_WORKSPACE: arm === 'baseline' ? workspace : undefined,
      DROGON_COMPARISON_MENTU_WORKSPACE: arm === 'mentu' ? workspace : undefined,
      DROGON_COMPARISON_RECIPE_SOURCE: recipeSource ?? undefined,
      DROGON_COMPARISON_BASELINE_PROMPT: baselinePrompt,
      DROGON_COMPARISON_E2E_RESULT: e2eResultPath,
      DROGON_SESSION_MENTU_E2E_RESULT: e2eResultPath,
      DROGON_SESSION_MENTU_E2E_SCREENSHOT_DIR: path.join(attemptRoot, 'screenshots'),
      DROGON_MENTU_TRANSPORT_URL: proxy.baseUrl,
      DROGON_MENTU_TRANSPORT_KEY: proxy.secret,
      DROGON_MENTU_MODEL: COMPARISON_POLICY.model,
      DROGON_SPARK_TRANSPORT_KEY: proxy.secret,
      PI_CODING_AGENT_DIR: profileDirectory,
      PI_CODING_AGENT_SESSION_DIR: path.join(profileDirectory, 'sessions')
    },
    label: `${arm}-electron-cdp`
  })
  const e2eEvidence = await readFile(e2eResultPath, 'utf8').then((value) => JSON.parse(value)).catch(() => ({}))
  return { result: e2e, e2eResultPath, e2eEvidence, childEnvironment }
}

async function runPiArm({ arm, workspace, pi, profileDirectory, launcherDirectory, proxy, environment, attemptRoot }) {
  await mkdir(path.join(workspace, 'tmp'), { recursive: true })
  const invocationLog = path.join(attemptRoot, `${arm}-pi-invocations.ndjson`)
  await writePiProfile({ profileDirectory, proxyBaseUrl: proxy.baseUrl, model: COMPARISON_POLICY.model })
  const launcher = await writePiLauncher({
    launcherDirectory,
    piExecutable: pi.executable,
    piRoot: pi.packageRoot,
    solverRoot: workspace,
    profileDirectory,
    proxyPort: Number(new URL(proxy.baseUrl).port),
    invocationLog
  })
  const e2e = await runComparisonE2E({ arm, workspace, profileDirectory, launcherDirectory, proxy, environment, attemptRoot, baselinePrompt: SHARED_COMPARISON_PROMPT })
  const resultPath = path.join(attemptRoot, `${arm}-result.json`)
  const finalDigest = await fixtureDigest(workspace)
  await writeFile(resultPath, `${JSON.stringify({ arm, kind: 'direct-pi', exitCode: e2e.result.exitCode, signal: e2e.result.signal, timedOut: e2e.result.timedOut, launcher: launcher.launcher, invocationLog, e2eResultPath: e2e.e2eResultPath, e2e: e2e.e2eEvidence, finalDigest }, null, 2)}\n`)
  return { result: e2e.result, launcher, childEnvironment: e2e.childEnvironment, resultPath, e2eResultPath: e2e.e2eResultPath, e2eEvidence: e2e.e2eEvidence, finalDigest, stage: 'run' }
}

async function runMentuArm({ workspace, runtime, proxy, environment, attemptRoot }) {
  await mkdir(path.join(workspace, 'tmp'), { recursive: true })
  const recipeDirectory = path.join(workspace, '.mentu', 'recipes')
  await mkdir(recipeDirectory, { recursive: true })
  const recipePath = path.join(recipeDirectory, 'comparison.json')
  await writeFile(recipePath, `${JSON.stringify(providerRecipe(proxy.baseUrl, workspace), null, 2)}\n`)
  const childEnvironment = {
    ...environment,
    PATH: environment.PATH,
    PI_CODING_AGENT_DIR: environment.PI_CODING_AGENT_DIR,
    PI_CODING_AGENT_SESSION_DIR: environment.PI_CODING_AGENT_SESSION_DIR,
    DROGON_SPARK_TRANSPORT_KEY: proxy.secret,
    OPENSSL_CONF: '/dev/null',
    PI_TELEMETRY: '0'
  }
  const check = await runBounded(runtime.executable, ['check', 'comparison'], { cwd: workspace, env: childEnvironment, timeoutMs: 30_000, label: 'mentu-comparison-check' })
  const doctor = await runBounded(runtime.executable, ['doctor', 'comparison', '--strict'], { cwd: workspace, env: childEnvironment, timeoutMs: 30_000, label: 'mentu-comparison-doctor' })
  const plan = await runBounded(runtime.executable, ['plan', 'comparison', '--workspace', workspace, '--max-parallel', '1'], { cwd: workspace, env: childEnvironment, timeoutMs: 30_000, label: 'mentu-comparison-plan' })
  const failedPreflight = [check, doctor, plan].find((result) => !isSuccessfulProcess(result))
  let run = failedPreflight ?? plan
  let stage = 'preflight'
  if (!failedPreflight) {
    stage = 'run'
    const e2e = await runComparisonE2E({ arm: 'mentu', workspace, profileDirectory: environment.PI_CODING_AGENT_DIR, launcherDirectory: environment.PATH.split(path.delimiter)[0], proxy, environment, attemptRoot, recipeSource: recipePath })
    run = e2e.result
    run.e2eResultPath = e2e.e2eResultPath
    run.e2eEvidence = e2e.e2eEvidence
  }
  const runId = run.e2eEvidence?.actualRunIds?.[0] ?? run.stdout.match(/run_[A-Za-z0-9_-]+/)?.[0] ?? null
  const resultPath = path.join(attemptRoot, 'mentu-result.json')
  const finalDigest = await fixtureDigest(workspace)
  await writeFile(resultPath, `${JSON.stringify({ arm: 'mentu', kind: 'mentu-native-run', stage, preflight: { check: processSummary(check), doctor: processSummary(doctor), plan: processSummary(plan) }, exitCode: run.exitCode, signal: run.signal, runId, workspace, e2eResultPath: run.e2eResultPath ?? null, e2e: run.e2eEvidence ?? null, finalDigest }, null, 2)}\n`)
  return { result: run, runId, childEnvironment, resultPath, e2eResultPath: run.e2eResultPath ?? null, e2eEvidence: run.e2eEvidence ?? {}, finalDigest, stage }
}

async function recordArmFailure({ arm, kind, workspace, attemptRoot, error }) {
  const resultPath = path.join(attemptRoot, `${arm}-result.json`)
  const finalDigest = await fixtureDigest(workspace).catch(() => null)
  await writeFile(resultPath, `${JSON.stringify({ arm, kind, stage: 'infrastructure-failure', exitCode: null, signal: null, timedOut: false, error: String(error), workspace, finalDigest }, null, 2)}\n`)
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
  const launcherPath = typeof arm.launcher === 'string' ? arm.launcher : arm.launcher?.launcher
  const candidates = [
    [`${label}-result`, arm.resultPath],
    [`${label}-e2e-result`, arm.e2eResultPath],
    [`${label}-launcher`, launcherPath],
    [`${label}-invocation-log`, arm.launcher ? path.join(attempt.attemptRoot, `${label}-pi-invocations.ndjson`) : null],
    ...((arm.e2eEvidence?.screenshots ?? []).map((filePath, index) => [`${label}-screenshot-${index}`, filePath]))
  ]
  for (const [artifactLabel, filePath] of candidates) {
    if (typeof filePath !== 'string' || !(await stat(filePath).catch(() => null))) continue
    try {
      await attempt.artifact(artifactLabel, filePath)
    } catch (error) {
      await attempt.command({ command: ['artifact-hash', artifactLabel], exitCode: 1, stdout: '', stderr: String(error) })
    }
  }
}

export async function runComparison({ root = REPO_ROOT, reportRoot = COMPARISON_REPORT_ROOT, environment = process.env } = {}) {
  assertComparisonPolicy()
  requireComparisonGate(environment)
  const preparedPath = await latestPrepared(reportRoot)
  if (!preparedPath) throw new Error('Comparison has no prepared frozen manifest.')
  const prepared = JSON.parse(await readFile(preparedPath, 'utf8'))
  const preparedFailures = await verifyPrepared(preparedPath, { reportRoot })
  if (preparedFailures.length) throw new Error(preparedFailures.join('; '))
  const attempt = await createComparisonAttempt({ phase: 'run', root, reportRoot, policy: COMPARISON_POLICY, preparedManifest: preparedPath })
  const isolatedEnvironment = stripProviderCredentials(environment)
  let proxy = null
  const profiles = []
  try {
    const runtime = await (await import('./drogon-mentu-session/runtime.mjs')).resolveApprovedRuntime({ root })
    const pi = await resolveRealPi({ ...isolatedEnvironment, PATH: environment.PATH })
    attempt.manifest.exactVersions = { node: process.version, mentu: runtime.version, pi: pi.version, runtimeRevision: runtime.revision }
    await attempt.command({ command: ['runtime-identities'], exitCode: 0, stdout: '', stderr: '' })
    proxy = await startComparisonProxy({ upstreamBaseUrl: environment.DROGON_SPARK_UPSTREAM_URL, upstreamApiKey: environment.DROGON_SPARK_API_KEY, model: COMPARISON_POLICY.model, policy: COMPARISON_POLICY, ledgerPath: path.join(attempt.attemptRoot, 'comparison-budget-ledger.json') })
    const promptPath = path.join(attempt.attemptRoot, 'comparison-prompts.json')
    await writeFile(promptPath, `${JSON.stringify({ baseline: SHARED_COMPARISON_PROMPT, mentu: providerRecipe(proxy.baseUrl, prepared.fixture.mentu.root) }, null, 2)}\n`)
    await attempt.artifact('comparison-prompts', promptPath)
    const arms = {}
    const baselineWorkspace = prepared.fixture.baseline.root
    const baselineProfile = await createPiProfileDirectory()
    profiles.push(baselineProfile)
    const baseline = await runPiArm({ arm: 'baseline', workspace: baselineWorkspace, pi, profileDirectory: baselineProfile, launcherDirectory: path.join(attempt.attemptRoot, 'baseline-launcher'), proxy, environment: isolatedEnvironment, attemptRoot: attempt.attemptRoot }).catch((error) => recordArmFailure({ arm: 'baseline', kind: 'direct-pi', workspace: baselineWorkspace, attemptRoot: attempt.attemptRoot, error }))
    await recordComparisonArmEvidence(attempt, baseline, 'baseline')
    await attempt.command({ command: ['baseline-pi'], ...processSummary(baseline.result), stdout: '', stderr: '' })
    arms.baseline = { ...baseline, workspace: baselineWorkspace, launcher: baseline.launcher?.launcher ?? null }

    const workspace = prepared.fixture.mentu.root
    const mentuProfile = await createPiProfileDirectory()
    profiles.push(mentuProfile)
    await writePiProfile({ profileDirectory: mentuProfile, proxyBaseUrl: proxy.baseUrl, model: COMPARISON_POLICY.model })
    const mentuLauncher = await writePiLauncher({
      launcherDirectory: path.join(attempt.attemptRoot, 'mentu-launcher'),
      piExecutable: pi.executable,
      piRoot: pi.packageRoot,
      solverRoot: workspace,
      profileDirectory: mentuProfile,
      proxyPort: Number(new URL(proxy.baseUrl).port),
      invocationLog: path.join(attempt.attemptRoot, 'mentu-pi-invocations.ndjson')
    })
    const mentuEnvironment = buildPiChildEnvironment({ baseEnvironment: isolatedEnvironment, profileDirectory: mentuProfile, solverRoot: workspace, launcherDirectory: path.dirname(mentuLauncher.launcher), transportSecret: proxy.secret, proxyBaseUrl: proxy.baseUrl })
    const mentu = await runMentuArm({ workspace, runtime, proxy, environment: mentuEnvironment, attemptRoot: attempt.attemptRoot }).catch((error) => recordArmFailure({ arm: 'mentu', kind: 'mentu-native-run', workspace, attemptRoot: attempt.attemptRoot, error }))
    arms.mentu = { ...mentu, workspace, launcher: mentuLauncher.launcher }
    await recordComparisonArmEvidence(attempt, arms.mentu, 'mentu')
    await attempt.command({ command: ['mentu-run'], ...processSummary(mentu.result), stdout: '', stderr: '' })
    const inference = proxy.snapshot()
    await attempt.artifact('comparison-budget-ledger', path.join(attempt.attemptRoot, 'comparison-budget-ledger.json'))
    const armSummaries = Object.fromEntries(Object.entries(arms).map(([arm, value]) => [arm, { workspace: value.workspace, launcher: value.launcher, runId: value.runId ?? null, exitCode: value.result?.exitCode ?? null, finalDigest: value.finalDigest }]))
    const status = Object.values(arms).every((value) => value.stage !== 'preflight' && isSuccessfulProcess(value.result)) ? 'PASSED' : 'PARTIAL'
    await attempt.command({ command: ['comparison-arms'], exitCode: status === 'PASSED' ? 0 : 1, stdout: '', stderr: status === 'PASSED' ? '' : 'One or more solver arms produced partial or failed execution.' })
    await attempt.finalize(status, { arms: armSummaries, inference, actualRunIds: Object.values(arms).map((value) => value.runId).filter(Boolean) })
  } catch (error) {
    await attempt.command({ command: ['comparison-run'], exitCode: 1, stdout: '', stderr: String(error) })
    await attempt.finalize('FAILED', { error: String(error), inference: safeProxySnapshot(proxy) })
  } finally {
    if (proxy) await proxy.close()
    for (const profile of profiles) await rm(profile, { recursive: true, force: true }).catch(() => {})
  }
  return { status: attempt.manifest.status, attemptRoot: attempt.attemptRoot, manifest: attempt.manifest }
}

export async function reportComparison({ reportRoot = COMPARISON_REPORT_ROOT } = {}) {
  const runPath = await latestAttemptManifest(reportRoot, 'run')
  if (!runPath) throw new Error('No comparison run manifest exists.')
  const runManifest = await readComparisonManifest(runPath, reportRoot)
  const reportAttempt = await createComparisonAttempt({ phase: 'report', reportRoot, policy: COMPARISON_POLICY, preparedManifest: runManifest.preparedManifest })
  const prepared = JSON.parse(await readFile(runManifest.preparedManifest, 'utf8'))
  const baseline = await scoreArm(prepared.fixture.baseline.root)
  const mentu = await scoreArm(prepared.fixture.mentu.root)
  const reference = await scoreArm(prepared.fixture.reference.root)
  const baselineDigest = await fixtureDigest(prepared.fixture.baseline.root)
  const mentuDigest = await fixtureDigest(prepared.fixture.mentu.root)
  const armDigestsMatch = runManifest.arms?.baseline?.finalDigest === baselineDigest && runManifest.arms?.mentu?.finalDigest === mentuDigest
  const complete = runManifest.status === 'PASSED' && Boolean(runManifest.arms?.mentu?.runId) && armDigestsMatch
  const report = { schemaVersion: 1, status: !reference.allPassed ? 'FAILED' : complete ? 'REPORTED' : 'PARTIAL', complete, createdAt: new Date().toISOString(), policy: COMPARISON_POLICY, expected: { referencePasses: true, initialBrokenFixtureFails: !prepared.control.broken.allPassed }, reference, baseline, mentu, inference: runManifest.inference, actualRunIds: runManifest.actualRunIds ?? [] }
  const reportPath = path.join(reportAttempt.attemptRoot, 'comparison-report.json')
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)
  await reportAttempt.artifact('comparison-report', reportPath)
  await reportAttempt.finalize(report.status === 'REPORTED' ? 'PASSED' : 'FAILED', { reportPath: path.relative(reportAttempt.attemptRoot, reportPath), inference: runManifest.inference, arms: { baseline, mentu, reference } })
  return { status: report.status === 'REPORTED' ? 'PASSED' : 'FAILED', reportPath, report }
}

async function latestAttemptManifest(reportRoot, phase) {
  const root = path.join(reportRoot, phase)
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  const candidates = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const candidate = path.join(root, entry.name, 'manifest.json')
    if (await stat(candidate).catch(() => null)) candidates.push(candidate)
  }
  return candidates.sort().at(-1) ?? null
}

export async function verifyComparison({ root = REPO_ROOT, reportRoot = COMPARISON_REPORT_ROOT } = {}) {
  assertComparisonPolicy()
  const attempt = await createComparisonAttempt({ phase: 'verify', root, reportRoot, policy: COMPARISON_POLICY })
  const failures = []
  const preparedPath = await latestPrepared(reportRoot)
  const runPath = await latestAttemptManifest(reportRoot, 'run')
  const reportPath = await latestAttemptManifest(reportRoot, 'report')
  let report = null
  try {
    if (!preparedPath) failures.push('missing prepared comparison manifest')
    if (!runPath) failures.push('missing comparison run manifest')
    if (!reportPath) failures.push('missing comparison report manifest')
    if (preparedPath) failures.push(...(await verifyPrepared(preparedPath, { allowSolverChanges: true, reportRoot })))
    if (runPath) {
      const run = await readComparisonManifest(runPath, reportRoot)
      failures.push(...(await verifyComparisonManifest(run, { root, reportRoot, expectedPhase: 'run', expectedStatus: 'PASSED' })))
      if (run.status !== 'PASSED') failures.push('comparison run is partial or failed')
      if (run.exactModel !== COMPARISON_POLICY.model) failures.push('comparison model is not exact')
      if (run.exactVersions?.pi !== '0.84.1' || run.exactVersions?.mentu !== '0.4.0') failures.push('comparison runtime versions are not the tested pinned versions')
      if (JSON.stringify(run.policy) !== JSON.stringify(COMPARISON_POLICY)) failures.push('comparison budget or route policy was changed')
      try {
        const { assertComparisonBudgetSnapshot } = await import('./drogon-spark-mentu-comparison/budget.mjs')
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
        if (!currentDigest || entry.finalDigest !== currentDigest) failures.push(`${arm} final fixture digest is stale or missing`)
      }
      if (!run.arms?.mentu?.runId) failures.push('Mentu arm has no actual run id')
    }
    if (reportPath) {
      const reportManifest = await readComparisonManifest(reportPath, reportRoot)
      failures.push(...(await verifyComparisonManifest(reportManifest, { root, reportRoot, expectedPhase: 'report', expectedStatus: 'PASSED' })))
      const reportFile = assertPathInside(reportManifest.evidenceRoot, path.join(reportManifest.evidenceRoot, reportManifest.reportPath ?? 'comparison-report.json'), 'comparison report file')
      report = JSON.parse(await readFile(reportFile, 'utf8'))
      if (report.status !== 'REPORTED' || report.complete !== true) failures.push('comparison report is incomplete')
      if (!report.reference?.allPassed) failures.push('reference solution did not pass all evaluator cases')
      if (report.expected?.initialBrokenFixtureFails !== true) failures.push('initial broken fixture control did not fail as expected')
      if (report.inference?.unknownUsageAttempts > 0 && report.inference.usage !== null) failures.push('report fabricated token totals')
    }
  } catch (error) {
    failures.push(String(error))
  }
  const status = failures.length ? 'FAILED' : 'PASSED'
  await attempt.command({ command: ['comparison-verify'], exitCode: status === 'PASSED' ? 0 : 1, stdout: '', stderr: failures.join('; ') })
  const proofPath = path.join(attempt.attemptRoot, 'verification.json')
  await writeFile(proofPath, `${JSON.stringify({ preparedPath, runPath, reportPath, failures }, null, 2)}\n`)
  await attempt.artifact('comparison-verification', proofPath)
  await attempt.caseResult('comparison-evidence', status === 'PASSED' ? 'passed' : 'failed', { failures })
  await attempt.finalize(status, { preparedPath, runPath, reportPath, report })
  return { status, failures, preparedPath, runPath, reportPath, report, attemptRoot: attempt.attemptRoot }
}

async function main() {
  const command = process.argv[2]
  const result = command === 'prepare' ? await prepareComparison() : command === 'run' ? await runComparison() : command === 'report' ? await reportComparison() : command === 'verify' ? await verifyComparison() : (() => { throw new Error('Usage: node config/scripts/drogon-spark-mentu-comparison.mjs <prepare|run|report|verify>') })()
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  if (result.status && result.status !== 'PASSED' && result.status !== 'REPORTED') process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((error) => { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 1 })
