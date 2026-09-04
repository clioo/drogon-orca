import path from 'node:path'
import { parseExecutionHostId, type ExecutionHostId } from '../../shared/execution-host'
import type {
  MentuExecutionOwner,
  MentuWorkspaceTarget,
  MentuWorkspaceKind
} from '../../shared/mentu-recipe-contract'

export type MentuHostRoute =
  | { kind: 'local'; owner: MentuExecutionOwner }
  | { kind: 'wsl'; owner: MentuExecutionOwner; distro?: string; guestWorkspacePath: string }
  | { kind: 'ssh'; owner: MentuExecutionOwner }
  | { kind: 'paired-runtime'; owner: MentuExecutionOwner }

export type MentuHostRouteFailure = {
  owner: MentuExecutionOwner
  message: string
}

function workspaceKind(target: MentuWorkspaceTarget): MentuWorkspaceKind {
  if (target.workspaceKind) {
    return target.workspaceKind
  }
  return target.workspaceKey?.startsWith('folder:') ? 'folder' : 'worktree'
}

function ownerFor(
  target: MentuWorkspaceTarget,
  transport: MentuExecutionOwner['transport']
): MentuExecutionOwner {
  const hostId = (target.executionHostId ?? 'local') as ExecutionHostId
  const parsed = parseExecutionHostId(hostId)
  const owner: MentuExecutionOwner = {
    executionHostId: hostId,
    workspacePath: target.workspacePath,
    workspaceKind: workspaceKind(target),
    workspaceKey: target.workspaceKey,
    transport
  }
  if (parsed?.kind === 'ssh') {
    owner.remoteTarget = parsed.targetId
  }
  if (parsed?.kind === 'runtime') {
    owner.runtimeEnvironmentId = parsed.environmentId
  }
  if (transport === 'wsl') {
    owner.wslDistro = target.wsl?.distro
  }
  return owner
}

export function resolveMentuHostRoute(
  target: MentuWorkspaceTarget
): { route: MentuHostRoute } | { failure: MentuHostRouteFailure } {
  const hostId = (target.executionHostId ?? 'local') as string
  const parsed = parseExecutionHostId(hostId)
  if (!parsed) {
    const owner = ownerFor(target, 'local')
    return { failure: { owner, message: `Cannot route Mentu work to execution host ${hostId}.` } }
  }
  if (parsed.kind === 'ssh') {
    const owner = ownerFor(target, 'ssh')
    return {
      failure: {
        owner,
        message: 'Mentu is owned by the SSH host; use a paired runtime to execute it.'
      }
    }
  }
  if (parsed.kind === 'runtime') {
    const owner = ownerFor(target, 'paired-runtime')
    return {
      failure: {
        owner,
        message: 'Mentu work must be forwarded to the paired runtime that owns this workspace.'
      }
    }
  }
  if (!target.workspacePath || !path.isAbsolute(target.workspacePath)) {
    const owner = ownerFor(target, 'local')
    return { failure: { owner, message: 'Mentu requires an absolute workspace path.' } }
  }
  if (target.wsl) {
    if (!target.wsl.guestWorkspacePath.startsWith('/')) {
      const owner = ownerFor(target, 'wsl')
      return { failure: { owner, message: 'WSL workspace paths must use the guest POSIX form.' } }
    }
    const owner = ownerFor(target, 'wsl')
    return {
      route: {
        kind: 'wsl',
        owner,
        distro: target.wsl.distro,
        guestWorkspacePath: target.wsl.guestWorkspacePath
      }
    }
  }
  return { route: { kind: 'local', owner: ownerFor(target, 'local') } }
}

/** The runtime process receives a forwarded request and owns its own local workspace. */
export function localMentuTarget(target: MentuWorkspaceTarget): MentuWorkspaceTarget {
  return { ...target, executionHostId: 'local', wsl: undefined }
}
