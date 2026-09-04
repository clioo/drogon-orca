import { describe, expect, it } from 'vitest'
import {
  assertAtMostOneScheduledResponsibility,
  normalizeDrogonBot,
  normalizeDrogonBotRecipeLink,
  linkDrogonBotMentuRun
} from './drogon-bot-contract'
import { rotateDrogonBotSession } from './drogon-bot-session'

function bot() {
  const normalized = normalizeDrogonBot({
    id: 'bot-1',
    characterPreset: 'tyrion',
    displayIdentity: { displayName: 'Archivist', handle: '@archive', title: 'Keeper' },
    harnessPolicy: { defaultHarness: 'codex', explicitModel: 'gpt-5.5' },
    instructions: 'Keep context concise.',
    memories: ['The team prefers small changes.'],
    responsibilities: [],
    currentSession: null,
    createdAt: 1,
    updatedAt: 1
  })
  if (!normalized) {
    throw new Error('test bot was not normalized')
  }
  return normalized
}

describe('Drogon Bot contract', () => {
  it('keeps a typed identity and separates default harness from explicit model', () => {
    const normalized = bot()
    expect(normalized.id).toBe('bot-1')
    expect(normalized.harnessPolicy).toEqual({ defaultHarness: 'codex', explicitModel: 'gpt-5.5' })
    expect(normalized.characterPreset).toBe('tyrion')
  })

  it('rotates a session without changing Bot identity', () => {
    const rotated = rotateDrogonBotSession(bot(), {
      sessionId: 'session-2',
      harness: 'claude',
      model: 'sonnet',
      startedAt: 2
    })
    expect(rotated.id).toBe('bot-1')
    expect(rotated.currentSession?.sessionId).toBe('session-2')
    expect(rotated.currentSession?.harness).toBe('claude')
  })

  it('enforces one proactive scheduled responsibility', () => {
    const responsibility = {
      id: 'r1',
      name: 'Daily',
      instructions: 'Run daily',
      kind: 'scheduled' as const,
      trigger: { kind: 'scheduled' as const, automationId: 'a1' },
      enabled: true,
      recipe: null,
      createdAt: 1,
      updatedAt: 1
    }
    expect(() =>
      assertAtMostOneScheduledResponsibility([responsibility, { ...responsibility, id: 'r2' }])
    ).toThrow('only one scheduled')
  })

  it('preserves actual Mentu recipe/run/evidence identifiers', () => {
    expect(
      normalizeDrogonBotRecipeLink({
        recipeRef: 'recipes/release-check.json',
        runId: 'run-17',
        evidencePath: '.mentu/runs/run-17/evidence.json'
      })
    ).toEqual({
      recipeRef: 'recipes/release-check.json',
      runId: 'run-17',
      evidencePath: '.mentu/runs/run-17/evidence.json'
    })
  })

  it('links only a real Mentu run record and leaves unavailable evidence unlinked', () => {
    const result = {
      run: { value: { run_id: 'run_1', recipe_name: 'release', recipe_ref: 'release.json' } }
    } as Parameters<typeof linkDrogonBotMentuRun>[0]
    expect(linkDrogonBotMentuRun(result, '.mentu/runs/run_1/run.json')).toEqual({
      recipeRef: 'release.json',
      runId: 'run_1',
      evidencePath: '.mentu/runs/run_1/run.json'
    })
    expect(
      linkDrogonBotMentuRun({ status: 'unavailable' } as Parameters<
        typeof linkDrogonBotMentuRun
      >[0])
    ).toBeNull()
  })
})
