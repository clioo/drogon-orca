import type { MentuDoctorRequest, MentuRecipeReference } from '../../shared/mentu-recipe-contract'
import type {
  MentuRunnerIdentity,
  MentuSessionExecutionRequest,
  MentuSessionReview,
  MentuSessionReviewResult,
  MentuSessionReviewScope
} from '../../shared/mentu-session-approval'
import { mentuSessionDigest, resolveMentuSessionInputs } from './mentu-session-inputs'
import {
  checkForMentuResult,
  probeMentuSessionPlan,
  reviewFindingsForMentuSession,
  safeMentuMessage
} from './mentu-session-review-plan'
import { createMentuCliContext, type MentuCliContext } from './mentu-cli-process'
import { detectMentuCapability } from './mentu-capability'
import { doctorMentuRecipe, runMentuCommand } from './mentu-cli-operations'
import { recipePathForCommand } from './mentu-recipe-files'
import { resolveMentuHostRoute } from './mentu-host-route'
import { reviewMentuRecoveryTarget, type MentuSessionReadRun } from './mentu-session-recovery'

function invalidReview(
  owner: MentuSessionReviewScope['owner'],
  message: string
): MentuSessionReviewResult {
  return { status: 'invalid', owner, message }
}

export async function buildMentuSessionReview(
  context: MentuCliContext = createMentuCliContext(),
  readRun: MentuSessionReadRun,
  request: MentuSessionExecutionRequest,
  requestKey: string,
  reviewId: string,
  signal?: AbortSignal
): Promise<MentuSessionReviewResult> {
  signal?.throwIfAborted()
  const routeResult = resolveMentuHostRoute(request.workspace)
  if ('failure' in routeResult) {
    return {
      status: 'unavailable',
      owner: routeResult.failure.owner,
      message: routeResult.failure.message
    }
  }
  if (routeResult.route.kind !== 'local') {
    return {
      status: 'unavailable',
      owner: routeResult.route.owner,
      message: 'Admitted Mentu execution is verified only on the local execution host.'
    }
  }
  const owner = routeResult.route.owner
  if (!request.sessionId.trim() || !request.recipe.trim()) {
    return invalidReview(owner, 'Session and recipe are required.')
  }
  if (request.intent === 'run' && request.runId) {
    return invalidReview(owner, 'A new run cannot include a recovery id.')
  }
  if (request.intent !== 'run' && (!request.runId || !/^run_[A-Za-z0-9_-]+$/.test(request.runId))) {
    return invalidReview(owner, 'A valid run id is required for recovery.')
  }
  if (request.intent !== 'run' && Object.keys(request.vars ?? {}).length > 0) {
    return invalidReview(
      owner,
      'Recovery does not accept new substitutions; start a new reviewed run.'
    )
  }
  if (
    request.intent === 'retry-step' &&
    (!request.stepLabel || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(request.stepLabel))
  ) {
    return invalidReview(owner, 'A valid retry step is required.')
  }
  const recipePath = await recipePathForCommand(request.workspace.workspacePath, request.recipe)
  if (!recipePath) {
    return invalidReview(owner, 'Recipe reference is outside .mentu/recipes.')
  }
  const inputs = await resolveMentuSessionInputs({
    workspace: request.workspace,
    recipePath,
    overrides: request,
    profile: request.profile
  })
  if (!inputs.ok) {
    return invalidReview(owner, inputs.failure.message)
  }
  const recoveryDigest = await reviewMentuRecoveryTarget(
    request,
    readRun,
    inputs.value.root.recipe.name,
    recipePath,
    owner
  )
  if (!recoveryDigest.ok) {
    return recoveryDigest.result
  }
  let runner: MentuRunnerIdentity
  try {
    runner = await context.runnerIdentity()
  } catch (error) {
    return {
      status: 'unavailable',
      owner,
      message: error instanceof Error ? error.message : 'The pinned Mentu runtime is unavailable.'
    }
  }
  const capability = await detectMentuCapability(context, request.workspace)
  signal?.throwIfAborted()
  const reference: MentuRecipeReference = { recipe: request.recipe, workspace: request.workspace }
  const checkResult = await runMentuCommand(context, 'check', reference, ['check'], signal)
  signal?.throwIfAborted()
  const doctorResult = await doctorMentuRecipe(
    context,
    {
      ...reference,
      strict: true
    } satisfies MentuDoctorRequest,
    signal
  )
  signal?.throwIfAborted()
  const plan = await probeMentuSessionPlan(
    context,
    request,
    recipePath,
    routeResult.route,
    inputs.value,
    signal
  )
  signal?.throwIfAborted()
  const check = checkForMentuResult(checkResult, 'Mentu check')
  const doctor =
    doctorResult.doctor && doctorResult.doctor.recipe_name !== inputs.value.root.recipe.name
      ? {
          status: 'failed' as const,
          message: 'Mentu strict doctor reported a different recipe; execution is blocked.'
        }
      : checkForMentuResult(doctorResult, 'Mentu strict doctor')
  const routes = plan.steps
  const piRequired = routes.some((item) => (item.adapter ?? item.backend).toLowerCase() === 'pi')
  const pi = piRequired ? await readPiIdentity(context, request.workspace.workspacePath) : undefined
  const profile = inputs.value.profile
  const findings = reviewFindingsForMentuSession(
    check,
    doctor,
    plan.check,
    capability,
    routes,
    piRequired,
    Boolean(profile),
    Boolean(pi)
  )
  if (capability.status !== 'available') {
    findings.push({
      severity: 'error',
      code: 'runtime-unavailable',
      message: safeMentuMessage(capability.message ?? 'Mentu runtime is unavailable.')
    })
  }
  if (capability.hostObservation === 'unverifiable') {
    findings.push({
      severity: 'error',
      code: 'runtime-unverifiable',
      message: 'The execution host capability could not be verified.'
    })
  }
  const scope: MentuSessionReviewScope = {
    owner,
    sessionId: request.sessionId,
    intent: request.intent,
    ...(request.runId ? { runId: request.runId } : {}),
    ...(request.stepLabel ? { stepLabel: request.stepLabel } : {}),
    recipe: {
      name: inputs.value.root.recipe.name,
      path: recipePath,
      treeDigest: inputs.value.treeDigest,
      inputs: inputs.value.inputs
    },
    substitutions: inputs.value.substitutions,
    effectiveSteps: routes,
    policy: inputs.value.policy,
    ...(recoveryDigest.value ? { recoveryEvidenceDigest: recoveryDigest.value } : {}),
    runner,
    ...(pi ? { pi } : {}),
    ...(profile ? { profile } : {}),
    planDigest: plan.digest,
    requestKey,
    checks: { check, doctor, plan: plan.check },
    findings
  }
  const bindingDigest = mentuSessionDigest({
    owner: scope.owner,
    sessionId: scope.sessionId,
    intent: scope.intent,
    runId: scope.runId,
    stepLabel: scope.stepLabel,
    recipe: scope.recipe,
    substitutions: scope.substitutions,
    effectiveSteps: scope.effectiveSteps,
    policy: scope.policy,
    recoveryEvidenceDigest: scope.recoveryEvidenceDigest,
    runner: scope.runner,
    pi: scope.pi,
    profile: scope.profile,
    planDigest: scope.planDigest,
    requestKey: scope.requestKey
  })
  const review: MentuSessionReview = { reviewId, bindingDigest, scope }
  return findings.some((finding) => finding.severity === 'error')
    ? {
        status: 'invalid',
        owner,
        message: 'Mentu execution is blocked by the review findings.',
        review
      }
    : { status: 'ready', review }
}

async function readPiIdentity(
  context: MentuCliContext,
  workspacePath: string
): Promise<Awaited<ReturnType<MentuCliContext['piIdentity']>> | undefined> {
  try {
    return await context.piIdentity(workspacePath)
  } catch {
    return undefined
  }
}
