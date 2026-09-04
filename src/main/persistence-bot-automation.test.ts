import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore, makeRepo, readDataFile, testState } from './persistence-test-harness'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plaintext: string) => Buffer.from(`encrypted:${plaintext}`, 'utf-8'),
    decryptString: (ciphertext: Buffer) => ciphertext.toString('utf-8').slice('encrypted:'.length)
  }
}))

vi.mock('./telemetry/client', () => ({ track: vi.fn() }))
vi.mock('./telemetry/cohort-classifier', () => ({
  getCohortAtEmit: () => ({ nth_repo_added: 1 })
}))

describe('Bot-owned automation persistence', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'drogon-bot-automation-'))
  })

  afterEach(() => {
    rmSync(testState.dir, { recursive: true, force: true })
  })

  it('persists the optional Bot owner on the existing Orca automation record', async () => {
    const store = await createStore()
    store.addRepo(makeRepo())
    const bot = store.createBot({
      characterPreset: 'none',
      displayIdentity: { displayName: 'Watcher', handle: null, title: null },
      harnessPolicy: { defaultHarness: 'codex', explicitModel: null },
      instructions: 'Watch the repository.',
      memories: []
    })
    const automation = store.createAutomation({
      name: 'Daily watch',
      prompt: 'Inspect the repository.',
      agentId: 'codex',
      projectId: 'r1',
      workspaceMode: 'new_per_run',
      timezone: 'UTC',
      rrule: 'FREQ=DAILY',
      dtstart: 1,
      botId: bot.id
    })
    store.flush()

    expect(automation.botId).toBe(bot.id)
    expect((readDataFile() as { automations: { botId?: string }[] }).automations[0]?.botId).toBe(
      bot.id
    )
  })

  it('removes the Bot responsibility projection when its global automation is deleted', async () => {
    const store = await createStore()
    store.addRepo(makeRepo())
    const bot = store.createBot({
      characterPreset: 'none',
      displayIdentity: { displayName: 'Steward', handle: null, title: null },
      harnessPolicy: { defaultHarness: 'codex', explicitModel: null },
      instructions: 'Keep ownership consistent.',
      memories: []
    })
    const automation = store.createAutomation({
      name: 'Daily stewardship',
      prompt: 'Inspect the repository.',
      agentId: 'codex',
      projectId: 'r1',
      workspaceMode: 'new_per_run',
      timezone: 'UTC',
      rrule: 'FREQ=DAILY',
      dtstart: 1,
      botId: bot.id
    })
    store.updateBot(bot.id, {
      responsibilities: [
        {
          id: 'responsibility-1',
          name: 'Daily stewardship',
          instructions: 'Inspect the repository.',
          kind: 'scheduled',
          trigger: { kind: 'scheduled', automationId: automation.id },
          enabled: true,
          recipe: null,
          createdAt: 1,
          updatedAt: 1
        }
      ]
    })

    store.deleteAutomation(automation.id)

    expect(store.getBot(bot.id)?.responsibilities).toHaveLength(0)
  })
})
