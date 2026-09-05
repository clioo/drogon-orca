import { test } from './helpers/orca-app'
import { runMentuRecoveryJourney } from './helpers/drogon-session-mentu-recovery'
import { writeE2EResult } from './helpers/drogon-session-mentu'
import { runMentuSessionPersistenceJourney } from './helpers/drogon-session-mentu-persistence'

test.use({
  launchEnv: {
    OPENAI_API_KEY: undefined,
    ANTHROPIC_API_KEY: undefined,
    GOOGLE_API_KEY: undefined,
    GEMINI_API_KEY: undefined,
    MENTU_API_KEY: undefined
  }
})

test('preserves a deliberate verification failure through explicit UI retry', async ({
  orcaPage,
  electronApp
}, info) => {
  try {
    await runMentuRecoveryJourney(orcaPage, electronApp, info)
  } catch (error) {
    await writeE2EResult({
      cases: [{ id: 'verification-failure-and-ui-retry', status: 'failed', error: String(error) }]
    })
    throw error
  }
})

test('keeps two session drafts isolated across themes, reload and a full app restart', async ({
  testRepoPath
}, info) => {
  test.setTimeout(180_000)
  await runMentuSessionPersistenceJourney(testRepoPath, info)
})
