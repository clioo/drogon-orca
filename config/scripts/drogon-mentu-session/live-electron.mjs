import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { runBounded, isSuccessfulProcess } from './bounded-process.mjs'
import { assertLiveReadProof } from './live-proof.mjs'

async function captureFiles(attempt, directory) {
  for (const entry of await readdir(directory, { withFileTypes: true }).catch(() => [])) {
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      await captureFiles(attempt, target)
    } else if (entry.isFile()) {
      await attempt.artifact(`live-${path.relative(attempt.attemptRoot, target)}`, target)
    }
  }
}

export async function runLiveElectron({ attempt, root, environment, proxy, timeoutMs, exchanges }) {
  const resultPath = path.join(attempt.attemptRoot, 'live-e2e-result.json')
  const screenshots = path.join(attempt.attemptRoot, 'screenshots')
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
      '--workers=1',
      '--retries=0'
    ],
    {
      cwd: root,
      timeoutMs,
      label: 'ui-launched-mentu-read-only-tool',
      env: {
        ...environment,
        SKIP_BUILD: '1',
        DROGON_MENTU_LIVE_E2E: '1',
        DROGON_SESSION_MENTU_E2E_RESULT: resultPath,
        DROGON_SESSION_MENTU_E2E_SCREENSHOT_DIR: screenshots,
        DROGON_MENTU_TRANSPORT_URL: proxy.baseUrl,
        DROGON_MENTU_TRANSPORT_KEY: proxy.clientSecret
      }
    }
  )
  await attempt.command(e2e)
  await captureFiles(attempt, path.join(attempt.attemptRoot, 'live-e2e'))
  await captureFiles(attempt, screenshots)
  let result = null
  if (await stat(resultPath).catch(() => null)) {
    await attempt.artifact('live-electron-result', resultPath)
    result = JSON.parse(await readFile(resultPath, 'utf8'))
    for (const entry of result.cases ?? []) {
      await attempt.caseResult(entry.id, entry.status, entry)
    }
    attempt.manifest.actualRunIds.push(...(result.actualRunIds ?? []))
  }
  assert.ok(
    isSuccessfulProcess(e2e),
    `The live Electron journey failed: ${e2e.stderr}\n${e2e.stdout}`
  )
  assert.equal(result?.actualRunIds?.length, 1, 'The UI must expose one actual run')
  assert.ok(
    result.cases.some((entry) => entry.id === 'panel-tab-run-identity' && entry.status === 'passed')
  )
  assert.ok(result.screenshots.length >= 3, 'Missing reviewed/run/reload screenshots')
  const fixtureRoot = path.join(attempt.attemptRoot, 'live-e2e')
  const fixture = JSON.parse(await readFile(path.join(fixtureRoot, 'fixture.json'), 'utf8'))
  const reviewed = result.cases.find((entry) => entry.id === 'panel-tab-run-identity')?.runner
  assert.equal(reviewed?.path, await realpath(fixture.runtime.executable))
  assert.equal(reviewed?.sha256, fixture.runtime.sha256)
  const readRequest = exchanges.find((entry) =>
    entry.request.tools?.some((tool) => tool.function?.name === 'read')
  )?.request
  const userContent = readRequest?.messages.find((message) => message.role === 'user')?.content
  const deliveredPrompt =
    typeof userContent === 'string'
      ? userContent
      : userContent
          ?.filter((part) => part.type === 'text')
          .map((part) => part.text)
          .join('')
  assert.equal(
    deliveredPrompt,
    fixture.readPrompt,
    'Pi must receive the original recipe instruction, not a file attachment'
  )
  const runId = result.actualRunIds[0]
  assert.match(runId, /^run_[A-Za-z0-9_-]+$/)
  const run = JSON.parse(await readFile(path.join(fixtureRoot, runId, 'run.json'), 'utf8'))
  assert.equal(run.run_id, runId)
  assert.equal(run.outcome, 'ok')
  const readStep = run.steps.find((step) => step.label === 'inspect-fixture')
  const writeStep = run.steps.find((step) => step.label === 'materialize-artifact')
  assert.equal(readStep.backend, 'spark')
  assert.equal(readStep.exit_code, 0)
  assert.equal(writeStep.exit_code, 0)
  assert.equal(writeStep.verification.errors.length, 0)
  const input = await readFile(path.join(fixtureRoot, fixture.inputName), 'utf8')
  const artifact = await readFile(path.join(fixtureRoot, fixture.artifactName), 'utf8')
  assert.equal(artifact, input)
  assert.equal(createHash('sha256').update(input).digest('hex'), fixture.inputHash)
  const output = await readFile(path.join(fixtureRoot, runId, 'inspect-fixture.stdout'), 'utf8')
  assert.ok(
    output.includes(input.trim()),
    'Mentu did not record the read challenge in its actual step output'
  )
  const invocations = (await readFile(path.join(fixtureRoot, 'pi-invocations.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map(JSON.parse)
  assert.equal(
    invocations.filter((entry) => entry.kind === 'agent').length,
    1,
    'The UI must use exactly one native Pi session'
  )
  const proof = assertLiveReadProof(exchanges, {
    inputName: fixture.inputName,
    input,
    workspace: fixture.workspace
  })
  await attempt.caseResult('ui-launched-mentu-read-only-tool', 'passed', { runId, proof })
  await attempt.caseResult('deterministic-artifact-verification', 'passed', {
    runId,
    sha256: fixture.inputHash,
    verification: writeStep.verification,
    warnings: run.steps.flatMap((step) => step.warnings ?? [])
  })
  return { runId, proof }
}
