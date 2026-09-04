import {
  normalizeDrogonBotRecipeLink,
  type DrogonBotResponsibilityRun
} from './drogon-bot-contract'

function nullableString(value: unknown): string | null | undefined {
  if (value === null) {
    return null
  }
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

export function normalizeDrogonBotResponsibilityRun(
  value: unknown
): DrogonBotResponsibilityRun | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const candidate = value as Record<string, unknown>
  const automationId = nullableString(candidate.automationId)
  const automationRunId = nullableString(candidate.automationRunId)
  const hostObservation =
    candidate.hostObservation === null ||
    candidate.hostObservation === 'live' ||
    candidate.hostObservation === 'exited' ||
    candidate.hostObservation === 'unverifiable'
      ? candidate.hostObservation
      : undefined
  if (
    typeof candidate.id !== 'string' ||
    !candidate.id ||
    typeof candidate.botId !== 'string' ||
    !candidate.botId ||
    typeof candidate.responsibilityId !== 'string' ||
    !candidate.responsibilityId ||
    typeof candidate.startedAt !== 'number' ||
    !Number.isFinite(candidate.startedAt) ||
    automationId === undefined ||
    automationRunId === undefined ||
    hostObservation === undefined
  ) {
    return null
  }
  const endedAt = candidate.endedAt
  if (endedAt !== null && (typeof endedAt !== 'number' || !Number.isFinite(endedAt))) {
    return null
  }
  return {
    id: candidate.id,
    botId: candidate.botId,
    responsibilityId: candidate.responsibilityId,
    automationId,
    automationRunId,
    startedAt: candidate.startedAt,
    endedAt,
    recipe: normalizeDrogonBotRecipeLink(candidate.recipe),
    hostObservation
  }
}

export function normalizeDrogonBotResponsibilityRuns(value: unknown): DrogonBotResponsibilityRun[] {
  return Array.isArray(value)
    ? value
        .map(normalizeDrogonBotResponsibilityRun)
        .filter((run): run is DrogonBotResponsibilityRun => run !== null)
    : []
}
