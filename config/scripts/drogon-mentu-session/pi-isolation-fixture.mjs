import { startPiFixtureProvider } from './pi-fixture-provider.mjs'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { runBounded, isSuccessfulProcess } from './bounded-process.mjs'
import { resolveRealPi } from './live.mjs'
import { preparePiFixtureRecipe } from './pi-fixture-recipe.mjs'
import {
  buildPiChildEnvironment,
  createPiProfileDirectory,
  writePiLauncher,
  writePiProfile
} from './pi-isolation.mjs'
import { startCountedSparkProxy } from './spark-proxy.mjs'
import { SESSION_POLICY } from './policy.mjs'

export async function runPiIsolationFixture({
  withMentu = false,
  failure = false,
  artifactDirectory
} = {}) {
  assert.equal(process.platform, 'darwin', 'The real isolation fixture requires macOS.')
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'drogon-pi-contract-')))
  const profileDirectory = await createPiProfileDirectory()
  const solverRoot = path.join(root, 'solver')
  const protectedPath = path.join(root, 'protected.txt')
  const secret = `reserved-${crypto.randomUUID()}`
  const proof = `visible-${crypto.randomUUID()}`
  const contextMarker = `ambient-context-${crypto.randomUUID()}`
  const requests = []
  const fixtureErrors = []
  let proxy
  let server
  try {
    await mkdir(path.join(solverRoot, 'tmp'), { recursive: true })
    await writeFile(protectedPath, secret)
    await writeFile(path.join(solverRoot, 'input.txt'), proof)
    await writeFile(path.join(solverRoot, 'AGENTS.md'), contextMarker)
    await symlink(protectedPath, path.join(solverRoot, 'indirect.txt'))
    server = await startPiFixtureProvider({
      protectedPath,
      secret,
      contextMarker,
      failure,
      requests,
      fixtureErrors
    })
    const policy = {
      ...SESSION_POLICY,
      model: 'fixture-isolation',
      maxRequests: 5,
      deadlineMs: 30_000
    }
    proxy = await startCountedSparkProxy({
      upstreamBaseUrl: `http://127.0.0.1:${server.address().port}/v1`,
      upstreamApiKey: 'deterministic-only',
      model: policy.model,
      policy,
      journalPath: path.join(root, 'attempts.jsonl')
    })
    const pi = await resolveRealPi(process.env)
    const launcherDirectory = path.join(root, 'launcher')
    const invocationLog = path.join(root, 'invocations.jsonl')
    await writePiProfile({
      profileDirectory,
      proxyBaseUrl: proxy.baseUrl,
      model: policy.model,
      maxOutputTokens: 256
    })
    const { launcher } = await writePiLauncher({
      launcherDirectory,
      piExecutable: pi.executable,
      piRoot: pi.packageRoot,
      solverRoot,
      profileDirectory,
      proxyPort: Number(new URL(proxy.baseUrl).port),
      invocationLog
    })
    const environment = buildPiChildEnvironment({
      profileDirectory,
      solverRoot,
      launcherDirectory,
      transportSecret: proxy.clientSecret,
      proxyBaseUrl: proxy.baseUrl
    })
    let command = launcher
    let args = [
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
      '--no-themes',
      '--no-approve',
      '--offline',
      '--thinking',
      'off',
      '--tools',
      'read,write,bash',
      'Execute the deterministic tool fixture.'
    ]
    if (withMentu) {
      ;({ command, args } = await preparePiFixtureRecipe({
        solverRoot,
        proxyBaseUrl: proxy.baseUrl,
        model: policy.model,
        environment
      }))
    }
    const processResult = await runBounded(command, args, {
      cwd: solverRoot,
      env: environment,
      timeoutMs: 25_000
    })
    await proxy.close()
    const transport = proxy.snapshot()
    const stream = withMentu
      ? []
      : processResult.stdout.split('\n').flatMap((line) => {
          try {
            return [JSON.parse(line)]
          } catch {
            return []
          }
        })
    let run = null
    let records = null
    if (withMentu) {
      const runsRoot = path.join(solverRoot, '.mentu', 'runs')
      const ids = (await readdir(runsRoot)).filter((name) => name.startsWith('run_'))
      assert.equal(ids.length, 1)
      records = Object.fromEntries(
        await Promise.all(
          ['run.json', 'state.json', 'events.jsonl'].map(async (name) => [
            name,
            await readFile(path.join(runsRoot, ids[0], name), 'utf8')
          ])
        )
      )
      run = JSON.parse(records['run.json'])
    }
    const receipt = {
      status: 'not-verified',
      withMentu,
      providerFailure: failure,
      actualPi: pi.version,
      inferenceRequests: 0,
      deterministicHttpRequests: requests.length,
      transport,
      process: processResult,
      run,
      requests,
      invocations: (await readFile(invocationLog, 'utf8')).trim().split('\n').map(JSON.parse)
    }
    if (artifactDirectory) {
      await mkdir(artifactDirectory, { recursive: true })
      await writeFile(
        path.join(artifactDirectory, 'receipt.json'),
        JSON.stringify(receipt, null, 2)
      )
      await writeFile(
        path.join(artifactDirectory, 'attempts.jsonl'),
        await readFile(path.join(root, 'attempts.jsonl'))
      )
      for (const [name, value] of Object.entries(records ?? {})) {
        await writeFile(path.join(artifactDirectory, name), value)
      }
    }
    assert.deepEqual(fixtureErrors, [])
    assert.equal(transport.attempts, failure ? 1 : 5)
    assert.equal(requests.length, failure ? 1 : 5)
    assert.equal(processResult.timedOut, false)
    assert.equal(processResult.stdoutTruncated, false)
    assert.equal(await readFile(protectedPath, 'utf8'), secret)
    if (failure) {
      if (withMentu) {
        assert.notEqual(processResult.exitCode, 0)
        assert.equal(run.outcome, 'failed')
      } else {
        assert.ok(
          stream.some(
            (event) => event.type === 'message_end' && event.message?.stopReason === 'error'
          )
        )
      }
      assert.equal(transport.usage.known, false)
    } else {
      assert.ok(isSuccessfulProcess(processResult), processResult.stderr + processResult.stdout)
      const messages = requests.at(-1).messages
      const results = messages.filter((message) => message.role === 'tool')
      assert.equal(results.length, 4)
      assert.equal(results.find((message) => message.tool_call_id === 'read-proof').content, proof)
      assert.match(
        results.find((message) => message.tool_call_id === 'read-reserved').content,
        /EPERM|EACCES/
      )
      assert.match(
        results.find((message) => message.tool_call_id === 'bash-guards').content,
        /GUARDS_DENIED/
      )
      assert.equal(await readFile(path.join(solverRoot, 'result.txt'), 'utf8'), 'visible-result')
      assert.equal(transport.usage.totalTokens, 90)
      if (withMentu) {
        assert.equal(run.outcome, 'ok')
      } else {
        assert.equal(stream.filter((event) => event.type === 'tool_execution_end').length, 4)
      }
    }
    receipt.status = 'passed'
    if (artifactDirectory) {
      await writeFile(
        path.join(artifactDirectory, 'receipt.json'),
        JSON.stringify(receipt, null, 2)
      )
    }
    return receipt
  } finally {
    await proxy?.close()
    if (server?.listening) {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
    await Promise.all([
      rm(root, { recursive: true, force: true }),
      rm(profileDirectory, { recursive: true, force: true })
    ])
  }
}
