import { useEffect } from 'react'
import type {
  MentuRunEvidence,
  MentuWorkspaceTarget
} from '../../../../shared/mentu-recipe-contract'
import type { MentuSessionScope } from './mentu-session-identity'
import { getMentuApi } from './recipe-pane-runtime'
import { readRunRequestForScope } from './mentu-session-request-coalescer'
import type { MentuSessionRuntimeState } from '@/store/slices/mentu-session'

type RestoreArgs = {
  scope: MentuSessionScope | null
  sessionKey: string | null
  target: MentuWorkspaceTarget
  document: unknown
  lastRunId?: string | null
  evidenceReadRunId?: string | null
  setRuntimeState: (sessionKey: string, patch: Partial<MentuSessionRuntimeState>) => void
}

export function useMentuSessionEvidenceRestore({
  scope,
  sessionKey,
  target,
  document,
  lastRunId,
  evidenceReadRunId,
  setRuntimeState
}: RestoreArgs): void {
  useEffect(() => {
    if (!scope || !sessionKey || !document || !lastRunId || evidenceReadRunId === lastRunId) {
      return
    }
    const api = getMentuApi()
    if (!api || typeof api.readRun !== 'function') {
      setRuntimeState(sessionKey, {
        evidenceReadRunId: lastRunId,
        runtimeMessageKind: 'unavailable',
        runtimeMessage: 'This runtime cannot restore Mentu evidence.'
      })
      return
    }
    setRuntimeState(sessionKey, { operation: 'read-run' })
    let cancelled = false
    const requestKey = JSON.stringify({ sessionKey, target: scope.fingerprint, runId: lastRunId })
    void readRunRequestForScope(requestKey, api, target, lastRunId).then(
      (read) => {
        if (cancelled) {
          return
        }
        if ('evidence' in read) {
          setRuntimeState(sessionKey, {
            evidenceReadRunId: lastRunId,
            evidence: read as MentuRunEvidence,
            runtimeMessage: null,
            runtimeMessageKind: 'unavailable',
            operation: null
          })
        } else {
          setRuntimeState(sessionKey, {
            evidenceReadRunId: lastRunId,
            runtimeMessageKind: read.status === 'invalid' ? 'invalid' : 'unavailable',
            runtimeMessage: read.message,
            operation: null
          })
        }
      },
      (error) => {
        if (!cancelled) {
          setRuntimeState(sessionKey, {
            evidenceReadRunId: lastRunId,
            operation: null,
            runtimeMessageKind: 'unavailable',
            runtimeMessage: error instanceof Error ? error.message : String(error)
          })
        }
      }
    )
    return () => {
      cancelled = true
    }
  }, [document, evidenceReadRunId, lastRunId, scope, sessionKey, setRuntimeState, target])
}
