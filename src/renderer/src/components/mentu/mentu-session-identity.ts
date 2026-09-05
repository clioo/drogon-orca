import type { AppState } from '@/store'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { parseWorkspaceKey, worktreeWorkspaceKey } from '../../../../shared/workspace-scope'
import { getMentuSessionIdForTab } from '../../../../shared/mentu-session-identity'
import { buildMentuSessionKey } from '../../../../shared/mentu-session-state-types'
import type { MentuWorkspaceTarget } from '../../../../shared/mentu-run-contract'

export type MentuSessionScope = {
  key: string
  workspaceKey: string
  sessionId: string
  executionHostId: string
  target: MentuWorkspaceTarget
  fingerprint: string
}

export { getMentuSessionIdForTab }

export function resolveMentuSessionScope(
  state: Pick<
    AppState,
    | 'getKnownWorktreeById'
    | 'getActiveTab'
    | 'activeWorkspaceExecutionHostId'
    | 'activeWorktreeId'
    | 'worktreesByRepo'
    | 'repos'
    | 'folderWorkspaces'
    | 'projectGroups'
    | 'restoredRuntimeHostIdByWorkspaceSessionKey'
  >,
  worktreeId: string
): MentuSessionScope | null {
  const worktree = state.getKnownWorktreeById(
    worktreeId,
    state.activeWorkspaceExecutionHostId ?? undefined
  )
  const executionHostId = getResolvedExecutionHostIdForWorktree(state, worktreeId)
  const activeTab = state.getActiveTab(worktreeId)
  const sessionId = getMentuSessionIdForTab(activeTab)
  if (!worktree?.path || !executionHostId || !sessionId) {
    return null
  }

  const parsedWorkspaceKey = parseWorkspaceKey(worktreeId)
  const workspaceKey = parsedWorkspaceKey ? worktreeId : worktreeWorkspaceKey(worktreeId)
  const workspaceKind = parsedWorkspaceKey?.type === 'folder' ? 'folder' : 'worktree'
  const target: MentuWorkspaceTarget = {
    workspacePath: worktree.path,
    workspaceKind,
    executionHostId,
    ...(parsedWorkspaceKey?.type === 'folder'
      ? { workspaceKey: worktreeId as `folder:${string}` }
      : {})
  }
  const key = buildMentuSessionKey({ executionHostId, workspaceKey, sessionId })
  return {
    key,
    workspaceKey,
    sessionId,
    executionHostId,
    target,
    fingerprint: JSON.stringify({ key, target })
  }
}
