import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { getNewWorkspaceProjectGroupHostId } from '@/lib/new-workspace-project-options'
import { FolderInput } from 'lucide-react'
import type { FolderWorkspace } from '../../../../shared/folder-workspace-types'
import type { ProjectGroup } from '../../../../shared/project-group-types'
import { isDrogonQuickSession } from '../../../../shared/drogon-quick-session'

export function DrogonQuickSessionPromotionMenu({
  disabled,
  folderWorkspace,
  isMultiContext,
  onPromote,
  projectGroups
}: {
  disabled: boolean
  folderWorkspace: FolderWorkspace | null
  isMultiContext: boolean
  onPromote: (projectGroupId: string) => void
  projectGroups: readonly ProjectGroup[]
}): React.JSX.Element | null {
  if (isMultiContext || !folderWorkspace || !isDrogonQuickSession(folderWorkspace)) {
    return null
  }
  const eligibleGroups = projectGroups.filter(
    (group) =>
      group.parentPath?.trim() &&
      getNewWorkspaceProjectGroupHostId(group) === folderWorkspace.quickSession?.executionHostId
  )
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={disabled}>
        <FolderInput className="size-3.5" />
        {translate(
          'auto.components.sidebar.WorktreeContextMenu.promoteQuickSession',
          'Promote to workspace'
        )}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {eligibleGroups.length > 0 ? (
          eligibleGroups.map((group) => (
            <DropdownMenuItem key={group.id} onSelect={() => onPromote(group.id)}>
              <span className="max-w-48 truncate">{group.name}</span>
            </DropdownMenuItem>
          ))
        ) : (
          <DropdownMenuItem disabled>
            {translate(
              'auto.components.sidebar.WorktreeContextMenu.noProjectGroups',
              'No project groups available'
            )}
          </DropdownMenuItem>
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
