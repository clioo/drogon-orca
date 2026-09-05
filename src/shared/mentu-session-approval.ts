import type {
  MentuCommandResult,
  MentuExecutionOwner,
  MentuWorkspaceTarget
} from './mentu-recipe-contract'

export type MentuSessionExecutionIntent = 'run' | 'resume' | 'retry-step'

export type MentuExecutionOverrides = {
  backend?: string
  model?: string
  cloud?: boolean
  maxParallel?: number
  vars?: Record<string, string>
}

export type MentuSelectedSkillSnapshot = {
  label: string
  digest: string
  source: 'recipe' | 'explicit'
  path?: string
  files?: { path: string; digest: string; bytes: number }[]
}

export type MentuSelectedProfileSnapshot = {
  label: string
  digest: string
  skills: MentuSelectedSkillSnapshot[]
}

export type MentuSessionExecutionRequest = MentuExecutionOverrides & {
  sessionId: string
  intent: MentuSessionExecutionIntent
  workspace: MentuWorkspaceTarget
  recipe: string
  runId?: string
  stepLabel?: string
  profile?: MentuSelectedProfileSnapshot
}

export type MentuExecutableIdentity = {
  path: string
  version?: string
  sha256: string
  runtime?: { path: string; version?: string; sha256: string }
}

export type MentuRunnerIdentity = MentuExecutableIdentity & {
  revision: string
  lockSha256: string
}

export type MentuSessionInputSnapshot = {
  kind: 'recipe' | 'prompt-file'
  path: string
  digest: string
  bytes: number
}

export type MentuEffectiveStepRoute = {
  label: string
  backend: string
  adapter?: string
  model?: string
  provider?: string
  invocationCount?: number
}

export type MentuSessionCheck = {
  status: 'passed' | 'warning' | 'failed' | 'unavailable'
  message: string
}

export type MentuSessionFinding = {
  severity: 'error' | 'warning' | 'info'
  code: string
  location?: string
  message: string
}

export type MentuSessionReviewScope = {
  owner: MentuExecutionOwner
  sessionId: string
  intent: MentuSessionExecutionIntent
  runId?: string
  stepLabel?: string
  recipe: {
    name: string
    path: string
    treeDigest: string
    inputs: MentuSessionInputSnapshot[]
  }
  substitutions: { key: string; digest: string }[]
  effectiveSteps: MentuEffectiveStepRoute[]
  policy: {
    backend?: string
    model?: string
    cloud: boolean
    maxParallel?: number
    allowedTools: string[]
    disallowedTools: string[]
    policyDigest: string
  }
  /** Stable identity of the host-owned recovery target, when this is resume/retry. */
  recoveryEvidenceDigest?: string
  runner: MentuRunnerIdentity
  pi?: MentuExecutableIdentity
  profile?: MentuSelectedProfileSnapshot
  planDigest: string
  requestKey: string
  checks: {
    check: MentuSessionCheck
    doctor: MentuSessionCheck
    plan: MentuSessionCheck
  }
  findings: MentuSessionFinding[]
}

export type MentuSessionReview = {
  reviewId: string
  bindingDigest: string
  scope: MentuSessionReviewScope
}

export function hasBlockingMentuSessionFindings(review: MentuSessionReview): boolean {
  return review.scope.findings.some((finding) => finding.severity === 'error')
}

export function sameMentuSessionIntent(
  review: MentuSessionReview,
  intent: MentuSessionExecutionIntent,
  stepLabel?: string
): boolean {
  return review.scope.intent === intent && review.scope.stepLabel === stepLabel
}

export type MentuSessionReviewResult =
  | { status: 'ready'; review: MentuSessionReview }
  | {
      status: 'invalid' | 'unavailable' | 'busy'
      message: string
      owner: MentuExecutionOwner
      review?: MentuSessionReview
    }

export type MentuSessionApproval = {
  approvalId: string
  reviewId: string
  bindingDigest: string
  approvedAt: string
}

export type MentuSessionApproveRequest = { reviewId: string }
export type MentuSessionExecuteRequest = { approvalId: string }

export type MentuSessionApprovalResult =
  | { status: 'approved'; approval: MentuSessionApproval }
  | {
      status: 'invalid' | 'unavailable' | 'busy'
      message: string
      owner: MentuExecutionOwner
    }

export type MentuSessionExecutionResult = MentuCommandResult

export type MentuSessionCancelRequest = { approvalId: string }

export type MentuSessionCancelResult = {
  status: 'cancelled' | 'not-running' | 'unavailable'
  message: string
}

export type MentuSessionReviewStatus = MentuSessionReviewResult['status']
