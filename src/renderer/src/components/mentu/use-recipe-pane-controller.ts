import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  MentuCapability,
  MentuCommandResult,
  MentuRecipeCatalog,
  MentuRecipeDocument,
  MentuRecipeListEntry,
  MentuRunEvidence,
  MentuWorkspaceTarget
} from '../../../../shared/mentu-recipe-contract'
import { stringifyMentuRecipeDocument } from '../../../../shared/mentu-recipe-contract'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { useAppStore } from '@/store'
import { buildRecipeGraph, recipeReferenceForCatalogEntry } from './recipe-graph'
import { updateRecipeStepDocument, type RecipeStepDraft } from './recipe-pane-editor'
import { getMentuApi } from './recipe-pane-runtime'

const EMPTY_CATALOG_ENTRIES: MentuRecipeListEntry[] = []

export type RecipePaneMode = 'graph' | 'run' | 'evidence' | 'metrics'
export type RecipeRuntimeMessageKind = 'unavailable' | 'invalid' | 'conflict'

export function useRecipePaneController(worktreeId: string) {
  const worktree = useAppStore((state) =>
    state.getKnownWorktreeById(worktreeId, state.activeWorkspaceExecutionHostId ?? undefined)
  )
  const executionHostId = useAppStore((state) =>
    getResolvedExecutionHostIdForWorktree(state, worktreeId)
  )
  const target = useMemo<MentuWorkspaceTarget>(
    () => ({
      workspacePath: worktree?.path ?? '',
      workspaceKind: worktreeId.startsWith('folder:') ? 'folder' : 'worktree',
      ...(worktreeId.startsWith('folder:')
        ? { workspaceKey: worktreeId as `folder:${string}` }
        : {}),
      ...(executionHostId ? { executionHostId } : {})
    }),
    [executionHostId, worktree?.path, worktreeId]
  )
  const [mode, setMode] = useState<RecipePaneMode>('graph')
  const [catalog, setCatalog] = useState<MentuRecipeCatalog | null>(null)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [document, setDocument] = useState<MentuRecipeDocument | null>(null)
  const [capability, setCapability] = useState<MentuCapability | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingRecipe, setLoadingRecipe] = useState(false)
  const [runtimeMessage, setRuntimeMessage] = useState<string | null>(null)
  const [runtimeMessageKind, setRuntimeMessageKind] =
    useState<RecipeRuntimeMessageKind>('unavailable')
  const [result, setResult] = useState<MentuCommandResult | null>(null)
  const [evidence, setEvidence] = useState<MentuRunEvidence | null>(null)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [operationRunning, setOperationRunning] = useState(false)

  useEffect(() => {
    let cancelled = false
    const api = getMentuApi()
    setLoading(true)
    setCatalog(null)
    setDocument(null)
    setSelectedPath(null)
    setEvidence(null)
    setResult(null)
    setCapability(null)
    setRuntimeMessage(null)
    setRuntimeMessageKind('unavailable')
    if (!target.workspacePath || !executionHostId) {
      setRuntimeMessage('The workspace execution owner could not be resolved safely.')
      setLoading(false)
      return () => {
        cancelled = true
      }
    }
    if (!api) {
      setRuntimeMessage('Mentu Recipes is not available in this Orca runtime.')
      setLoading(false)
      return () => {
        cancelled = true
      }
    }
    void (async () => {
      const [capabilityResult, catalogResult] = await Promise.all([
        api.capability(target).catch((error) => ({
          status: 'unavailable' as const,
          message: error instanceof Error ? error.message : String(error)
        })),
        api.listRecipes(target).catch(() => null)
      ])
      if (cancelled) {
        return
      }
      if ('label' in capabilityResult) {
        setCapability(capabilityResult)
      }
      if (capabilityResult.status !== 'available') {
        setRuntimeMessage(
          capabilityResult.message ?? 'Mentu Recipes is unavailable on the execution host.'
        )
      }
      if (!catalogResult) {
        setRuntimeMessage('Mentu Recipes could not discover workspace recipes.')
        setLoading(false)
        return
      }
      setCatalog(catalogResult)
      if (catalogResult.status === 'unavailable') {
        setRuntimeMessage(
          catalogResult.message ?? 'Mentu Recipes is unavailable on the execution host.'
        )
      }
      const firstValid = catalogResult.entries.find((entry) => entry.status === 'valid')
      setSelectedPath(firstValid?.path ?? null)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [executionHostId, target])

  useEffect(() => {
    let cancelled = false
    const api = getMentuApi()
    if (!api || !catalog || !selectedPath) {
      setDocument(null)
      setLoadingRecipe(false)
      return () => {
        cancelled = true
      }
    }
    const recipe = recipeReferenceForCatalogEntry(catalog.root, selectedPath)
    if (!recipe) {
      setRuntimeMessageKind('invalid')
      setRuntimeMessage('The selected recipe is outside the workspace recipe root.')
      setDocument(null)
      setLoadingRecipe(false)
      return () => {
        cancelled = true
      }
    }
    setDocument(null)
    setEvidence(null)
    setResult(null)
    setSelectedNodeId(null)
    setLoadingRecipe(true)
    void api
      .loadRecipe({ workspace: target, recipe })
      .then((loaded) => {
        if (cancelled) {
          return
        }
        if (loaded.status === 'valid') {
          setDocument(loaded.document)
          if (capability?.status === 'available') {
            setRuntimeMessage(null)
          }
        } else if (loaded.status === 'invalid') {
          setRuntimeMessageKind('invalid')
          setRuntimeMessage(
            loaded.issues.map((issue) => `${issue.path}: ${issue.message}`).join(' · ')
          )
        } else {
          setRuntimeMessageKind('unavailable')
          setRuntimeMessage(loaded.message)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setRuntimeMessageKind('unavailable')
          setRuntimeMessage(error instanceof Error ? error.message : String(error))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingRecipe(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [capability?.status, catalog, selectedPath, target])

  const graph = useMemo(() => (document ? buildRecipeGraph(document.recipe) : null), [document])
  const selectedNode = graph?.nodes.find((node) => node.id === selectedNodeId) ?? null
  const validEntries =
    catalog?.entries.filter((entry) => entry.status === 'valid') ?? EMPTY_CATALOG_ENTRIES
  const invalidCount = (catalog?.entries ?? []).filter((entry) => entry.status === 'invalid').length
  const unknownFieldCount = document
    ? Object.keys(document.unknownFields.root).length +
      Object.values(document.unknownFields.steps).reduce(
        (count, fields) => count + Object.keys(fields).length,
        0
      ) +
      Object.values(document.unknownFields.recipes).reduce(
        (count, fields) => count + Object.keys(fields).length,
        0
      )
    : 0

  const saveSelectedStep = useCallback(
    async (draft: RecipeStepDraft): Promise<void> => {
      const api = getMentuApi()
      if (!api || !catalog || !document || !selectedNode?.step) {
        setRuntimeMessageKind('unavailable')
        setRuntimeMessage('The selected recipe step is not available for editing.')
        return
      }
      const recipe = recipeReferenceForCatalogEntry(catalog.root, document.path)
      if (!recipe || !document.source) {
        setRuntimeMessageKind('invalid')
        setRuntimeMessage('Reload the source recipe before saving edits.')
        return
      }
      const update = updateRecipeStepDocument(document, selectedNode.label, draft)
      if (!update.ok) {
        setRuntimeMessageKind('invalid')
        setRuntimeMessage(update.message)
        return
      }
      setSaving(true)
      try {
        const saved = await api.saveRecipe({
          workspace: target,
          recipe,
          document: update.document,
          expectedSource: document.source
        })
        if (saved.status === 'saved') {
          setDocument(saved.document)
          setRuntimeMessage(null)
          return
        }
        setRuntimeMessageKind(saved.status === 'conflict' ? 'conflict' : saved.status)
        setRuntimeMessage(
          saved.status === 'invalid'
            ? saved.issues.map((issue) => `${issue.path}: ${issue.message}`).join(' · ')
            : saved.message
        )
      } catch (error) {
        setRuntimeMessageKind('unavailable')
        setRuntimeMessage(error instanceof Error ? error.message : String(error))
      } finally {
        setSaving(false)
      }
    },
    [catalog, document, selectedNode, target]
  )

  return {
    mode,
    setMode,
    catalog,
    selectedPath,
    setSelectedPath,
    document,
    capability,
    loading,
    loadingRecipe,
    runtimeMessage,
    runtimeMessageKind,
    result,
    setResult,
    evidence,
    setEvidence,
    selectedNodeId,
    setSelectedNodeId,
    selectedNode,
    graph,
    validEntries,
    invalidCount,
    unknownFieldCount,
    target,
    saving,
    operationRunning,
    setOperationRunning,
    busy: saving || operationRunning,
    saveSelectedStep,
    setRuntimeUnavailable: (message: string) => {
      setRuntimeMessageKind('unavailable')
      setRuntimeMessage(message)
    },
    sourceText: document ? stringifyMentuRecipeDocument(document) : ''
  }
}

export type RecipePaneController = ReturnType<typeof useRecipePaneController>
