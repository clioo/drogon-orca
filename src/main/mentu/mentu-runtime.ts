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
  runMentuRecipe,
  runMentuRunCommand,
  validStepLabel,
  type MentuCliDependencies,
  type MentuCliContext
} from './mentu-cli-operations'
import { discoverMentuRecipes, loadMentuRecipe } from './mentu-recipe-files'
import { saveMentuRecipe } from './mentu-recipe-save'
import { readMentuRunEvidence } from './mentu-run-evidence'
import { resolveMentuHostRoute } from './mentu-host-route'

export type MentuRuntimeDependencies = MentuCliDependencies

export class MentuRuntime {
  private readonly cli: MentuCliContext

  constructor(dependencies: MentuRuntimeDependencies = {}) {
    this.cli = createMentuCliContext(dependencies)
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
    return runMentuRecipe(this.cli, request, (readRequest) => this.readRun(readRequest))
  }

  resume(request: MentuResumeRequest): Promise<MentuCommandResult> {
    return runMentuRunCommand(this.cli, 'resume', request, ['resume', request.runId])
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
    return runMentuRunCommand(this.cli, 'retry-step', request, [
      'retry-step',
      request.runId,
      request.stepLabel
    ])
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
