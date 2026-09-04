import type { Automation, AutomationRun } from '../../shared/automations-types'
import type {
  DrogonBot,
  DrogonBotHistoryEntry,
  DrogonBotResponsibility
} from '../../shared/drogon-bot-contract'
import type { PersistedState } from '../../shared/persisted-state-types'

export type BotResponsibilityState = Pick<
  PersistedState,
  'bots' | 'automations' | 'automationRuns' | 'botResponsibilityRuns'
>

export function migrateDrogonBotAutomationOwners(state: BotResponsibilityState): {
  state: BotResponsibilityState
  changed: boolean
} {
  const botIds = new Set((state.bots ?? []).map((bot) => bot.id))
  const responsibilityOwners = new Map<string, string>()
  for (const bot of state.bots ?? []) {
    for (const responsibility of bot.responsibilities) {
      if (responsibility.trigger.kind === 'scheduled') {
        responsibilityOwners.set(responsibility.trigger.automationId, bot.id)
      }
    }
  }
  let changed = false
  const automations = (state.automations ?? []).map((automation) => {
    if (automation.botId && !botIds.has(automation.botId)) {
      changed = true
      const { botId: _botId, ...unowned } = automation
      return unowned
    }
    if (!automation.botId) {
      const owner = responsibilityOwners.get(automation.id)
      if (owner) {
        changed = true
        return { ...automation, botId: owner }
      }
    }
    return automation
  })
  return { state: { ...state, automations }, changed }
}

export function assertBotResponsibilityOwner(
  state: BotResponsibilityState,
  botId: string
): DrogonBot {
  const bot = (state.bots ?? []).find((candidate) => candidate.id === botId)
  if (!bot) {
    throw new Error('Bot not found.')
  }
  return bot
}

export function automationBelongsToBot(automation: Automation, botId: string): boolean {
  return automation.botId === botId
}

export function botResponsibilityHistory(
  state: BotResponsibilityState,
  botId: string
): DrogonBotHistoryEntry[] {
  const bot = (state.bots ?? []).find((candidate) => candidate.id === botId)
  const responsibilities = new Map<string, DrogonBotResponsibility>(
    bot?.responsibilities.map((responsibility) => [responsibility.id, responsibility]) ?? []
  )
  const automations = new Map(
    (state.automations ?? []).map((automation) => [automation.id, automation])
  )
  const runs = new Map((state.automationRuns ?? []).map((run) => [run.id, run]))
  return (state.botResponsibilityRuns ?? [])
    .filter((run) => run.botId === botId)
    .sort((left, right) => right.startedAt - left.startedAt)
    .map((responsibilityRun) => ({
      responsibilityRun,
      responsibility: responsibilities.get(responsibilityRun.responsibilityId) ?? null,
      automation: responsibilityRun.automationId
        ? (automations.get(responsibilityRun.automationId) ?? null)
        : null,
      automationRun: responsibilityRun.automationRunId
        ? (runs.get(responsibilityRun.automationRunId) ?? null)
        : null
    }))
}

export function botAutomationHistory(
  state: BotResponsibilityState,
  botId: string
): { automation: Automation; runs: AutomationRun[] }[] {
  return (state.automations ?? [])
    .filter((automation) => automationBelongsToBot(automation, botId))
    .map((automation) => ({
      automation,
      runs: (state.automationRuns ?? []).filter((run) => run.automationId === automation.id)
    }))
}
