import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { validatePiProfileDirectory } from '../drogon-mentu-session/pi-isolation.mjs'
import { buildSparkGenerationModelsConfig } from '../drogon-spark-generation-preflight.mjs'
import { COMPARISON_GENERATION_PROFILE_V2 } from './policy.mjs'

export async function writeComparisonGenerationProfile({
  profileDirectory,
  proxyBaseUrl,
  profile = COMPARISON_GENERATION_PROFILE_V2
}) {
  if (
    profile.model !== COMPARISON_GENERATION_PROFILE_V2.model ||
    profile.contextWindow !== COMPARISON_GENERATION_PROFILE_V2.contextWindow ||
    profile.maxOutputTokens !== COMPARISON_GENERATION_PROFILE_V2.maxOutputTokens ||
    profile.reasoning !== COMPARISON_GENERATION_PROFILE_V2.reasoning ||
    profile.thinkingFormat !== 'qwen-chat-template' ||
    profile.thinkingCli !== COMPARISON_GENERATION_PROFILE_V2.thinkingCli
  ) {
    throw new Error('Comparison v2 profile writer received an unapproved generation profile.')
  }
  const directory = await validatePiProfileDirectory(profileDirectory)
  await mkdir(path.join(directory, 'sessions'), { recursive: true, mode: 0o700 })
  const modelConfig = buildSparkGenerationModelsConfig({
    proxyBaseUrl,
    model: profile.model,
    maxOutputTokens: profile.maxOutputTokens,
    contextWindow: profile.contextWindow,
    explicitQwenControl: true
  })
  const files = {
    'models.json': modelConfig,
    'settings.json': {
      retry: { enabled: false, maxRetries: 0, provider: { maxRetries: 0, timeoutMs: 900_000 } },
      compaction: { enabled: false },
      packages: [],
      extensions: [],
      skills: []
    },
    'auth.json': {}
  }
  for (const [name, value] of Object.entries(files)) {
    await writeFile(path.join(directory, name), `${JSON.stringify(value, null, 2)}\n`, {
      mode: 0o600
    })
  }
  return { directory, modelConfig }
}
