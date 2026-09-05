import type { MentuHostObservation } from '../../shared/mentu-run-contract'

export type BotReactiveNormalizedEvent = {
  provider: string
  /** Provider-scoped, opaque; case is significant and must not be normalized here. */
  eventId: string
  trigger: string
  /** Opaque repository identifier; case is significant and must not be normalized here. */
  repositoryId: string
  mentions: readonly string[]
  authenticated: boolean
}

export type BotReactiveResponsibilityScope = {
  provider: string
  repositoryIds: readonly string[]
  mentionHandles: readonly string[]
}

export type BotReactiveResponsibilityConfig = {
  botId: string
  responsibilityId: string
  /** Mirror of the configured reactive trigger, not trusted unless it matches the event. */
  trigger: string
  enabled: boolean
  tested: boolean
  /** Stable identity of the effective config used to derive this responsibility. */
  configIdentity: string
  scope: BotReactiveResponsibilityScope
}

export type BotReactiveDispatchHostObservation = MentuHostObservation

/** Identity fields shared by the event, the gateway create call, and the persisted receipt. */
export type BotReactiveEventIdentity = Pick<
  BotReactiveNormalizedEvent,
  'provider' | 'repositoryId' | 'trigger' | 'eventId'
>

/** Identity fields shared by the responsibility config, the gateway create call, and the receipt. */
export type BotReactiveConfigIdentity = Pick<
  BotReactiveResponsibilityConfig,
  'botId' | 'responsibilityId' | 'configIdentity'
>

export type BotReactiveDispatchReceipt = BotReactiveEventIdentity &
  BotReactiveConfigIdentity & {
    id: string
    eventKey: string
    state: 'pending' | 'dispatched' | 'ambiguous' | 'failed'
    createdAt: number
    updatedAt: number
    attempts: number
    dispatchGatewayIdempotencyKey: string
    sessionId: string | null
    hostObservation: BotReactiveDispatchHostObservation | null
    failureReason: string | null
  }

export type BotReactiveDispatchAdmissionResult = {
  receipt: BotReactiveDispatchReceipt
  inserted: boolean
}

export type BotReactiveDispatchReceiptPatch = {
  state?: BotReactiveDispatchReceipt['state']
  attempts?: number
  sessionId?: string | null
  hostObservation?: BotReactiveDispatchHostObservation | null
  failureReason?: string | null
  now: number
}

export type BotReactiveDispatchReceiptRepository = {
  admit(input: {
    event: BotReactiveNormalizedEvent
    config: BotReactiveResponsibilityConfig
    eventKey: string
    dispatchGatewayIdempotencyKey: string
    now: number
  }): Promise<BotReactiveDispatchAdmissionResult>
  patchReceipt(
    id: string,
    patch: BotReactiveDispatchReceiptPatch
  ): Promise<BotReactiveDispatchReceipt>
  getById(id: string): Promise<BotReactiveDispatchReceipt | null>
}

export type BotReactiveDispatchGatewayCreate = BotReactiveEventIdentity &
  BotReactiveConfigIdentity & { dispatchGatewayIdempotencyKey: string }

export type BotReactiveDispatchGatewayAck = {
  /** Required: a dispatch without durable session evidence is not a completed delegation. */
  sessionId: string
  hostObservation: BotReactiveDispatchHostObservation
}

export type BotReactiveSessionGateway = {
  dispatch(input: BotReactiveDispatchGatewayCreate): Promise<BotReactiveDispatchGatewayAck>
}

export type BotReactiveDispatchFilterReason =
  | 'invalid_config'
  | 'disabled'
  | 'untested'
  | 'source_mismatch'
  | 'trigger_mismatch'
  | 'repository_mismatch'
  | 'mention_mismatch'

export type BotReactiveDispatchResult =
  | { kind: 'dispatched'; receipt: BotReactiveDispatchReceipt; persisted: boolean }
  | {
      kind: 'already_dispatched'
      receipt: BotReactiveDispatchReceipt
      reason: 'already_dispatched'
    }
  | { kind: 'in_progress'; receipt: BotReactiveDispatchReceipt; reason: 'pending' | 'ambiguous' }
  | { kind: 'ignored'; reason: BotReactiveDispatchFilterReason }
  | { kind: 'storage_failed'; reason: string }
  | { kind: 'failed'; receipt: BotReactiveDispatchReceipt; reason: string }
