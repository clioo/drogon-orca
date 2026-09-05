import type { StateCreator } from 'zustand'
import type {
  MentuCapability,
  MentuCommandResult,
  MentuRecipeCatalog,
  MentuRecipeDocument,
  MentuRunEvidence
} from '../../../../../shared/mentu-recipe-contract'
import type {
  MentuOperationName,
  MentuPaneMode,
  MentuRuntimeMessageKind
} from '../../../../../shared/mentu-pane-types'
import type { MentuSessionReview } from '../../../../../shared/mentu-session-approval'
import type {
  MentuSessionPersistedState,
  MentuSessionStatesByKey
} from '../../../../../shared/mentu-session-state-types'
import type { AppState } from '../../types'

export type MentuSessionRuntimeState = {
  targetFingerprint: string | null
  loadedRecipePath: string | null
  catalog: MentuRecipeCatalog | null
  document: MentuRecipeDocument | null
  sourceBaseline: string | null
  capability: MentuCapability | null
  loading: boolean
  loadingRecipe: boolean
  runtimeMessage: string | null
  runtimeMessageKind: MentuRuntimeMessageKind
  result: MentuCommandResult | null
  evidence: MentuRunEvidence | null
  evidenceReadRunId?: string | null
  admission?: {
    review: MentuSessionReview | null
    operation: 'run' | 'resume' | 'retry-step' | null
    approvalId?: string
  }
  selectedNodeId: string | null
  saving: boolean
  operation: MentuOperationName | null
}

export const EMPTY_MENTU_SESSION_RUNTIME: MentuSessionRuntimeState = {
  targetFingerprint: null,
  loadedRecipePath: null,
  catalog: null,
  document: null,
  sourceBaseline: null,
  capability: null,
  loading: false,
  loadingRecipe: false,
  runtimeMessage: null,
  runtimeMessageKind: 'unavailable',
  result: null,
  evidence: null,
  evidenceReadRunId: null,
  admission: { review: null, operation: null },
  selectedNodeId: null,
  saving: false,
  operation: null
}

export type MentuSessionSlice = {
  /** Durable selection/drafts. The UI writer persists this map. */
  mentuSessionStatesByKey: MentuSessionStatesByKey
  /** In-memory catalog, source and run projection shared by both surfaces. */
  mentuRuntimeBySessionKey: Record<string, MentuSessionRuntimeState>
  setMentuSessionState: (sessionKey: string, patch: Partial<MentuSessionPersistedState>) => void
  setMentuRuntimeState: (sessionKey: string, patch: Partial<MentuSessionRuntimeState>) => void
  clearMentuRuntimeState: (sessionKey: string) => void
}

const DEFAULT_MENTU_SESSION_STATE: MentuSessionPersistedState = {
  selectedPath: null,
  mode: 'graph' satisfies MentuPaneMode,
  draftSourceByPath: {},
  lastRunId: null
}

export const createMentuSessionSlice: StateCreator<AppState, [], [], MentuSessionSlice> = (
  set
) => ({
  mentuSessionStatesByKey: {},
  mentuRuntimeBySessionKey: {},
  setMentuSessionState: (sessionKey, patch) =>
    set((state) => {
      const current = state.mentuSessionStatesByKey[sessionKey] ?? DEFAULT_MENTU_SESSION_STATE
      const next = { ...current, ...patch }
      if (
        current.selectedPath === next.selectedPath &&
        current.mode === next.mode &&
        current.draftSourceByPath === next.draftSourceByPath &&
        current.lastRunId === next.lastRunId
      ) {
        return {}
      }
      return {
        mentuSessionStatesByKey: {
          ...state.mentuSessionStatesByKey,
          [sessionKey]: next
        }
      }
    }),
  setMentuRuntimeState: (sessionKey, patch) =>
    set((state) => ({
      mentuRuntimeBySessionKey: {
        ...state.mentuRuntimeBySessionKey,
        [sessionKey]: {
          ...EMPTY_MENTU_SESSION_RUNTIME,
          ...state.mentuRuntimeBySessionKey[sessionKey],
          ...patch
        }
      }
    })),
  clearMentuRuntimeState: (sessionKey) =>
    set((state) => {
      if (!Object.hasOwn(state.mentuRuntimeBySessionKey, sessionKey)) {
        return {}
      }
      const next = { ...state.mentuRuntimeBySessionKey }
      delete next[sessionKey]
      return { mentuRuntimeBySessionKey: next }
    })
})
