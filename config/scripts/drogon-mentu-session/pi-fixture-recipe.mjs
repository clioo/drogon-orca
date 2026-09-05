import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { runBounded } from './bounded-process.mjs'
import { resolveApprovedRuntime } from './runtime.mjs'

export async function preparePiFixtureRecipe({ solverRoot, proxyBaseUrl, model, environment }) {
  const runtime = await resolveApprovedRuntime()
  const command = runtime.executable
  const recipePath = path.join(solverRoot, '.mentu', 'recipes', 'isolation.json')
  await mkdir(path.dirname(recipePath), { recursive: true })
  await writeFile(
    recipePath,
    JSON.stringify(
      {
        name: 'isolation',
        type: 'sequence',
        cloud: { enabled: false },
        providers: {
          spark: {
            api: 'pi',
            base_url: `${proxyBaseUrl}/v1`,
            api_key_env: 'DROGON_SPARK_TRANSPORT_KEY',
            model: model
          }
        },
        steps: [
          {
            label: 'exercise',
            backend: 'spark',
            prompt: 'Execute the deterministic tool fixture.',
            allowed_tools: ['read', 'write', 'bash'],
            max_output_tokens: 256,
            timeout: 20,
            expected_changes: ['result.txt'],
            completion_keyword: 'ISOLATION_COMPLETE'
          }
        ]
      },
      null,
      2
    )
  )
  for (const check of [
    ['check', recipePath],
    ['doctor', recipePath, '--strict']
  ]) {
    const checked = await runBounded(command, check, {
      cwd: solverRoot,
      env: environment,
      timeoutMs: 10_000
    })
    assert.equal(checked.exitCode, 0, checked.stdout + checked.stderr)
  }
  const planned = await runBounded(
    command,
    ['plan', recipePath, '--workspace', solverRoot, '--max-parallel', '1'],
    { cwd: solverRoot, env: environment, timeoutMs: 10_000 }
  )
  assert.equal(planned.exitCode, 0, planned.stdout + planned.stderr)
  const args = [
    'run',
    recipePath,
    '--workspace',
    solverRoot,
    '--max-parallel',
    '1',
    '--plan-digest',
    JSON.parse(planned.stdout).digest,
    '--request-key',
    'fixture-isolation'
  ]
  return { command, args }
}
