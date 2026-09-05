import assert from 'node:assert/strict'
import { cp, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { runBounded, isSuccessfulProcess } from '../drogon-mentu-session/bounded-process.mjs'
import {
  buildPiChildEnvironment,
  writePiLauncher,
  writePiProfile
} from '../drogon-mentu-session/pi-isolation.mjs'
import { assertPiCompleted } from '../drogon-mentu-session/live-proof.mjs'
import { hashFiles } from '../drogon-mentu-session/evidence.mjs'
import { REPO_ROOT } from '../drogon-mentu-session/paths.mjs'
import { COMPARISON_POLICY } from './policy.mjs'
import { writeComparisonGenerationProfile } from './generation-profile.mjs'
import { assertSolverTreeNoLinks } from '../../../tests/fixtures/drogon-review-events/hidden-evaluator.mjs'
import { fixtureDigest, SHARED_COMPARISON_PROMPT } from './fairness.mjs'

const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`

export function providerRecipe(proxyBaseUrl, verifyCommand, policy = COMPARISON_POLICY) {
  if (!verifyCommand) {
    throw new Error('The comparison recipe requires an isolated visible-test command.')
  }
  const stages = [
    {
      label: 'analyze',
      timeout: 900,
      writes: ['PLAN.md'],
      prompt:
        'Read TASK.md and inspect the source. Write PLAN.md starting with # Repair plan. Do not repair source yet.',
      verify: { grep_present: [{ file: 'PLAN.md', pattern: '# Repair plan', min: 1 }] }
    },
    {
      label: 'repair',
      timeout: 1800,
      writes: ['src/'],
      prompt: 'Read TASK.md and PLAN.md. Repair the source modules for the full public contract.'
    },
    {
      label: 'verify',
      timeout: 1800,
      writes: ['src/'],
      prompt:
        'Read TASK.md and PLAN.md. Run node tests/visible-tests.mjs and correct remaining failures. Never edit the tests.',
      verify: { commands: [verifyCommand] }
    },
    {
      label: 'deliver',
      timeout: 900,
      writes: ['DELIVERY.md'],
      prompt:
        'Read TASK.md and PLAN.md. Write DELIVERY.md starting with # Delivery, listing changes, exact checks and remaining limitations.',
      verify: {
        grep_present: [{ file: 'DELIVERY.md', pattern: '# Delivery', min: 1 }],
        commands: [verifyCommand]
      }
    }
  ]
  return {
    name: 'Drogon Spark Mentu Comparison',
    type: 'sequence',
    description:
      'The same four-stage repair brief as direct Pi, with explicit Mentu write and verification contracts.',
    cloud: { enabled: false },
    providers: {
      spark: {
        api: 'pi',
        base_url: `${proxyBaseUrl}/v1`,
        api_key_env: 'DROGON_SPARK_TRANSPORT_KEY',
        model: policy.model
      }
    },
    steps: stages.map((stage, index) => ({
      label: stage.label,
      backend: 'spark',
      timeout: stage.timeout,
      ...(index ? { depends_on: [stages[index - 1].label] } : {}),
      prompt: `${stage.prompt} Only edit the declared files. Finish with COMPARISON_COMPLETE.`,
      allowed_tools: ['read', 'write', 'edit', 'bash'],
      max_output_tokens: policy.maxOutputTokens,
      expected_changes: stage.writes,
      completion_keyword: 'COMPARISON_COMPLETE',
      ...(stage.verify ? { verify: stage.verify } : {})
    }))
  }
}

export async function runComparisonBaseline(configPath) {
  const config = JSON.parse(await readFile(configPath, 'utf8'))
  const policy = config.policy ?? COMPARISON_POLICY
  const environment = buildPiChildEnvironment({
    profileDirectory: config.profileDirectory,
    solverRoot: config.workspace,
    launcherDirectory: config.launcherDirectory,
    transportSecret: process.env.DROGON_SPARK_TRANSPORT_KEY,
    proxyBaseUrl: config.proxyBaseUrl
  })
  const result = await runBounded(
    config.launcher,
    [
      '--mode',
      'json',
      '--print',
      '--provider',
      'spark',
      '--model',
      policy.model,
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
      'read,write,edit,bash',
      SHARED_COMPARISON_PROMPT
    ],
    {
      cwd: config.workspace,
      env: environment,
      timeoutMs: config.timeoutMs,
      maxOutputBytes: 32 * 1024 * 1024
    }
  )
  await writeFile(path.join(config.outputRoot, 'pi.stdout.jsonl'), result.stdout, {
    flag: 'wx',
    mode: 0o600
  })
  await writeFile(path.join(config.outputRoot, 'pi.stderr.txt'), result.stderr, {
    flag: 'wx',
    mode: 0o600
  })
  let completion
  try {
    completion = assertPiCompleted(result, 'COMPARISON_COMPLETE', { exact: false })
  } catch (error) {
    completion = { completed: false, error: String(error) }
  }
  const summary = { ...result, stdout: undefined, stderr: undefined, completion }
  await writeFile(config.processResultPath, JSON.stringify(summary, null, 2), {
    flag: 'wx',
    mode: 0o600
  })
  process.stdout.write(
    `${completion.text?.slice(0, 12_000) ?? completion.error}\n` +
      `DROGON_BASELINE_FINISHED exit=${result.exitCode} complete=${completion.completed}\n`
  )
  return summary
}

export async function runComparisonArm({
  arm,
  workspace,
  pi,
  profileDirectory,
  launcherDirectory,
  proxy,
  environment,
  runtime,
  attemptRoot,
  policy = COMPARISON_POLICY,
  timeoutMs = policy.maxDurationMs
}) {
  workspace = await realpath(workspace)
  const outputRoot = path.join(attemptRoot, arm)
  await mkdir(outputRoot, { recursive: true })
  await mkdir(path.join(workspace, 'tmp'), { recursive: true })
  await (policy.generationProfile
    ? writeComparisonGenerationProfile({
        profileDirectory,
        proxyBaseUrl: proxy.baseUrl,
        profile: policy.generationProfile
      })
    : writePiProfile({
        profileDirectory,
        proxyBaseUrl: proxy.baseUrl,
        model: policy.model,
        maxOutputTokens: policy.maxOutputTokens
      }))
  const invocationLog = path.join(outputRoot, 'pi-invocations.jsonl')
  const launcher = await writePiLauncher({
    launcherDirectory,
    piExecutable: pi.executable,
    piRoot: pi.packageRoot,
    solverRoot: workspace,
    profileDirectory,
    proxyPort: Number(new URL(proxy.baseUrl).port),
    invocationLog,
    readOnlyPaths: ['.git', '.mentu', 'TASK.md', 'tests', 'package.json', '.gitignore'].map(
      (name) => path.join(workspace, name)
    )
  })
  const shell = path.join(launcherDirectory, 'bash')
  await writeFile(shell, '#!/bin/sh\nexec /bin/bash --noprofile --norc "$@"\n', {
    flag: 'wx',
    mode: 0o700
  })
  const verification = path.join(launcherDirectory, 'verify-visible')
  const sandbox = launcher.profile
    .split('\n')
    .filter((line) => !line.includes('network-outbound'))
    .join('\n')
  await writeFile(
    verification,
    `#!/bin/sh\nexec /usr/bin/sandbox-exec -p ${quote(sandbox)} ${quote(process.execPath)} tests/visible-tests.mjs\n`,
    { flag: 'wx', mode: 0o700 }
  )
  const protectedDigest = await hashFiles(workspace, ['TASK.md', 'tests', 'package.json'])
  const checks = []
  const check = async (command, args) => {
    const result = await runBounded(command, args, {
      cwd: workspace,
      env: environment,
      timeoutMs: 30_000
    })
    checks.push(result)
    assert.ok(isSuccessfulProcess(result), result.stdout + result.stderr)
    return result
  }
  let config
  const e2eResultPath = path.join(outputRoot, 'e2e-result.json')
  const resultPath = path.join(attemptRoot, `${arm}-result.json`)
  let stage = 'preflight'
  let result = { exitCode: null, signal: null, timedOut: false, stdout: '', stderr: '' }
  try {
    await writeFile(path.join(workspace, '.gitignore'), '.mentu/runs/\ntmp/\n', { flag: 'wx' })
    if (arm === 'mentu') {
      await mkdir(path.join(workspace, '.mentu', 'recipes'), { recursive: true })
      const recipe = providerRecipe(proxy.baseUrl, quote(verification), policy)
      const recipePath = path.join(workspace, '.mentu', 'recipes', 'comparison.json')
      await writeFile(recipePath, JSON.stringify(recipe, null, 2), { flag: 'wx' })
      for (const args of [
        ['check', recipePath],
        ['doctor', recipePath, '--strict']
      ]) {
        await check(runtime.executable, args)
      }
      await writeFile(path.join(outputRoot, 'recipe.json'), JSON.stringify(recipe, null, 2), {
        flag: 'wx'
      })
    }
    for (const args of [
      ['init'],
      ['add', '.'],
      [
        '-c',
        'commit.gpgsign=false',
        '-c',
        'user.name=Drogon fixture',
        '-c',
        'user.email=fixture@example.invalid',
        'commit',
        '-m',
        'Frozen comparison fixture'
      ]
    ]) {
      await check('git', args)
    }
    const initialCommit = (await check('git', ['rev-parse', 'HEAD'])).stdout.trim()
    config = {
      arm,
      workspace,
      outputRoot,
      profileDirectory,
      launcherDirectory,
      launcher: launcher.launcher,
      shell,
      proxyBaseUrl: proxy.baseUrl,
      timeoutMs,
      policy,
      initialCommit,
      runtime: { executable: runtime.executable, sha256: runtime.sha256 },
      baselineRunner: path.join(
        REPO_ROOT,
        'config/scripts/drogon-spark-mentu-comparison/arm-execution.mjs'
      ),
      processResultPath: path.join(outputRoot, 'pi-process-result.json')
    }
    const configPath = path.join(outputRoot, 'launch.json')
    await writeFile(configPath, JSON.stringify(config, null, 2), { flag: 'wx', mode: 0o600 })
    stage = 'run'
    result = await runBounded(
      'pnpm',
      [
        'exec',
        'playwright',
        'test',
        'tests/e2e/drogon-spark-mentu-comparison.spec.ts',
        '--config',
        'tests/playwright.config.ts',
        '--project=electron-headless',
        '--workers=1',
        '--retries=0'
      ],
      {
        cwd: REPO_ROOT,
        timeoutMs: timeoutMs + 60_000,
        label: `${arm}-electron-cdp`,
        env: {
          ...environment,
          SKIP_BUILD: '1',
          DROGON_SPARK_MENTU_COMPARISON_E2E: '1',
          DROGON_COMPARISON_CONFIG: configPath,
          DROGON_SPARK_TRANSPORT_KEY: proxy.secret,
          DROGON_SESSION_MENTU_E2E_RESULT: e2eResultPath,
          DROGON_SESSION_MENTU_E2E_SCREENSHOT_DIR: path.join(outputRoot, 'screenshots')
        }
      }
    )
  } catch (error) {
    result = { ...result, stderr: String(error) }
  }
  await writeFile(path.join(outputRoot, 'preflight.json'), JSON.stringify(checks, null, 2), {
    flag: 'wx'
  })
  const e2eEvidence = await readFile(e2eResultPath, 'utf8')
    .then(JSON.parse)
    .catch(() => ({}))
  await assertSolverTreeNoLinks(workspace)
  const invocations = await readFile(invocationLog, 'utf8')
    .then((text) => text.trim().split('\n').filter(Boolean).map(JSON.parse))
    .catch(() => [])
  const agentInvocations = invocations.filter((entry) => entry.kind === 'agent').length
  const runId = e2eEvidence.actualRunIds?.[0] ?? null
  const run = runId
    ? await readFile(path.join(workspace, '.mentu', 'runs', runId, 'run.json'), 'utf8').then(
        JSON.parse
      )
    : null
  const expectedInvocations =
    arm === 'baseline'
      ? 1
      : run?.steps.filter((step) => step.backend === 'spark' && step.attempts > 0).length
  if (
    isSuccessfulProcess(result) &&
    (!agentInvocations ||
      agentInvocations !== expectedInvocations ||
      protectedDigest !== (await hashFiles(workspace, ['TASK.md', 'tests', 'package.json'])))
  ) {
    result = {
      ...result,
      exitCode: 1,
      stderr: 'Launcher identity or protected fixture integrity failed.'
    }
  }
  if (arm === 'mentu') {
    for (const id of await readdir(path.join(workspace, '.mentu', 'runs')).catch(() => [])) {
      if (/^run_[A-Za-z0-9_-]+$/.test(id)) {
        await cp(path.join(workspace, '.mentu', 'runs', id), path.join(outputRoot, id), {
          recursive: true,
          errorOnExist: true,
          force: false
        })
      }
    }
  }
  await cp(path.join(workspace, 'src'), path.join(outputRoot, 'final-src'), {
    recursive: true,
    errorOnExist: true,
    force: false
  })
  for (const file of ['PLAN.md', 'DELIVERY.md']) {
    const content = await readFile(path.join(workspace, file), 'utf8').catch(() => null)
    if (content !== null) {
      await writeFile(path.join(outputRoot, file), content, { flag: 'wx' })
    }
  }
  if (config?.initialCommit) {
    const diff = await runBounded(
      'git',
      ['diff', '--binary', config.initialCommit, '--', 'src', 'PLAN.md', 'DELIVERY.md'],
      { cwd: workspace, env: environment, timeoutMs: 30_000, maxOutputBytes: 32 * 1024 * 1024 }
    )
    await writeFile(path.join(outputRoot, 'changes.patch'), diff.stdout, { flag: 'wx' })
  }
  const finalDigest = await fixtureDigest(workspace)
  await writeFile(
    resultPath,
    JSON.stringify(
      {
        arm,
        stage,
        runId,
        agentInvocations,
        finalDigest,
        solverSucceeded: e2eEvidence.solverSucceeded === true,
        solverOutcome: e2eEvidence.solverOutcome,
        result: {
          exitCode: result.exitCode,
          signal: result.signal,
          timedOut: result.timedOut
        },
        e2eResultPath
      },
      null,
      2
    ),
    { flag: 'wx' }
  )
  return {
    result,
    resultPath,
    e2eResultPath,
    e2eEvidence,
    outputRoot,
    launcher,
    invocationLog,
    finalDigest,
    runId,
    stage,
    runtime: { revision: runtime.revision, sha256: runtime.sha256 },
    solverSucceeded: e2eEvidence.solverSucceeded === true,
    solverOutcome: e2eEvidence.solverOutcome
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runComparisonBaseline(process.argv[2])
  process.exitCode = result.completion.completed ? 0 : 1
}
