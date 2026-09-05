import { randomUUID, createHash } from 'node:crypto'
import { mkdir, writeFile, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { runBounded, isSuccessfulProcess } from './bounded-process.mjs'
import {
  createPiProfileDirectory,
  writePiLauncher,
  stripProviderCredentials
} from './pi-isolation.mjs'
import { resolveRealPi } from './live.mjs'
import { resolveApprovedRuntime } from './runtime.mjs'
import { SESSION_POLICY } from './policy.mjs'

const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`

export async function prepareLiveFixture(workspace, evidenceRoot, environment = process.env) {
  workspace = await realpath(workspace)
  await mkdir(evidenceRoot, { recursive: true })
  const inputName = 'drogon-live-input.txt'
  const artifactName = 'drogon-live-artifact.txt'
  const input = `read-challenge-${randomUUID()}\n`
  const inputHash = createHash('sha256').update(input).digest('hex')
  const check = `const fs=require('node:fs'),assert=require('node:assert/strict');assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync('${inputName}')).digest('hex'),'${inputHash}');`
  const verification = `${check}assert.deepEqual(fs.readFileSync('${artifactName}'),fs.readFileSync('${inputName}'));`
  const recipe = {
    name: 'Drogon Live Pi Mentu Acceptance',
    type: 'sequence',
    cloud: { enabled: false },
    description:
      'A real Pi read of an unpredictable fixture followed by hard-verified materialization.',
    providers: {
      spark: {
        api: 'pi',
        base_url: `${environment.DROGON_MENTU_TRANSPORT_URL}/v1`,
        api_key_env: 'DROGON_SPARK_TRANSPORT_KEY',
        model: SESSION_POLICY.model
      }
    },
    steps: [
      {
        label: 'inspect-fixture',
        backend: 'spark',
        allowed_tools: ['read'],
        prompt: `Use the read tool on ${inputName}. Report the exact contents, then LIVE_READ_COMPLETE. Do not write files.`,
        max_output_tokens: SESSION_POLICY.maxOutputTokens,
        timeout: 180,
        expected_changes: [],
        completion_keyword: 'LIVE_READ_COMPLETE'
      },
      {
        label: 'materialize-artifact',
        backend: 'shell',
        depends_on: ['inspect-fixture'],
        prompt: `${quote(process.execPath)} -e ${quote(`${check}fs.copyFileSync('${inputName}','${artifactName}');console.log('LIVE_ARTIFACT_COMPLETE');`)}`,
        timeout: 30,
        expected_changes: [artifactName],
        completion_keyword: 'LIVE_ARTIFACT_COMPLETE',
        verify: { commands: [`${quote(process.execPath)} -e ${quote(verification)}`] }
      }
    ]
  }
  await mkdir(path.join(workspace, '.mentu', 'recipes'), { recursive: true })
  const recipeRelative = '.mentu/recipes/live-pi-acceptance.json'
  const recipePath = path.join(workspace, recipeRelative)
  await writeFile(path.join(workspace, inputName), input, { flag: 'wx' })
  await writeFile(recipePath, JSON.stringify(recipe, null, 2), { flag: 'wx' })
  const runtime = await resolveApprovedRuntime()
  const checks = []
  for (const args of [
    ['check', recipePath],
    ['doctor', recipePath, '--strict']
  ]) {
    const result = await runBounded(runtime.executable, args, { cwd: workspace, timeoutMs: 20_000 })
    checks.push(result)
    if (!isSuccessfulProcess(result)) {
      throw new Error(result.stdout + result.stderr)
    }
  }
  for (const args of [
    ['add', inputName, recipeRelative],
    ['-c', 'commit.gpgsign=false', 'commit', '-m', 'Seed real Pi read acceptance fixture']
  ]) {
    const result = await runBounded('git', args, { cwd: workspace, timeoutMs: 20_000 })
    if (!isSuccessfulProcess(result)) {
      throw new Error(result.stderr)
    }
  }
  await mkdir(path.join(workspace, 'tmp'), { recursive: true })
  const pi = await resolveRealPi(stripProviderCredentials(environment))
  const profileDirectory = await createPiProfileDirectory()
  const launcherDirectory = path.join(evidenceRoot, 'launcher')
  const invocationLog = path.join(evidenceRoot, 'pi-invocations.jsonl')
  const shell = path.join(launcherDirectory, 'bash')
  const launcher = await writePiLauncher({
    launcherDirectory,
    piExecutable: pi.executable,
    piRoot: pi.packageRoot,
    solverRoot: workspace,
    profileDirectory,
    proxyPort: Number(new URL(environment.DROGON_MENTU_TRANSPORT_URL).port),
    invocationLog
  })
  const result = {
    shell,
    workspace,
    inputName,
    artifactName,
    inputHash,
    readPrompt: recipe.steps[0].prompt,
    recipePath,
    profileDirectory,
    launcherDirectory,
    invocationLog,
    launcher,
    runtime: { executable: runtime.executable, sha256: runtime.sha256 },
    checks
  }
  // Keep system login profiles from promoting global Pi ahead of the isolated launcher.
  await writeFile(shell, '#!/bin/sh\nexec /bin/bash --noprofile --norc "$@"\n', {
    flag: 'wx',
    mode: 0o700
  })
  await writeFile(path.join(evidenceRoot, 'fixture.json'), JSON.stringify(result, null, 2), {
    flag: 'wx',
    mode: 0o600
  })
  await writeFile(
    path.join(evidenceRoot, inputName),
    await readFile(path.join(workspace, inputName)),
    { flag: 'wx' }
  )
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await prepareLiveFixture(process.argv[2], process.argv[3])
  process.stdout.write(JSON.stringify(result))
}
