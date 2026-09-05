import { realpath } from 'node:fs/promises'
import type { MentuCapability, MentuCommandResult } from '../../shared/mentu-recipe-contract'
import type {
  MentuEffectiveStepRoute,
  MentuSessionCheck,
  MentuSessionExecutionRequest,
  MentuSessionReviewScope
} from '../../shared/mentu-session-approval'
import {
  invokeMentuCli,
  MENTU_VALIDATION_TIMEOUT_MS,
  type MentuCliContext
} from './mentu-cli-process'
import type { MentuHostRoute } from './mentu-host-route'
import type { MentuSessionInputResolution } from './mentu-session-inputs'
import { parseMentuPlanRoutes } from './mentu-session-plan-routes'

export type MentuSessionPlanProbe = {
  check: MentuSessionCheck
  digest: string
  steps: MentuEffectiveStepRoute[]
}

export function safeMentuMessage(value: string): string {
  return value
    .replace(/((?:api[_-]?key|token|secret|password|authorization)[=:])[^\s,;]+/gi, '$1[redacted]')
    .slice(0, 500)
}

export function checkForMentuResult(result: MentuCommandResult, label: string): MentuSessionCheck {
  if (result.status === 'successful') {
    return { status: 'passed', message: `${label} passed.` }
  }
  if (result.status === 'warning') {
    return { status: 'warning', message: `${label} reported warnings.` }
  }
  if (result.status === 'unavailable') {
    return { status: 'unavailable', message: `${label} is unavailable on the execution host.` }
  }
  return { status: 'failed', message: `${label} failed; execution is blocked.` }
}

export function effectiveMentuPlanArgs(request: MentuSessionExecutionRequest): string[] {
  const args: string[] = []
  if (request.backend !== undefined) {
    args.push('--backend', request.backend)
  }
  if (request.model !== undefined) {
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
      throw new Error(`Invalid Mentu variable name: ${key}`)
    }
    args.push('--var', `${key}=${value}`)
  }
  return args
}

export function recoveryMentuArgs(request: MentuSessionExecutionRequest): string[] {
  const args: string[] = []
  if (request.backend !== undefined) {
    args.push('--backend', request.backend)
  }
  if (request.model !== undefined) {
    args.push('--model', request.model)
  }
  if (request.cloud === true) {
    args.push('--cloud')
  }
  if (request.maxParallel !== undefined) {
    args.push('--max-parallel', String(request.maxParallel))
  }
  return args
}

export async function probeMentuSessionPlan(
  context: MentuCliContext,
  request: MentuSessionExecutionRequest,
  recipePath: string,
  route: MentuHostRoute,
  inputs: MentuSessionInputResolution,
  signal?: AbortSignal
): Promise<MentuSessionPlanProbe> {
  try {
    signal?.throwIfAborted()
    const workspace = await realpath(request.workspace.workspacePath)
    const args = ['plan', recipePath, ...effectiveMentuPlanArgs(request), '--workspace', workspace]
    const result = await invokeMentuCli(context, route, args, MENTU_VALIDATION_TIMEOUT_MS, {
      signal
    })
    if (result.code === null) {
      return {
        check: { status: 'unavailable', message: 'Mentu plan verification is unverifiable.' },
        digest: 'unknown',
        steps: []
      }
    }
    const parsed = result.code === 0 ? await parseMentuPlanRoutes(result.stdout, inputs) : null
    if (!parsed) {
      return {
        check: {
          status: 'failed',
          message: safeMentuMessage(result.stderr || 'Mentu returned no reviewable plan.')
        },
        digest: 'unknown',
        steps: []
      }
    }
    return { check: { status: 'passed', message: 'Mentu plan resolved.' }, ...parsed }
  } catch (error) {
    return {
      check: {
        status: 'unavailable',
        message:
          error instanceof Error ? safeMentuMessage(error.message) : 'Mentu plan is unavailable.'
      },
      digest: 'unknown',
      steps: []
    }
  }
}

export function reviewFindingsForMentuSession(
  check: MentuSessionCheck,
  doctor: MentuSessionCheck,
  plan: MentuSessionCheck,
  capability: MentuCapability,
  routes: MentuEffectiveStepRoute[],
  profileRequired: boolean,
  profilePresent: boolean,
  piPresent: boolean
): MentuSessionReviewScope['findings'] {
  const findings: MentuSessionReviewScope['findings'] = []
  if (check.status === 'failed' || check.status === 'unavailable') {
    findings.push({ severity: 'error', code: 'check-failed', message: check.message })
  }
  if (doctor.status !== 'passed') {
    findings.push({ severity: 'error', code: 'doctor-failed', message: doctor.message })
  }
  if (plan.status !== 'passed') {
    findings.push({ severity: 'error', code: 'plan-failed', message: plan.message })
  }
  for (const route of routes) {
    const adapter = capability.capabilities.find(
      (item) => item.name.toLowerCase() === (route.adapter ?? route.backend).toLowerCase()
    )
    if (!adapter || adapter.available === false) {
      findings.push({
        severity: 'error',
        code: 'adapter-unavailable',
        location: route.label,
        message: `Harness ${route.backend} is not available; no alternate harness was selected.`
      })
    }
    if ((route.adapter ?? route.backend) !== 'shell' && !route.model) {
      findings.push({
        severity: 'error',
        code: 'model-not-explicit',
        location: route.label,
        message: 'This harness has no effective model; execution will not guess one.'
      })
    }
    if ((route.adapter ?? route.backend).toLowerCase() === 'pi' && !route.provider) {
      findings.push({
        severity: 'error',
        code: 'provider-not-explicit',
        location: route.label,
        message: 'Pi execution has no effective provider; execution will not guess one.'
      })
    }
  }
  if (profileRequired && !profilePresent) {
    findings.push({
      severity: 'error',
      code: 'profile-not-explicit',
      message: 'Pi execution requires a selected profile snapshot.'
    })
  }
  if (profileRequired && !piPresent) {
    findings.push({
      severity: 'error',
      code: 'pi-identity-unavailable',
      message: 'The selected Pi executable identity could not be verified.'
    })
  }
  return findings
}
