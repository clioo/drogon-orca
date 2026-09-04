import type { Store } from '../persistence'
import type { PublishAutomationsChanged } from '../../shared/runtime-client-events'
import {
  isFinalAutomationRunStatus,
  type Automation,
  type AutomationDispatchResult,
  type AutomationRun
} from '../../shared/automations-types'

function preserveAutomationExecution(action: () => void): void {
  try {
    action()
  } catch (error) {
    console.warn('[automations] Bot responsibility history could not be updated:', error)
  }
}

function recordBotRun(
  store: Store,
  automation: Parameters<Store['createAutomationRun']>[0],
  run: AutomationRun
): void {
  if (!automation.botId || !store.getBot || !store.recordBotResponsibilityRun) {
    return
  }
  const botId = automation.botId
  preserveAutomationExecution(() => {
    const bot = store.getBot(botId)
    const responsibility = bot?.responsibilities.find(
      (candidate) =>
        candidate.kind === 'scheduled' &&
        candidate.trigger.kind === 'scheduled' &&
        candidate.trigger.automationId === automation.id
    )
    if (!responsibility) {
      return
    }
    store.recordBotResponsibilityRun({
      botId,
      responsibilityId: responsibility.id,
      automationId: automation.id,
      automationRunId: run.id,
      startedAt: run.startedAt ?? run.createdAt,
      endedAt: isFinalAutomationRunStatus(run.status) ? Date.now() : null,
      recipe: responsibility.recipe,
      hostObservation: null
    })
  })
}

function finishBotRun(store: Store, run: AutomationRun): void {
  if (
    !isFinalAutomationRunStatus(run.status) ||
    typeof store.listBotResponsibilityRuns !== 'function' ||
    typeof store.recordBotResponsibilityRun !== 'function'
  ) {
    return
  }
  preserveAutomationExecution(() => {
    const link = store
      .listBotResponsibilityRuns()
      .find((candidate) => candidate.automationRunId === run.id)
    if (!link || link.endedAt !== null) {
      return
    }
    const { id: _id, ...input } = link
    store.recordBotResponsibilityRun({ ...input, endedAt: Date.now() })
  })
}

function automationForRun(store: Store, run: AutomationRun): Automation | null {
  return typeof store.listAutomations === 'function'
    ? (store.listAutomations().find((automation) => automation.id === run.automationId) ?? null)
    : null
}

export type AutomationRunWriter = {
  createRun: Store['createAutomationRun']
  updateRun: Store['updateAutomationRun']
  /** Null when nothing could be folded — the caller then writes an ordinary run. */
  repeatSkip: Store['recordRepeatedAutomationSkip']
}

/** Wraps run persistence so every committed write announces itself. Clients with
 *  the Automations page closed — or none attached at all — have no other way to
 *  learn that a run progressed, so the event must follow the write, not a render. */
export function createAutomationRunWriter(
  store: Store,
  publish: PublishAutomationsChanged | null
): AutomationRunWriter {
  // A run write never moves the record, so its own host is the whole publication.
  // A record that can no longer be named degrades to the authority-wide event.
  const announce = (automationId: string, reason: 'run' | 'usage'): void => {
    if (!publish) {
      return
    }
    const selector = store.automationChangeSelector(automationId)
    publish({ reason, ...(selector ? { selector } : {}) })
  }
  return {
    createRun: (automation, scheduledFor, trigger): AutomationRun => {
      const run = store.createAutomationRun(automation, scheduledFor, trigger)
      recordBotRun(store, automation, run)
      announce(automation.id, 'run')
      return run
    },
    updateRun: (result: AutomationDispatchResult): AutomationRun => {
      const run = store.updateAutomationRun(result)
      finishBotRun(store, run)
      announce(run.automationId, result.usage ? 'usage' : 'run')
      return run
    },
    repeatSkip: (automationId, error, scheduledFor): AutomationRun | null => {
      const run = store.recordRepeatedAutomationSkip(automationId, error, scheduledFor)
      if (run) {
        const automation = automationForRun(store, run)
        if (automation) {
          recordBotRun(store, automation, run)
        }
        finishBotRun(store, run)
        announce(automationId, 'run')
      }
      return run
    }
  }
}
