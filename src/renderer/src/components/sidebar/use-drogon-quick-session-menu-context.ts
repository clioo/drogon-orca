import { useAppStore } from '@/store'
import { parseWorkspaceKey } from '../../../../shared/workspace-scope'

export function useDrogonQuickSessionMenuContext(worktreeId: string) {
  const workspaceScope = parseWorkspaceKey(worktreeId)
  const folderWorkspaceId =
    workspaceScope?.type === 'folder' ? workspaceScope.folderWorkspaceId : null
  const folderWorkspace = useAppStore((state) =>
    folderWorkspaceId
      ? (state.folderWorkspaces.find((workspace) => workspace.id === folderWorkspaceId) ?? null)
      : null
  )
  const promoteDrogonQuickSession = useAppStore((state) => state.promoteDrogonQuickSession)
  return { folderWorkspace, folderWorkspaceId, promoteDrogonQuickSession }
}
