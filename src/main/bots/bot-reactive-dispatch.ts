import { randomUUID } from 'node:crypto'
import { withTimeoutResult } from '../runtime/runtime-async-boundaries'
import type {
  BotReactiveDispatchFilterReason,
  BotReactiveDispatchHostObservation,
  BotReactiveDispatchReceipt,
  BotReactiveDispatchAdmissionResult,
  BotReactiveDispatchReceiptPatch,
  BotReactiveDispatchReceiptRepository,
  BotReactiveDispatchResult,
  BotReactiveNormalizedEvent,
  BotReactiveResponsibilityConfig,
  BotReactiveSessionGateway
} from './bot-reactive-dispatch-types'
import {
  hasMentionMatch,
  isNonEmptyTrimmedString,
  isValidConfig,
  isValidEvent,
  isValidHostObservation,
  normalizeBotReactiveEventKey,
  normalizeFailureMessage,
  normalizeProvider,
  pickConfigIdentity,
  pickEventIdentity,
  validateDispatchTimeoutMs
} from './bot-reactive-dispatch-validation'

export type {
  BotReactiveConfigIdentity,
  BotReactiveDispatchAdmissionResult,
  BotReactiveDispatchFilterReason,
  BotReactiveDispatchGatewayAck,
  BotReactiveDispatchGatewayCreate,
  BotReactiveDispatchHostObservation,
  BotReactiveDispatchReceipt,
  BotReactiveDispatchReceiptPatch,
  BotReactiveDispatchReceiptRepository,
  BotReactiveDispatchResult,
  BotReactiveEventIdentity,
  BotReactiveNormalizedEvent,
  BotReactiveResponsibilityConfig,
  BotReactiveResponsibilityScope,
  BotReactiveSessionGateway
} from './bot-reactive-dispatch-types'
export {
  DEFAULT_BOT_REACTIVE_DISPATCH_TIMEOUT_MS,
  normalizeBotReactiveEventKey
} from './bot-reactive-dispatch-validation'

type BotReactiveDispatchOptions = {
  now?: () => number
  dispatchTimeoutMs?: number
}

export class BotReactiveDispatchService {
  private readonly now: () => number
  private readonly timeoutMs: number

  constructor(
    private readonly repository: BotReactiveDispatchReceiptRepository,
    private readonly gateway: BotReactiveSessionGateway,
    options: BotReactiveDispatchOptions = {}
  ) {
    this.now = options.now ?? (() => Date.now())
    this.timeoutMs = validateDispatchTimeoutMs(options.dispatchTimeoutMs)
  }

  async dispatch(
    event: BotReactiveNormalizedEvent,
    config: BotReactiveResponsibilityConfig
  ): Promise<BotReactiveDispatchResult> {
    const filter = this.filter(event, config)
    if (filter !== null) {
      return { kind: 'ignored', reason: filter }
    }

    const eventKey = normalizeBotReactiveEventKey(
      config.botId,
      event.provider,
      event.repositoryId,
      config.responsibilityId,
      event.eventId
    )
    const dispatchGatewayIdempotencyKey = JSON.stringify([eventKey, config.configIdentity])

    let admission: BotReactiveDispatchAdmissionResult
    try {
      admission = await this.repository.admit({
        event,
        config,
        eventKey,
        dispatchGatewayIdempotencyKey,
        now: this.now()
      })
    } catch (error) {
      return {
        kind: 'storage_failed',
        reason: `Could not persist dispatch admission: ${normalizeFailureMessage(error)}`
      }
    }

    if (!admission.inserted) {
      return this.classifyExisting(admission.receipt)
    }

    let attemptReceipt: BotReactiveDispatchReceipt
    try {
      attemptReceipt = await this.repository.patchReceipt(admission.receipt.id, {
        attempts: admission.receipt.attempts + 1,
        now: this.now()
      })
    } catch (error) {
      return {
        kind: 'failed',
        receipt: admission.receipt,
        reason: `Could not persist dispatch attempt before invoking the gateway: ${normalizeFailureMessage(error)}. Gateway was not invoked.`
      }
    }

    return this.invokeGateway(event, config, attemptReceipt, dispatchGatewayIdempotencyKey)
  }

  private async invokeGateway(
    event: BotReactiveNormalizedEvent,
    config: BotReactiveResponsibilityConfig,
    attemptReceipt: BotReactiveDispatchReceipt,
    dispatchGatewayIdempotencyKey: string
  ): Promise<BotReactiveDispatchResult> {
    const gatewayCreate = {
      ...pickEventIdentity(event),
      ...pickConfigIdentity(config),
      dispatchGatewayIdempotencyKey
    }
    // Promise.resolve().then(...) normalizes a gateway that throws synchronously into the same
    // rejection path as one that returns a rejected promise, so neither escapes as an uncaught
    // exception out of this always-resolves-with-a-BotReactiveDispatchResult method.
    const settled = await withTimeoutResult(
      Promise.resolve()
        .then(() => this.gateway.dispatch(gatewayCreate))
        .then(
          (ack) => ({ threw: false, ack }) as const,
          (error: unknown) => ({ threw: true, error }) as const
        ),
      this.timeoutMs
    )

    // Timeout, transport exceptions and malformed acks are all ambiguous: none of them prove the
    // remote host never started the work, so none may be reported as a definite failure.
    if (!settled.ok) {
      return this.ambiguous(attemptReceipt, 'gateway dispatch timed out')
    }
    if (settled.value.threw) {
      return this.ambiguous(
        attemptReceipt,
        `gateway transport exception: ${normalizeFailureMessage(settled.value.error)}`
      )
    }

    const ack = settled.value.ack
    if (!isNonEmptyTrimmedString(ack?.sessionId) || !isValidHostObservation(ack?.hostObservation)) {
      return this.ambiguous(
        attemptReceipt,
        'malformed gateway acknowledgement: missing or invalid session evidence'
      )
    }

    // The gateway really acknowledged this dispatch; a storage failure past this point must not
    // erase that evidence or invite a retry that would duplicate a delegation that already happened.
    const { receipt, persisted } = await this.patchOrFallback(attemptReceipt, {
      state: 'dispatched',
      sessionId: ack.sessionId,
      hostObservation: ack.hostObservation,
      failureReason: null
    })
    return { kind: 'dispatched', receipt, persisted }
  }

  private async ambiguous(
    receipt: BotReactiveDispatchReceipt,
    reason: string
  ): Promise<BotReactiveDispatchResult> {
    const patched = await this.patchOrFallback(receipt, {
      state: 'ambiguous',
      sessionId: null,
      hostObservation: 'unverifiable',
      failureReason: reason
    })
    return { kind: 'in_progress', receipt: patched.receipt, reason: 'ambiguous' }
  }

  /** Applies `patch` durably when possible; on storage failure, returns the same evidence in memory rather than losing it. */
  private async patchOrFallback(
    base: BotReactiveDispatchReceipt,
    patch: Omit<BotReactiveDispatchReceiptPatch, 'now'>
  ): Promise<{ receipt: BotReactiveDispatchReceipt; persisted: boolean }> {
    const now = this.now()
    try {
      return {
        receipt: await this.repository.patchReceipt(base.id, { ...patch, now }),
        persisted: true
      }
    } catch {
      return { receipt: { ...base, ...patch, updatedAt: now }, persisted: false }
    }
  }

  private filter(
    event: BotReactiveNormalizedEvent,
    config: BotReactiveResponsibilityConfig
  ): BotReactiveDispatchFilterReason | null {
    if (!isValidEvent(event) || !isValidConfig(config)) {
      return 'invalid_config'
    }
    if (!config.enabled) {
      return 'disabled'
    }
    if (!config.tested) {
      return 'untested'
    }
    if (normalizeProvider(event.provider) !== normalizeProvider(config.scope.provider)) {
      return 'source_mismatch'
    }
    if (event.trigger !== config.trigger) {
      return 'trigger_mismatch'
    }
    if (!config.scope.repositoryIds.includes(event.repositoryId)) {
      return 'repository_mismatch'
    }
    if (!hasMentionMatch(config.scope.mentionHandles, event.mentions)) {
      return 'mention_mismatch'
    }
    return null
  }

  private classifyExisting(receipt: BotReactiveDispatchReceipt): BotReactiveDispatchResult {
    if (receipt.state === 'dispatched') {
      return { kind: 'already_dispatched', receipt, reason: 'already_dispatched' }
    }
    if (receipt.state === 'failed') {
      return {
        kind: 'failed',
        receipt,
        reason: receipt.failureReason ?? 'delegation previously failed'
      }
    }
    // Pending/ambiguous receipts are never retried by elapsed time here; reconciling an ambiguous
    // receipt requires evidence from the host that actually owns the session.
    return {
      kind: 'in_progress',
      receipt,
      reason: receipt.state === 'ambiguous' ? 'ambiguous' : 'pending'
    }
  }
}

export function createDeterministicDispatchReceipt(input: {
  id?: string
  eventKey: string
  config: BotReactiveResponsibilityConfig
  event: BotReactiveNormalizedEvent
  dispatchGatewayIdempotencyKey: string
  now: number
  state?: BotReactiveDispatchReceipt['state']
  failureReason?: string | null
  hostObservation?: BotReactiveDispatchHostObservation | null
  sessionId?: string | null
}): BotReactiveDispatchReceipt {
  return {
    ...pickEventIdentity(input.event),
    ...pickConfigIdentity(input.config),
    id: input.id ?? randomUUID(),
    eventKey: input.eventKey,
    state: input.state ?? 'pending',
    createdAt: input.now,
    updatedAt: input.now,
    attempts: 0,
    dispatchGatewayIdempotencyKey: input.dispatchGatewayIdempotencyKey,
    sessionId: input.sessionId ?? null,
    hostObservation: input.hostObservation ?? null,
    failureReason: input.failureReason ?? null
  }
}
