import type { MentuSessionPersistedState } from '../../../../shared/mentu-session-state-types'
import { useAppStore } from '@/store'
import {
  EMPTY_MENTU_SESSION_RUNTIME,
  type MentuSessionRuntimeState
} from '@/store/slices/mentu-session'

export const DEFAULT_MENTU_SESSION_STATE: MentuSessionPersistedState = {
  selectedPath: null,
  mode: 'graph',
  draftSourceByPath: {},
  lastRunId: null
}

export function currentMentuSessionState(sessionKey: string): MentuSessionPersistedState {
  return useAppStore.getState().mentuSessionStatesByKey[sessionKey] ?? DEFAULT_MENTU_SESSION_STATE
}

export function currentMentuRuntimeState(sessionKey: string): MentuSessionRuntimeState | undefined {
  return useAppStore.getState().mentuRuntimeBySessionKey[sessionKey]
}

export { EMPTY_MENTU_SESSION_RUNTIME }
