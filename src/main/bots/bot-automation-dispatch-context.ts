import type { Automation } from '../../shared/automations-types'
import { buildDrogonBotOperatingPrompt } from '../../shared/drogon-bot-prompt'
import type { Store } from '../persistence'

type BotDispatchStore = Pick<Store, 'getBot'>

/** Resolves current Bot context at dispatch time so rotating sessions never freeze its identity. */
export function resolveBotAutomationDispatchContext(
  store: BotDispatchStore,
  automation: Automation
): Automation {
  if (!automation.botId) {
    return automation
  }
  const bot = store.getBot(automation.botId)
  const responsibility = bot?.responsibilities.find(
    (candidate) =>
      candidate.kind === 'scheduled' &&
      candidate.trigger.kind === 'scheduled' &&
      candidate.trigger.automationId === automation.id
  )
  if (!bot || !responsibility) {
    return automation
  }
  return {
    ...automation,
    agentId: bot.harnessPolicy.defaultHarness,
    prompt: buildDrogonBotOperatingPrompt(bot, responsibility)
  }
}
