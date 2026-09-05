import type {
  MentuCapability,
  MentuCheckRequest,
  MentuCommandResult,
  MentuDoctorRequest,
  MentuRecipeCatalog,
  MentuRecipeLoadResult,
  MentuRecipeSaveRequest,
  MentuRecipeSaveResult,
  MentuResumeRequest,
  MentuRetryStepRequest,
  MentuRunRequest,
  MentuRunReadResult,
  MentuWorkspaceTarget
} from '../../shared/mentu-recipe-contract'
import {
  createMentuCliContext,
  detectMentuCapability,
  doctorMentuRecipe,
  runMentuCommand,
  validStepLabel,
  type MentuCliDependencies,
  type MentuCliContext
} from './mentu-cli-operations'
import type {
  MentuSessionApprovalResult,
  MentuSessionCancelResult,
  MentuSessionExecutionRequest,
  MentuSessionReviewResult
} from '../../shared/mentu-session-approval'
import { MentuSessionExecutionService } from './mentu-session-execution'
import { invalidMentuResult } from './mentu-cli-process'
import { discoverMentuRecipes, loadMentuRecipe } from './mentu-recipe-files'
import { saveMentuRecipe } from './mentu-recipe-save'
import { readMentuRunEvidence } from './mentu-run-evidence'
import { resolveMentuHostRoute } from './mentu-host-route'

function legacyBypassResult(
  operation: MentuCommandResult['operation'],
  owner: MentuCommandResult['owner'],
  message: string
): MentuCommandResult {
  const result =
    owner.transport === 'local'
      ? invalidMentuResult(operation, owner, message)
      : {
          ...invalidMentuResult(operation, owner, message),
          status: 'unavailable' as const,
          hostObservation: 'unverifiable' as const
        }
  return {
    ...result,
    admission: { kind: 'legacy-bypass-refused', message }
  }
}

export type MentuRuntimeDependencies = MentuCliDependencies

export class MentuRuntime {
  private readonly cli: MentuCliContext
  private readonly sessionExecution: MentuSessionExecutionService

  constructor(dependencies: MentuRuntimeDependencies = {}) {
    this.cli = createMentuCliContext(dependencies)
    this.sessionExecution = new MentuSessionExecutionService(this.cli, (request) =>
      this.readRun(request)
    )
  }

  detectCapability(target?: MentuWorkspaceTarget): Promise<MentuCapability> {
    return detectMentuCapability(this.cli, target)
  }

  discoverRecipes(target: MentuWorkspaceTarget): Promise<MentuRecipeCatalog> {
    return discoverMentuRecipes(target)
  }

  loadRecipe(target: MentuWorkspaceTarget, recipe: string): Promise<MentuRecipeLoadResult> {
    return loadMentuRecipe(target, { recipe, workspace: target })
  }

  saveRecipe(request: MentuRecipeSaveRequest): Promise<MentuRecipeSaveResult> {
    return saveMentuRecipe(request.workspace, request)
  }

  check(request: MentuCheckRequest): Promise<MentuCommandResult> {
    return runMentuCommand(this.cli, 'check', request, ['check'])
  }

  doctor(request: MentuDoctorRequest): Promise<MentuCommandResult> {
    return doctorMentuRecipe(this.cli, request)
  }

  run(request: MentuRunRequest): Promise<MentuCommandResult> {
    return Promise.resolve(
      legacyBypassResult(
        'run',
        this.ownerFor(request.workspace),
        'Direct Mentu execution is disabled; review and approve the session target first.'
      )
    )
  }

  resume(request: MentuResumeRequest): Promise<MentuCommandResult> {
    return Promise.resolve(
      legacyBypassResult(
        'resume',
        this.ownerFor(request.workspace),
        'Direct Mentu recovery is disabled; review and approve the session target first.'
      )
    )
  }

  retryStep(request: MentuRetryStepRequest): Promise<MentuCommandResult> {
    if (!validStepLabel(request.stepLabel)) {
      return Promise.resolve({
        operation: 'retry-step',
        status: 'invalid',
        owner: this.ownerFor(request.workspace),
        hostObservation: 'live',
        exitCode: null,
        stdout: '',
        stderr: 'Invalid Mentu step label.',
        timedOut: false
      })
    }
    return Promise.resolve(
      legacyBypassResult(
        'retry-step',
        this.ownerFor(request.workspace),
        'Direct Mentu retry is disabled; review and approve the session target first.'
      )
    )
  }

  reviewSession(request: MentuSessionExecutionRequest): Promise<MentuSessionReviewResult> {
    return this.sessionExecution.review(request)
  }

  approveSession(reviewId: string): Promise<MentuSessionApprovalResult> {
    return this.sessionExecution.approve(reviewId)
  }

  executeSession(approvalId: string): Promise<MentuCommandResult> {
    return this.sessionExecution.execute(approvalId)
  }

  cancelSession(approvalId: string): MentuSessionCancelResult {
    return this.sessionExecution.cancel(approvalId)
  }

  readRun(request: MentuResumeRequest): Promise<MentuRunReadResult> {
    const resolved = resolveMentuHostRoute(request.workspace)
    if ('failure' in resolved) {
      return Promise.resolve({
        status: 'unavailable',
        owner: resolved.failure.owner,
        hostObservation: 'unverifiable',
        message: resolved.failure.message
      })
    }
    if (resolved.route.kind === 'ssh' || resolved.route.kind === 'paired-runtime') {
      return Promise.resolve({
        status: 'unavailable',
        owner: resolved.route.owner,
        hostObservation: 'unverifiable',
        message: 'Run evidence belongs to the execution host.'
      })
    }
    return readMentuRunEvidence({
      workspacePath: request.workspace.workspacePath,
      runId: request.runId,
      owner: resolved.route.owner
    })
  }

  private ownerFor(target: MentuWorkspaceTarget) {
    const resolved = resolveMentuHostRoute(target)
    return 'failure' in resolved ? resolved.failure.owner : resolved.route.owner
  }
}

export const mentuRuntime = new MentuRuntime()
