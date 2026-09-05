import path from 'node:path'
import {
  runProcess,
  type ProcessResult,
  type ProcessSpec
} from '../../shared/child-process/run-process'
import type {
  MentuCommandResult,
  MentuExecutionOwner,
  MentuWorkspaceTarget
} from '../../shared/mentu-recipe-contract'
import type {
  MentuExecutableIdentity,
  MentuRunnerIdentity
} from '../../shared/mentu-session-approval'
import { runWslProcess, type WslResult, type WslSpec } from '../wsl/wsl-runner'
import { resolveMentuHostRoute, type MentuHostRoute } from './mentu-host-route'
import {
  pinnedRunnerIdentity,
  resolvePinnedMentuExecutable,
  resolvePiIdentity as resolvePiExecutableIdentity
} from './mentu-runtime-identity'

const MAX_OUTPUT_BYTES = 8 * 1024 * 1024

export const MENTU_PROBE_TIMEOUT_MS = 5_000
export const MENTU_VALIDATION_TIMEOUT_MS = 30_000
export const MENTU_COMMAND_TIMEOUT_MS = 30 * 60 * 1_000

export type MentuCliDependencies = {
  command?: string
  runProcess?: (spec: ProcessSpec) => Promise<ProcessResult>
  runWslProcess?: (spec: WslSpec) => Promise<WslResult>
  runnerIdentity?: () => Promise<MentuRunnerIdentity>
  piIdentity?: (workspacePath: string) => Promise<MentuExecutableIdentity | null>
}

export type MentuCliContext = {
  command: string
  runProcess: (spec: ProcessSpec) => Promise<ProcessResult>
  runWslProcess: (spec: WslSpec) => Promise<WslResult>
  runnerIdentity: () => Promise<MentuRunnerIdentity>
  piIdentity: (workspacePath: string) => Promise<MentuExecutableIdentity | null>
}

export function createMentuCliContext(dependencies: MentuCliDependencies = {}): MentuCliContext {
  const configuredCommand = dependencies.command
  const resolveCommand = () => configuredCommand ?? resolvePinnedMentuExecutable()
  const processRunner = dependencies.runProcess ?? runProcess
  return {
    // The singleton is imported before the host installs its application environment.
    get command() {
      return resolveCommand()
    },
    runProcess: processRunner,
    runWslProcess: dependencies.runWslProcess ?? runWslProcess,
    runnerIdentity: dependencies.runnerIdentity ?? (() => pinnedRunnerIdentity(resolveCommand())),
    piIdentity:
      dependencies.piIdentity ??
      ((workspacePath) => resolvePiExecutableIdentity(processRunner, workspacePath))
  }
}

export function unavailableMentuResult(
  operation: MentuCommandResult['operation'],
  owner: MentuExecutionOwner,
  message: string
): MentuCommandResult {
  return {
    operation,
    status: 'unavailable',
    owner,
    hostObservation: 'unverifiable',
    exitCode: null,
    stdout: '',
    stderr: message,
    timedOut: false
  }
}

export function invalidMentuResult(
  operation: MentuCommandResult['operation'],
  owner: MentuExecutionOwner,
  message: string
): MentuCommandResult {
  return {
    operation,
    status: 'invalid',
    owner,
    hostObservation: 'live',
    exitCode: null,
    stdout: '',
    stderr: message,
    timedOut: false
  }
}

export function mentuOwnerFor(target: MentuWorkspaceTarget): MentuExecutionOwner {
  const resolved = resolveMentuHostRoute(target)
  return 'failure' in resolved ? resolved.failure.owner : resolved.route.owner
}

export function mentuResultFromProcess(
  operation: MentuCommandResult['operation'],
  owner: MentuExecutionOwner,
  result: ProcessResult | WslResult
): MentuCommandResult {
  return {
    operation,
    status: result.code === 0 && !result.timedOut ? 'successful' : 'failed',
    owner,
    hostObservation: result.code === null ? 'unverifiable' : 'exited',
    exitCode: result.code,
    stdout: result.stdout,
    stderr: result.stderr,
    timedOut: result.timedOut,
    ...('outputTruncated' in result && result.outputTruncated ? { outputTruncated: true } : {})
  }
}

export function workspacePathForMentuRoute(
  route: MentuHostRoute,
  hostWorkspacePath: string
): string {
  return route.kind === 'wsl' ? route.guestWorkspacePath : hostWorkspacePath
}

export function recipePathForMentuRoute(
  route: MentuHostRoute,
  hostWorkspacePath: string,
  hostRecipePath: string
): string {
  if (route.kind !== 'wsl') {
    return hostRecipePath
  }
  const relativeRecipePath = path.relative(hostWorkspacePath, hostRecipePath)
  return path.posix.join(route.guestWorkspacePath, ...relativeRecipePath.split(path.sep))
}

export async function invokeMentuCli(
  context: MentuCliContext,
  route: MentuHostRoute,
  args: string[],
  timeoutMs: number,
  options: { signal?: AbortSignal; terminationBarrier?: boolean } = {}
): Promise<ProcessResult | WslResult> {
  if (route.kind === 'wsl') {
    return context.runWslProcess({
      program: context.command,
      args,
      distro: route.distro,
      loginPath: 'preferred',
      cwd: route.guestWorkspacePath,
      timeoutMs,
      maxOutputBytes: MAX_OUTPUT_BYTES
    })
  }
  return context.runProcess({
    program: context.command,
    args,
    cwd: route.owner.workspacePath,
    timeoutMs,
    maxOutputBytes: MAX_OUTPUT_BYTES,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(options.terminationBarrier ? { terminationBarrier: true, detached: true } : {})
  })
}
