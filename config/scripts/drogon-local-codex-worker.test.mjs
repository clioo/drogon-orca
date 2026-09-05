import assert from 'node:assert/strict'
import test from 'node:test'
import { SPARK_MODEL, workerArguments } from './drogon-local-codex-worker.mjs'

test('pins the provider and model without relying on profile loading', () => {
  const args = workerArguments({ cwd: '/tmp/fixture', baseUrl: 'http://127.0.0.1:1234/v1' })
  assert.equal(args[args.indexOf('--model') + 1], SPARK_MODEL)
  assert.ok(args.includes('model_provider="dgx_spark"'))
  assert.ok(args.includes('--ignore-user-config'))
  assert.ok(!args.includes('--profile'))
  assert.ok(args.some((arg) => arg.includes('requires_openai_auth=false')))
  assert.ok(args.some((arg) => arg.includes('request_max_retries=0')))
  assert.ok(args.includes('features.multi_agent=false'))
  assert.ok(args.includes('sandbox_workspace_write.network_access=false'))
  assert.equal(args[args.indexOf('--sandbox') + 1], 'workspace-write')
})

test('refuses any route except the local recording proxy', () => {
  for (const baseUrl of ['https://api.openai.com/v1', 'http://100.85.64.21:9292/v1']) {
    assert.throws(() => workerArguments({ cwd: '/tmp/fixture', baseUrl }))
  }
})
