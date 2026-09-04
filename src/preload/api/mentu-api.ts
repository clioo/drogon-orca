import type {
  MentuCapability,
  MentuCheckRequest,
  MentuCommandResult,
  MentuDoctorRequest,
  MentuRecipeCatalog,
  MentuRecipeLoadResult,
  MentuRecipeReference,
  MentuRecipeSaveRequest,
  MentuRecipeSaveResult,
  MentuResumeRequest,
  MentuRetryStepRequest,
  MentuRunRequest,
  MentuRunReadResult,
  MentuWorkspaceTarget
} from '../../shared/mentu-recipe-contract'

export type MentuApi = {
  capability: (target?: MentuWorkspaceTarget) => Promise<MentuCapability>
  listRecipes: (target: MentuWorkspaceTarget) => Promise<MentuRecipeCatalog>
  loadRecipe: (args: MentuRecipeReference) => Promise<MentuRecipeLoadResult>
  saveRecipe: (args: MentuRecipeSaveRequest) => Promise<MentuRecipeSaveResult>
  check: (args: MentuCheckRequest) => Promise<MentuCommandResult>
  doctor: (args: MentuDoctorRequest) => Promise<MentuCommandResult>
  run: (args: MentuRunRequest) => Promise<MentuCommandResult>
  resume: (args: MentuResumeRequest) => Promise<MentuCommandResult>
  retryStep: (args: MentuRetryStepRequest) => Promise<MentuCommandResult>
  readRun: (args: MentuResumeRequest) => Promise<MentuRunReadResult>
}
