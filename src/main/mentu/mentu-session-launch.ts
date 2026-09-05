import { realpath } from 'node:fs/promises'
import type { MentuCommandResult, MentuRunReadResult } from '../../shared/mentu-recipe-contract'
import type {
  MentuSessionApproval,
  MentuSessionExecutionRequest,
  MentuSessionReview,
  MentuSessionReviewResult
} from '../../shared/mentu-session-approval'
import {
  invokeMentuCli,
  mentuResultFromProcess,
  unavailableMentuResult,
  type MentuCliContext
} from './mentu-cli-process'
import { recipePathForCommand } from './mentu-recipe-files'
import { resolveMentuHostRoute } from './mentu-host-route'
import { effectiveMentuPlanArgs, recoveryMentuArgs } from './mentu-session-review-plan'
import { mentuSessionCommandFailure, mentuSessionOperation } from './mentu-session-result'

export type MentuStoredSessionApproval = {
  approval: MentuSessionApproval
  stored: { request: MentuSessionExecutionRequest; review: MentuSessionReview }
}

type ReadRun = (request: {
  runId: string
  workspace: MentuSessionExecutionRequest['workspace']
}) => Promise<MentuRunReadResult>

export async function executeApprovedMentuSession(args: {
  approvalId: string
  storedApproval: MentuStoredSessionApproval
  controller: AbortController
  context: MentuCliContext
  readRun: ReadRun
  revalidate: (
    request: MentuSessionExecutionRequest,
    requestKey: string
  ) => Promise<MentuSessionReviewResult>
}): Promise<MentuCommandResult> {
  const { request, review } = args.storedApproval.stored
  try {
    const fresh = await args.revalidate(request, review.scope.requestKey)
    if (fresh.status !== 'ready') {
      const message = fresh.review
        ? `${fresh.message} ${fresh.review.scope.findings.map((finding) => finding.message).join(' ')}`
        : fresh.message
      return mentuSessionCommandFailure(request, fresh.status, message, {
        kind: 'plan-changed',
        message: 'The reviewed inputs or execution identity changed before launch.'
      })
    }
    if (fresh.review.bindingDigest !== review.bindingDigest) {
      return mentuSessionCommandFailure(
        request,
        'invalid',
        'The reviewed inputs changed before launch.',
        {
          kind: 'plan-changed',
          message: 'The reviewed inputs or execution identity changed before launch.'
        }
      )
    }
    if (args.controller.signal.aborted) {
      return mentuSessionCommandFailure(
        request,
        'unavailable',
        'Mentu execution was cancelled before launch.',
        {
          kind: 'cancelled',
          message: 'Cancellation was requested before launch; host evidence remains authoritative.'
        }
      )
    }
    const routeResult = resolveMentuHostRoute(request.workspace)
    if ('failure' in routeResult || routeResult.route.kind !== 'local') {
      return mentuSessionCommandFailure(
        request,
        'unavailable',
        'The execution host is no longer available.'
      )
    }
    const recipePath = await recipePathForCommand(request.workspace.workspacePath, request.recipe)
    if (!recipePath) {
      return mentuSessionCommandFailure(
        request,
        'invalid',
        'Recipe reference is outside .mentu/recipes.'
      )
    }
    const workspace = await realpath(request.workspace.workspacePath).catch(() => null)
    if (!workspace) {
      return mentuSessionCommandFailure(request, 'unavailable', 'Workspace is unavailable.')
    }
    let commandArgs: string[]
    try {
      commandArgs =
        request.intent === 'run'
          ? ['run', recipePath, ...effectiveMentuPlanArgs(request)]
          : [
              request.intent,
              request.runId!,
              ...(request.intent === 'retry-step' ? [request.stepLabel!] : []),
              ...recoveryMentuArgs(request)
            ]
    } catch (error) {
      return mentuSessionCommandFailure(
        request,
        'invalid',
        error instanceof Error ? error.message : 'Invalid Mentu overrides.'
      )
    }
    commandArgs.push(
      '--workspace',
      workspace,
      '--plan-digest',
      review.scope.planDigest,
      '--request-key',
      review.scope.requestKey
    )
    const processResult = await invokeMentuCli(
      args.context,
      routeResult.route,
      commandArgs,
      30 * 60 * 1_000,
      { signal: args.controller.signal, terminationBarrier: true }
    )
    let result = mentuResultFromProcess(
      mentuSessionOperation(request),
      routeResult.route.owner,
      processResult
    )
    if (processResult.code === null) {
      result = {
        ...result,
        status: 'unavailable',
        admission: args.controller.signal.aborted
          ? {
              kind: 'cancelled',
              message: 'Mentu did not provide a process exit; host evidence remains authoritative.'
            }
          : {
              kind: 'request-conflict',
              message: 'Mentu did not provide a process exit; the execution state is unverifiable.'
            }
      }
    }
    const runId =
      request.intent === 'run'
        ? `${result.stdout}\n${result.stderr}`.match(/\b(run_[A-Za-z0-9_-]+)\b/)?.[1]
        : request.runId
    if (request.intent === 'run' && result.exitCode === 0 && !runId) {
      result = {
        ...result,
        status: processResult.timedOut ? 'failed' : 'invalid',
        stderr: processResult.timedOut
          ? 'Mentu timed out before reporting a run id.'
          : 'Mentu did not report a run id.'
      }
    }
    if (runId) {
      const evidence = await args.readRun({ runId, workspace: request.workspace })
      const processStatus =
        processResult.code === null
          ? 'unavailable'
          : processResult.code !== 0 || processResult.timedOut
            ? 'failed'
            : undefined
      result =
        'evidence' in evidence
          ? {
              ...result,
              status: processStatus ?? evidence.status,
              run: evidence
            }
          : {
              ...result,
              status: processStatus ?? (evidence.status === 'invalid' ? 'invalid' : 'unavailable'),
              stderr: [result.stderr, `Run evidence unavailable: ${evidence.message}`]
                .filter(Boolean)
                .join('\n')
            }
    }
    if (
      /already used|already admitted|in progress|reservation pending|workspace busy|lock busy/i.test(
        `${result.stdout}\n${result.stderr}`
      )
    ) {
      result = {
        ...result,
        status: 'busy',
        admission: {
          kind: 'busy',
          message: 'Another admitted Mentu operation owns this workspace or request key.'
        }
      }
    }
    return result
  } catch (error) {
    return unavailableMentuResult(
      mentuSessionOperation(request),
      review.scope.owner,
      error instanceof Error ? error.message : 'Mentu process could not be started.'
    )
  }
}
