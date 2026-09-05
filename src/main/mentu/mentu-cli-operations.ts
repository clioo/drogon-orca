import { realpath } from 'node:fs/promises'
import type {
  MentuCommandResult,
  MentuDoctorReport,
  MentuDoctorRequest,
  MentuJsonObject,
  MentuRecipeReference
} from '../../shared/mentu-recipe-contract'
import { detectMentuCapability } from './mentu-capability'
import {
  createMentuCliContext,
  invalidMentuResult,
  invokeMentuCli,
  MENTU_COMMAND_TIMEOUT_MS,
  MENTU_VALIDATION_TIMEOUT_MS,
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
    if (
      raw.findings.some(
        (item) =>
          !object(item) ||
          typeof item.severity !== 'string' ||
          !['info', 'warning', 'warn', 'error', 'fail'].includes(item.severity) ||
          typeof item.message !== 'string'
      )
    ) {
      return null
    }
    const findings = (raw.findings as MentuJsonObject[]).map((item) => ({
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
  prefix: string[],
  signal?: AbortSignal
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
    signal?.throwIfAborted()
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
    const timeout =
      operation === 'check' || operation === 'doctor'
        ? MENTU_VALIDATION_TIMEOUT_MS
        : MENTU_COMMAND_TIMEOUT_MS
    const result = await invokeMentuCli(context, resolved.route, args, timeout, { signal })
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
  request: MentuDoctorRequest,
  signal?: AbortSignal
): Promise<MentuCommandResult> {
  const result = await runMentuCommand(
    context,
    'doctor',
    request,
    ['doctor', '--format', 'json', ...(request.strict ? ['--strict'] : [])],
    signal
  )
  const doctor = doctorReport(result.stdout)
  if (!doctor) {
    return result.status === 'successful'
      ? { ...result, status: 'invalid', stderr: 'Mentu returned no valid doctor report.' }
      : result
  }
  const warnings = doctor.findings.some(
    (item) => item.severity === 'warning' || item.severity === 'warn'
  )
  const failures = doctor.findings.some(
    (item) => item.severity === 'error' || item.severity === 'fail'
  )
  const status =
    result.status !== 'successful'
      ? result.status
      : failures || (request.strict && warnings)
        ? 'failed'
        : warnings
          ? 'warning'
          : 'successful'
  return { ...result, status, doctor }
}

export function validStepLabel(label: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(label)
}
