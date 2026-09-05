import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import path from 'node:path'
import { resolveApprovedRuntime } from './runtime.mjs'
import { runBounded, isSuccessfulProcess } from './bounded-process.mjs'
import { stripProviderCredentials } from './pi-isolation.mjs'
import { REPO_ROOT } from './paths.mjs'
import { NODE_TESTS } from './deterministic.mjs'

// Implementation is complete; this checkpoint verifies it without re-authoring or inference.
const files = [
  'config/scripts/drogon-mentu-session-validation.mjs',
  'config/scripts/drogon-spark-mentu-comparison.mjs',
  'tests/e2e/drogon-session-mentu.spec.ts',
  'tests/e2e/drogon-session-mentu-spark.spec.ts',
  'tests/e2e/drogon-spark-mentu-comparison.spec.ts'
]
for (const file of files) {
  await access(path.join(REPO_ROOT, file))
}
const runtime = await resolveApprovedRuntime({ root: REPO_ROOT })
const result = await runBounded(process.execPath, ['--test', ...NODE_TESTS], {
  cwd: REPO_ROOT,
  env: stripProviderCredentials(process.env),
  timeoutMs: 180_000,
  maxOutputBytes: 1_000_000
})
process.stdout.write(result.stdout)
process.stderr.write(result.stderr)
assert.ok(isSuccessfulProcess(result), 'Acceptance harness tests failed')
assert.equal(result.stdoutTruncated, false)
assert.equal(result.stderrTruncated, false)
process.stdout.write(`Verified acceptance harness with Mentu ${runtime.revision}; no inference.\n`)
