import { realpath } from 'node:fs/promises'
import type {
  MentuCommandResult,
  MentuDoctorReport,
  MentuDoctorRequest,
  MentuJsonObject,
  MentuRecipeReference,
  MentuResumeRequest,
  MentuRetryStepRequest,
  MentuRunReadResult,
  MentuRunRequest
} from '../../shared/mentu-recipe-contract'
import { detectMentuCapability } from './mentu-capability'
import {
  createMentuCliContext,
  invalidMentuResult,
  invokeMentuCli,
  MENTU_COMMAND_TIMEOUT_MS,
  mentuOwnerFor,
  mentuResultFromProcess,
  recipePathForMentuRoute,
  unavailableMentuResult,
  workspacePathForMentuRoute,
  type MentuCliContext
} from './mentu-cli-process'
import { resolveMentuHostRoute } from './mentu-host-route'
import { recipePathForCommand } from './mentu-recipe-files'

export { createMentuCliContext, detectMentuCapability }
export type { MentuCliContext, MentuCliDependencies } from './mentu-cli-process'

function object(value: unknown): value is MentuJsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function doctorReport(output: string): MentuDoctorReport | null {
  try {
    const raw: unknown = JSON.parse(output)
    if (!object(raw) || typeof raw.recipe_name !== 'string' || !Array.isArray(raw.findings)) {
      return null
    }
    const findings = raw.findings
      .filter(object)
      .filter((item) => typeof item.severity === 'string' && typeof item.message === 'string')
      .map((item) => ({
        severity: item.severity as string,
        code: typeof item.code === 'string' ? item.code : 'unknown',
        ...(typeof item.location === 'string' ? { location: item.location } : {}),
        message: item.message as string,
        ...(typeof item.recommendation === 'string' ? { recommendation: item.recommendation } : {})
      }))
    return {
      recipe_name: raw.recipe_name,
      ...(typeof raw.score === 'number' ? { score: raw.score } : {}),
      findings,
      raw
    }
  } catch {
    return null
  }
}

export async function runMentuCommand(
  context: MentuCliContext,
  operation: MentuCommandResult['operation'],
  request: MentuRecipeReference,
  prefix: string[]
): Promise<MentuCommandResult> {
  const resolved = resolveMentuHostRoute(request.workspace)
  if ('failure' in resolved) {
    return unavailableMentuResult(operation, resolved.failure.owner, resolved.failure.message)
  }
  if (resolved.route.kind === 'ssh' || resolved.route.kind === 'paired-runtime') {
    return unavailableMentuResult(
      operation,
      resolved.route.owner,
      'Mentu work must be executed by its owning host.'
    )
  }
  const recipePath = await recipePathForCommand(request.workspace.workspacePath, request.recipe)
  if (!recipePath) {
    return invalidMentuResult(
      operation,
      resolved.route.owner,
      `Mentu recipe reference is outside .mentu/recipes: ${request.recipe}`
    )
  }
  try {
    const canonicalHostWorkspacePath = await realpath(request.workspace.workspacePath)
    const routedWorkspacePath = workspacePathForMentuRoute(
      resolved.route,
      request.workspace.workspacePath
    )
    const routedRecipePath = recipePathForMentuRoute(
      resolved.route,
      canonicalHostWorkspacePath,
      recipePath
    )
    const suffix =
      operation === 'check' || operation === 'doctor' ? [] : ['--workspace', routedWorkspacePath]
    const args = [prefix[0] ?? operation, routedRecipePath, ...prefix.slice(1), ...suffix]
    const result = await invokeMentuCli(context, resolved.route, args, MENTU_COMMAND_TIMEOUT_MS)
    return mentuResultFromProcess(operation, resolved.route.owner, result)
  } catch (error) {
    return unavailableMentuResult(
      operation,
      resolved.route.owner,
      error instanceof Error ? error.message : 'Mentu Recipes could not be started.'
    )
  }
}

export async function doctorMentuRecipe(
  context: MentuCliContext,
  request: MentuDoctorRequest
): Promise<MentuCommandResult> {
  const result = await runMentuCommand(context, 'doctor', request, [
    'doctor',
    '--format',
    'json',
    ...(request.strict ? ['--strict'] : [])
  ])
  const doctor = doctorReport(result.stdout)
  if (!doctor) {
    return result
  }
  const warnings = doctor.findings.some(
    (item) => item.severity === 'warning' || item.severity === 'warn'
  )
  const failures = doctor.findings.some(
    (item) => item.severity === 'error' || item.severity === 'fail'
  )
  return { ...result, status: failures ? 'failed' : warnings ? 'warning' : result.status, doctor }
}

export async function runMentuRecipe(
  context: MentuCliContext,
  request: MentuRunRequest,
  readRun: (request: MentuResumeRequest) => Promise<MentuRunReadResult>
): Promise<MentuCommandResult> {
  const args = ['run']
  if (request.backend) {
    args.push('--backend', request.backend)
  }
  if (request.model) {
    args.push('--model', request.model)
  }
  if (request.cloud === true) {
    args.push('--cloud')
  }
  if (request.maxParallel !== undefined) {
    args.push('--max-parallel', String(request.maxParallel))
  }
  for (const [key, value] of Object.entries(request.vars ?? {})) {
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) {
      return invalidMentuResult(
        'run',
        mentuOwnerFor(request.workspace),
        `Invalid Mentu variable name: ${key}`
      )
    }
    args.push('--var', `${key}=${value}`)
  }
  const result = await runMentuCommand(context, 'run', request, args)
  const runId = `${result.stdout}\n${result.stderr}`.match(/\b(run_[A-Za-z0-9_-]+)\b/)?.[1]
  if (!runId || result.status === 'unavailable' || result.status === 'invalid') {
    return result
  }
  const evidence = await readRun({ runId, workspace: request.workspace })
  return 'evidence' in evidence ? { ...result, status: evidence.status, run: evidence } : result
}

export async function runMentuRunCommand(
  context: MentuCliContext,
  operation: 'resume' | 'retry-step',
  request: MentuResumeRequest | MentuRetryStepRequest,
  prefix: string[]
): Promise<MentuCommandResult> {
  const resolved = resolveMentuHostRoute(request.workspace)
  if ('failure' in resolved) {
    return unavailableMentuResult(operation, resolved.failure.owner, resolved.failure.message)
  }
  if (resolved.route.kind === 'ssh' || resolved.route.kind === 'paired-runtime') {
    return unavailableMentuResult(
      operation,
      resolved.route.owner,
      'Mentu work must be executed by its owning host.'
    )
  }
  if (!/^run_[A-Za-z0-9_-]+$/.test(request.runId)) {
    return invalidMentuResult(operation, resolved.route.owner, 'Invalid Mentu run id.')
  }
  try {
    const args = [
      ...prefix,
      '--workspace',
      workspacePathForMentuRoute(resolved.route, request.workspace.workspacePath)
    ]
    const result = await invokeMentuCli(context, resolved.route, args, MENTU_COMMAND_TIMEOUT_MS)
    return mentuResultFromProcess(operation, resolved.route.owner, result)
  } catch (error) {
    return unavailableMentuResult(
      operation,
      resolved.route.owner,
      error instanceof Error ? error.message : 'Mentu Recipes could not be started.'
    )
  }
}

export function validStepLabel(label: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(label)
}
