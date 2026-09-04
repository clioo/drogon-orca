import { randomUUID } from 'node:crypto'
import {
  normalizeDrogonBot,
  type DrogonBot,
  type DrogonBotCreateInput,
  type DrogonBotResponsibilityRun,
  type DrogonBotSession,
  type DrogonBotUpdateInput
} from '../../../shared/drogon-bot-contract'
import { rotateDrogonBotSession } from '../../../shared/drogon-bot-session'
import { isTuiAgent } from '../../../shared/tui-agent-config'
import type { StoreRuntimeState } from './store-runtime-state'
import type { WriteFlushBarrierOperations } from './write-flush-barriers'

type BotPersistenceRuntime = Pick<StoreRuntimeState, 'state'>

function assertResponsibilityAutomationLinks(runtime: BotPersistenceRuntime, bot: DrogonBot): void {
  for (const responsibility of bot.responsibilities) {
    if (responsibility.trigger.kind !== 'scheduled') {
      continue
    }
    const automationId = responsibility.trigger.automationId
    const automation = (runtime.state.automations ?? []).find(
      (candidate) => candidate.id === automationId
    )
    if (!automation || automation.botId !== bot.id) {
      throw new Error('A scheduled Bot responsibility requires its owned automation.')
    }
  }
}

const botPersistenceContext = Symbol('BotPersistence')
type BotPersistenceContext = {
  runtime: BotPersistenceRuntime
  flushBarriers: WriteFlushBarrierOperations
}

export class BotPersistence {
  readonly [botPersistenceContext]: BotPersistenceContext

  constructor(runtime: BotPersistenceRuntime, flushBarriers: WriteFlushBarrierOperations) {
    this[botPersistenceContext] = { runtime, flushBarriers }
  }

  listBots(): DrogonBot[] {
    return [...(this[botPersistenceContext].runtime.state.bots ?? [])].sort((left, right) =>
      left.displayIdentity.displayName.localeCompare(right.displayIdentity.displayName)
    )
  }

  getBot(id: string): DrogonBot | null {
    return this.listBots().find((bot) => bot.id === id) ?? null
  }

  createBot(input: DrogonBotCreateInput): DrogonBot {
    const now = Date.now()
    const normalized = normalizeDrogonBot({
      ...input,
      id: randomUUID(),
      responsibilities: input.responsibilities ?? [],
      currentSession: input.currentSession ?? null,
      createdAt: now,
      updatedAt: now
    })
    if (!normalized) {
      throw new Error('A Bot requires a display name and a supported harness.')
    }
    assertResponsibilityAutomationLinks(this[botPersistenceContext].runtime, normalized)
    this[botPersistenceContext].runtime.state.bots = [
      ...(this[botPersistenceContext].runtime.state.bots ?? []),
      normalized
    ]
    this[botPersistenceContext].flushBarriers.flush()
    return normalized
  }

  updateBot(id: string, updates: DrogonBotUpdateInput): DrogonBot {
    const current = this.getBot(id)
    if (!current) {
      throw new Error('Bot not found.')
    }
    const updated = normalizeDrogonBot({
      ...current,
      ...updates,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: Date.now()
    })
    if (!updated) {
      throw new Error('The Bot update is invalid.')
    }
    assertResponsibilityAutomationLinks(this[botPersistenceContext].runtime, updated)
    this[botPersistenceContext].runtime.state.bots = (
      this[botPersistenceContext].runtime.state.bots ?? []
    ).map((bot) => (bot.id === id ? updated : bot))
    this[botPersistenceContext].flushBarriers.flush()
    return updated
  }

  deleteBot(id: string): boolean {
    const current = this.getBot(id)
    if (!current) {
      return false
    }
    this[botPersistenceContext].runtime.state.bots = (
      this[botPersistenceContext].runtime.state.bots ?? []
    ).filter((bot) => bot.id !== id)
    // Keep global automation administration and its run history intact after a Bot is removed.
    this[botPersistenceContext].runtime.state.automations = (
      this[botPersistenceContext].runtime.state.automations ?? []
    ).map((automation) => {
      if (automation.botId !== id) {
        return automation
      }
      const { botId: _botId, ...unowned } = automation
      return unowned
    })
    this[botPersistenceContext].flushBarriers.flush()
    return true
  }

  rotateBotSession(id: string, session: Omit<DrogonBotSession, 'rotatedAt'>): DrogonBot {
    const current = this.getBot(id)
    if (!current) {
      throw new Error('Bot not found.')
    }
    const normalizedSession = normalizeDrogonBot({
      ...current,
      currentSession: session
    })?.currentSession
    if (!normalizedSession || !isTuiAgent(normalizedSession.harness)) {
      throw new Error('The Bot session is invalid.')
    }
    const updated = rotateDrogonBotSession(current, normalizedSession)
    this[botPersistenceContext].runtime.state.bots = (
      this[botPersistenceContext].runtime.state.bots ?? []
    ).map((bot) => (bot.id === id ? updated : bot))
    this[botPersistenceContext].flushBarriers.flush()
    return updated
  }

  listBotResponsibilityRuns(botId?: string): DrogonBotResponsibilityRun[] {
    return [...(this[botPersistenceContext].runtime.state.botResponsibilityRuns ?? [])]
      .filter((run) => !botId || run.botId === botId)
      .sort((left, right) => right.startedAt - left.startedAt)
  }

  recordBotResponsibilityRun(
    run: Omit<DrogonBotResponsibilityRun, 'id'>
  ): DrogonBotResponsibilityRun {
    const bot = this.getBot(run.botId)
    if (!bot) {
      throw new Error('Bot not found.')
    }
    const responsibility = bot.responsibilities.find(
      (candidate) => candidate.id === run.responsibilityId
    )
    if (!responsibility) {
      throw new Error('Bot responsibility not found.')
    }
    const scheduledAutomationId =
      responsibility.trigger.kind === 'scheduled' ? responsibility.trigger.automationId : null
    if (run.automationId !== scheduledAutomationId) {
      throw new Error('Bot responsibility automation link does not match.')
    }
    if (scheduledAutomationId) {
      const automation = (this[botPersistenceContext].runtime.state.automations ?? []).find(
        (candidate) => candidate.id === scheduledAutomationId
      )
      if (!automation || automation.botId !== bot.id) {
        throw new Error('Bot responsibility automation ownership does not match.')
      }
    }
    if (run.automationRunId) {
      const automationRun = (this[botPersistenceContext].runtime.state.automationRuns ?? []).find(
        (candidate) => candidate.id === run.automationRunId
      )
      if (!automationRun || automationRun.automationId !== run.automationId) {
        throw new Error('Bot responsibility run must link an existing automation run.')
      }
    }
    const existing = (this[botPersistenceContext].runtime.state.botResponsibilityRuns ?? []).find(
      (candidate) =>
        run.automationRunId !== null && candidate.automationRunId === run.automationRunId
    )
    if (existing) {
      const updated = {
        ...existing,
        endedAt: run.endedAt ?? existing.endedAt,
        recipe: run.recipe ?? existing.recipe,
        hostObservation: run.hostObservation ?? existing.hostObservation
      }
      this[botPersistenceContext].runtime.state.botResponsibilityRuns = (
        this[botPersistenceContext].runtime.state.botResponsibilityRuns ?? []
      ).map((candidate) => (candidate.id === existing.id ? updated : candidate))
      this[botPersistenceContext].flushBarriers.flush()
      return updated
    }
    const created = { ...run, id: randomUUID() }
    this[botPersistenceContext].runtime.state.botResponsibilityRuns = [
      ...(this[botPersistenceContext].runtime.state.botResponsibilityRuns ?? []),
      created
    ]
    this[botPersistenceContext].flushBarriers.flush()
    return created
  }
}

export function installBotPersistenceContext(target: object, source: BotPersistence): void {
  Object.defineProperty(target, botPersistenceContext, {
    value: source[botPersistenceContext]
  })
}
