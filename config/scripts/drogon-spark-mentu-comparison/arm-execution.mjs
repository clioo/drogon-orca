import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { runBounded, isSuccessfulProcess } from '../drogon-mentu-session/bounded-process.mjs'
import {
  assertPiUsesApprovedAdapter,
  buildPiChildEnvironment,
  writePiLauncher,
  writePiProfile
} from '../drogon-mentu-session/pi-isolation.mjs'
import { REPO_ROOT } from '../drogon-mentu-session/paths.mjs'
import { COMPARISON_POLICY } from './policy.mjs'
import { fixtureDigest, SHARED_COMPARISON_PROMPT } from './fairness.mjs'

export function providerRecipe(proxyBaseUrl, workspaceRoot) {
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
      {
        label: 'analyze',
        backend: 'spark',
        ...(workspaceRoot ? { dir: workspaceRoot } : {}),
        prompt: 'Read TASK.md and inspect the source modules. Return a short repair plan.',
        allowed_tools: ['read', 'write', 'edit', 'bash'],
        max_output_tokens: COMPARISON_POLICY.maxOutputTokens,
        timeout: 900
      },
      {
        label: 'repair',
        backend: 'spark',
        ...(workspaceRoot ? { dir: workspaceRoot } : {}),
        depends_on: ['analyze'],
        prompt: 'Repair the source modules for the task in TASK.md. Work only in this fixture.',
        allowed_tools: ['read', 'write', 'edit', 'bash'],
        max_output_tokens: COMPARISON_POLICY.maxOutputTokens,
        timeout: 1800
      },
      {
        label: 'verify',
        backend: 'spark',
        ...(workspaceRoot ? { dir: workspaceRoot } : {}),
        depends_on: ['repair'],
        prompt: 'Run the visible checks and correct remaining failures.',
        allowed_tools: ['read', 'write', 'edit', 'bash'],
        max_output_tokens: COMPARISON_POLICY.maxOutputTokens,
        timeout: 1800
      },
      {
        label: 'deliver',
        backend: 'spark',
        ...(workspaceRoot ? { dir: workspaceRoot } : {}),
        depends_on: ['verify'],
        prompt: 'Write DELIVERY.md with the exact checks you ran and their outcomes.',
        allowed_tools: ['read', 'write', 'edit', 'bash'],
        max_output_tokens: COMPARISON_POLICY.maxOutputTokens,
        timeout: 900
      }
    ]
  }
}

export function processSummary(result) {
  return {
    exitCode: result.exitCode,
    signal: result.signal,
    timedOut: result.timedOut,
    durationMs: result.durationMs
  }
}

async function runComparisonE2E({
  arm,
  workspace,
  profileDirectory,
  launcherDirectory,
  proxy,
  environment,
  attemptRoot,
  recipeSource = null,
  baselinePrompt = SHARED_COMPARISON_PROMPT
}) {
  const e2eResultPath = path.join(attemptRoot, `${arm}-e2e-result.json`)
  const childEnvironment = buildPiChildEnvironment({
    baseEnvironment: environment,
    profileDirectory,
    solverRoot: workspace,
    launcherDirectory,
    transportSecret: proxy.secret,
    proxyBaseUrl: proxy.baseUrl
  })
  const e2e = await runBounded(
    'pnpm',
    [
      'exec',
      'playwright',
      'test',
      'tests/e2e/drogon-spark-mentu-comparison.spec.ts',
      '--config',
      'tests/playwright.config.ts',
      '--project=electron-headless',
      '--workers=1'
    ],
    {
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
    }
  )
  const e2eEvidence = await readFile(e2eResultPath, 'utf8')
    .then((value) => JSON.parse(value))
    .catch(() => ({}))
  return { result: e2e, e2eResultPath, e2eEvidence, childEnvironment }
}

export async function runPiArm({
  arm,
  workspace,
  pi,
  profileDirectory,
  launcherDirectory,
  proxy,
  environment,
  attemptRoot
}) {
  await mkdir(path.join(workspace, 'tmp'), { recursive: true })
  const invocationLog = path.join(attemptRoot, `${arm}-pi-invocations.ndjson`)
  await writePiProfile({
    profileDirectory,
    proxyBaseUrl: proxy.baseUrl,
    model: COMPARISON_POLICY.model,
    maxOutputTokens: COMPARISON_POLICY.maxOutputTokens
  })
  const launcher = await writePiLauncher({
    launcherDirectory,
    piExecutable: pi.executable,
    piRoot: pi.packageRoot,
    solverRoot: workspace,
    profileDirectory,
    proxyPort: Number(new URL(proxy.baseUrl).port),
    invocationLog
  })
  const e2e = await runComparisonE2E({
    arm,
    workspace,
    profileDirectory,
    launcherDirectory,
    proxy,
    environment,
    attemptRoot,
    baselinePrompt: SHARED_COMPARISON_PROMPT
  })
  const resultPath = path.join(attemptRoot, `${arm}-result.json`)
  const finalDigest = await fixtureDigest(workspace)
  await writeFile(
    resultPath,
    `${JSON.stringify({ arm, kind: 'direct-pi', exitCode: e2e.result.exitCode, signal: e2e.result.signal, timedOut: e2e.result.timedOut, launcher: launcher.launcher, invocationLog, e2eResultPath: e2e.e2eResultPath, e2e: e2e.e2eEvidence, finalDigest }, null, 2)}\n`
  )
  return {
    result: e2e.result,
    launcher,
    childEnvironment: e2e.childEnvironment,
    resultPath,
    e2eResultPath: e2e.e2eResultPath,
    e2eEvidence: e2e.e2eEvidence,
    finalDigest,
    stage: 'run'
  }
}

export async function runMentuArm({ workspace, runtime, proxy, environment, attemptRoot }) {
  await mkdir(path.join(workspace, 'tmp'), { recursive: true })
  const recipeDirectory = path.join(workspace, '.mentu', 'recipes')
  await mkdir(recipeDirectory, { recursive: true })
  const recipePath = path.join(recipeDirectory, 'comparison.json')
  await writeFile(
    recipePath,
    `${JSON.stringify(providerRecipe(proxy.baseUrl, workspace), null, 2)}\n`
  )
  const childEnvironment = {
    ...environment,
    PATH: environment.PATH,
    PI_CODING_AGENT_DIR: environment.PI_CODING_AGENT_DIR,
    PI_CODING_AGENT_SESSION_DIR: environment.PI_CODING_AGENT_SESSION_DIR,
    DROGON_SPARK_TRANSPORT_KEY: proxy.secret,
    OPENSSL_CONF: '/dev/null',
    PI_TELEMETRY: '0'
  }
  const check = await runBounded(runtime.executable, ['check', 'comparison'], {
    cwd: workspace,
    env: childEnvironment,
    timeoutMs: 30_000,
    label: 'mentu-comparison-check'
  })
  const doctor = await runBounded(runtime.executable, ['doctor', 'comparison', '--strict'], {
    cwd: workspace,
    env: childEnvironment,
    timeoutMs: 30_000,
    label: 'mentu-comparison-doctor'
  })
  const plan = await runBounded(
    runtime.executable,
    ['plan', 'comparison', '--workspace', workspace, '--max-parallel', '1'],
    { cwd: workspace, env: childEnvironment, timeoutMs: 30_000, label: 'mentu-comparison-plan' }
  )
  const failedPreflight = [check, doctor, plan].find((result) => !isSuccessfulProcess(result))
  let run = failedPreflight ?? plan
  let stage = 'preflight'
  if (!failedPreflight) {
    stage = 'run'
    const e2e = await runComparisonE2E({
      arm: 'mentu',
      workspace,
      profileDirectory: environment.PI_CODING_AGENT_DIR,
      launcherDirectory: environment.PATH.split(path.delimiter)[0],
      proxy,
      environment,
      attemptRoot,
      recipeSource: recipePath
    })
    run = e2e.result
    run.e2eResultPath = e2e.e2eResultPath
    run.e2eEvidence = e2e.e2eEvidence
  }
  const runId =
    run.e2eEvidence?.actualRunIds?.[0] ?? run.stdout.match(/run_[A-Za-z0-9_-]+/)?.[0] ?? null
  const resultPath = path.join(attemptRoot, 'mentu-result.json')
  const finalDigest = await fixtureDigest(workspace)
  await writeFile(
    resultPath,
    `${JSON.stringify({ arm: 'mentu', kind: 'mentu-native-run', stage, preflight: { check: processSummary(check), doctor: processSummary(doctor), plan: processSummary(plan) }, exitCode: run.exitCode, signal: run.signal, runId, workspace, e2eResultPath: run.e2eResultPath ?? null, e2e: run.e2eEvidence ?? null, finalDigest }, null, 2)}\n`
  )
  return {
    result: run,
    runId,
    childEnvironment,
    resultPath,
    e2eResultPath: run.e2eResultPath ?? null,
    e2eEvidence: run.e2eEvidence ?? {},
    finalDigest,
    stage
  }
}
