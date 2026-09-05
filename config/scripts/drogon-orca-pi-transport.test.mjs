import test from 'node:test'
import assert from 'node:assert/strict'
import { buildOrcaPiProfile, buildOrcaPiArguments } from './drogon-orca-pi-transport.mjs'
import path from 'node:path'

test('Orca workers use one local model with explicit Qwen control and streaming usage', () => {
  const config = buildOrcaPiProfile('http://127.0.0.1:12345', 'test-secret')
  assert.deepEqual(Object.keys(config.providers), ['spark'])
  const provider = config.providers.spark
  assert.equal(provider.baseUrl, 'http://127.0.0.1:12345/v1')
  assert.equal(provider.apiKey, 'test-secret')
  assert.equal(provider.api, 'openai-completions')
  assert.equal(provider.compat.thinkingFormat, 'qwen-chat-template')
  assert.equal(provider.compat.supportsUsageInStreaming, true)
  assert.equal(provider.models[0].id, 'qwen3.6-35b-a3b-nvfp4-fast')
  assert.equal(provider.models[0].contextWindow, 131072)
  assert.equal(provider.models[0].maxTokens, 32768)
})

test('isolated Pi keeps Orca lifecycle hooks and normal project context enabled', () => {
  const args = buildOrcaPiArguments(path.join('test', 'extensions'))
  assert.ok(args.includes('--no-extensions'))
  assert.ok(args.includes(path.join('test', 'extensions', 'orca-agent-status.ts')))
  assert.ok(args.includes(path.join('test', 'extensions', 'orca-titlebar-spinner.ts')))
  assert.equal(args.includes('--no-context-files'), false)
  assert.equal(args.includes('--no-skills'), false)
  assert.equal(args[args.indexOf('--provider') + 1], 'spark')
})
