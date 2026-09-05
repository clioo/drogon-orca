import { useMemo } from 'react'
import type { MentuWorkspaceTarget } from '../../../../shared/mentu-recipe-contract'
import { stringifyMentuRecipeDocument } from '../../../../shared/mentu-recipe-contract'
import type { MentuRuntimeMessageKind } from '../../../../shared/mentu-pane-types'
import { useAppStore } from '@/store'
import { buildRecipeGraph } from './recipe-graph'
import { hasMentuDraftForPath } from './mentu-session-draft-state'
import { resolveMentuSessionScope } from './mentu-session-identity'
import { useMentuSessionActions } from './use-mentu-session-actions'
import { useMentuSessionLoading } from './use-mentu-session-loading'

const EMPTY_TARGET: MentuWorkspaceTarget = {
  workspacePath: '',
  workspaceKind: 'worktree'
}

export function useRecipePaneController(worktreeId: string) {
  const scopeFingerprint = useAppStore(
    (state) => resolveMentuSessionScope(state, worktreeId)?.fingerprint ?? null
  )
  const scope = useMemo(
    () => (scopeFingerprint ? resolveMentuSessionScope(useAppStore.getState(), worktreeId) : null),
    [scopeFingerprint, worktreeId]
  )
  const sessionKey = scope?.key ?? null
  const target = scope?.target ?? EMPTY_TARGET
  const { persistedState, runtimeState, catalog, selectedPath, validEntries } =
    useMentuSessionLoading(scope, sessionKey, target)
  const graph = useMemo(
    () => (runtimeState.document ? buildRecipeGraph(runtimeState.document.recipe) : null),
    [runtimeState.document]
  )
  const selectedNode = graph?.nodes.find((node) => node.id === runtimeState.selectedNodeId) ?? null
  const invalidCount = (catalog?.entries ?? []).filter((entry) => entry.status === 'invalid').length
  const unknownFieldCount = runtimeState.document
    ? Object.keys(runtimeState.document.unknownFields.root).length +
      Object.values(runtimeState.document.unknownFields.steps).reduce(
        (count, fields) => count + Object.keys(fields).length,
        0
      ) +
      Object.values(runtimeState.document.unknownFields.recipes).reduce(
        (count, fields) => count + Object.keys(fields).length,
        0
      )
    : 0
  const draftSource = runtimeState.document
    ? hasMentuDraftForPath(persistedState, runtimeState.document.path)
      ? persistedState.draftSourceByPath[runtimeState.document.path]!
      : stringifyMentuRecipeDocument(runtimeState.document)
    : ''
  const actions = useMentuSessionActions({
    sessionKey,
    sessionId: scope?.sessionId ?? null,
    selectedPath,
    target,
    document: runtimeState.document
  })
  const runtimeMessage =
    runtimeState.runtimeMessage ??
    (!scope ? 'Select an active workspace session to inspect Mentu recipes.' : null)
  const runtimeMessageKind: MentuRuntimeMessageKind = runtimeMessage
    ? runtimeState.runtimeMessageKind
    : 'unavailable'

  return {
    scope,
    sessionKey,
    mode: persistedState.mode,
    ...actions,
    catalog,
    selectedPath,
    document: runtimeState.document,
    capability: runtimeState.capability,
    loading: runtimeState.loading,
    loadingRecipe: runtimeState.loadingRecipe,
    runtimeMessage,
    runtimeMessageKind,
    result: runtimeState.result,
    evidence: runtimeState.evidence,
    admission: runtimeState.admission ?? { review: null, operation: null },
    selectedNodeId: runtimeState.selectedNodeId,
    selectedNode,
    graph,
    validEntries,
    invalidCount,
    unknownFieldCount,
    target,
    saving: runtimeState.saving,
    operationRunning: runtimeState.operation !== null,
    busy: runtimeState.saving || runtimeState.operation !== null,
    sourceText: draftSource,
    draftSource,
    hasDraft: Boolean(
      runtimeState.document && hasMentuDraftForPath(persistedState, runtimeState.document.path)
    )
  }
}

export type RecipePaneController = ReturnType<typeof useRecipePaneController>
