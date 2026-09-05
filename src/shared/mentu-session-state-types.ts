import type { MentuPaneMode } from './mentu-pane-types'

/** Client-owned state for one Mentu view of one workspace session. */
export type MentuSessionPersistedState = {
  selectedPath: string | null
  mode: MentuPaneMode
  /** Unsaved source projections, keyed by recipe path. */
  draftSourceByPath: Record<string, string>
  /** Last host-owned run id; evidence is re-read after a renderer or app restart. */
  lastRunId?: string | null
}

export type MentuSessionStatesByKey = Record<string, MentuSessionPersistedState>

export function buildMentuSessionKey({
  executionHostId,
  workspaceKey,
  sessionId
}: {
  executionHostId: string
  workspaceKey: string
  sessionId: string
}): string {
  return [executionHostId, workspaceKey, sessionId]
    .map((part) => encodeURIComponent(part))
    .join(':')
    .replace(/^/, 'mentu:')
}

const MENTU_PANE_MODES: readonly MentuPaneMode[] = ['graph', 'run', 'evidence', 'metrics']

export function isMentuPaneMode(value: unknown): value is MentuPaneMode {
  return typeof value === 'string' && MENTU_PANE_MODES.includes(value as MentuPaneMode)
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Hydrate hand-editable UI data field-by-field. A malformed draft must not
 * make the rest of the session unavailable.
 */
export function normalizeMentuSessionStates(value: unknown): MentuSessionStatesByKey {
  if (!isPlainRecord(value)) {
    return {}
  }

  const normalized: MentuSessionStatesByKey = {}
  for (const [key, rawState] of Object.entries(value)) {
    if (!key || !isPlainRecord(rawState)) {
      continue
    }
    const rawDrafts = rawState.draftSourceByPath
    const draftSourceByPath: Record<string, string> = {}
    if (isPlainRecord(rawDrafts)) {
      for (const [path, source] of Object.entries(rawDrafts)) {
        if (path && typeof source === 'string') {
          draftSourceByPath[path] = source
        }
      }
    }
    normalized[key] = {
      selectedPath: typeof rawState.selectedPath === 'string' ? rawState.selectedPath : null,
      mode: isMentuPaneMode(rawState.mode) ? rawState.mode : 'graph',
      draftSourceByPath,
      ...(typeof rawState.lastRunId === 'string' ? { lastRunId: rawState.lastRunId } : {})
    }
  }
  return normalized
}
