import { realpath } from 'node:fs/promises'
import path from 'node:path'
import type { MentuRunEvidence, MentuRunReadResult } from '../../shared/mentu-recipe-contract'
import type {
  MentuSessionExecutionRequest,
  MentuSessionReviewResult,
  MentuSessionReviewScope
} from '../../shared/mentu-session-approval'
import { mentuSessionDigest } from './mentu-session-digest'

export type MentuSessionReadRun = (request: {
  runId: string
  workspace: MentuSessionExecutionRequest['workspace']
}) => Promise<MentuRunReadResult>

function recoveryTargetDigest(evidence: MentuRunEvidence): string {
  return mentuSessionDigest({
    runId: evidence.run.value.run_id,
    recipeName: evidence.run.value.recipe_name,
    recipeRef: evidence.run.value.recipe_ref,
    steps: evidence.run.value.steps.map((step) => ({
      label: step.label,
      backend: step.backend,
      model: step.model
    }))
  })
}

async function recipeReferenceMatches(
  workspacePath: string,
  recipePath: string,
  reference: string
): Promise<boolean> {
  const references = reference.toLowerCase().endsWith('.json')
    ? [reference]
    : [reference, `${reference}.json`]
  const candidates = references.flatMap((value) => {
    if (path.isAbsolute(value) || path.win32.isAbsolute(value)) {
      return [value]
    }
    return [
      path.resolve(workspacePath, '.mentu', 'recipes', value),
      path.resolve(workspacePath, value),
      path.resolve(path.dirname(recipePath), value)
    ]
  })
  for (const candidate of candidates) {
    if ((await realpath(candidate).catch(() => null)) === recipePath) {
      return true
    }
  }
  return false
}

function invalidRecovery(
  owner: MentuSessionReviewScope['owner'],
  message: string
): MentuSessionReviewResult {
  return { status: 'invalid', owner, message }
}

export async function reviewMentuRecoveryTarget(
  request: MentuSessionExecutionRequest,
  readRun: MentuSessionReadRun,
  recipeName: string,
  recipePath: string,
  owner: MentuSessionReviewScope['owner']
): Promise<{ ok: true; value?: string } | { ok: false; result: MentuSessionReviewResult }> {
  if (request.intent === 'run') {
    return { ok: true }
  }
  let recovery: MentuRunReadResult
  try {
    recovery = await readRun({ runId: request.runId!, workspace: request.workspace })
  } catch (error) {
    return {
      ok: false,
      result: {
        status: 'unavailable',
        owner,
        message: error instanceof Error ? error.message : 'The recovery target is unverifiable.'
      }
    }
  }
  if (!('evidence' in recovery)) {
    return {
      ok: false,
      result: {
        status: recovery.status === 'invalid' ? 'invalid' : 'unavailable',
        owner,
        message: recovery.message
      }
    }
  }
  if (recovery.run.value.recipe_name !== recipeName) {
    return {
      ok: false,
      result: invalidRecovery(owner, 'The recovery target belongs to a different recipe.')
    }
  }
  if (
    recovery.run.value.recipe_ref &&
    !(await recipeReferenceMatches(
      request.workspace.workspacePath,
      recipePath,
      recovery.run.value.recipe_ref
    ))
  ) {
    return {
      ok: false,
      result: invalidRecovery(
        owner,
        'The recovery target does not belong to the selected recipe source.'
      )
    }
  }
  if (
    request.intent === 'retry-step' &&
    !recovery.run.value.steps.some((step) => step.label === request.stepLabel) &&
    !recovery.state?.value.steps[request.stepLabel!]
  ) {
    return {
      ok: false,
      result: invalidRecovery(owner, 'The requested retry step is not present in the reviewed run.')
    }
  }
  return { ok: true, value: recoveryTargetDigest(recovery) }
}
