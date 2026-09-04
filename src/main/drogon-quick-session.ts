import { randomUUID } from 'node:crypto'
import type { Store } from './persistence'
import type { FolderWorkspace } from '../shared/folder-workspace-types'
import {
  DROGON_QUICK_SESSION_OWNER,
  resolveDrogonQuickSessionRestore,
  type DrogonQuickSessionCreateInput
} from '../shared/drogon-quick-session'
import {
  cleanupDrogonQuickSessionScratch,
  createDrogonQuickSessionScratch,
  inspectDrogonQuickSessionScratch
} from './drogon-quick-session-scratch'

export { cleanupDrogonQuickSessionScratch } from './drogon-quick-session-scratch'

export type CreateDrogonQuickSessionInput = DrogonQuickSessionCreateInput & {
  id?: string
}

type QuickSessionStore = {
  getFolderWorkspaces?: () => FolderWorkspace[]
  getProjectGroups?: Store['getProjectGroups']
  createDrogonQuickSessionWorkspace?: Store['createDrogonQuickSessionWorkspace']
  updateDrogonQuickSessionStatus?: Store['updateDrogonQuickSessionStatus']
}

function normalizedConnectionId(value: string | null | undefined): string | null {
  return value?.trim() || null
}

export async function createDrogonQuickSessionWorkspace(
  store: QuickSessionStore,
  input: CreateDrogonQuickSessionInput
): Promise<FolderWorkspace> {
  const sessionId = input.id ?? randomUUID()
  const connectionId = normalizedConnectionId(input.connectionId)
  const scratch = await createDrogonQuickSessionScratch(
    sessionId,
    input.executionHostId,
    connectionId
  )
  try {
    if (!store.createDrogonQuickSessionWorkspace) {
      throw new Error('quick_session_persistence_unavailable')
    }
    const requestedGroupId = input.projectGroupId?.trim() || null
    const projectGroup = requestedGroupId
      ? store.getProjectGroups?.().find((group) => group.id === requestedGroupId)
      : null
    if (requestedGroupId && !projectGroup) {
      throw new Error('quick_session_project_group_unavailable')
    }
    if (
      projectGroup &&
      normalizedConnectionId(projectGroup.connectionId) !== scratch.connectionId
    ) {
      throw new Error('quick_session_project_group_owner_mismatch')
    }
    return store.createDrogonQuickSessionWorkspace({
      id: sessionId,
      name: input.name,
      projectGroupId: projectGroup?.id,
      folderPath: scratch.path,
      connectionId: scratch.connectionId,
      executionHostId: scratch.executionHostId,
      agent: input.agent
    })
  } catch (error) {
    await cleanupDrogonQuickSessionScratch({
      id: sessionId,
      agent: input.agent,
      executionHostId: scratch.executionHostId,
      connectionId: scratch.connectionId,
      scratchDirectory: scratch.path,
      scratchOwnership: { owner: DROGON_QUICK_SESSION_OWNER, cleanup: 'on-explicit-delete' },
      status: 'active',
      createdAt: 0,
      updatedAt: 0
    }).catch(() => {})
    throw error
  }
}

export async function restoreDrogonQuickSessions(
  store: QuickSessionStore
): Promise<FolderWorkspace[]> {
  const restored: FolderWorkspace[] = []
  for (const workspace of store.getFolderWorkspaces?.() ?? []) {
    const identity = workspace.quickSession
    if (!identity || identity.status === 'promoted') {
      continue
    }
    const result = resolveDrogonQuickSessionRestore(
      await inspectDrogonQuickSessionScratch(identity)
    )
    if (identity.status === result.status) {
      continue
    }
    if (!store.updateDrogonQuickSessionStatus) {
      throw new Error('quick_session_persistence_unavailable')
    }
    const updated = store.updateDrogonQuickSessionStatus(workspace.id, result.status)
    if (updated) {
      restored.push(updated)
    }
  }
  return restored
}
