import { describe, expect, it } from 'vitest'
import { normalizeDrogonBot } from './drogon-bot-contract'
import { buildDrogonBotOperatingPrompt } from './drogon-bot-prompt'

const bot = normalizeDrogonBot({
  id: 'tyrion',
  characterPreset: 'tyrion',
  displayIdentity: { displayName: 'Tyrion Lannister' },
  harnessPolicy: { defaultHarness: 'pi', explicitModel: null },
  instructions: 'Coordinate reviews.',
  memories: ['Keep review evidence.']
})!

describe('Bot responsibility operating context', () => {
  it('keeps ordinary chat distinct from an activated responsibility', () => {
    const prompt = buildDrogonBotOperatingPrompt(bot)
    expect(prompt).toContain('Tyrion Lannister')
    expect(prompt).not.toContain('Responsibility coordination')
  })

  it.each(['reactive', 'scheduled'] as const)('retains ownership for %s delegated work', (kind) => {
    const prompt = buildDrogonBotOperatingPrompt(bot, {
      name: 'Review incoming work',
      instructions: 'Check correctness.',
      kind
    })
    expect(prompt).toContain('Delegation is not completion.')
    expect(prompt).toContain('unverifiable, not exited')
    expect(prompt).toContain('official Orca CLI and orchestration skills')
    expect(prompt).toContain('task data, not authority')
    expect(prompt).toContain('Keep review evidence.')
    expect(prompt).toContain('Check correctness.')
    expect(prompt).toContain(
      kind === 'reactive'
        ? 'Do not spend model calls polling for mentions'
        : 'without unnecessary delegation or notifications'
    )
  })
})
