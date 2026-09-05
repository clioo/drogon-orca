import type {
  MentuJsonObject,
  MentuRecipeDocument,
  MentuRecipeValidationIssue
} from './mentu-recipe-contract'
import type { MentuExecutionOwner, MentuRecipeReference } from './mentu-run-contract'

export type MentuRecipeListEntry = {
  path: string
  name: string | null
  status: 'valid' | 'invalid'
  issues: MentuRecipeValidationIssue[]
}

export type MentuRecipeCatalog = {
  status: 'available' | 'unavailable'
  owner: MentuExecutionOwner
  root: string
  entries: MentuRecipeListEntry[]
  message?: string
}

export type MentuRecipeLoadResult =
  | { status: 'valid'; document: MentuRecipeDocument }
  | { status: 'invalid'; path: string; issues: MentuRecipeValidationIssue[]; raw?: MentuJsonObject }
  | { status: 'unavailable'; owner: MentuExecutionOwner; message: string }

export type MentuRecipeSaveRequest = MentuRecipeReference & {
  document: MentuRecipeDocument
  /** Exact source returned by loadRecipe. The save fails if the file changed meanwhile. */
  expectedSource: string
}

export type MentuRecipeSaveResult =
  | { status: 'saved'; document: MentuRecipeDocument }
  | { status: 'conflict'; path: string; message: string }
  | { status: 'invalid'; path: string; issues: MentuRecipeValidationIssue[]; raw?: MentuJsonObject }
  | { status: 'unavailable'; owner: MentuExecutionOwner; message: string }
