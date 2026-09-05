import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import { startCountedSparkProxy } from './drogon-mentu-session/spark-proxy.mjs'
import { buildPiModelsConfig } from './drogon-mentu-session/pi-isolation.mjs'
import { SESSION_POLICY } from './drogon-mentu-session/policy.mjs'

export function buildOrcaPiProfile(baseUrl, secret) {
  const models = buildPiModelsConfig({
    proxyBaseUrl: baseUrl,
    model: SESSION_POLICY.model,
    maxOutputTokens: 32768
  })
  const provider = models.providers.spark
  provider.apiKey = secret
  provider.compat.thinkingFormat = 'qwen-chat-template'
  provider.models[0].reasoning = true
  provider.models[0].contextWindow = 131072
  return models
}

export function buildOrcaPiArguments(hooksDirectory) {
  return [
    '--provider',
    'spark',
    '--model',
    SESSION_POLICY.model,
    '--thinking',
    'off',
    '--no-extensions',
    '--extension',
    path.join(hooksDirectory, 'orca-agent-status.ts'),
    '--extension',
    path.join(hooksDirectory, 'orca-titlebar-spinner.ts'),
    '--no-prompt-templates',
    '--offline'
  ]
}

export async function serveOrcaPiTransport(reportRoot) {
  const root = path.resolve(reportRoot)
  await mkdir(root, { recursive: false, mode: 0o700 })
  const profile = path.join(root, 'profile')
  await mkdir(profile, { mode: 0o700 })
  const policy = {
    ...SESSION_POLICY,
    maxRequests: 1024,
    maxConcurrent: 2,
    maxOutputTokens: 32768,
    maxRequestInputBytes: 1024 * 1024,
    maxCumulativeInputBytes: 512 * 1024 * 1024,
    deadlineMs: 90 * 60 * 1000
  }
  const transport = await startCountedSparkProxy({
    upstreamBaseUrl: 'http://100.85.64.21:9292/v1',
    upstreamApiKey: 'local',
    model: policy.model,
    policy,
    journalPath: path.join(root, 'requests.jsonl')
  })
  const save = async (name, data, directory = root) =>
    writeFile(path.join(directory, name), `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 })
  try {
    await save(
      'models.json',
      buildOrcaPiProfile(transport.baseUrl, transport.clientSecret),
      profile
    )
    await save('auth.json', {}, profile)
    await save(
      'settings.json',
      {
        defaultProvider: 'spark',
        defaultModel: policy.model,
        defaultThinkingLevel: 'off',
        retry: { enabled: false, maxRetries: 0 },
        compaction: { enabled: false },
        packages: [],
        extensions: [],
        skills: []
      },
      profile
    )
    const manifest = {
      profile,
      model: policy.model,
      upstream: 'http://100.85.64.21:9292/v1',
      baseUrl: transport.baseUrl,
      startedAt: new Date().toISOString(),
      policy,
      piEnvironment: { PI_CODING_AGENT_DIR: profile, PI_OFFLINE: '1', PI_TELEMETRY: '0' },
      piArguments: buildOrcaPiArguments(path.join(os.homedir(), '.pi', 'agent', 'extensions'))
    }
    await save('manifest.json', manifest)
    console.log(JSON.stringify(manifest))
    await new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer)
        resolve()
      }
      const timer = setTimeout(finish, policy.deadlineMs)
      process.once('SIGTERM', finish)
      process.once('SIGINT', finish)
    })
  } finally {
    await transport.close()
    await save('result.json', { ...transport.snapshot(), stoppedAt: new Date().toISOString() })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) {
    throw new Error('Provide a fresh report directory; existing attempts are never overwritten.')
  }
  await serveOrcaPiTransport(process.argv[2])
}
