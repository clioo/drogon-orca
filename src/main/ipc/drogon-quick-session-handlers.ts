import type { BrowserWindow, IpcMainInvokeEvent } from 'electron'
import { ipcMain } from 'electron'
import type { Store } from '../persistence'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  createDrogonQuickSessionWorkspace,
  restoreDrogonQuickSessions
} from '../drogon-quick-session'
import { isDrogonQuickSession, isDrogonQuickSessionHost } from '../../shared/drogon-quick-session'
import { normalizeExecutionHostId, parseExecutionHostId } from '../../shared/execution-host'
import type { TuiAgent } from '../../shared/tui-agent'
import { isTuiAgent } from '../../shared/tui-agent-config'
import { notifyReposChanged } from './repos/repos-changed-notification'
import { parseProjectGroupIpcArgs } from './repos/repo-ipc-arg-schemas'
import { z } from 'zod'
import { isTrustedUIRenderer } from './ui'

const CreateArgs = z.object({
  name: z.string().nullable().optional(),
  projectGroupId: z.string().nullable().optional(),
  connectionId: z.string().nullable().optional(),
  executionHostId: z.string().transform((value, ctx) => {
    const hostId = normalizeExecutionHostId(value)
    if (!hostId || !isDrogonQuickSessionHost(hostId) || hostId.startsWith('runtime:')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid local execution host id' })
      return z.NEVER
    }
    return hostId
  }),
  agent: z.string().refine((value): value is TuiAgent => isTuiAgent(value))
})

const PromoteArgs = z.object({
  folderWorkspaceId: z.string().min(1),
  projectGroupId: z.string().min(1),
  name: z.string().nullable().optional()
})

function assertTrustedQuickSessionSender(event: IpcMainInvokeEvent): void {
  if (!isTrustedUIRenderer(event.sender)) {
    throw new Error('Unauthorized Quick Session IPC sender')
  }
}

export function registerDrogonQuickSessionHandlers(
  mainWindow: BrowserWindow,
  store: Store,
  _runtime: OrcaRuntimeService
): void {
  ipcMain.removeHandler('drogonQuickSession:create')
  ipcMain.removeHandler('drogonQuickSession:restore')
  ipcMain.removeHandler('drogonQuickSession:promote')

  ipcMain.handle('drogonQuickSession:create', async (event, rawArgs: unknown) => {
    assertTrustedQuickSessionSender(event)
    const args = parseProjectGroupIpcArgs(CreateArgs, rawArgs, 'invalid_quick_session_create_args')
    const workspace = await createDrogonQuickSessionWorkspace(store, args)
    notifyReposChanged(mainWindow)
    return workspace
  })

  ipcMain.handle('drogonQuickSession:restore', async (event) => {
    assertTrustedQuickSessionSender(event)
    const workspaces = await restoreDrogonQuickSessions(store)
    if (workspaces.length > 0) {
      notifyReposChanged(mainWindow)
    }
    return workspaces
  })

  ipcMain.handle('drogonQuickSession:promote', async (event, rawArgs: unknown) => {
    assertTrustedQuickSessionSender(event)
    const args = parseProjectGroupIpcArgs(
      PromoteArgs,
      rawArgs,
      'invalid_quick_session_promote_args'
    )
    const workspace = store.getFolderWorkspace(args.folderWorkspaceId)
    const group = store.getProjectGroups().find((entry) => entry.id === args.projectGroupId)
    if (!workspace || !isDrogonQuickSession(workspace) || !group) {
      return null
    }
    const quickSession = workspace.quickSession
    if (!quickSession) {
      return null
    }
    const quickHost = normalizeExecutionHostId(quickSession.executionHostId)
    const parsedQuickHost = parseExecutionHostId(quickHost)
    const groupConnectionId = group.connectionId?.trim() || null
    if (
      !parsedQuickHost ||
      parsedQuickHost.kind === 'runtime' ||
      groupConnectionId !== quickSession.connectionId
    ) {
      return null
    }
    const promoted = store.promoteDrogonQuickSession(args.folderWorkspaceId, {
      projectGroupId: args.projectGroupId,
      name: args.name
    })
    if (promoted) {
      notifyReposChanged(mainWindow)
    }
    return promoted
  })
}
