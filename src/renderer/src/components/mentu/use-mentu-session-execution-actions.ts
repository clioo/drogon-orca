import { useCallback } from 'react'
import type {
  MentuRecipeDocument,
  MentuWorkspaceTarget
} from '../../../../shared/mentu-recipe-contract'
import type {
  MentuSessionExecutionIntent,
  MentuSessionExecutionRequest,
  MentuSessionReviewResult
} from '../../../../shared/mentu-session-approval'
import { useAppStore } from '@/store'
import { recipeReferenceForCatalogEntry } from './recipe-graph'
import { getMentuApi } from './recipe-pane-runtime'
import { currentMentuRuntimeState, currentMentuSessionState } from './mentu-session-state-access'

type MentuSessionExecutionActionsArgs = {
  sessionKey: string | null
  sessionId: string | null
  selectedPath: string | null
  target: MentuWorkspaceTarget
  document: MentuRecipeDocument | null
}

export function useMentuSessionExecutionActions({
  sessionKey,
  sessionId,
  selectedPath,
  target,
  document
}: MentuSessionExecutionActionsArgs) {
  const setSessionState = useAppStore((state) => state.setMentuSessionState)
  const setRuntimeState = useAppStore((state) => state.setMentuRuntimeState)
  const setRuntimeUnavailable = useCallback(
    (message: string) => {
      if (sessionKey) {
        setRuntimeState(sessionKey, {
          runtimeMessageKind: 'unavailable',
          runtimeMessage: message
        })
      }
    },
    [sessionKey, setRuntimeState]
  )

  const reviewExecution = useCallback(
    async (
      intent: MentuSessionExecutionIntent,
      stepLabel?: string
    ): Promise<MentuSessionReviewResult | null> => {
      if (!sessionKey || !sessionId || !selectedPath || !document) {
        return null
      }
      const api = getMentuApi()
      const current = currentMentuSessionState(sessionKey)
      if (!api || typeof api.reviewSession !== 'function') {
        setRuntimeUnavailable('This runtime cannot provide admitted Mentu execution.')
        return null
      }
      if (Object.hasOwn(current.draftSourceByPath, selectedPath)) {
        setRuntimeState(sessionKey, {
          runtimeMessageKind: 'invalid',
          runtimeMessage: 'Save or discard the source draft before reviewing execution.'
        })
        return null
      }
      const recipe = recipeReferenceForCatalogEntry(
        currentMentuRuntimeState(sessionKey)?.catalog?.root ?? '',
        document.path
      )
      if (!recipe) {
        setRuntimeUnavailable('The selected recipe is outside the workspace recipe root.')
        return null
      }
      setRuntimeState(sessionKey, {
        operation: intent,
        admission: { review: null, operation: intent },
        runtimeMessage: null
      })
      const evidence = currentMentuRuntimeState(sessionKey)?.evidence
      const request: MentuSessionExecutionRequest = {
        sessionId,
        intent,
        workspace: target,
        recipe,
        ...(intent !== 'run' && evidence ? { runId: evidence.run.value.run_id } : {}),
        ...(stepLabel ? { stepLabel } : {})
      }
      try {
        const result = await api.reviewSession(request)
        setRuntimeState(sessionKey, {
          operation: null,
          admission: { review: result.review ?? null, operation: null },
          runtimeMessage:
            result.status === 'ready'
              ? null
              : result.review?.scope.findings.map((finding) => finding.message).join(' ') ||
                result.message,
          runtimeMessageKind:
            result.status === 'ready' || result.status === 'unavailable' ? 'unavailable' : 'invalid'
        })
        return result
      } catch (error) {
        setRuntimeState(sessionKey, {
          operation: null,
          runtimeMessageKind: 'unavailable',
          runtimeMessage: error instanceof Error ? error.message : String(error)
        })
        return null
      }
    },
    [document, selectedPath, sessionId, sessionKey, setRuntimeState, setRuntimeUnavailable, target]
  )

  const executeExecution = useCallback(
    async (intent: MentuSessionExecutionIntent, stepLabel?: string): Promise<void> => {
      if (!sessionKey) {
        return
      }
      const api = getMentuApi()
      const current = currentMentuRuntimeState(sessionKey)
      const review = current?.admission?.review
      if (
        !api ||
        typeof api.approveSession !== 'function' ||
        typeof api.executeSession !== 'function'
      ) {
        setRuntimeUnavailable('This runtime cannot execute an admitted Mentu review.')
        return
      }
      if (!review || review.scope.intent !== intent || review.scope.stepLabel !== stepLabel) {
        await reviewExecution(intent, stepLabel)
        return
      }
      setRuntimeState(sessionKey, {
        operation: intent,
        admission: { review, operation: intent },
        runtimeMessage: null
      })
      try {
        const approved = await api.approveSession(review.reviewId)
        if (approved.status !== 'approved') {
          setRuntimeState(sessionKey, {
            operation: null,
            runtimeMessageKind: approved.status === 'invalid' ? 'invalid' : 'unavailable',
            runtimeMessage: approved.message
          })
          return
        }
        setRuntimeState(sessionKey, {
          admission: { review, operation: intent, approvalId: approved.approval.approvalId }
        })
        const result = await api.executeSession(approved.approval.approvalId)
        setRuntimeState(sessionKey, {
          operation: null,
          result,
          evidence: result.run ?? currentMentuRuntimeState(sessionKey)?.evidence ?? null,
          evidenceReadRunId: result.run?.run.value.run_id ?? null,
          admission: { review: null, operation: null },
          runtimeMessage:
            result.status === 'successful' || result.status === 'warning'
              ? null
              : result.stderr || result.admission?.message || 'Mentu execution did not complete.',
          runtimeMessageKind:
            result.status === 'failed'
              ? 'execution-failed'
              : result.status === 'invalid'
                ? 'invalid'
                : 'unavailable'
        })
        if (result.run) {
          setSessionState(sessionKey, { lastRunId: result.run.run.value.run_id })
        }
      } catch (error) {
        setRuntimeState(sessionKey, {
          operation: null,
          runtimeMessageKind: 'unavailable',
          runtimeMessage: error instanceof Error ? error.message : String(error)
        })
      }
    },
    [reviewExecution, sessionKey, setRuntimeState, setRuntimeUnavailable, setSessionState]
  )

  const cancelExecution = useCallback(async (): Promise<void> => {
    if (!sessionKey) {
      return
    }
    const approvalId = currentMentuRuntimeState(sessionKey)?.admission?.approvalId
    const api = getMentuApi()
    if (!approvalId || !api || typeof api.cancelSession !== 'function') {
      return
    }
    const result = await api.cancelSession(approvalId)
    setRuntimeState(sessionKey, {
      runtimeMessageKind: 'unavailable',
      runtimeMessage: result.message
    })
  }, [sessionKey, setRuntimeState])

  const clearAdmission = useCallback((): void => {
    if (sessionKey) {
      setRuntimeState(sessionKey, { admission: { review: null, operation: null } })
    }
  }, [sessionKey, setRuntimeState])

  return { reviewExecution, executeExecution, cancelExecution, clearAdmission }
}
