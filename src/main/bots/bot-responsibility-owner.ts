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
  const automationIds = new Set((state.automations ?? []).map((automation) => automation.id))
  const responsibilityOwners = new Map<string, string>()
  let changed = false
  const bots = (state.bots ?? []).map((bot) => {
    const responsibilities = bot.responsibilities.filter((responsibility) => {
      if (responsibility.trigger.kind !== 'scheduled') {
        return true
      }
      const automationId = responsibility.trigger.automationId
      const currentOwner = responsibilityOwners.get(automationId)
      if (!automationIds.has(automationId) || (currentOwner && currentOwner !== bot.id)) {
        return false
      }
      responsibilityOwners.set(automationId, bot.id)
      return true
    })
    if (responsibilities.length === bot.responsibilities.length) {
      return bot
    }
    changed = true
    return { ...bot, responsibilities }
  })
  const automations = (state.automations ?? []).map((automation) => {
    const owner = responsibilityOwners.get(automation.id)
    if (owner && automation.botId !== owner) {
      changed = true
      return { ...automation, botId: owner }
    }
    if (automation.botId && !owner) {
      changed = true
      const { botId: _botId, ...unowned } = automation
      return unowned
    }
    return automation
  })
  return { state: { ...state, bots, automations }, changed }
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
