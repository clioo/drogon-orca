import { useEffect } from 'react'
import type {
  MentuRecipeListEntry,
  MentuWorkspaceTarget
} from '../../../../shared/mentu-recipe-contract'
import { useAppStore } from '@/store'
import type { MentuSessionRuntimeState } from '@/store/slices/mentu-session/mentu-session-state'
import { recipeReferenceForCatalogEntry } from './recipe-graph'
import { applyMentuDraftSource, formatMentuValidationIssues } from './mentu-session-draft-state'
import { getMentuApi } from './recipe-pane-runtime'
import type { MentuSessionScope } from './mentu-session-identity'
import {
  discoveryRequestForScope,
  recipeLoadRequestForScope
} from './mentu-session-request-coalescer'
import {
  currentMentuRuntimeState,
  currentMentuSessionState,
  DEFAULT_MENTU_SESSION_STATE,
  EMPTY_MENTU_SESSION_RUNTIME
} from './mentu-session-state-access'
import { useMentuSessionEvidenceRestore } from './use-mentu-session-evidence-restore'

const EMPTY_CATALOG_ENTRIES: MentuRecipeListEntry[] = []

export function useMentuSessionLoading(
  scope: MentuSessionScope | null,
  sessionKey: string | null,
  target: MentuWorkspaceTarget
) {
  const persisted = useAppStore((state) =>
    sessionKey ? state.mentuSessionStatesByKey[sessionKey] : undefined
  )
  const runtime = useAppStore((state) =>
    sessionKey ? (state.mentuRuntimeBySessionKey[sessionKey] ?? null) : null
  )
  const setSessionState = useAppStore((state) => state.setMentuSessionState)
  const setRuntimeState = useAppStore((state) => state.setMentuRuntimeState)
  const persistedState = persisted ?? DEFAULT_MENTU_SESSION_STATE
  const runtimeState = runtime ?? EMPTY_MENTU_SESSION_RUNTIME

  useEffect(() => {
    if (!scope || !sessionKey) {
      return
    }
    const existing = currentMentuRuntimeState(sessionKey)
    if (existing?.targetFingerprint === scope.fingerprint && !existing.loading) {
      return
    }

    setRuntimeState(sessionKey, {
      ...EMPTY_MENTU_SESSION_RUNTIME,
      targetFingerprint: scope.fingerprint,
      loading: true
    })
    const api = getMentuApi()
    if (!api) {
      setRuntimeState(sessionKey, {
        loading: false,
        runtimeMessageKind: 'unavailable',
        runtimeMessage: 'Mentu Recipes is not available in this Orca runtime.'
      })
      return
    }

    let cancelled = false
    const requestKey = JSON.stringify({ sessionKey, target: scope.fingerprint })
    void discoveryRequestForScope(requestKey, api, target).then(
      ({ capabilityResult, catalogResult }) => {
        if (cancelled) {
          return
        }

        const patch: Partial<MentuSessionRuntimeState> = {
          loading: false,
          capability: 'label' in capabilityResult ? capabilityResult : null,
          runtimeMessage: null,
          runtimeMessageKind: 'unavailable'
        }
        if (capabilityResult.status !== 'available') {
          patch.runtimeMessage =
            capabilityResult.message ?? 'Mentu Recipes is unavailable on the execution host.'
        }
        if (!catalogResult) {
          patch.catalog = null
          patch.runtimeMessage = 'Mentu Recipes could not discover workspace recipes.'
        } else {
          patch.catalog = catalogResult
          if (catalogResult.status === 'unavailable') {
            patch.runtimeMessage =
              catalogResult.message ?? 'Mentu Recipes is unavailable on the execution host.'
          }
        }
        setRuntimeState(sessionKey, patch)
      }
    )
    return () => {
      cancelled = true
    }
  }, [scope, sessionKey, setRuntimeState, target])

  const catalog = runtimeState.catalog
  useEffect(() => {
    if (!scope || !sessionKey || !catalog || catalog.status !== 'available') {
      return
    }
    const current = currentMentuSessionState(sessionKey)
    const validEntries = catalog.entries.filter((entry) => entry.status === 'valid')
    const selectedPath = validEntries.some((entry) => entry.path === current.selectedPath)
      ? current.selectedPath
      : (validEntries[0]?.path ?? null)
    if (selectedPath !== current.selectedPath) {
      setSessionState(sessionKey, { selectedPath })
    }
  }, [catalog, scope, sessionKey, setSessionState])

  const selectedPath = persistedState.selectedPath
  useEffect(() => {
    if (!scope || !sessionKey || !catalog || catalog.status !== 'available' || !selectedPath) {
      return
    }
    const existing = currentMentuRuntimeState(sessionKey)
    if (
      existing?.targetFingerprint === scope.fingerprint &&
      existing.loadedRecipePath === selectedPath &&
      !existing.loadingRecipe
    ) {
      return
    }

    const recipe = recipeReferenceForCatalogEntry(catalog.root, selectedPath)
    if (!recipe) {
      setRuntimeState(sessionKey, {
        targetFingerprint: scope.fingerprint,
        loadedRecipePath: selectedPath,
        loadingRecipe: false,
        document: null,
        sourceBaseline: null,
        runtimeMessageKind: 'invalid',
        runtimeMessage: 'The selected recipe is outside the workspace recipe root.'
      })
      return
    }
    const api = getMentuApi()
    if (!api) {
      setRuntimeState(sessionKey, {
        targetFingerprint: scope.fingerprint,
        loadedRecipePath: selectedPath,
        loadingRecipe: false,
        document: null,
        sourceBaseline: null,
        runtimeMessageKind: 'unavailable',
        runtimeMessage: 'Mentu Recipes is not available in this Orca runtime.'
      })
      return
    }

    const sameRecipeIsLoading =
      existing?.targetFingerprint === scope.fingerprint &&
      existing.loadedRecipePath === selectedPath &&
      existing.loadingRecipe
    if (!sameRecipeIsLoading) {
      setRuntimeState(sessionKey, {
        targetFingerprint: scope.fingerprint,
        loadedRecipePath: selectedPath,
        loadingRecipe: true,
        document: null,
        sourceBaseline: null,
        evidence: null,
        evidenceReadRunId: null,
        admission: { review: null, operation: null },
        result: null,
        selectedNodeId: null,
        runtimeMessage: null
      })
    }
    let cancelled = false
    const requestKey = JSON.stringify({
      sessionKey,
      target: scope.fingerprint,
      recipe: selectedPath
    })
    void recipeLoadRequestForScope(requestKey, api, target, recipe)
      .then((loaded) => {
        if (cancelled) {
          return
        }
        if (loaded.status === 'valid') {
          const savedDraft = currentMentuSessionState(sessionKey).draftSourceByPath[selectedPath]
          let document = loaded.document
          let draftMessage: string | null = null
          if (savedDraft !== undefined) {
            const applied = applyMentuDraftSource(loaded.document, savedDraft)
            if ('document' in applied) {
              document = applied.document
            } else {
              draftMessage = `Saved draft could not be applied: ${applied.message}`
            }
          }
          setRuntimeState(sessionKey, {
            document,
            sourceBaseline: loaded.document.source ?? null,
            loadingRecipe: false,
            runtimeMessageKind: draftMessage ? 'invalid' : 'unavailable',
            runtimeMessage: draftMessage
          })
        } else if (loaded.status === 'invalid') {
          setRuntimeState(sessionKey, {
            document: null,
            sourceBaseline: null,
            loadingRecipe: false,
            runtimeMessageKind: 'invalid',
            runtimeMessage: formatMentuValidationIssues(loaded.issues)
          })
        } else {
          setRuntimeState(sessionKey, {
            document: null,
            sourceBaseline: null,
            loadingRecipe: false,
            runtimeMessageKind: 'unavailable',
            runtimeMessage: loaded.message
          })
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setRuntimeState(sessionKey, {
            document: null,
            sourceBaseline: null,
            loadingRecipe: false,
            runtimeMessageKind: 'unavailable',
            runtimeMessage: error instanceof Error ? error.message : String(error)
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [catalog, scope, selectedPath, sessionKey, setRuntimeState, target])

  useMentuSessionEvidenceRestore({
    scope,
    sessionKey,
    target,
    document: runtimeState.document,
    lastRunId: persistedState.lastRunId,
    evidenceReadRunId: runtimeState.evidenceReadRunId,
    setRuntimeState
  })

  return {
    persistedState,
    runtimeState,
    catalog,
    selectedPath,
    setSessionState,
    setRuntimeState,
    validEntries:
      catalog?.entries.filter((entry) => entry.status === 'valid') ?? EMPTY_CATALOG_ENTRIES
  }
}
