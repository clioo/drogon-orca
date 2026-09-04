import { launchAgentInNewTab } from './launch-agent-in-new-tab'
import type { DrogonBot } from '../../../shared/drogon-bot-contract'
import { buildDrogonBotOperatingPrompt } from '../../../shared/drogon-bot-prompt'

/** Binds a Bot to Orca's existing tab/harness launch path; the Bot record is not the session. */
export async function launchDrogonBotSession(bot: DrogonBot, worktreeId: string): Promise<void> {
  const model = bot.harnessPolicy.explicitModel?.trim()
  if (model && (bot.harnessPolicy.defaultHarness !== 'pi' || !/^[A-Za-z0-9][A-Za-z0-9._/:+-]*$/.test(model))) {
    throw new Error('Use an exact provider/model ID with Pi, or keep the agent default.')
  }
  const launched = launchAgentInNewTab({
    agent: bot.harnessPolicy.defaultHarness,
    worktreeId,
    ...(model ? { agentArgs: `--model ${model}` } : {}),
    prompt: buildDrogonBotOperatingPrompt(bot),
    promptDelivery: 'draft',
    launchSource: 'tab_bar_quick_launch'
  })
  if (!launched?.tabId) {
    throw new Error('The selected harness could not start a Bot session.')
  }
  await window.api.bots.rotateSession({
    id: bot.id,
    session: {
      sessionId: launched.tabId,
      harness: bot.harnessPolicy.defaultHarness,
      model: bot.harnessPolicy.explicitModel,
      startedAt: Date.now()
    }
  })
}
