import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  buildPiChildEnvironment,
  buildPiModelsConfig,
  createPiProfileDirectory,
  writePiLauncher
} from './drogon-mentu-session/pi-isolation.mjs'
import { runBounded } from './drogon-mentu-session/bounded-process.mjs'
import { resolveRealPi } from './drogon-mentu-session/live.mjs'
import { runPiIsolationFixture } from './drogon-mentu-session/pi-isolation-fixture.mjs'

test('explicit model output settings are equal for the paired experiment', () => {
  const config = buildPiModelsConfig({
    proxyBaseUrl: 'http://127.0.0.1:1',
    model: 'fixture',
    maxOutputTokens: 8192
  })
  assert.equal(config.providers.spark.models[0].maxTokens, 8192)
})

for (const withMentu of [false, true]) {
  for (const failure of [false, true]) {
    test(
      `real ${withMentu ? 'Mentu → Pi' : 'Pi'} ${failure ? 'does not retry HTTP failure' : 'executes allowed tools and denies escapes'}`,
      {
        skip: process.platform !== 'darwin',
        timeout: 45_000
      },
      async () => {
        const receipt = await runPiIsolationFixture({ withMentu, failure })
        assert.equal(receipt.status, 'passed')
        assert.equal(receipt.inferenceRequests, 0)
      }
    )
  }
}

test('Pi child does not inherit executable injection or unrelated harness context', () => {
  const env = buildPiChildEnvironment({
    baseEnvironment: {
      NODE_OPTIONS: '--import=/private/inject.mjs',
      ORCA_WORKTREE_ID: 'private',
      HTTPS_PROXY: 'http://private',
      SAFE: 'x',
      LANG: 'en_US.UTF-8'
    },
    profileDirectory: '/profile',
    solverRoot: '/solver',
    launcherDirectory: '/launcher',
    transportSecret: 'fixture-only',
    proxyBaseUrl: 'http://127.0.0.1:1'
  })
  assert.equal(env.NODE_OPTIONS, undefined)
  assert.equal(env.ORCA_WORKTREE_ID, undefined)
  assert.equal(env.HTTPS_PROXY, undefined)
  assert.equal(env.SAFE, undefined)
  assert.equal(env.LANG, 'en_US.UTF-8')
  assert.equal(env.PI_OFFLINE, '1')
})

test(
  'real Pi version check and generated profile survive changed child TMPDIR',
  { skip: process.platform !== 'darwin', timeout: 30_000 },
  async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-launcher-test-'))
    const profileDirectory = await createPiProfileDirectory()
    t.after(() =>
      Promise.all([
        rm(root, { recursive: true, force: true }),
        rm(profileDirectory, { recursive: true, force: true })
      ])
    )
    const solverRoot = path.join(root, 'solver')
    await mkdir(path.join(solverRoot, 'tmp'), { recursive: true })
    const pi = await resolveRealPi(process.env)
    const launcherDirectory = path.join(root, 'launcher')
    const invocationLog = path.join(root, 'invocations.jsonl')
    const { launcher } = await writePiLauncher({
      launcherDirectory,
      piExecutable: pi.executable,
      piRoot: pi.packageRoot,
      solverRoot,
      profileDirectory,
      proxyPort: 1,
      invocationLog
    })
    const env = buildPiChildEnvironment({
      profileDirectory,
      solverRoot,
      launcherDirectory,
      transportSecret: 'fixture-only',
      proxyBaseUrl: 'http://127.0.0.1:1'
    })
    const version = await runBounded(launcher, ['--version'], {
      cwd: solverRoot,
      env: { ...env, PI_CODING_AGENT_DIR: undefined },
      timeoutMs: 10_000
    })
    assert.equal(version.exitCode, 0, version.stderr)
    assert.equal(version.stdout.trim(), '0.84.1')
    await writeFile(path.join(profileDirectory, 'settings.json'), '{}')
    const help = await runBounded(launcher, ['--help'], { cwd: solverRoot, env, timeoutMs: 10_000 })
    assert.equal(help.exitCode, 0, help.stderr)
    const rows = (await readFile(invocationLog, 'utf8')).trim().split('\n').map(JSON.parse)
    assert.equal(rows.length, 2)
    assert.equal(rows[0].kind, 'version')
    assert.equal(rows[1].kind, 'agent')
    const missing = await runBounded(launcher, ['--help'], {
      cwd: solverRoot,
      env: { ...env, PI_CODING_AGENT_DIR: undefined },
      timeoutMs: 10_000
    })
    assert.notEqual(missing.exitCode, 0)
    const escape = await runBounded(launcher, ['--help'], {
      cwd: solverRoot,
      env: { ...env, PI_CODING_AGENT_DIR: root },
      timeoutMs: 10_000
    })
    assert.notEqual(escape.exitCode, 0)
  }
)
