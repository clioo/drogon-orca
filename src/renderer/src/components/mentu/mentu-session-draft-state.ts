import type {
  MentuRecipeDocument,
  MentuRecipeValidationIssue
} from '../../../../shared/mentu-recipe-contract'
import { parseMentuRecipeJson } from '../../../../shared/mentu-recipe-contract'
import type { MentuSessionPersistedState } from '../../../../shared/mentu-session-state-types'

export function formatMentuValidationIssues(issues: MentuRecipeValidationIssue[]): string {
  return issues.map((issue) => `${issue.path}: ${issue.message}`).join(' · ')
}

export function applyMentuDraftSource(
  document: MentuRecipeDocument,
  source: string
): { document: MentuRecipeDocument } | { message: string } {
  try {
    const parsed = parseMentuRecipeJson(JSON.parse(source) as unknown)
    if (!parsed.ok) {
      return { message: formatMentuValidationIssues(parsed.issues) }
    }
    return {
      document: {
        ...document,
        recipe: parsed.recipe,
        raw: parsed.raw,
        unknownFields: parsed.unknownFields
      }
    }
  } catch (error) {
    return { message: error instanceof Error ? error.message : 'Draft source is not valid JSON.' }
  }
}

export function hasMentuDraftForPath(
  state: MentuSessionPersistedState | undefined,
  path: string | null
): path is string {
  return Boolean(path && state && Object.hasOwn(state.draftSourceByPath, path))
}

export function withMentuDraftSource(
  state: MentuSessionPersistedState | undefined,
  path: string,
  source: string
): Record<string, string> {
  return { ...state?.draftSourceByPath, [path]: source }
}

export function withoutMentuDraftSource(
  state: MentuSessionPersistedState | undefined,
  path: string
): Record<string, string> {
  const next = { ...state?.draftSourceByPath }
  delete next[path]
  return next
}
