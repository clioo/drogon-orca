import type { ExecutionHostId } from './execution-host'
import type { WorkspaceKey } from './folder-workspace-types'
import type { MentuJsonObject } from './mentu-recipe-contract'
export * from './mentu-session-approval'
export type MentuWorkspaceKind = 'worktree' | 'folder'
export type MentuWslTarget = { distro?: string; guestWorkspacePath: string }
export type MentuWorkspaceTarget = {
  workspacePath: string
  workspaceKind?: MentuWorkspaceKind
  workspaceKey?: WorkspaceKey
  executionHostId?: ExecutionHostId
  wsl?: MentuWslTarget
}
export type MentuExecutionOwner = {
  executionHostId: ExecutionHostId
  workspacePath: string
  workspaceKind: MentuWorkspaceKind
  workspaceKey?: WorkspaceKey
  transport: 'local' | 'wsl' | 'ssh' | 'paired-runtime'
  remoteTarget?: string
  runtimeEnvironmentId?: string
  wslDistro?: string
}
export type MentuHostObservation = 'live' | 'unverifiable' | 'exited'
export type MentuCapabilityStatus = 'available' | 'unavailable' | 'invalid'
export type MentuOperationStatus =
  | 'successful'
  | 'warning'
  | 'failed'
  | 'busy'
  | 'running'
  | 'unavailable'
  | 'invalid'
export type MentuOperationName = 'check' | 'doctor' | 'run' | 'resume' | 'retry-step' | 'read-run'
export const MENTU_RPC_METHODS = {
  capability: 'mentu.capability',
  listRecipes: 'mentu.recipes.list',
  loadRecipe: 'mentu.recipe.load',
  saveRecipe: 'mentu.recipe.save',
  check: 'mentu.check',
  doctor: 'mentu.doctor',
  run: 'mentu.run',
  resume: 'mentu.resume',
  retryStep: 'mentu.retryStep',
  readRun: 'mentu.run.read',
  sessionReview: 'mentu.session.review',
  sessionApprove: 'mentu.session.approve',
  sessionExecute: 'mentu.session.execute',
  sessionCancel: 'mentu.session.cancel'
} as const
export type MentuAdapterCapability = {
  name: string
  available?: boolean
  execution_kind?: string
  stream_format?: string
  completion_policy?: string
  system_context_handling?: string
  can_run_offline?: boolean
  requires_network?: boolean
  requires_credential?: boolean
  is_local?: boolean
  supports_tools?: boolean
  supports_tool_allow_list?: boolean
  supports_tool_deny_list?: boolean
  supports_reasoning?: boolean
  supports_thinking?: boolean
  supports_max_output_tokens?: boolean
  reports_token_usage?: boolean
  supports_structured_completion?: boolean
  raw: MentuJsonObject
}
export type MentuCapability = {
  status: MentuCapabilityStatus
  label: 'Mentu Recipes'
  installation: 'explicit-user-action'
  networkInstallation: false
  owner: MentuExecutionOwner
  executable: string
  version?: string
  capabilities: MentuAdapterCapability[]
  operations: readonly MentuOperationName[]
  hostObservation: MentuHostObservation
  reason?:
    | 'not-installed'
    | 'invalid-version'
    | 'remote-host-unavailable'
    | 'wsl-environment-unverifiable'
    | 'probe-failed'
  message?: string
}
export type MentuCommandResult = {
  operation: 'check' | 'doctor' | 'run' | 'resume' | 'retry-step'
  status: MentuOperationStatus
  owner: MentuExecutionOwner
  hostObservation: MentuHostObservation
  exitCode: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  outputTruncated?: boolean
  run?: MentuRunEvidence
  doctor?: MentuDoctorReport
  admission?: {
    kind: 'legacy-bypass-refused' | 'plan-changed' | 'busy' | 'request-conflict' | 'cancelled'
    message: string
  }
}
export type MentuEvidenceDescriptor =
  | { kind: 'local-run-evidence'; label: 'Local run evidence'; formalCommitmentProtocol: false }
  | {
      kind: 'commitment-protocol-record'
      label: 'Formal Commitment Protocol record'
      formalCommitmentProtocol: true
    }

export const LOCAL_RUN_EVIDENCE = {
  kind: 'local-run-evidence',
  label: 'Local run evidence',
  formalCommitmentProtocol: false
} as const satisfies Extract<MentuEvidenceDescriptor, { kind: 'local-run-evidence' }>
export type MentuRunOutcome = string
export type MentuStepExecutionState = string

export type MentuHookRunRecord = {
  event: string
  command: string
  exit_code: number
  output_file: string
  error_file: string
}
export type MentuStepRunRecord = {
  label: string
  backend: string
  model?: string
  exit_code: number
  outcome?: string
  completion_method?: string
  local_complete: boolean
  cloud_complete?: boolean
  trust_score?: number
  duration_seconds: number
  attempts: number
  /** Number of attempts recorded for this step; this is not an invocation counter. */
  invocation_count?: number
  usage_known?: boolean
  input_tokens?: number
  output_tokens?: number
  output_file: string
  error_file: string
  git?: MentuJsonObject
  verification?: MentuJsonObject
  drift?: MentuJsonObject
  warnings?: string[]
  hooks?: MentuHookRunRecord[]
}
export type MentuRunRecord = {
  run_id: string
  recipe_name: string
  started_at: string
  ended_at?: string
  outcome: MentuRunOutcome
  cloud_run_id?: string
  cloud_mode: string
  steps: MentuStepRunRecord[]
  hooks: MentuHookRunRecord[]
  recipe_ref?: string
  events_file?: string
  state_file?: string
  baseline_file?: string
}

export type MentuRunEvent = {
  id: string
  run_id: string
  sequence: number
  timestamp: string
  kind: string
  recipe_name: string
  step_label?: string
  backend?: string
  status?: string
  message?: string
  data?: Record<string, string>
  raw: MentuJsonObject
}

export type MentuStepStateRecord = {
  label: string
  state: MentuStepExecutionState
  attempts: number
  updated_at: string
  last_outcome?: string
  last_message?: string
}

export type MentuRunState = {
  run_id: string
  recipe_name: string
  recipe_ref: string
  started_at: string
  updated_at: string
  backend?: string
  model?: string
  vars: Record<string, string>
  steps: Record<string, MentuStepStateRecord>
}

export type MentuReferencedOutput = {
  reference: string
  path: string | null
  content: string | null
  error?: string
}

export type MentuHookOutputEvidence = {
  scope: 'run' | 'step'
  stepLabel?: string
  event: string
  index: number
  stdout: MentuReferencedOutput
  stderr: MentuReferencedOutput
}

export type MentuQuarantineEntry = {
  relativePath: string
  size: number
  content: string | null
  contentTruncated?: boolean
}

export type MentuQuarantineMetadata = {
  stepLabel: string
  files: string[]
  raw: MentuJsonObject
}

export type MentuRunEvidence = {
  evidence: Extract<MentuEvidenceDescriptor, { kind: 'local-run-evidence' }>
  commitmentProtocol: { kind: 'not-present'; label: 'No formal Commitment Protocol record' }
  status: MentuOperationStatus
  owner: MentuExecutionOwner
  hostObservation: MentuHostObservation
  run: { value: MentuRunRecord; raw: MentuJsonObject }
  events: { value: MentuRunEvent; raw: MentuJsonObject }[]
  invalidEventLines: string[]
  state: { value: MentuRunState; raw: MentuJsonObject } | null
  baseline: { raw: MentuJsonObject; path: string } | null
  outputs: Record<string, { stdout: MentuReferencedOutput; stderr: MentuReferencedOutput }>
  hookOutputs: MentuHookOutputEvidence[]
  quarantine: MentuQuarantineEntry[]
  quarantineMetadata: MentuQuarantineMetadata[]
}

export type MentuDoctorFinding = {
  severity: string
  code: string
  location?: string
  message: string
  recommendation?: string
}

export type MentuDoctorReport = {
  recipe_name: string
  score?: number
  findings: MentuDoctorFinding[]
  raw: MentuJsonObject
}

export type {
  MentuRecipeListEntry,
  MentuRecipeCatalog,
  MentuRecipeLoadResult,
  MentuRecipeSaveRequest,
  MentuRecipeSaveResult
} from './mentu-recipe-file-contract'

export type MentuUnavailableResult = {
  status: 'unavailable'
  owner: MentuExecutionOwner
  hostObservation: 'unverifiable'
  message: string
}

export type MentuInvalidRunResult = {
  status: 'invalid'
  owner: MentuExecutionOwner
  hostObservation: 'live'
  message: string
  runPath: string
}

export type MentuRunReadResult = MentuRunEvidence | MentuUnavailableResult | MentuInvalidRunResult
export type MentuRecipeReference = { recipe: string; workspace: MentuWorkspaceTarget }
export type MentuCheckRequest = MentuRecipeReference
export type MentuDoctorRequest = MentuRecipeReference & { strict?: boolean }
export type MentuRunRequest = MentuRecipeReference & {
  backend?: string
  model?: string
  cloud?: boolean
  maxParallel?: number
  vars?: Record<string, string>
}
export type MentuResumeRequest = { runId: string; workspace: MentuWorkspaceTarget }
export type MentuRetryStepRequest = MentuResumeRequest & { stepLabel: string }

export { classifyMentuRunStatus } from './mentu-run-status'
