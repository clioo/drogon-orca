import { randomUUID } from 'node:crypto'
import type { AutomationRun } from '../../shared/automations-types'
import {
  assertAtMostOneScheduledResponsibility,
  type DrogonBot,
  type DrogonBotCreateInput,
  type DrogonBotHistoryEntry,
  type DrogonBotRecipeLink,
  type DrogonBotResponsibility,
  type DrogonBotResponsibilityCreateInput,
  type DrogonBotResponsibilityRun,
  type DrogonBotSession,
  type DrogonBotUpdateInput,
  type DrogonBotsSnapshot
} from '../../shared/drogon-bot-contract'
import type { TuiAgent } from '../../shared/tui-agent'
import { botResponsibilityHistory } from './bot-responsibility-owner'
import type { AutomationService } from '../automations/service'
import type { Store } from '../persistence'

type BotAutomationRunner = Pick<AutomationService, 'runNow'>

export class BotService {
  constructor(
    private readonly store: Store,
    private readonly automations: BotAutomationRunner
  ) {}

  snapshot(availableHarnesses: readonly TuiAgent[] = []): DrogonBotsSnapshot {
    const harnesses = [...new Set(availableHarnesses)]
    return {
      bots: this.store.listBots(),
      history: this.store.listBots().flatMap((bot) => botResponsibilityHistory(this.state, bot.id)),
      availableHarnesses: harnesses
    }
  }

  create(input: DrogonBotCreateInput): DrogonBot {
    return this.store.createBot(input)
  }

  update(id: string, updates: DrogonBotUpdateInput): DrogonBot {
    return this.store.updateBot(id, updates)
  }

  delete(id: string): { removed: boolean; id: string } {
    return { removed: this.store.deleteBot(id), id }
  }

  rotateSession(id: string, session: Omit<DrogonBotSession, 'rotatedAt'>): DrogonBot {
    return this.store.rotateBotSession(id, session)
  }

  createResponsibility(
    botId: string,
    input: DrogonBotResponsibilityCreateInput
  ): { bot: DrogonBot; responsibility: DrogonBotResponsibility; automationId: string | null } {
    const bot = this.store.getBot(botId)
    if (!bot) {
      throw new Error('Bot not found.')
    }
    if (input.kind === 'scheduled') {
      if (!input.schedule) {
        throw new Error('A scheduled responsibility needs a schedule.')
      }
      if (bot.responsibilities.some((responsibility) => responsibility.kind === 'scheduled')) {
        throw new Error('A Bot can have only one scheduled responsibility.')
      }
    }
    const schedule = input.schedule
    const now = Date.now()
    const responsibilityId = randomUUID()
    const automation =
      input.kind === 'scheduled'
        ? this.store.createAutomation({
            name: input.name,
            prompt: input.instructions,
            precheck: schedule?.precheck,
            agentId: bot.harnessPolicy.defaultHarness,
            projectId: schedule!.projectId,
            workspaceMode: schedule!.workspaceMode,
            workspaceId: schedule!.workspaceId,
            baseBranch: schedule!.baseBranch,
            setupDecision: schedule!.setupDecision,
            reuseSession: schedule!.reuseSession,
            timezone: schedule!.timezone,
            rrule: schedule!.rrule,
            dtstart: schedule!.dtstart,
            enabled: input.enabled ?? true,
            botId
          })
        : null
    const responsibility: DrogonBotResponsibility = {
      id: responsibilityId,
      name: input.name.trim() || 'Untitled responsibility',
      instructions: input.instructions,
      kind: input.kind,
      trigger:
        input.kind === 'scheduled'
          ? { kind: 'scheduled', automationId: automation!.id }
          : { kind: 'reactive', event: input.event?.trim() || null },
      enabled: input.enabled ?? true,
      recipe: input.recipe ?? null,
      createdAt: now,
      updatedAt: now
    }
    try {
      const updatedBot = this.store.updateBot(botId, {
        responsibilities: [...bot.responsibilities, responsibility]
      })
      assertAtMostOneScheduledResponsibility(updatedBot.responsibilities)
      return { bot: updatedBot, responsibility, automationId: automation?.id ?? null }
    } catch (error) {
      if (automation) {
        this.store.deleteAutomation(automation.id)
      }
      throw error
    }
  }

  async runResponsibility(
    botId: string,
    responsibilityId: string
  ): Promise<{
    responsibilityRun: DrogonBotResponsibilityRun
    automationRun: AutomationRun | null
  }> {
    const bot = this.store.getBot(botId)
    const responsibility = bot?.responsibilities.find(
      (candidate) => candidate.id === responsibilityId
    )
    if (!bot || !responsibility) {
      throw new Error('Bot responsibility not found.')
    }
    let automationRun: AutomationRun | null = null
    const automationId =
      responsibility.trigger.kind === 'scheduled' ? responsibility.trigger.automationId : null
    if (automationId) {
      automationRun = await this.automations.runNow(automationId)
    }
    const responsibilityRun = this.store.recordBotResponsibilityRun({
      botId,
      responsibilityId,
      automationId,
      automationRunId: automationRun?.id ?? null,
      startedAt: Date.now(),
      endedAt: null,
      recipe: responsibility.recipe,
      hostObservation: null
    })
    return { responsibilityRun, automationRun }
  }

  recordResponsibilityRun(
    input: Omit<DrogonBotResponsibilityRun, 'id'>
  ): DrogonBotResponsibilityRun {
    if (input.recipe) {
      const bot = this.store.getBot(input.botId)
      const responsibility = bot?.responsibilities.find(
        (candidate) => candidate.id === input.responsibilityId
      )
      if (bot && responsibility) {
        this.store.updateBot(input.botId, {
          responsibilities: bot.responsibilities.map((candidate) =>
            candidate.id === responsibility.id
              ? { ...candidate, recipe: input.recipe, updatedAt: Date.now() }
              : candidate
          )
        })
      }
    }
    return this.store.recordBotResponsibilityRun(input)
  }

  listHistory(botId?: string): DrogonBotHistoryEntry[] {
    const ids = botId ? [botId] : this.store.listBots().map((bot) => bot.id)
    return ids.flatMap((id) => botResponsibilityHistory(this.state, id))
  }

  private get state() {
    return {
      bots: this.store.listBots(),
      automations: this.store.listAutomations(),
      automationRuns: this.store.listAutomationRuns(),
      botResponsibilityRuns: this.store.listBotResponsibilityRuns()
    }
  }
}

export type { DrogonBotRecipeLink }
