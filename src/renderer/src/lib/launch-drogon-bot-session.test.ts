// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DrogonBot } from '../../../shared/drogon-bot-contract'

const mocks = vi.hoisted(() => ({
  launchAgentInNewTab: vi.fn(),
  rotateSession: vi.fn()
}))

vi.mock('./launch-agent-in-new-tab', () => ({
  launchAgentInNewTab: mocks.launchAgentInNewTab
}))

import { launchDrogonBotSession } from './launch-drogon-bot-session'

const bot: DrogonBot = {
  id: 'bot-1',
  characterPreset: 'varys',
  displayIdentity: { displayName: 'Watcher', handle: 'watcher', title: 'Release observer' },
  harnessPolicy: { defaultHarness: 'codex', explicitModel: null },
  instructions: 'Report only verified release state.',
  memories: ['The release branch is main.'],
  responsibilities: [],
  currentSession: null,
  createdAt: 1,
  updatedAt: 1
}

const originalApi = window.api

beforeEach(() => {
  vi.clearAllMocks()
  mocks.launchAgentInNewTab.mockReturnValue({ tabId: 'tab-1' })
  mocks.rotateSession.mockResolvedValue(bot)
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: { bots: { rotateSession: mocks.rotateSession } }
  })
})

afterEach(() => {
  Object.defineProperty(window, 'api', { configurable: true, value: originalApi })
})

describe('launchDrogonBotSession', () => {
  it('opens an editable harness draft with the persistent Bot context and rotates the session', async () => {
    await launchDrogonBotSession(bot, 'repo::worktree')

    expect(mocks.launchAgentInNewTab).toHaveBeenCalledWith(
      expect.objectContaining({
        agent: 'codex',
        worktreeId: 'repo::worktree',
        promptDelivery: 'draft',
        prompt: expect.stringContaining('Report only verified release state.')
      })
    )
    expect(mocks.rotateSession).toHaveBeenCalledWith({
      id: 'bot-1',
      session: {
        sessionId: 'tab-1',
        harness: 'codex',
        model: null,
        startedAt: expect.any(Number)
      }
    })
  })

  it('does not claim a rotated session when Orca cannot launch the harness', async () => {
    mocks.launchAgentInNewTab.mockReturnValue(null)

    await expect(launchDrogonBotSession(bot, 'repo::worktree')).rejects.toThrow(
      'could not start a Bot session'
    )
    expect(mocks.rotateSession).not.toHaveBeenCalled()
  })
})
