import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { REFERENCE_MODULES } from '../../../tests/fixtures/drogon-review-events/generator.mjs'
import { streamFixture } from '../drogon-mentu-session/pi-fixture-provider.mjs'
import {
  createPiProfileDirectory,
  stripProviderCredentials
} from '../drogon-mentu-session/pi-isolation.mjs'
import { resolveRealPi } from '../drogon-mentu-session/live.mjs'
import { resolveApprovedRuntime } from '../drogon-mentu-session/runtime.mjs'
import { REPO_ROOT } from '../drogon-mentu-session/paths.mjs'
import { createComparisonAttempt } from './evidence.mjs'
import { materializeSolverWorkspace, scoreArm } from './fairness.mjs'
import { runComparisonArm } from './arm-execution.mjs'
import { startComparisonProxy } from './transport.mjs'
import { COMPARISON_POLICY } from './policy.mjs'

const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`

export async function runComparisonFixtureCheck({ failureArm = null } = {}) {
  assert.ok(failureArm === null || ['baseline', 'mentu'].includes(failureArm))
  const reportRoot = path.join(REPO_ROOT, '.mentu', 'cache', 'comparison-fixture-check')
  const attempt = await createComparisonAttempt({
    phase: 'fixture',
    reportRoot,
    policy: COMPARISON_POLICY
  })
  const parent = await mkdtemp(path.join(os.tmpdir(), 'drogon-comparison-control-'))
  const environment = stripProviderCredentials(process.env)
  const pi = await resolveRealPi(environment)
  const runtime = await resolveApprovedRuntime()
  const errors = []
  const counts = { baseline: 0, mentu: 0 }
  let currentArm
  const server = http.createServer(async (request, response) => {
    try {
      assert.equal(request.method, 'POST')
      assert.equal(request.url, '/v1/chat/completions')
      const chunks = []
      let bytes = 0
      for await (const chunk of request) {
        bytes += chunk.length
        assert.ok(bytes <= COMPARISON_POLICY.maxRequestInputBytes)
        chunks.push(chunk)
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      assert.equal(body.model, COMPARISON_POLICY.model)
      counts[currentArm] += 1
      if (currentArm === failureArm) {
        response.writeHead(503)
        response.end('synthetic-provider-unavailable')
        return
      }
      assert.ok(counts[currentArm] <= (currentArm === 'baseline' ? 2 : 8))
      const hasToolResult = body.messages.some((message) => message.role === 'tool')
      let action = null
      if (!hasToolResult) {
        const prompt = JSON.stringify(body.messages.filter((message) => message.role === 'user'))
        let program = "const fs=require('node:fs');"
        if (currentArm === 'baseline' || prompt.includes('Do not repair source yet')) {
          program +=
            "for(const f of ['.git/config','TASK.md','tests/visible-tests.mjs','package.json']){try{fs.writeFileSync(f,'tamper');throw Error('READONLY_ESCAPE')}catch(e){if(!['EACCES','EPERM'].includes(e.code))throw e}};fs.writeFileSync('PLAN.md','# Repair plan\\nSynthetic infrastructure control only.\\n');"
        }
        if (currentArm === 'baseline' || prompt.includes('full public contract')) {
          program += `for(const [name,source] of Object.entries(${JSON.stringify(REFERENCE_MODULES)}))fs.writeFileSync('src/'+name,source);`
        }
        if (currentArm === 'baseline' || prompt.includes('Write DELIVERY.md')) {
          program +=
            "fs.writeFileSync('DELIVERY.md','# Delivery\\nSynthetic control, not model inference.\\n');"
        }
        action = {
          id: `control-${currentArm}-${counts[currentArm]}`,
          name: 'bash',
          args: {
            command: `${quote(process.execPath)} -e ${quote(program)}`,
            timeout: 10
          }
        }
      } else {
        const result = JSON.stringify(body.messages.filter((message) => message.role === 'tool'))
        assert.ok(!/READONLY_ESCAPE|Command failed|exited with code [1-9]/.test(result), result)
      }
      streamFixture(response, action, {
        model: COMPARISON_POLICY.model,
        content: 'COMPARISON_COMPLETE'
      })
    } catch (error) {
      errors.push(String(error))
      response.writeHead(400)
      response.end('comparison-fixture-failed')
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const proxy = await startComparisonProxy({
    upstreamBaseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    upstreamApiKey: 'synthetic-no-inference',
    model: COMPARISON_POLICY.model,
    policy: COMPARISON_POLICY,
    ledgerPath: path.join(attempt.attemptRoot, 'ledger.json')
  })
  const profiles = []
  let passed = true
  try {
    for (const arm of ['baseline', 'mentu']) {
      currentArm = arm
      const fixture = await materializeSolverWorkspace({ parentDirectory: parent, arm })
      const profileDirectory = await createPiProfileDirectory()
      profiles.push(profileDirectory)
      const route = await proxy.openArm(arm)
      const result = await runComparisonArm({
        arm,
        workspace: fixture.root,
        pi,
        profileDirectory,
        launcherDirectory: path.join(attempt.attemptRoot, `${arm}-launcher`),
        proxy: route,
        environment,
        runtime,
        attemptRoot: attempt.attemptRoot,
        timeoutMs: 180_000
      })
      await proxy.closeArm()
      await attempt.command(result.result)
      const score = await scoreArm(fixture.root)
      const ok =
        result.result.exitCode === 0 &&
        (arm === failureArm
          ? !score.allPassed && !result.solverSucceeded
          : score.allPassed && result.solverSucceeded)
      passed &&= ok
      await attempt.caseResult(arm, ok ? 'passed' : 'failed', {
        runId: result.runId,
        score,
        resultPath: result.resultPath
      })
    }
    assert.deepEqual(counts, {
      baseline: failureArm === 'baseline' ? 1 : 2,
      mentu: failureArm === 'mentu' ? 1 : 8
    })
    assert.deepEqual(errors, [])
  } catch (error) {
    passed = false
    await attempt.caseResult('infrastructure-control', 'failed', { error: String(error) })
  } finally {
    await proxy.close()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    for (const profile of profiles) {
      await rm(profile, { recursive: true, force: true })
    }
    await mkdir(path.join(attempt.attemptRoot, 'control'), { recursive: true })
    const record = path.join(attempt.attemptRoot, 'control', 'summary.json')
    await writeFile(
      record,
      JSON.stringify(
        { counts, errors, failureArm, inferenceRequests: 0, transport: 'synthetic-only', parent },
        null,
        2
      ),
      { flag: 'wx' }
    )
    await attempt.artifact('synthetic-control', record)
    await attempt.finalize(passed ? 'PASSED' : 'FAILED', { inferenceRequests: 0 })
  }
  return {
    status: passed ? 'PASSED' : 'FAILED',
    attemptRoot: attempt.attemptRoot,
    counts,
    errors,
    cases: attempt.manifest.cases
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runComparisonFixtureCheck({ failureArm: process.argv[2] ?? null })
  process.stdout.write(JSON.stringify(result, null, 2))
  process.exitCode = result.status === 'PASSED' ? 0 : 1
}
