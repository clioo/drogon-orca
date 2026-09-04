import type { AppState } from '@/store/types'
import { folderWorkspaceToWorktree } from '../../../shared/folder-workspace-worktree'
import type { Worktree } from '../../../shared/worktree/types'

export function resolveAgentLaunchWorktree(
  state: Pick<AppState, 'allWorktrees' | 'folderWorkspaces'>,
  worktreeId: string
): Worktree | undefined {
  const knownWorktree = state
    .allWorktrees?.()
    .find((entry: { id: string }) => entry.id === worktreeId)
  if (knownWorktree || !worktreeId.startsWith('folder:')) {
    return knownWorktree
  }
  const folderWorkspace = state.folderWorkspaces.find(
    (entry) => `folder:${entry.id}` === worktreeId
  )
  return folderWorkspace ? folderWorkspaceToWorktree(folderWorkspace) : undefined
}
