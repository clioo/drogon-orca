import type {
  MentuAdapterCapability,
  MentuRecipeDocument,
  MentuRecipeStep
} from '../../../../shared/mentu-recipe-contract'
import {
  parseMentuRecipeJson,
  serializeMentuRecipeDocument
} from '../../../../shared/mentu-recipe-contract'

export type RecipeStepDraft = {
  backend: string
  model: string
  dependencies: string
  timeout: string
  retries: string
}

export type RecipeStepUpdateResult =
  | { ok: true; document: MentuRecipeDocument }
  | { ok: false; message: string }

export function draftForRecipeStep(step: MentuRecipeStep): RecipeStepDraft {
  return {
    backend: step.backend ?? '',
    model: step.model ?? '',
    dependencies: step.depends_on?.join(', ') ?? '',
    timeout: step.timeout?.toString() ?? '',
    retries: step.max_retries?.toString() ?? ''
  }
}

function optionalInteger(value: string, label: string): number | undefined | string {
  const trimmed = value.trim()
  if (!trimmed) {
    return undefined
  }
  if (!/^\d+$/.test(trimmed)) {
    return `${label} must be a non-negative integer.`
  }
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) ? parsed : `${label} is outside the supported range.`
}

export function updateRecipeStepDocument(
  document: MentuRecipeDocument,
  stepLabel: string,
  draft: RecipeStepDraft
): RecipeStepUpdateResult {
  const timeout = optionalInteger(draft.timeout, 'Timeout')
  if (typeof timeout === 'string') {
    return { ok: false, message: timeout }
  }
  const retries = optionalInteger(draft.retries, 'Retries')
  if (typeof retries === 'string') {
    return { ok: false, message: retries }
  }
  let found = false
  const dependencies = [
    ...new Set(draft.dependencies.split(',').map((item) => item.trim()))
  ].filter(Boolean)
  const steps = document.recipe.steps?.map((step) => {
    if (step.label !== stepLabel) {
      return step
    }
    found = true
    return {
      ...step,
      backend: draft.backend.trim() || undefined,
      model: draft.model.trim() || undefined,
      depends_on: dependencies.length > 0 ? dependencies : undefined,
      timeout,
      max_retries: retries
    }
  })
  if (!found || !steps) {
    return { ok: false, message: `Recipe step ${stepLabel} is no longer available.` }
  }
  const candidate: MentuRecipeDocument = {
    ...document,
    recipe: { ...document.recipe, steps }
  }
  const parsed = parseMentuRecipeJson(serializeMentuRecipeDocument(candidate))
  if (!parsed.ok) {
    return {
      ok: false,
      message: parsed.issues.map((issue) => `${issue.path}: ${issue.message}`).join(' · ')
    }
  }
  return {
    ok: true,
    document: {
      ...candidate,
      recipe: parsed.recipe,
      raw: parsed.raw,
      unknownFields: parsed.unknownFields
    }
  }
}

export function deterministicAdapterModels(adapter: MentuAdapterCapability | undefined): string[] {
  const models = adapter?.raw.models ?? adapter?.raw.supported_models
  return Array.isArray(models) && models.every((model) => typeof model === 'string')
    ? [...new Set(models)]
    : []
}
