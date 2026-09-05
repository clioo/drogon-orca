import { test } from './helpers/orca-app'
import { runMentuRecoveryJourney } from './helpers/drogon-session-mentu-recovery'

test.use({
  launchEnv: {
    OPENAI_API_KEY: undefined,
    ANTHROPIC_API_KEY: undefined,
    GOOGLE_API_KEY: undefined,
    GEMINI_API_KEY: undefined,
    MENTU_API_KEY: undefined
  }
})

test('real failed verification survives explicit retry and renderer reload', async ({
  orcaPage,
  electronApp
}, info) => {
  test.skip(process.env.DROGON_MENTU_RECOVERY_E2E !== '1', 'Opt-in real pinned Mentu recovery test')
  test.skip(
    process.platform !== 'darwin' || process.arch !== 'arm64',
    'Pinned runtime targets Apple Silicon'
  )
  await runMentuRecoveryJourney(orcaPage, electronApp, info)
})
