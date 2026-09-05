import assert from 'node:assert/strict'
import {
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { randomBytes, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import path from 'node:path'
import { realpathSync } from 'node:fs'

import { createAttempt, sha256File } from './drogon-mentu-session/evidence.mjs'
import { REPO_ROOT } from './drogon-mentu-session/paths.mjs'
import {
  resolveExpectedInstalledBuild,
  verifyFingerprintUnchanged,
  verifyIdentityUnchanged,
  verifyInstalledFingerprint
} from './installed-mentu-build-fingerprint.mjs'
import {
  buildCleanupReceipt,
  checkPidAlive,
  decideCleanupOutcome,
  readOwnedDaemonPidFiles
} from './installed-mentu-cleanup-receipt.mjs'
import { isVerifiedOptedOut, withTelemetryOptedOut } from './installed-mentu-telemetry-profile.mjs'
import {
  REASONABLE_TIMEOUT_MS,
  RUN_TIMEOUT_MS,
  buildRecoveryRecipe,
  createDisposableWorkspace,
  listRunDirs,
  openMentuPanel,
  openNativeMentuTab,
  readJson,
  readText,
  runCommand,
  screenshot,
  seedWorkspace,
  waitFor,
  waitForReviewReady
} from './installed-mentu-ui-journey.mjs'

const require = createRequire(import.meta.url)
const { _electron: electron, expect } = require('@stablyai/playwright-test')

// Why: this script runs under plain `node`, not Playwright's test runner, so
// TypeScript helpers with relative imports (extensionless, resolved by a
// bundler) fail Node's native type-stripping module resolution. Bundle with
// esbuild (already a devDependency) so the canonical .ts helpers can be
// reused verbatim instead of re-implementing their contents here.
function requireBundledTs(entryPath) {
  const esbuild = require('esbuild')
  const result = esbuild.buildSync({
    entryPoints: [entryPath],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    target: 'node20'
  })
  const Module = require('node:module')
  const bundled = new Module(entryPath)
  bundled.filename = entryPath
  bundled.paths = Module._nodeModulePaths(path.dirname(entryPath))
  bundled._compile(result.outputFiles[0].text, entryPath)
  return bundled.exports
}

const { closeElectronAppForE2E, cleanupE2EDaemons } = requireBundledTs(
  path.join(REPO_ROOT, 'tests/e2e/helpers/electron-process-shutdown.ts')
)
const { getE2ECompletedOnboardingProfile } = requireBundledTs(
  path.join(REPO_ROOT, 'tests/e2e/helpers/e2e-completed-onboarding-profile.ts')
)

// Why an explicit, optional receipt env var rather than auto-trusting
// whatever is installed: the coordinator names in advance which immutable
// packaged build (produced by drogon-preview-package.mjs) this run is
// expected to exercise. Absent it, the legacy pinned build stays the default.
const receiptPath = process.env.ORCA_INSTALLED_ACCEPTANCE_RECEIPT_PATH
const packageReceipt = receiptPath ? JSON.parse(readText(receiptPath)) : undefined
const expectedInstalledBuild = resolveExpectedInstalledBuild(packageReceipt)
const EXPECTED_APP_NAME = expectedInstalledBuild.appName
const EXPECTED_APP_VERSION = expectedInstalledBuild.appVersion
const EXPECTED_RUNTIME_REVISION = expectedInstalledBuild.runtimeRevision

const APP_PATH =
  expectedInstalledBuild.appPath ?? '/Users/carlos/Applications/Drogon Mentu Preview.app'
// Product/bundle filename on disk, distinct from EXPECTED_APP_NAME (Electron's
// internal app.getName() identity, asserted against identityBefore.name below).
const APP_EXECUTABLE_PATH = path.join(
  APP_PATH,
  'Contents',
  'MacOS',
  path.basename(APP_PATH, '.app')
)
const APP_ASAR_PATH = path.join(APP_PATH, 'Contents', 'Resources', 'app.asar')
const APP_RESOURCES_PATH =
  expectedInstalledBuild.resourcesPath ?? path.join(APP_PATH, 'Contents', 'Resources')
const RUNTIME_PATH = path.join(
  APP_RESOURCES_PATH,
  'mentu-runtime',
  EXPECTED_RUNTIME_REVISION,
  'bin',
  'mentu-recipes'
)

async function captureInstalledFingerprint() {
  return {
    runtimeSha256: await sha256File(RUNTIME_PATH),
    appAsarSha256: await sha256File(APP_ASAR_PATH),
    executableSha256: await sha256File(APP_EXECUTABLE_PATH)
  }
}

// Why: realpath userData/resources so a before/after comparison is not
// tripped by symlink resolution (e.g. macOS /tmp vs /private/tmp) rather than
// an actual identity change.
async function captureIdentity(app) {
  const identity = await app.evaluate(({ app }) => ({
    packaged: app.isPackaged,
    name: app.getName(),
    version: app.getVersion(),
    userData: app.getPath('userData'),
    resources: process.resourcesPath
  }))
  return {
    ...identity,
    userData: realpathSync(identity.userData),
    resources: realpathSync(identity.resources)
  }
}

const RECIPE_FILE = 'installed-preview-recovery.json'
const RECIPE_NAME = 'Installed preview recovery'
const RECIPE_LABEL = 'recovery-step'
const WORKSPACE_PREFIX = `drogon-installed-mentu-${randomBytes(3).toString('hex')}`
const RECIPE_PATH = path.join('.mentu', 'recipes', RECIPE_FILE)

// Why: a helper's cleanup step must never be allowed to hang the process
// (Node reports an "unsettled top-level await" and force-exits with 13 if it
// does). Bound every cleanup call and report a timeout instead of hanging.
const cleanupFailures = []
async function boundedCleanup(label, work) {
  let timeoutHandle
  try {
    await Promise.race([
      work(),
      new Promise((_, reject) => {
        // Why: an unref'd timer does not keep the event loop alive, so if the
        // work being raced is itself unref'd (e.g. a helper's internal
        // delay), Node reports "unsettled top-level await" and force-exits
        // with code 13 before this deadline ever gets a chance to fire.
        timeoutHandle = setTimeout(
          () => reject(new Error(`${label} timed out`)),
          REASONABLE_TIMEOUT_MS
        )
      })
    ])
  } catch (error) {
    cleanupFailures.push(`${label}: ${String(error)}`)
  } finally {
    clearTimeout(timeoutHandle)
  }
}

function writeResult(target, status, details = {}) {
  const payload = {
    status,
    checkedAt: new Date().toISOString(),
    command: ['node', 'config/scripts/drogon-installed-mentu-acceptance.mjs'],
    attemptId: randomUUID(),
    ...details
  }
  writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  return target
}

function copyToAttempt(attemptRoot, sourcePath, label) {
  const artifactDir = path.join(attemptRoot, 'artifacts')
  mkdirSync(artifactDir, { recursive: true })
  const absoluteSource = path.resolve(sourcePath)
  const destination = path.join(artifactDir, `${label}-${path.basename(absoluteSource)}`)
  cpSync(absoluteSource, destination)
  return destination
}

function copyArtifact(attempt, label, sourcePath, { required = true } = {}) {
  if (!existsSync(sourcePath)) {
    if (!required) {
      return null
    }
    throw new Error(`Missing required artifact source: ${sourcePath}`)
  }
  const destination = copyToAttempt(attempt.attemptRoot, sourcePath, label)
  return attempt.artifact(label, destination, { required })
}

const attempt = await createAttempt({
  phase: 'package',
  commandLine: ['node', 'config/scripts/drogon-installed-mentu-acceptance.mjs'],
  transport: 'none',
  skipped: ['e2e']
})

const attemptRoot = attempt.attemptRoot
const screenshotDir = path.join(attemptRoot, 'screenshots')
const artifactsDir = path.join(attemptRoot, 'artifacts')
mkdirSync(screenshotDir, { recursive: true })
mkdirSync(artifactsDir, { recursive: true })

// Why: shared so finalize() below can name these as the tested installed
// artifact instead of the repo's checked-out 'out' directory (not what this
// envelope tests).
const fingerprintBeforePath = path.join(artifactsDir, 'fingerprint-before.json')
const fingerprintAfterPath = path.join(artifactsDir, 'fingerprint-after.json')
const identityAfterPath = path.join(artifactsDir, 'identity-after.json')
const cleanupReceiptPath = path.join(artifactsDir, 'cleanup-receipt.json')
const resultPath = path.join(attemptRoot, 'result.json')

const workspaceRoot = createDisposableWorkspace(WORKSPACE_PREFIX)
const workspaceName = path.basename(workspaceRoot)
const recipePath = path.join(workspaceRoot, RECIPE_PATH)
// Why: the Electron user-data dir hosts a daemon Unix socket whose sun_path is
// capped at ~104 bytes on macOS. A profile nested under the long
// .mentu/reports/session-mentu/... attempt path overflows that limit and the
// daemon fails with `listen EINVAL` (see .mentu/reports/mentu-local-preview-delivery.md).
// A short /tmp path (not os.tmpdir(), which resolves to a long /var/folders path)
// keeps the socket path short.
const userDataDir = realpathSync(mkdtempSync('/tmp/drogon-installed-mentu-'))
// Why: an explicit opt-out request must not also touch onboarding completion
// or any other field of the shared, canonical completed-onboarding profile —
// only the disposable profile's telemetry flag is overridden here.
const e2eProfile = withTelemetryOptedOut(getE2ECompletedOnboardingProfile())
assert.equal(e2eProfile.settings.telemetry.optedIn, false)
assert.equal(e2eProfile.onboarding.outcome, 'completed')
writeFileSync(path.join(userDataDir, 'orca-data.json'), `${JSON.stringify(e2eProfile, null, 2)}\n`)

let app = null
let appLog = null
let runId = null
let page = null
let journeyStatus = 'FAILED'
let journeyError = null
let fingerprintBefore = null
let fingerprintAfter = null
let telemetryConsentState = null
let telemetryConsentStateAfter = null
let identityBefore = null
let identityAfter = null
let cleanupReceipt = null

try {
  assert.equal(existsSync(APP_EXECUTABLE_PATH), true, `Missing executable: ${APP_EXECUTABLE_PATH}`)
  assert.equal(existsSync(RUNTIME_PATH), true, `Missing runtime: ${RUNTIME_PATH}`)

  // Assert the pinned installed build's actual bytes before running anything
  // against it — not just its constants — so a stale or swapped install
  // fails loudly instead of silently reporting on the wrong build.
  fingerprintBefore = await captureInstalledFingerprint()
  const fingerprintMismatches = verifyInstalledFingerprint({
    appVersion: EXPECTED_APP_VERSION,
    runtimeRevision: EXPECTED_RUNTIME_REVISION,
    runtimeSha256: fingerprintBefore.runtimeSha256
  })
  assert.equal(
    fingerprintMismatches.length,
    0,
    `Installed build fingerprint mismatch before test: ${fingerprintMismatches.join('; ')}`
  )
  writeFileSync(fingerprintBeforePath, `${JSON.stringify(fingerprintBefore, null, 2)}\n`, 'utf8')
  await attempt.artifact('fingerprint-before', fingerprintBeforePath)

  buildRecoveryRecipe(recipePath, { recipeName: RECIPE_NAME, recipeLabel: RECIPE_LABEL })

  const check = runCommand(RUNTIME_PATH, ['check', recipePath], { cwd: workspaceRoot })
  await attempt.command({
    command: check.command,
    exitCode: check.exitCode,
    stdout: check.stdout,
    stderr: check.stderr,
    timedOut: check.timedOut
  })
  assert.equal(check.exitCode, 0, check.stderr || 'mentu-recipes check failed')

  const doctor = runCommand(RUNTIME_PATH, ['doctor', recipePath, '--strict'], {
    cwd: workspaceRoot
  })
  await attempt.command({
    command: doctor.command,
    exitCode: doctor.exitCode,
    stdout: doctor.stdout,
    stderr: doctor.stderr,
    timedOut: doctor.timedOut
  })
  assert.equal(doctor.exitCode, 0, doctor.stderr || 'mentu-recipes doctor --strict failed')

  const launchEnv = { ...process.env, ORCA_BACKGROUND_LAUNCH: '1', ORCA_E2E_HEADLESS: '1' }
  for (const key of [
    'ELECTRON_RUN_AS_NODE',
    'ORCA_E2E_USER_DATA_DIR',
    'ORCA_E2E_HOME_DIR',
    'ORCA_DEV_USER_DATA_PATH',
    'ORCA_USER_DATA_PATH',
    'ORCA_E2E_HEADFUL',
    'ORCA_E2E_FOREGROUND'
  ]) {
    delete launchEnv[key]
  }
  for (const key of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GOOGLE_API_KEY', 'GEMINI_API_KEY']) {
    launchEnv[key] = ''
  }

  app = await electron.launch({
    executablePath: APP_EXECUTABLE_PATH,
    args: [`--user-data-dir=${userDataDir}`],
    env: launchEnv,
    timeout: REASONABLE_TIMEOUT_MS
  })

  const appPath = path.join(attemptRoot, 'app.log')
  appLog = createWriteStream(appPath, { flags: 'wx', mode: 0o600 })
  app.process().stdout?.pipe(appLog, { end: false })
  app.process().stderr?.pipe(appLog, { end: false })

  // Why: assert the app's actually-measured identity, not expected constants
  // stood in as if they were observed — only version/userData are pinned
  // ahead of time; name/resources are read live and reused as the baseline
  // the post-reload observation below must still match.
  identityBefore = await captureIdentity(app)
  assert.equal(identityBefore.packaged, true)
  assert.equal(identityBefore.name, EXPECTED_APP_NAME)
  assert.equal(identityBefore.userData, realpathSync(userDataDir))
  assert.equal(identityBefore.version, EXPECTED_APP_VERSION)
  assert.equal(identityBefore.resources, realpathSync(APP_RESOURCES_PATH))

  page = await app.firstWindow({ timeout: REASONABLE_TIMEOUT_MS })
  await page.locator('body').waitFor({ state: 'visible', timeout: REASONABLE_TIMEOUT_MS })
  await page
    .getByRole('button')
    .first()
    .waitFor({ state: 'visible', timeout: REASONABLE_TIMEOUT_MS })

  // Why: independent verification means reading the app's own live consent
  // resolution (the same IPC channel the renderer settings UI would call),
  // not re-reading the orca-data.json this script itself wrote.
  telemetryConsentState = await page.evaluate(() => window.api.telemetryGetConsentState())
  assert.equal(
    isVerifiedOptedOut(telemetryConsentState),
    true,
    `Telemetry opt-out not independently verified: ${JSON.stringify(telemetryConsentState)}`
  )

  const bootScreenshot = await screenshot(page, screenshotDir, 'boot')
  await attempt.artifact('boot-screenshot', bootScreenshot)
  await attempt.artifact('boot-log', appPath)

  const identityPath = path.join(attemptRoot, 'artifacts', 'identity.json')
  writeFileSync(
    identityPath,
    `${JSON.stringify(
      { identityBefore, runtime: RUNTIME_PATH, fingerprintBefore, telemetryConsentState },
      null,
      2
    )}\n`,
    'utf8'
  )
  await attempt.artifact('identity', identityPath)

  await attempt.caseResult('installed-mentu-preview-boot', 'passed', {
    appVersion: identityBefore.version,
    appName: identityBefore.name,
    runtime: RUNTIME_PATH
  })

  await seedWorkspace(page, app, workspaceRoot, workspaceName)

  const panel = await openMentuPanel(page)
  const pane = await openNativeMentuTab(page, panel)
  await expect(pane.getByTestId('recipe-graph').getByText(RECIPE_LABEL)).toBeVisible({
    timeout: REASONABLE_TIMEOUT_MS
  })

  await pane.getByRole('tab', { name: 'Run', exact: true }).click()
  await pane.getByRole('button', { name: 'Review Run', exact: true }).click()
  await waitForReviewReady(pane)
  await attempt.artifact('review-run', await screenshot(page, screenshotDir, 'review-run'))

  const beforeRuns = new Set(listRunDirs(workspaceRoot))
  await pane.getByRole('button', { name: 'Approve & run', exact: true }).click()

  const runDir = await waitFor(
    () => {
      const candidate = listRunDirs(workspaceRoot).find((entry) => !beforeRuns.has(entry))
      return candidate || false
    },
    { label: 'first run directory', timeoutMs: RUN_TIMEOUT_MS }
  )
  runId = path.basename(runDir)

  const proofPath = path.join(workspaceRoot, 'recovery-proof.txt')
  await waitFor(
    () => {
      try {
        return readText(proofPath).trim() === 'bad'
      } catch {
        return false
      }
    },
    { label: 'initial recovery proof should be bad', timeoutMs: RUN_TIMEOUT_MS }
  )

  const beforeRun = await waitFor(
    () => {
      try {
        const current = readJson(path.join(runDir, 'run.json'))
        return current.outcome ? current : false
      } catch {
        return false
      }
    },
    { label: 'initial run.json written' }
  )

  const beforeEvents = readText(path.join(runDir, 'events.jsonl'))
  await copyArtifact(attempt, 'before-run', path.join(runDir, 'run.json'))
  await copyArtifact(attempt, 'before-events', path.join(runDir, 'events.jsonl'))
  await copyArtifact(attempt, 'before-state', path.join(runDir, 'state.json'), { required: false })

  const status = pane.getByTestId('recipe-runtime-status')
  await expect(status).toContainText('Recipe execution failed:', { timeout: REASONABLE_TIMEOUT_MS })
  await status.getByRole('button', { name: 'View evidence', exact: true }).click()

  const evidence = pane.getByTestId('recipe-evidence')
  await expect(evidence).toContainText('Verification: 1 error', { timeout: REASONABLE_TIMEOUT_MS })
  await attempt.artifact(
    'verification-failed',
    await screenshot(page, screenshotDir, 'verification-failed')
  )

  await pane.getByRole('tab', { name: 'Graph', exact: true }).click()
  await pane.locator(`[data-recipe-node="${RECIPE_LABEL}"]`).click()
  await pane.getByRole('tab', { name: 'Run', exact: true }).click()
  await pane.getByRole('button', { name: 'Review Retry step', exact: true }).click()
  await waitForReviewReady(pane)
  await attempt.artifact('review-retry', await screenshot(page, screenshotDir, 'review-retry'))

  await pane.getByRole('button', { name: 'Approve & retry step', exact: true }).click()
  await waitFor(
    () => {
      try {
        return readText(proofPath).trim() === 'good'
      } catch {
        return false
      }
    },
    { label: 'recovery proof should be good after retry', timeoutMs: RUN_TIMEOUT_MS }
  )

  await pane.getByRole('tab', { name: 'Evidence', exact: true }).click()
  await expect(evidence).toContainText('2 lifetime attempts', { timeout: REASONABLE_TIMEOUT_MS })
  await expect(evidence).toContainText('Verification: 0 errors', { timeout: REASONABLE_TIMEOUT_MS })
  await attempt.artifact('retry-success', await screenshot(page, screenshotDir, 'retry-success'))

  const afterRun = await waitFor(
    () => {
      try {
        const current = readJson(path.join(runDir, 'run.json'))
        return current.outcome === 'ok' ? current : false
      } catch {
        return false
      }
    },
    { label: 'run outcome should become ok', timeoutMs: RUN_TIMEOUT_MS }
  )

  await waitFor(
    () => {
      const currentEvents = readText(path.join(runDir, 'events.jsonl'))
      return currentEvents.length > beforeEvents.length ? currentEvents : false
    },
    { label: 'events should grow after retry', timeoutMs: RUN_TIMEOUT_MS }
  )

  await copyArtifact(attempt, 'after-run', path.join(runDir, 'run.json'))
  await copyArtifact(attempt, 'after-events', path.join(runDir, 'events.jsonl'))
  await copyArtifact(attempt, 'after-state', path.join(runDir, 'state.json'), { required: false })
  await copyArtifact(attempt, 'proof-after-retry', proofPath)

  await attempt.caseResult('mentu-first-run-fails-by-design', 'passed', {
    runId,
    firstOutcome: beforeRun.outcome
  })
  await attempt.caseResult('mentu-retry-fixes-verification', 'passed', {
    runId,
    finalOutcome: afterRun.outcome
  })

  await page.reload({ waitUntil: 'domcontentloaded', timeout: REASONABLE_TIMEOUT_MS })
  await page.locator('body').waitFor({ state: 'visible', timeout: REASONABLE_TIMEOUT_MS })
  await page
    .getByRole('button')
    .first()
    .waitFor({ state: 'visible', timeout: REASONABLE_TIMEOUT_MS })

  // Why: a full renderer reload persists the center "Open full tab" editor tab
  // (verified via error-state.png from a prior run: the Mentu tab and its
  // recipe-pane content survive reload) but collapses the right sidebar, so
  // reopening the side panel is unnecessary and its collapsed-state "More
  // sidebar tabs" affordance is unreliable to click here. Read the
  // already-open full tab directly instead.
  const reloadedPane = page.locator('[data-testid="recipe-pane"]')
  await expect(reloadedPane).toBeVisible({ timeout: REASONABLE_TIMEOUT_MS })
  await reloadedPane.getByRole('tab', { name: 'Evidence', exact: true }).click()
  await expect(reloadedPane).toContainText(runId, { timeout: REASONABLE_TIMEOUT_MS })
  await expect(reloadedPane).toContainText('2 lifetime attempts', {
    timeout: REASONABLE_TIMEOUT_MS
  })
  await expect(reloadedPane).toContainText('Verification: 0 errors', {
    timeout: REASONABLE_TIMEOUT_MS
  })
  await attempt.artifact(
    'after-renderer-reload',
    await screenshot(page, screenshotDir, 'after-renderer-reload')
  )

  await attempt.caseResult('mentu-evidence-survives-reload', 'passed', { runId })

  // Why: identity/consent must be re-read from the app's own live state after
  // the UI journey and reload, not assumed unchanged from the boot-time
  // observation — both observations are preserved below for comparison.
  identityAfter = await captureIdentity(app)
  assert.equal(identityAfter.packaged, true)
  telemetryConsentStateAfter = await page.evaluate(() => window.api.telemetryGetConsentState())
  assert.equal(
    isVerifiedOptedOut(telemetryConsentStateAfter),
    true,
    `Telemetry opt-out not verified after reload: ${JSON.stringify(telemetryConsentStateAfter)}`
  )
  const identityDrift = verifyIdentityUnchanged(identityBefore, identityAfter)
  assert.equal(
    identityDrift.length,
    0,
    `App identity changed during the test: ${identityDrift.join('; ')}`
  )
  writeFileSync(
    identityAfterPath,
    `${JSON.stringify(
      { identityBefore, identityAfter, telemetryConsentState, telemetryConsentStateAfter },
      null,
      2
    )}\n`,
    'utf8'
  )
  await attempt.artifact('identity-after', identityAfterPath)

  // Why: the installed build under test must not have changed while the UI
  // journey ran against it — measure the same three binaries again and diff
  // against the before-test capture, instead of only trusting the pinned
  // constants a second time.
  fingerprintAfter = await captureInstalledFingerprint()
  writeFileSync(fingerprintAfterPath, `${JSON.stringify(fingerprintAfter, null, 2)}\n`, 'utf8')
  await attempt.artifact('fingerprint-after', fingerprintAfterPath)
  const fingerprintDrift = verifyFingerprintUnchanged(fingerprintBefore, fingerprintAfter)
  assert.equal(
    fingerprintDrift.length,
    0,
    `Installed build changed during the test: ${fingerprintDrift.join('; ')}`
  )

  journeyStatus = 'PASSED'
} catch (error) {
  journeyStatus = 'FAILED'
  journeyError = error
  if (page) {
    await boundedCleanup('error-state screenshot', async () => {
      const errorScreenshot = await screenshot(page, screenshotDir, 'error-state')
      await attempt.artifact('error-state', errorScreenshot, { required: false })
    })
  }
} finally {
  // Why: capture what this run owned before tearing anything down, so the
  // receipt reflects exactly what this script is responsible for disposing
  // of — independent of whether the shared cleanup helpers below succeed.
  const ownedPid = app?.process()?.pid ?? null
  const daemonPidsBefore = userDataDir ? readOwnedDaemonPidFiles(userDataDir) : []

  if (app) {
    await boundedCleanup('closeElectronAppForE2E', () => closeElectronAppForE2E(app))
  }
  if (appLog) {
    await boundedCleanup('appLog close', () => new Promise((resolve) => appLog.end(resolve)))
  }
  if (userDataDir) {
    await boundedCleanup('cleanupE2EDaemons', () => cleanupE2EDaemons(userDataDir))
  }

  const ownedPidAlive = checkPidAlive(ownedPid)
  const daemonPidsAlive = daemonPidsBefore.map((pid) => checkPidAlive(pid))
  const cleanupOutcome = decideCleanupOutcome({
    ownedPidAlive,
    daemonPidsAlive,
    hadCleanupFailures: cleanupFailures.length > 0
  })

  // Why: never delete the profile/workspace underneath a process this script
  // could not confirm is dead — 'live' and 'unverifiable' both preserve the
  // diagnostic profile instead of guessing it is safe to remove.
  let workspaceDisposition = 'preserved'
  let profileDisposition = 'preserved'
  if (cleanupOutcome.safeToDeleteProfile) {
    if (existsSync(workspaceRoot)) {
      rmSync(workspaceRoot, { recursive: true, force: true })
    }
    workspaceDisposition = 'deleted'
    if (userDataDir && existsSync(userDataDir)) {
      rmSync(userDataDir, { recursive: true, force: true })
    }
    profileDisposition = 'deleted'
  } else {
    cleanupFailures.push(
      `cleanup verdict '${cleanupOutcome.verdict}': preserving workspace/profile for diagnosis ` +
        'instead of deleting underneath a possibly-live process'
    )
  }

  cleanupReceipt = buildCleanupReceipt({
    ownedPid,
    daemonPids: daemonPidsBefore,
    verdict: cleanupOutcome.verdict,
    safeToDeleteProfile: cleanupOutcome.safeToDeleteProfile,
    profileDir: userDataDir,
    profileDisposition,
    cleanupFailures
  })
  writeFileSync(cleanupReceiptPath, `${JSON.stringify(cleanupReceipt, null, 2)}\n`, 'utf8')
  await attempt.artifact('cleanup-receipt', cleanupReceiptPath)

  // Why: the manifest/result must be finalized AFTER cleanup completes, not
  // before — a cleanup failure (or an unverifiable/live disposition) must
  // prevent an overall PASSED even when every UI assertion held.
  const overallStatus = journeyStatus === 'PASSED' && cleanupOutcome.ok ? 'PASSED' : 'FAILED'

  if (journeyStatus === 'FAILED') {
    await attempt.caseResult('installed-mentu-acceptance', 'failed', {
      error: String(journeyError),
      workspaceRoot,
      resultPath
    })
  } else if (!cleanupOutcome.ok) {
    await attempt.caseResult('installed-mentu-cleanup', 'failed', { cleanupReceipt })
  }

  writeResult(resultPath, overallStatus, {
    runId,
    workspaceRoot,
    cleanupReceipt,
    workspaceDisposition,
    installedBuild: {
      appVersion: EXPECTED_APP_VERSION,
      runtimeRevision: EXPECTED_RUNTIME_REVISION,
      fingerprintBefore,
      fingerprintAfter
    },
    ...(journeyError ? { error: String(journeyError) } : {})
  })

  // Why: the tested artifact for this envelope is the already-installed .app
  // (fingerprint-before/after, cleanup-receipt, result), not the repo's
  // checked-out 'out' directory, which this script never builds or reads.
  const installedArtifactPaths = [
    fingerprintBeforePath,
    fingerprintAfterPath,
    identityAfterPath,
    cleanupReceiptPath,
    resultPath
  ]
    .filter(existsSync)
    .map((absolute) => path.relative(REPO_ROOT, absolute))
  await attempt.finalize(overallStatus, {
    actualRunIds: runId ? [runId] : [],
    buildPaths: installedArtifactPaths
  })

  if (overallStatus !== 'PASSED') {
    process.exitCode = 1
  }
}

if (journeyError) {
  throw journeyError
}
