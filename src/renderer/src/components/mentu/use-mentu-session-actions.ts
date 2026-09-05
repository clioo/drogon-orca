import { useCallback } from 'react'
import type {
  MentuCommandResult,
  MentuRecipeDocument,
  MentuRunEvidence,
  MentuWorkspaceTarget
} from '../../../../shared/mentu-recipe-contract'
import type { MentuPaneMode } from '../../../../shared/mentu-pane-types'
import { useAppStore } from '@/store'
import { buildRecipeGraph, recipeReferenceForCatalogEntry } from './recipe-graph'
import {
  applyMentuDraftSource,
  formatMentuValidationIssues,
  withMentuDraftSource,
  withoutMentuDraftSource
} from './mentu-session-draft-state'
import { updateRecipeStepDocument, type RecipeStepDraft } from './recipe-pane-editor'
import { getMentuApi } from './recipe-pane-runtime'
import { currentMentuRuntimeState, currentMentuSessionState } from './mentu-session-state-access'
type MentuSessionActionsArgs = {
  sessionKey: string | null
  selectedPath: string | null
  target: MentuWorkspaceTarget
  document: MentuRecipeDocument | null
}

export function useMentuSessionActions({
  sessionKey,
  selectedPath,
  target,
  document
}: MentuSessionActionsArgs) {
  const setSessionState = useAppStore((state) => state.setMentuSessionState)
  const setRuntimeState = useAppStore((state) => state.setMentuRuntimeState)

  const setMode = useCallback(
    (nextMode: MentuPaneMode) => {
      if (sessionKey) {
        setSessionState(sessionKey, { mode: nextMode })
      }
    },
    [sessionKey, setSessionState]
  )
  const setSelectedPath = useCallback(
    (nextPath: string | null) => {
      if (sessionKey) {
        setSessionState(sessionKey, { selectedPath: nextPath })
      }
    },
    [sessionKey, setSessionState]
  )
  const setResult = useCallback(
    (nextResult: MentuCommandResult | null) => {
      if (sessionKey) {
        setRuntimeState(sessionKey, { result: nextResult })
      }
    },
    [sessionKey, setRuntimeState]
  )
  const setEvidence = useCallback(
    (nextEvidence: MentuRunEvidence | null) => {
      if (sessionKey) {
        setRuntimeState(sessionKey, { evidence: nextEvidence })
      }
    },
    [sessionKey, setRuntimeState]
  )
  const setSelectedNodeId = useCallback(
    (nextNodeId: string | null) => {
      if (sessionKey) {
        setRuntimeState(sessionKey, { selectedNodeId: nextNodeId })
      }
    },
    [sessionKey, setRuntimeState]
  )
  const setOperationRunning = useCallback(
    (running: boolean) => {
      if (sessionKey) {
        setRuntimeState(sessionKey, {
          operation: running ? (currentMentuRuntimeState(sessionKey)?.operation ?? 'run') : null
        })
      }
    },
    [sessionKey, setRuntimeState]
  )
  const setDraftSource = useCallback(
    (source: string) => {
      if (!sessionKey || !selectedPath) {
        return
      }
      setSessionState(sessionKey, {
        draftSourceByPath: withMentuDraftSource(
          currentMentuSessionState(sessionKey),
          selectedPath,
          source
        )
      })
    },
    [selectedPath, sessionKey, setSessionState]
  )
  const applyDraft = useCallback((): boolean => {
    if (!sessionKey || !selectedPath || !document) {
      return false
    }
    const source = currentMentuSessionState(sessionKey).draftSourceByPath[selectedPath]
    if (source === undefined) {
      return true
    }
    const applied = applyMentuDraftSource(document, source)
    if (!('document' in applied)) {
      setRuntimeState(sessionKey, {
        runtimeMessageKind: 'invalid',
        runtimeMessage: applied.message
      })
      return false
    }
    setRuntimeState(sessionKey, {
      document: applied.document,
      selectedNodeId: null,
      runtimeMessage: null
    })
    return true
  }, [document, selectedPath, sessionKey, setRuntimeState])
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
  const saveSelectedStep = useCallback(
    async (draft: RecipeStepDraft): Promise<void> => {
      if (!sessionKey) {
        return
      }
      const api = getMentuApi()
      const currentRuntime = currentMentuRuntimeState(sessionKey)
      const currentCatalog = currentRuntime?.catalog
      const currentDocument = currentRuntime?.document
      const currentGraph = currentDocument ? buildRecipeGraph(currentDocument.recipe) : null
      const currentSelectedNode =
        currentGraph?.nodes.find((node) => node.id === currentRuntime?.selectedNodeId) ?? null
      if (!api || !currentCatalog || !currentDocument || !currentSelectedNode?.step) {
        setRuntimeUnavailable('The selected recipe step is not available for editing.')
        return
      }
      const recipe = recipeReferenceForCatalogEntry(currentCatalog.root, currentDocument.path)
      if (!recipe || !currentDocument.source) {
        setRuntimeState(sessionKey, {
          runtimeMessageKind: 'invalid',
          runtimeMessage: 'Reload the source recipe before saving edits.'
        })
        return
      }
      const update = updateRecipeStepDocument(currentDocument, currentSelectedNode.label, draft)
      if (!update.ok) {
        setRuntimeState(sessionKey, {
          runtimeMessageKind: 'invalid',
          runtimeMessage: update.message
        })
        return
      }
      setRuntimeState(sessionKey, { saving: true })
      try {
        const saved = await api.saveRecipe({
          workspace: target,
          recipe,
          document: update.document,
          expectedSource: currentDocument.source
        })
        if (saved.status === 'saved') {
          setRuntimeState(sessionKey, {
            document: saved.document,
            sourceBaseline: saved.document.source ?? null,
            runtimeMessage: null,
            runtimeMessageKind: 'unavailable'
          })
          setSessionState(sessionKey, {
            draftSourceByPath: withoutMentuDraftSource(
              currentMentuSessionState(sessionKey),
              currentDocument.path
            )
          })
        } else {
          setRuntimeState(sessionKey, {
            runtimeMessageKind: saved.status === 'conflict' ? 'conflict' : saved.status,
            runtimeMessage:
              saved.status === 'invalid' ? formatMentuValidationIssues(saved.issues) : saved.message
          })
        }
      } catch (error) {
        setRuntimeState(sessionKey, {
          runtimeMessageKind: 'unavailable',
          runtimeMessage: error instanceof Error ? error.message : String(error)
        })
      } finally {
        setRuntimeState(sessionKey, { saving: false })
      }
    },
    [sessionKey, setRuntimeState, setRuntimeUnavailable, setSessionState, target]
  )

  return {
    setMode,
    setSelectedPath,
    setResult,
    setEvidence,
    setSelectedNodeId,
    setOperationRunning,
    setDraftSource,
    applyDraft,
    setRuntimeUnavailable,
    saveSelectedStep
  }
}
