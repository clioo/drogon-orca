import type { ExecutionHostId } from './execution-host'
import { normalizeExecutionHostId, parseExecutionHostId } from './execution-host'
import type { FolderWorkspace } from './folder-workspace-types'
import type { TuiAgent } from './tui-agent'
import { isTuiAgent } from './tui-agent-config'
import { folderWorkspaceKey } from './workspace-scope'

export const DROGON_QUICK_SESSION_PROJECT_GROUP_ID = 'drogon-quick-sessions'
export const DROGON_QUICK_SESSION_OWNER = 'orca'

export type DrogonQuickSessionStatus = 'active' | 'unavailable' | 'promoted'

export type DrogonQuickSession = {
  /** Stable identity shared with the folder workspace row and its terminal tabs. */
  id: string
  agent: TuiAgent
  /** Durable execution ownership; unlike the renderer host stamp, this survives reloads. */
  executionHostId: ExecutionHostId
  /** Nested SSH owner when the execution host is a paired runtime. */
  connectionId: string | null
  scratchDirectory: string
  scratchOwnership: {
    owner: typeof DROGON_QUICK_SESSION_OWNER
    cleanup: 'on-explicit-delete' | 'preserve-on-promotion'
  }
  status: DrogonQuickSessionStatus
  createdAt: number
  updatedAt: number
}

export type DrogonQuickSessionRestoreResult = {
  status: Extract<DrogonQuickSessionStatus, 'active' | 'unavailable'>
  reason?: 'scratch-missing' | 'host-unavailable' | 'ownership-invalid'
}

export type DrogonQuickSessionCreateInput = {
  name?: string | null
  projectGroupId?: string | null
  connectionId?: string | null
  executionHostId: ExecutionHostId
  agent: TuiAgent
}

export type DrogonQuickSessionPromoteInput = {
  folderWorkspaceId: string
  projectGroupId: string
  name?: string | null
}

export function isDrogonQuickSession(
  workspace: Pick<FolderWorkspace, 'quickSession'> | null | undefined
): boolean {
  return (
    workspace?.quickSession?.status === 'active' ||
    workspace?.quickSession?.status === 'unavailable'
  )
}

export function isPromotedDrogonQuickSession(
  workspace: Pick<FolderWorkspace, 'quickSession'> | null | undefined
): boolean {
  return workspace?.quickSession?.status === 'promoted'
}

export function getDrogonQuickSessionWorktreeId(sessionId: string): string {
  return folderWorkspaceKey(sessionId)
}

export function getDrogonQuickSessionExecutionHostId(
  workspace: Pick<FolderWorkspace, 'quickSession' | 'executionHostId'>
): ExecutionHostId | null {
  return (
    normalizeExecutionHostId(workspace.quickSession?.executionHostId) ??
    normalizeExecutionHostId(workspace.executionHostId)
  )
}

function resolveDrogonQuickSessionConnectionId(
  executionHostId: ExecutionHostId,
  value: string | null | undefined
): string | null {
  const parsedHost = parseExecutionHostId(executionHostId)
  const connectionId = value?.trim() || null
  if (!parsedHost) {
    throw new Error('quick_session_execution_host_invalid')
  }
  if (parsedHost.kind === 'ssh') {
    if (connectionId && connectionId !== parsedHost.targetId) {
      throw new Error('quick_session_connection_owner_mismatch')
    }
    return parsedHost.targetId
  }
  if (parsedHost.kind === 'local' && connectionId) {
    throw new Error('quick_session_connection_owner_mismatch')
  }
  return connectionId
}

export function buildDrogonQuickSessionWorkspace(input: {
  id: string
  name?: string | null
  folderPath: string
  projectGroupId?: string | null
  connectionId?: string | null
  executionHostId: ExecutionHostId
  agent: TuiAgent
  now?: number
}): FolderWorkspace {
  const now = input.now ?? Date.now()
  const projectGroupId = input.projectGroupId?.trim() || DROGON_QUICK_SESSION_PROJECT_GROUP_ID
  const name = input.name?.trim() || 'Quick Session'
  const connectionId = resolveDrogonQuickSessionConnectionId(
    input.executionHostId,
    input.connectionId
  )
  return {
    id: input.id,
    projectGroupId,
    name,
    folderPath: input.folderPath,
    connectionId,
    // This is a renderer owner stamp for the current catalog; the durable copy
    // used after reload lives in quickSession.executionHostId.
    executionHostId: input.executionHostId,
    creatorProvenance: { kind: 'host' },
    quickSession: {
      id: input.id,
      agent: input.agent,
      executionHostId: input.executionHostId,
      connectionId,
      scratchDirectory: input.folderPath,
      scratchOwnership: {
        owner: DROGON_QUICK_SESSION_OWNER,
        cleanup: 'on-explicit-delete'
      },
      status: 'active',
      createdAt: now,
      updatedAt: now
    },
    createdWithAgent: input.agent,
    linkedTask: null,
    linkedTaskSourceContext: null,
    comment: '',
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: now,
    lastActivityAt: 0,
    createdAt: now,
    updatedAt: now
  }
}

export function normalizeDrogonQuickSession(
  value: unknown,
  workspaceId: string,
  folderPath: string,
  workspaceConnectionId?: string | null
): DrogonQuickSession | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const raw = value as Partial<DrogonQuickSession>
  const executionHostId = normalizeExecutionHostId(raw.executionHostId)
  const parsedHost = parseExecutionHostId(executionHostId)
  const rawConnectionId = raw.connectionId === undefined ? workspaceConnectionId : raw.connectionId
  const connectionId =
    typeof rawConnectionId === 'string' ? rawConnectionId.trim() || null : rawConnectionId
  const ownership = raw.scratchOwnership
  const scratchOwner =
    ownership && typeof ownership === 'object' && ownership.owner === DROGON_QUICK_SESSION_OWNER
      ? ownership.owner
      : null
  const cleanup =
    ownership &&
    typeof ownership === 'object' &&
    (ownership.cleanup === 'on-explicit-delete' || ownership.cleanup === 'preserve-on-promotion')
      ? ownership.cleanup
      : null
  if (
    raw.id !== workspaceId ||
    !isTuiAgent(raw.agent) ||
    !executionHostId ||
    !parsedHost ||
    (connectionId !== null && typeof connectionId !== 'string') ||
    (parsedHost.kind === 'local' && connectionId !== null) ||
    (parsedHost.kind === 'ssh' && connectionId !== null && connectionId !== parsedHost.targetId) ||
    typeof raw.scratchDirectory !== 'string' ||
    raw.scratchDirectory !== folderPath ||
    !scratchOwner ||
    !cleanup ||
    typeof raw.createdAt !== 'number' ||
    !Number.isFinite(raw.createdAt) ||
    typeof raw.updatedAt !== 'number' ||
    !Number.isFinite(raw.updatedAt) ||
    (raw.status !== 'active' && raw.status !== 'unavailable' && raw.status !== 'promoted')
  ) {
    return null
  }
  const durableConnectionId =
    parsedHost.kind === 'ssh' ? (connectionId ?? parsedHost.targetId) : connectionId
  return {
    id: workspaceId,
    agent: raw.agent as TuiAgent,
    executionHostId,
    connectionId: durableConnectionId,
    scratchDirectory: folderPath,
    scratchOwnership: { owner: scratchOwner, cleanup },
    status: raw.status,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt
  }
}

export function resolveDrogonQuickSessionRestore(input: {
  pathExists: boolean
  hostReachable: boolean
  ownershipValid: boolean
}): DrogonQuickSessionRestoreResult {
  if (!input.hostReachable) {
    return { status: 'unavailable', reason: 'host-unavailable' }
  }
  if (!input.pathExists) {
    return { status: 'unavailable', reason: 'scratch-missing' }
  }
  if (!input.ownershipValid) {
    return { status: 'unavailable', reason: 'ownership-invalid' }
  }
  return { status: 'active' }
}

export function promoteDrogonQuickSessionWorkspace(
  workspace: FolderWorkspace,
  input: { projectGroupId: string; name?: string | null; now?: number }
): FolderWorkspace {
  if (!workspace.quickSession || !isDrogonQuickSession(workspace)) {
    return workspace
  }
  const now = input.now ?? Date.now()
  return {
    ...workspace,
    projectGroupId: input.projectGroupId,
    name: input.name?.trim() || workspace.name,
    quickSession: {
      ...workspace.quickSession,
      status: 'promoted',
      scratchOwnership: {
        ...workspace.quickSession.scratchOwnership,
        cleanup: 'preserve-on-promotion'
      },
      updatedAt: now
    },
    updatedAt: now
  }
}

export function markDrogonQuickSessionUnavailable(
  workspace: FolderWorkspace,
  now = Date.now()
): FolderWorkspace {
  if (!workspace.quickSession || workspace.quickSession.status === 'promoted') {
    return workspace
  }
  return {
    ...workspace,
    quickSession: { ...workspace.quickSession, status: 'unavailable', updatedAt: now },
    updatedAt: now
  }
}

export function isDrogonQuickSessionHost(
  value: string | null | undefined
): value is ExecutionHostId {
  return parseExecutionHostId(value) !== null
}
