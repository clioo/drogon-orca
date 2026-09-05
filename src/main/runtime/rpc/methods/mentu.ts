import { z } from 'zod'
import { parseExecutionHostId } from '../../../../shared/execution-host'
import type {
  MentuCheckRequest,
  MentuDoctorRequest,
  MentuRecipeReference,
  MentuRecipeSaveRequest,
  MentuResumeRequest,
  MentuRetryStepRequest,
  MentuRunRequest,
  MentuWorkspaceTarget
} from '../../../../shared/mentu-recipe-contract'
import type { MentuSessionExecutionRequest } from '../../../../shared/mentu-session-approval'
import { MENTU_RPC_METHODS } from '../../../../shared/mentu-recipe-contract'
import { mentuRuntime } from '../../../mentu/mentu-runtime'
import { defineMethod, type RpcMethod } from '../core'

const WorkspaceTarget = z.object({
  workspacePath: z.string().min(1),
  workspaceKind: z.enum(['worktree', 'folder']).optional(),
  workspaceKey: z.string().optional(),
  executionHostId: z.string().optional(),
  wsl: z.object({ distro: z.string().optional(), guestWorkspacePath: z.string().min(1) }).optional()
})

const RecipeReference = z.object({ recipe: z.string().min(1), workspace: WorkspaceTarget })
const SaveRequest = RecipeReference.extend({
  document: z.unknown(),
  expectedSource: z.string().max(1024 * 1024)
})
const CheckRequest = RecipeReference
const DoctorRequest = RecipeReference.extend({ strict: z.boolean().optional() })
const RunRequest = RecipeReference.extend({
  backend: z.string().optional(),
  model: z.string().optional(),
  cloud: z.boolean().optional(),
  maxParallel: z.number().int().nonnegative().optional(),
  vars: z.record(z.string(), z.string()).optional()
})
const ResumeRequest = z.object({ runId: z.string().min(1), workspace: WorkspaceTarget })
const RetryStepRequest = ResumeRequest.extend({ stepLabel: z.string().min(1) })
const SkillSnapshot = z.object({
  label: z.string().min(1),
  digest: z.string().min(1),
  source: z.enum(['recipe', 'explicit'])
})
const ProfileSnapshot = z.object({
  label: z.string().min(1),
  digest: z.string().min(1),
  skills: z.array(SkillSnapshot)
})
const SessionReviewRequest = RecipeReference.extend({
  sessionId: z.string().min(1),
  intent: z.enum(['run', 'resume', 'retry-step']),
  runId: z.string().optional(),
  stepLabel: z.string().optional(),
  backend: z.string().optional(),
  model: z.string().optional(),
  cloud: z.boolean().optional(),
  maxParallel: z.number().int().nonnegative().optional(),
  vars: z.record(z.string(), z.string()).optional(),
  profile: ProfileSnapshot.optional()
})
const SessionIdRequest = z.string().min(1)

type WorkspaceTargetInput = z.infer<typeof WorkspaceTarget>

function targetForThisRuntime(target: WorkspaceTargetInput): MentuWorkspaceTarget {
  const parsed = parseExecutionHostId(target.executionHostId)
  // A runtime id is minted by the paired client and addresses this server. SSH ids
  // remain remote and therefore fail closed in MentuRuntime instead of becoming local.
  return parsed?.kind === 'runtime'
    ? ({ ...target, executionHostId: 'local' } as MentuWorkspaceTarget)
    : (target as MentuWorkspaceTarget)
}

function referenceForThisRuntime(reference: z.infer<typeof RecipeReference>): MentuRecipeReference {
  return {
    ...reference,
    workspace: targetForThisRuntime(reference.workspace)
  } as MentuRecipeReference
}

function sessionRequestForThisRuntime(
  request: z.infer<typeof SessionReviewRequest>
): MentuSessionExecutionRequest {
  return {
    ...request,
    workspace: targetForThisRuntime(request.workspace)
  } as MentuSessionExecutionRequest
}

export const MENTU_METHODS: RpcMethod[] = [
  defineMethod({
    name: MENTU_RPC_METHODS.capability,
    params: WorkspaceTarget.optional(),
    handler: (target) =>
      mentuRuntime.detectCapability(target ? targetForThisRuntime(target) : undefined)
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.listRecipes,
    params: WorkspaceTarget,
    handler: (target) => mentuRuntime.discoverRecipes(targetForThisRuntime(target))
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.loadRecipe,
    params: RecipeReference,
    handler: (request) => {
      const reference = referenceForThisRuntime(request)
      return mentuRuntime.loadRecipe(reference.workspace, reference.recipe)
    }
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.saveRecipe,
    params: SaveRequest,
    handler: (request) =>
      mentuRuntime.saveRecipe({
        ...request,
        workspace: targetForThisRuntime(request.workspace)
      } as MentuRecipeSaveRequest)
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.check,
    params: CheckRequest,
    handler: (request) => mentuRuntime.check(referenceForThisRuntime(request) as MentuCheckRequest)
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.doctor,
    params: DoctorRequest,
    handler: (request) =>
      mentuRuntime.doctor(referenceForThisRuntime(request) as MentuDoctorRequest)
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.run,
    params: RunRequest,
    handler: (request) => mentuRuntime.run(referenceForThisRuntime(request) as MentuRunRequest)
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.resume,
    params: ResumeRequest,
    handler: (request) =>
      mentuRuntime.resume({
        ...request,
        workspace: targetForThisRuntime(request.workspace)
      } as MentuResumeRequest)
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.retryStep,
    params: RetryStepRequest,
    handler: (request) =>
      mentuRuntime.retryStep({
        ...request,
        workspace: targetForThisRuntime(request.workspace)
      } as MentuRetryStepRequest)
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.readRun,
    params: ResumeRequest,
    handler: (request) =>
      mentuRuntime.readRun({
        ...request,
        workspace: targetForThisRuntime(request.workspace)
      } as MentuResumeRequest)
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.sessionReview,
    params: SessionReviewRequest,
    handler: (request) => mentuRuntime.reviewSession(sessionRequestForThisRuntime(request))
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.sessionApprove,
    params: SessionIdRequest,
    handler: (reviewId) => mentuRuntime.approveSession(reviewId)
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.sessionExecute,
    params: SessionIdRequest,
    handler: (approvalId) => mentuRuntime.executeSession(approvalId)
  }),
  defineMethod({
    name: MENTU_RPC_METHODS.sessionCancel,
    params: SessionIdRequest,
    handler: (approvalId) => mentuRuntime.cancelSession(approvalId)
  })
]
