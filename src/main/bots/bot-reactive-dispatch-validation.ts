import type {
  BotReactiveConfigIdentity,
  BotReactiveDispatchHostObservation,
  BotReactiveEventIdentity,
  BotReactiveNormalizedEvent,
  BotReactiveResponsibilityConfig
} from './bot-reactive-dispatch-types'

/** No override may disable this: an unbounded gateway wait is never safe. */
export const DEFAULT_BOT_REACTIVE_DISPATCH_TIMEOUT_MS = 30_000

const HOST_OBSERVATIONS = new Set<BotReactiveDispatchHostObservation>([
  'live',
  'unverifiable',
  'exited'
])

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isNonEmptyTrimmedStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.length > 0 && value.every(isNonEmptyTrimmedString)
}

export function isValidHostObservation(
  value: unknown
): value is BotReactiveDispatchHostObservation {
  return (
    typeof value === 'string' && HOST_OBSERVATIONS.has(value as BotReactiveDispatchHostObservation)
  )
}

function normalizeHandle(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase()
}

/** A handle made only of "@"/whitespace (e.g. "@", " @@ ") is not a meaningful mention target. */
function isMeaningfulMentionHandle(value: string): boolean {
  return normalizeHandle(value).length > 0
}

export function normalizeProvider(value: string): string {
  return value.trim().toLowerCase()
}

export function hasMentionMatch(expected: readonly string[], actual: readonly string[]): boolean {
  const normalizedActual = new Set(actual.map(normalizeHandle))
  return expected.some((handle) => normalizedActual.has(normalizeHandle(handle)))
}

export function normalizeFailureMessage(error: unknown): string {
  return String(error instanceof Error ? error.message : error)
}

export function validateDispatchTimeoutMs(value: number | undefined): number {
  if (value === undefined) {
    return DEFAULT_BOT_REACTIVE_DISPATCH_TIMEOUT_MS
  }
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`dispatchTimeoutMs must be a finite positive number, received ${String(value)}`)
  }
  return value
}

/** Guards against a caller handing in null/undefined/a primitive despite the static event type. */
export function isValidEvent(event: BotReactiveNormalizedEvent): boolean {
  if (!isPlainRecord(event)) {
    return false
  }
  return (
    event.authenticated === true &&
    isNonEmptyTrimmedString(event.provider) &&
    isNonEmptyTrimmedString(event.repositoryId) &&
    isNonEmptyTrimmedString(event.trigger) &&
    isNonEmptyTrimmedString(event.eventId) &&
    Array.isArray(event.mentions) &&
    event.mentions.every(isNonEmptyTrimmedString)
  )
}

/** Guards against a caller handing in null/undefined/a primitive despite the static config type. */
export function isValidConfig(config: BotReactiveResponsibilityConfig): boolean {
  if (!isPlainRecord(config)) {
    return false
  }
  const scope = config.scope
  return (
    isNonEmptyTrimmedString(config.botId) &&
    isNonEmptyTrimmedString(config.responsibilityId) &&
    isNonEmptyTrimmedString(config.configIdentity) &&
    isNonEmptyTrimmedString(config.trigger) &&
    typeof config.enabled === 'boolean' &&
    typeof config.tested === 'boolean' &&
    isPlainRecord(scope) &&
    isNonEmptyTrimmedString(scope.provider) &&
    isNonEmptyTrimmedStringArray(scope.repositoryIds) &&
    isNonEmptyTrimmedStringArray(scope.mentionHandles) &&
    scope.mentionHandles.every(isMeaningfulMentionHandle)
  )
}

export function pickEventIdentity(event: BotReactiveNormalizedEvent): BotReactiveEventIdentity {
  return {
    provider: event.provider,
    repositoryId: event.repositoryId,
    trigger: event.trigger,
    eventId: event.eventId
  }
}

export function pickConfigIdentity(
  config: BotReactiveResponsibilityConfig
): BotReactiveConfigIdentity {
  return {
    botId: config.botId,
    responsibilityId: config.responsibilityId,
    configIdentity: config.configIdentity
  }
}

/**
 * Delimiter-safe dispatch identity: a JSON tuple so no field's own separators can collide with
 * another field's value. botId isolates otherwise-identical responsibility/event pairs across
 * bots. repositoryId/eventId case is preserved verbatim; provider-specific casing rules belong
 * to the caller normalizing the event, not to this generic boundary.
 */
export function normalizeBotReactiveEventKey(
  botId: string,
  provider: string,
  repositoryId: string,
  responsibilityId: string,
  eventId: string
): string {
  return JSON.stringify([
    botId,
    normalizeProvider(provider),
    repositoryId,
    responsibilityId,
    eventId
  ])
}
