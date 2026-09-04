import type { FolderWorkspace } from '../../shared/folder-workspace-types'
import type {
  DrogonQuickSessionCreateInput,
  DrogonQuickSessionPromoteInput
} from '../../shared/drogon-quick-session'

export type DrogonQuickSessionApi = {
  create: (args: DrogonQuickSessionCreateInput) => Promise<FolderWorkspace>
  restore: () => Promise<FolderWorkspace[]>
  promote: (args: DrogonQuickSessionPromoteInput) => Promise<FolderWorkspace | null>
}
