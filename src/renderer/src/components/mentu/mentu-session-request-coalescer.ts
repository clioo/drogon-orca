import type { MentuWorkspaceTarget } from '../../../../shared/mentu-recipe-contract'

type MentuApi = NonNullable<typeof window.api.mentu>
type MentuCapabilityResult =
  | Awaited<ReturnType<MentuApi['capability']>>
  | { status: 'unavailable'; message: string }
type MentuCatalogResult = Awaited<ReturnType<MentuApi['listRecipes']>>
type MentuDiscoveryRequest = Promise<{
  capabilityResult: MentuCapabilityResult
  catalogResult: MentuCatalogResult | null
}>
type MentuRecipeLoadRequest = ReturnType<MentuApi['loadRecipe']>
type MentuRunReadRequest = ReturnType<MentuApi['readRun']>

const mentuDiscoveryRequestsByScope = new Map<string, MentuDiscoveryRequest>()
const mentuRecipeLoadRequestsByScope = new Map<string, MentuRecipeLoadRequest>()
const mentuRunReadRequestsByScope = new Map<string, MentuRunReadRequest>()

export function discoveryRequestForScope(
  requestKey: string,
  api: MentuApi,
  target: MentuWorkspaceTarget
): MentuDiscoveryRequest {
  const existing = mentuDiscoveryRequestsByScope.get(requestKey)
  if (existing) {
    return existing
  }

  const request = Promise.all([
    api.capability(target).catch((error) => ({
      status: 'unavailable' as const,
      message: error instanceof Error ? error.message : String(error)
    })),
    api.listRecipes(target).catch(() => null)
  ]).then(([capabilityResult, catalogResult]) => ({ capabilityResult, catalogResult }))
  mentuDiscoveryRequestsByScope.set(requestKey, request)
  void request.then(
    () => {
      if (mentuDiscoveryRequestsByScope.get(requestKey) === request) {
        mentuDiscoveryRequestsByScope.delete(requestKey)
      }
    },
    () => {
      if (mentuDiscoveryRequestsByScope.get(requestKey) === request) {
        mentuDiscoveryRequestsByScope.delete(requestKey)
      }
    }
  )
  return request
}

export function recipeLoadRequestForScope(
  requestKey: string,
  api: MentuApi,
  target: MentuWorkspaceTarget,
  recipe: string
): MentuRecipeLoadRequest {
  const existing = mentuRecipeLoadRequestsByScope.get(requestKey)
  if (existing) {
    return existing
  }

  const request = api.loadRecipe({ workspace: target, recipe })
  mentuRecipeLoadRequestsByScope.set(requestKey, request)
  void request.then(
    () => {
      if (mentuRecipeLoadRequestsByScope.get(requestKey) === request) {
        mentuRecipeLoadRequestsByScope.delete(requestKey)
      }
    },
    () => {
      if (mentuRecipeLoadRequestsByScope.get(requestKey) === request) {
        mentuRecipeLoadRequestsByScope.delete(requestKey)
      }
    }
  )
  return request
}

export function readRunRequestForScope(
  requestKey: string,
  api: MentuApi,
  target: MentuWorkspaceTarget,
  runId: string
): MentuRunReadRequest {
  const existing = mentuRunReadRequestsByScope.get(requestKey)
  if (existing) {
    return existing
  }
  const request = api.readRun({ workspace: target, runId })
  mentuRunReadRequestsByScope.set(requestKey, request)
  void request.then(
    () => {
      if (mentuRunReadRequestsByScope.get(requestKey) === request) {
        mentuRunReadRequestsByScope.delete(requestKey)
      }
    },
    () => {
      if (mentuRunReadRequestsByScope.get(requestKey) === request) {
        mentuRunReadRequestsByScope.delete(requestKey)
      }
    }
  )
  return request
}
