import path from 'node:path'
import { readFile, readdir, stat } from 'node:fs/promises'
import { createAttempt } from './evidence.mjs'
import { runBounded, isSuccessfulProcess } from './bounded-process.mjs'
import { DETERMINISTIC_CASES, SESSION_POLICY } from './policy.mjs'
import { readPiIsolationContract, stripProviderCredentials } from './pi-isolation.mjs'
import { resolveApprovedRuntime } from './runtime.mjs'
import { REPO_ROOT, SESSION_REPORT_ROOT } from './paths.mjs'

export const NODE_TESTS = [
  'config/scripts/drogon-mentu-session-validation.test.mjs',
  'config/scripts/drogon-mentu-evidence.test.mjs',
  'config/scripts/drogon-mentu-live-proof.test.mjs',
  'config/scripts/drogon-spark-transport.test.mjs',
  'config/scripts/drogon-pi-isolation.test.mjs',
  'tests/fixtures/drogon-review-events/fixture.test.mjs',
  'config/scripts/drogon-spark-mentu-comparison.test.mjs'
]
const FOCUSED_VITEST = [
  'src/main/persistence-right-sidebar-tab.test.ts',
  'src/main/persistence-ui-state.test.ts',
  'src/main/mentu/mentu-doctor.test.ts',
  'src/main/mentu/mentu-runtime.test.ts',
  'src/main/mentu/mentu-session-execution.test.ts',
  'src/main/mentu/mentu-session-real-cli.test.ts',
  'src/main/mentu/mentu-cli-process.test.ts',
  'src/main/mentu/mentu-runtime-identity.test.ts',
  'src/shared/mentu-session-approval.test.ts',
  'src/shared/mentu-recipe-contract.test.ts',
  'src/renderer/src/components/mentu/RecipePane.test.tsx',
  'src/renderer/src/components/mentu/mentu-evidence-restore.test.tsx',
  'src/renderer/src/components/mentu/recipe-evidence-verification.test.tsx',
  'src/renderer/src/components/mentu/session-mentu-surface.test.tsx'
]

async function recordCommand(attempt, command, args, options = {}) {
  const result = await runBounded(command, args, options)
  await attempt.command(result)
  return result
}

async function mark(attempt, id, passed, details = {}) {
  await attempt.caseResult(id, passed ? 'passed' : 'failed', details)
}

export async function runDeterministic({
  root = REPO_ROOT,
  reportRoot = SESSION_REPORT_ROOT,
  commandLine = ['node', 'config/scripts/drogon-mentu-session-validation.mjs', 'deterministic']
} = {}) {
  const attempt = await createAttempt({
    phase: 'deterministic',
    reportRoot,
    root,
    policy: SESSION_POLICY,
    transport: 'none',
    skipped: ['live-model-requests'],
    commandLine
  })
  let failed = false
  let runtimeContract = null
  const childEnvironment = stripProviderCredentials(process.env)
  const run = async (label, command, args, options = {}) => {
    const result = await recordCommand(attempt, command, args, {
      cwd: root,
      env: childEnvironment,
      ...options,
      label
    })
    if (!isSuccessfulProcess(result)) {
      failed = true
    }
    return result
  }

  try {
    const [runtime, prototype] = await Promise.all([
      resolveApprovedRuntime({ root }),
      readPiIsolationContract(root)
    ])
    runtimeContract = {
      runtimeRevision: runtime.revision,
      runtimeSha256: runtime.sha256,
      isolationContractSha256: prototype.sha256
    }
    attempt.manifest.exactVersions = {
      node: process.version,
      mentu: runtime.version,
      pi: runtime.piVersionTested,
      runtimeRevision: runtime.revision,
      nodeRuntimeTested: runtime.nodeVersionTested
    }
  } catch (error) {
    failed = true
    await mark(attempt, 'runtime-lock-and-pi-isolation', false, { error: String(error) })
  }

  const isolationDirectory = path.join(attempt.attemptRoot, 'pi-isolation')
  const isolation = await run(
    'actual-pi-isolation',
    process.execPath,
    ['config/scripts/drogon-mentu-session/pi-isolation-check.mjs', isolationDirectory],
    { timeoutMs: 180_000 }
  )
  for (const entry of await readdir(isolationDirectory, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) {
      continue
    }
    for (const name of await readdir(path.join(isolationDirectory, entry.name))) {
      await attempt.artifact(
        `pi-isolation-${entry.name}-${name}`,
        path.join(isolationDirectory, entry.name, name)
      )
    }
  }
  await mark(
    attempt,
    'runtime-lock-and-pi-isolation',
    Boolean(runtimeContract) && isSuccessfulProcess(isolation),
    {
      ...runtimeContract,
      command: 'actual-pi-isolation'
    }
  )

  const nodeTests = await run('new-node-tests', process.execPath, ['--test', ...NODE_TESTS], {
    timeoutMs: 120_000
  })
  for (const id of [
    'unit-validators',
    'budget-enforcement',
    'provider-and-credentials-isolation'
  ]) {
    await mark(attempt, id, isSuccessfulProcess(nodeTests), {
      command: 'new-node-tests',
      files: NODE_TESTS
    })
  }

  const vitest = await run(
    'focused-mentu-ui-vitest',
    'pnpm',
    ['exec', 'vitest', 'run', '--config', 'config/vitest.config.ts', ...FOCUSED_VITEST],
    { timeoutMs: 900_000 }
  )
  await mark(attempt, 'approval-content-admission', isSuccessfulProcess(vitest), {
    command: 'focused-mentu-ui-vitest',
    files: [
      'src/main/mentu/mentu-session-execution.test.ts',
      'src/shared/mentu-session-approval.test.ts'
    ]
  })
  await mark(attempt, 'unknown-json-and-cycles', isSuccessfulProcess(vitest), {
    command: 'focused-mentu-ui-vitest',
    files: ['src/shared/mentu-recipe-contract.test.ts', 'src/main/mentu/mentu-runtime.test.ts']
  })
  await mark(attempt, 'duplicate-and-concurrency-recovery', isSuccessfulProcess(vitest), {
    command: 'focused-mentu-ui-vitest',
    files: ['src/main/mentu/mentu-session-execution.test.ts']
  })
  await mark(attempt, 'runtime-absent-and-quarantine', isSuccessfulProcess(vitest), {
    command: 'focused-mentu-ui-vitest',
    files: ['src/main/mentu/mentu-runtime.test.ts']
  })
  await mark(attempt, 'remote-disconnect-and-status-vocabulary', isSuccessfulProcess(vitest), {
    command: 'focused-mentu-ui-vitest',
    files: [
      'src/main/mentu/mentu-session-execution.test.ts',
      'src/renderer/src/components/mentu/mentu-evidence-restore.test.tsx'
    ]
  })
  await mark(attempt, 'focused-ui-tests', isSuccessfulProcess(vitest), {
    command: 'focused-mentu-ui-vitest'
  })

  const typecheck = await run('typecheck', 'pnpm', ['tc'], { timeoutMs: 900_000 })
  const quality = await run('changed-code-quality', 'pnpm', ['run', 'check:code-quality:changed'], {
    timeoutMs: 900_000
  })
  await mark(
    attempt,
    'typecheck-and-quality',
    isSuccessfulProcess(typecheck) && isSuccessfulProcess(quality),
    {
      commands: ['typecheck', 'changed-code-quality']
    }
  )

  // Compile the real product without build:cli's global developer-link installer.
  const buildCommands = [
    ['desktop-relay', ['config/scripts/build-relay.mjs']],
    ['fresh-desktop-build', ['config/scripts/run-electron-vite-build.mjs', '--mode', 'e2e']],
    [
      'desktop-cli',
      [
        'node_modules/typescript/bin/tsc',
        '-p',
        'config/tsconfig.cli.json',
        '--outDir',
        'out',
        '--composite',
        'false',
        '--incremental',
        'false'
      ]
    ],
    [
      'desktop-cli-verification',
      ['config/scripts/verify-cli-bin.mjs', '--fix-executable', '--fix-package-json']
    ],
    ['desktop-native-runtime', ['config/scripts/ensure-native-runtime.mjs', '--runtime=electron']]
  ]
  let buildPassed = true
  for (const [label, args] of buildCommands) {
    const result = await run(label, process.execPath, args, { timeoutMs: 1_200_000 })
    if (!isSuccessfulProcess(result)) {
      buildPassed = false
      break
    }
  }
  const e2eResultPath = path.join(attempt.attemptRoot, 'e2e-result.json')
  let e2eScreenshotsRecorded = false
  const e2e = await run(
    'electron-cdp-e2e',
    'pnpm',
    [
      'exec',
      'playwright',
      'test',
      'tests/e2e/drogon-session-mentu.spec.ts',
      '--config',
      'tests/playwright.config.ts',
      '--project=electron-headless',
      '--workers=1'
    ],
    {
      timeoutMs: 1_200_000,
      env: {
        ...childEnvironment,
        SKIP_BUILD: '1',
        DROGON_MENTU_LIVE_E2E: undefined,
        DROGON_SESSION_MENTU_E2E_RESULT: e2eResultPath,
        DROGON_SESSION_MENTU_E2E_SCREENSHOT_DIR: path.join(attempt.attemptRoot, 'screenshots')
      }
    }
  )
  if (
    await stat(e2eResultPath)
      .then(() => true)
      .catch(() => false)
  ) {
    await attempt.artifact('electron-cdp-e2e-result', e2eResultPath)
    const result = JSON.parse(await readFile(e2eResultPath, 'utf8'))
    for (const entry of result.cases ?? []) {
      await attempt.caseResult(entry.id, entry.status, entry)
    }
    for (const runId of result.actualRunIds ?? []) {
      attempt.manifest.actualRunIds.push(runId)
    }
    for (const [index, artifact] of (result.artifacts ?? []).entries()) {
      await attempt.artifact(`electron-run-record-${index}`, artifact)
    }
    let screenshotsRecorded = Array.isArray(result.screenshots) && result.screenshots.length > 0
    for (const [index, screenshot] of (result.screenshots ?? []).entries()) {
      if (typeof screenshot !== 'string') {
        screenshotsRecorded = false
        continue
      }
      try {
        await attempt.artifact(`electron-screenshot-${index}`, screenshot)
      } catch (error) {
        screenshotsRecorded = false
        await attempt.command({
          command: ['screenshot-hash', screenshot],
          exitCode: 1,
          stdout: '',
          stderr: String(error)
        })
      }
    }
    if (!screenshotsRecorded) {
      await attempt.command({
        command: ['screenshot-evidence'],
        exitCode: 1,
        stdout: '',
        stderr: 'E2E did not provide hashable screenshots.'
      })
    }
    e2eScreenshotsRecorded = screenshotsRecorded
  }
  const e2eEvidence = await readFile(e2eResultPath, 'utf8')
    .then((value) => JSON.parse(value))
    .catch(() => ({}))
  const cdpPassed =
    buildPassed &&
    isSuccessfulProcess(e2e) &&
    e2eScreenshotsRecorded &&
    Array.isArray(e2eEvidence.screenshots) &&
    e2eEvidence.screenshots.length > 0
  await mark(attempt, 'desktop-build-and-electron-cdp', cdpPassed, {
    build: buildPassed,
    e2e: isSuccessfulProcess(e2e)
  })
  for (const id of [
    'verification-failure-and-ui-retry',
    'panel-tab-shared-state',
    'session-reload-restart-isolation',
    'theme-keyboard-narrow-layout'
  ]) {
    const result = attempt.manifest.cases.find((entry) => entry.id === id)
    if (!result) {
      await mark(attempt, id, false, { error: 'E2E did not produce the required evidence case' })
    }
  }
  const passed =
    !failed &&
    attempt.manifest.cases.every(
      (entry) => entry.status === 'passed' || !DETERMINISTIC_CASES.includes(entry.id)
    )
  await attempt.finalize(passed ? 'PASSED' : 'FAILED', {
    inference: { attempts: 0, forwardedAttempts: 0, unknownUsageAttempts: 0, usage: null }
  })
  return {
    status: passed ? 'PASSED' : 'FAILED',
    attemptRoot: attempt.attemptRoot,
    manifest: attempt.manifest
  }
}
