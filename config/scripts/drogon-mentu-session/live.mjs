import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createAttempt, updateInferenceFromSnapshot } from './evidence.mjs'
import { runBounded, isSuccessfulProcess } from './bounded-process.mjs'
import { SESSION_POLICY, LIVE_CASES, SKIPPED_LOCAL_SPARK } from './policy.mjs'
import {
  buildPiChildEnvironment,
  createPiProfileDirectory,
  readPiIsolationContract,
  stripProviderCredentials,
  writePiLauncher,
  writePiProfile
} from './pi-isolation.mjs'
import { createProxyClient, startCountedSparkProxy } from './spark-proxy.mjs'
import { resolveApprovedRuntime } from './runtime.mjs'
import { REPO_ROOT, SESSION_REPORT_ROOT } from './paths.mjs'

function exactModelIds(value) {
  const ids = []
  const collect = (entry) => {
    if (Array.isArray(entry)) {
      for (const item of entry) {
        collect(item)
      }
      return
    }
    if (!entry || typeof entry !== 'object') {
      return
    }
    if (typeof entry.id === 'string') {
      ids.push(entry.id)
    }
    for (const key of ['data', 'models', 'providers']) {
      collect(entry[key])
    }
  }
  collect(value)
  return [...new Set(ids)]
}

function requireLiveApproval(environment) {
  if (environment.DROGON_MENTU_LIVE_APPROVED !== 'yes') {
    throw new Error('Live acceptance requires DROGON_MENTU_LIVE_APPROVED=yes.')
  }
  if (environment.DROGON_MENTU_SESSION_APPROVED !== 'yes') {
    throw new Error('Live acceptance requires the reviewed session approval gate.')
  }
}

function explicitSparkEnvironment(environment) {
  const upstream = environment.DROGON_SPARK_UPSTREAM_URL
  const apiKey = environment.DROGON_SPARK_API_KEY
  if (!upstream || !apiKey) {
    throw new Error(
      'Live acceptance requires explicit DROGON_SPARK_UPSTREAM_URL and DROGON_SPARK_API_KEY.'
    )
  }
  if (environment.DROGON_SPARK_MODEL && environment.DROGON_SPARK_MODEL !== SESSION_POLICY.model) {
    throw new Error('DROGON_SPARK_MODEL does not match the approved exact model.')
  }
  return { upstream, apiKey }
}

export async function resolveRealPi(environment) {
  const result = await runBounded('which', ['pi'], {
    env: environment,
    timeoutMs: 10_000,
    label: 'resolve-real-pi'
  })
  if (!isSuccessfulProcess(result)) {
    throw new Error(`Unable to resolve the real Pi executable: ${result.stderr}`)
  }
  const executable = await realpath(result.stdout.trim().split(/\r?\n/)[0])
  const versionProbe = await runBounded(executable, ['--version'], {
    env: environment,
    timeoutMs: 20_000,
    label: 'real-pi-version'
  })
  if (!isSuccessfulProcess(versionProbe)) {
    throw new Error('The resolved Pi executable did not report a version.')
  }
  const version = versionProbe.stdout.match(/\b\d+\.\d+\.\d+\b/)?.[0] ?? null
  if (version !== '0.84.1') {
    throw new Error(`Pi version ${version ?? 'unknown'} is not the tested 0.84.1 runtime.`)
  }
  const packageRoot = await findPiPackageRoot(executable)
  return { executable, version, packageRoot }
}

async function findPiPackageRoot(executable) {
  let directory = path.dirname(executable)
  for (let depth = 0; depth < 8; depth += 1) {
    const packagePath = path.join(directory, 'package.json')
    try {
      const packageJson = JSON.parse(await readFile(packagePath, 'utf8'))
      if (packageJson.name === '@earendil-works/pi-coding-agent') {
        return directory
      }
    } catch {
      // Walk toward the package root.
    }
    const parent = path.dirname(directory)
    if (parent === directory) {
      break
    }
    directory = parent
  }
  throw new Error('Resolved pi is not the approved @earendil-works/pi-coding-agent package.')
}

async function mark(attempt, id, status, details = {}) {
  await attempt.caseResult(id, status, details)
}

export async function runLive({
  root = REPO_ROOT,
  reportRoot = SESSION_REPORT_ROOT,
  environment = process.env,
  commandLine = ['node', 'config/scripts/drogon-mentu-session-validation.mjs', 'live']
} = {}) {
  const attempt = await createAttempt({
    phase: 'live',
    reportRoot,
    root,
    policy: SESSION_POLICY,
    exactModel: SESSION_POLICY.model,
    exactVersions: { node: process.version },
    transport: 'counted-loopback-spark-only',
    skipped: SKIPPED_LOCAL_SPARK,
    commandLine
  })
  const phaseStartedAt = Date.now()
  let proxy = null
  let profileDirectory = null
  let failed = false
  let blocked = false
  let inference = null
  const stopWithFailure = async (message, caseId) => {
    blocked = true
    await mark(attempt, caseId, 'blocked', { error: message })
    await attempt.command({
      command: ['live-prerequisite', caseId],
      exitCode: 1,
      stdout: '',
      stderr: message
    })
  }

  try {
    requireLiveApproval(environment)
    const spark = explicitSparkEnvironment(environment)
    const runtime = await resolveApprovedRuntime({ root })
    const prototype = await readPiIsolationContract(root)
    const isolatedEnvironment = stripProviderCredentials(environment)
    const realPi = await resolveRealPi({ ...isolatedEnvironment, PATH: environment.PATH })
    const remainingDeadline = () => SESSION_POLICY.deadlineMs - (Date.now() - phaseStartedAt)
    const requireRemainingDeadline = () => {
      const remaining = remainingDeadline()
      if (remaining <= 0) {
        throw new Error('The live acceptance deadline expired before the next operation.')
      }
      return remaining
    }
    attempt.manifest.exactVersions = {
      node: process.version,
      mentu: runtime.version,
      pi: realPi.version,
      runtimeRevision: runtime.revision,
      isolationContractSha256: prototype.sha256,
      piPackageRoot: realPi.packageRoot
    }
    await mark(attempt, 'real-pi-probe', 'blocked', { status: 'pending' })
    proxy = await startCountedSparkProxy({
      upstreamBaseUrl: spark.upstream,
      upstreamApiKey: spark.apiKey,
      model: SESSION_POLICY.model,
      policy: SESSION_POLICY,
      journalPath: path.join(attempt.attemptRoot, 'inference-attempts.jsonl'),
      startedAt: phaseStartedAt
    })
    const client = createProxyClient({
      baseUrl: proxy.baseUrl,
      clientSecret: proxy.clientSecret,
      model: SESSION_POLICY.model
    })

    requireRemainingDeadline()
    const health = await client.health()
    await attempt.command({
      command: ['spark-health'],
      exitCode: health.response.status === 200 ? 0 : health.response.status,
      stdout: '',
      stderr: ''
    })
    if (health.response.status !== 200) {
      await stopWithFailure(
        `Spark health returned HTTP ${health.response.status}.`,
        'spark-health-and-exact-model'
      )
      throw new Error('live acceptance stopped after Spark health failure')
    }
    requireRemainingDeadline()
    const models = await client.models()
    const modelIds = exactModelIds(JSON.parse(models.text || '{}'))
    await attempt.command({
      command: ['spark-model-catalog'],
      exitCode: models.response.status === 200 && modelIds.includes(SESSION_POLICY.model) ? 0 : 1,
      stdout: JSON.stringify({ status: models.response.status, modelIds }),
      stderr: ''
    })
    if (models.response.status !== 200 || !modelIds.includes(SESSION_POLICY.model)) {
      await stopWithFailure(
        'The exact approved Spark model was not discovered.',
        'spark-health-and-exact-model'
      )
      throw new Error('live acceptance stopped after exact model discovery failure')
    }
    await mark(attempt, 'spark-health-and-exact-model', 'passed', { model: SESSION_POLICY.model })

    requireRemainingDeadline()
    const chat = await client.chat(
      [{ role: 'user', content: 'Reply with the single word READY.' }],
      { maxOutputTokens: 128 }
    )
    await attempt.command({
      command: ['spark-chat-probe'],
      exitCode: chat.response.ok ? 0 : chat.response.status,
      stdout: '',
      stderr: ''
    })
    if (!chat.response.ok) {
      await stopWithFailure(
        `Spark chat probe returned HTTP ${chat.response.status}.`,
        'counted-chat-probe'
      )
      throw new Error('live acceptance stopped after chat probe failure')
    }
    await mark(attempt, 'counted-chat-probe', 'passed', { request: 'one brief chat probe' })

    const solverRoot = path.join(attempt.attemptRoot, 'pi-probe-fixture')
    await mkdir(path.join(solverRoot, 'tmp'), { recursive: true })
    const launcherDirectory = path.join(attempt.attemptRoot, 'pi-launcher')
    const invocationLog = path.join(attempt.attemptRoot, 'pi-invocations.ndjson')
    profileDirectory = await createPiProfileDirectory()
    await writePiProfile({
      profileDirectory,
      proxyBaseUrl: proxy.baseUrl,
      model: SESSION_POLICY.model
    })
    const proxyPort = Number(new URL(proxy.baseUrl).port)
    const launcher = await writePiLauncher({
      launcherDirectory,
      piExecutable: realPi.executable,
      piRoot: realPi.packageRoot,
      solverRoot,
      profileDirectory,
      proxyPort,
      invocationLog
    })
    const childEnvironment = buildPiChildEnvironment({
      baseEnvironment: isolatedEnvironment,
      profileDirectory,
      solverRoot,
      launcherDirectory,
      transportSecret: proxy.clientSecret,
      proxyBaseUrl: proxy.baseUrl
    })
    await attempt.artifact('pi-launcher', launcher.launcher)
    const piProbe = await runBounded(
      launcher.launcher,
      [
        '--mode',
        'json',
        '--print',
        '--provider',
        'spark',
        '--model',
        SESSION_POLICY.model,
        '--no-session',
        '--no-extensions',
        '--no-skills',
        '--no-context-files',
        '--no-prompt-templates',
        '--no-themes',
        '--no-approve',
        '--thinking',
        'off',
        '--tools',
        'read',
        'Reply with the single word READY.'
      ],
      {
        cwd: solverRoot,
        env: childEnvironment,
        timeoutMs: Math.min(180_000, requireRemainingDeadline()),
        label: 'real-pi-probe'
      }
    )
    await attempt.command({ ...piProbe, stdout: '', stderr: '' })
    const invocationPresent = await readFile(invocationLog, 'utf8')
      .then(() => true)
      .catch(() => false)
    if (invocationPresent) {
      await attempt.artifact('pi-invocation-log', invocationLog)
    }
    if (!isSuccessfulProcess(piProbe) || !invocationPresent) {
      await stopWithFailure(
        'The real Pi probe did not complete through the approved launcher.',
        'real-pi-probe'
      )
      throw new Error('live acceptance stopped after real Pi probe failure')
    }
    await mark(attempt, 'real-pi-probe', 'passed', {
      launcher: launcher.launcher,
      pi: realPi.executable
    })

    const e2eResultPath = path.join(attempt.attemptRoot, 'live-e2e-result.json')
    const e2e = await runBounded(
      'pnpm',
      [
        'exec',
        'playwright',
        'test',
        'tests/e2e/drogon-session-mentu-spark.spec.ts',
        '--config',
        'tests/playwright.config.ts',
        '--project=electron-headless',
        '--workers=1'
      ],
      {
        cwd: root,
        timeoutMs: Math.max(1, requireRemainingDeadline()),
        env: {
          ...isolatedEnvironment,
          DROGON_MENTU_LIVE_E2E: '1',
          DROGON_SESSION_MENTU_LIVE_RESULT: e2eResultPath,
          DROGON_SESSION_MENTU_E2E_RESULT: e2eResultPath,
          DROGON_MENTU_TRANSPORT_URL: proxy.baseUrl,
          DROGON_MENTU_TRANSPORT_KEY: proxy.clientSecret,
          DROGON_MENTU_MODEL: SESSION_POLICY.model,
          PATH: childEnvironment.PATH,
          PI_CODING_AGENT_DIR: profileDirectory,
          PI_CODING_AGENT_SESSION_DIR: path.join(profileDirectory, 'sessions'),
          DROGON_SPARK_TRANSPORT_KEY: proxy.clientSecret,
          DROGON_MENTU_PI_LAUNCHER: launcher.launcher
        },
        label: 'ui-launched-mentu-read-only-tool'
      }
    )
    await attempt.command({ ...e2e, stdout: '', stderr: '' })
    let screenshotsRecorded = false
    if (
      await readFile(e2eResultPath, 'utf8')
        .then(() => true)
        .catch(() => false)
    ) {
      await attempt.artifact('live-electron-result', e2eResultPath)
      const result = JSON.parse(await readFile(e2eResultPath, 'utf8'))
      for (const entry of result.cases ?? []) {
        await attempt.caseResult(entry.id, entry.status, entry)
      }
      screenshotsRecorded = Array.isArray(result.screenshots) && result.screenshots.length > 0
      for (const [index, screenshot] of (result.screenshots ?? []).entries()) {
        if (typeof screenshot !== 'string') {
          screenshotsRecorded = false
          continue
        }
        try {
          await attempt.artifact(`live-electron-screenshot-${index}`, screenshot)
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
      for (const runId of result.actualRunIds ?? []) {
        attempt.manifest.actualRunIds.push(runId)
      }
    }
    if (!isSuccessfulProcess(e2e)) {
      failed = true
    }
    await mark(
      attempt,
      'ui-launched-mentu-read-only-tool',
      isSuccessfulProcess(e2e) ? 'passed' : 'failed',
      { result: e2eResultPath }
    )
    const liveResult = JSON.parse(await readFile(e2eResultPath, 'utf8').catch(() => '{}'))
    const runIds = [
      ...new Set([...(attempt.manifest.actualRunIds ?? []), ...(liveResult.actualRunIds ?? [])])
    ]
    await mark(
      attempt,
      'panel-tab-run-identity',
      runIds.length > 0 && screenshotsRecorded ? 'passed' : 'failed',
      { actualRunIds: runIds, screenshotsRecorded }
    )
    await mark(
      attempt,
      'deterministic-artifact-verification',
      liveResult.artifactVerified === true ? 'passed' : 'failed',
      { artifactVerified: liveResult.artifactVerified === true }
    )
  } catch (error) {
    failed = true
    if (!blocked) {
      await mark(attempt, 'live-prerequisite-error', 'blocked', { error: String(error) })
    }
    blocked = true
  } finally {
    if (proxy) {
      await proxy.close()
      try {
        inference = proxy.snapshot()
        await attempt.artifact('inference-attempt-journal', inference.journalPath)
        const snapshotPath = path.join(attempt.attemptRoot, 'counted-inference-snapshot.json')
        await writeFile(snapshotPath, `${JSON.stringify(inference, null, 2)}\n`)
        await attempt.artifact('counted-inference-snapshot', snapshotPath)
      } catch (error) {
        failed = true
        await attempt.caseResult('counted-transport-integrity', 'failed', { error: String(error) })
      }
    }
    if (profileDirectory) {
      await rm(profileDirectory, { recursive: true, force: true }).catch(() => {})
    }
  }
  return finalizeLive({ attempt, proxy: null, blocked, failed, inference })
}

async function finalizeLive({ attempt, proxy, blocked, failed, inference }) {
  if (proxy) {
    inference = proxy.snapshot()
    await proxy.close()
  }
  if (inference) {
    updateInferenceFromSnapshot(attempt.manifest, inference)
  }
  const caseFailures = LIVE_CASES.filter(
    (id) => !attempt.manifest.cases.some((entry) => entry.id === id && entry.status === 'passed')
  )
  const status = blocked ? 'BLOCKED' : failed || caseFailures.length ? 'FAILED' : 'PASSED'
  await attempt.finalize(status, {
    inference: attempt.manifest.inference,
    actualRunIds: attempt.manifest.actualRunIds
  })
  return { status, attemptRoot: attempt.attemptRoot, manifest: attempt.manifest }
}
