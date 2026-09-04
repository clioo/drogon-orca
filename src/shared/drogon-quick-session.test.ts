import { describe, expect, it } from 'vitest'
import {
  buildDrogonQuickSessionWorkspace,
  getDrogonQuickSessionExecutionHostId,
  getDrogonQuickSessionWorktreeId,
  isDrogonQuickSession,
  isPromotedDrogonQuickSession,
  normalizeDrogonQuickSession,
  promoteDrogonQuickSessionWorkspace,
  resolveDrogonQuickSessionRestore
} from './drogon-quick-session'
import { folderWorkspaceToWorktree } from './folder-workspace-worktree'
import { normalizeFolderWorkspaces } from './folder-workspaces'

const workspace = buildDrogonQuickSessionWorkspace({
  id: 'quick-1',
  folderPath: '/tmp/orca/quick-1',
  executionHostId: 'ssh:builder',
  agent: 'codex',
  now: 42
})

describe('Drogon Quick Session identity', () => {
  it('keeps scratch ownership and the execution host durable', () => {
    expect(isDrogonQuickSession(workspace)).toBe(true)
    expect(workspace.quickSession?.scratchOwnership).toEqual({
      owner: 'orca',
      cleanup: 'on-explicit-delete'
    })
    expect(getDrogonQuickSessionExecutionHostId(workspace)).toBe('ssh:builder')
    expect(workspace.quickSession?.connectionId).toBe('builder')
    expect(getDrogonQuickSessionWorktreeId(workspace.id)).toBe('folder:quick-1')
    expect(folderWorkspaceToWorktree(workspace).hostId).toBe('ssh:builder')
  })

  it('restores active sessions and marks missing or unreachable sessions unavailable', () => {
    expect(
      resolveDrogonQuickSessionRestore({
        pathExists: true,
        hostReachable: true,
        ownershipValid: true
      })
    ).toEqual({
      status: 'active'
    })
    expect(
      resolveDrogonQuickSessionRestore({
        pathExists: false,
        hostReachable: true,
        ownershipValid: true
      })
    ).toEqual({
      status: 'unavailable',
      reason: 'scratch-missing'
    })
    expect(
      resolveDrogonQuickSessionRestore({
        pathExists: true,
        hostReachable: false,
        ownershipValid: false
      })
    ).toEqual({
      status: 'unavailable',
      reason: 'host-unavailable'
    })
    expect(
      normalizeDrogonQuickSession(workspace.quickSession, workspace.id, workspace.folderPath)
    ).toEqual(workspace.quickSession)
  })

  it('keeps a folder-backed quick session visible without inventing a project group', () => {
    const normalized = normalizeFolderWorkspaces([{ ...workspace, name: '   ' }], [])
    expect(normalized).toHaveLength(1)
    expect(normalized[0]?.quickSession?.id).toBe('quick-1')
    expect(normalized[0]?.name).toBe('Quick Session')
  })

  it('rejects blank workspace identities and contradictory local SSH ownership', () => {
    expect(normalizeFolderWorkspaces([{ ...workspace, id: '   ' }], [])).toEqual([])
    expect(
      normalizeDrogonQuickSession(
        { ...workspace.quickSession, executionHostId: 'local', connectionId: 'builder' },
        workspace.id,
        workspace.folderPath,
        'builder'
      )
    ).toBeNull()
  })

  it('promotes in place without changing the live folder identity', () => {
    const promoted = promoteDrogonQuickSessionWorkspace(workspace, {
      projectGroupId: 'group-1',
      name: 'Promoted session',
      now: 100
    })
    expect(isPromotedDrogonQuickSession(promoted)).toBe(true)
    expect(promoted.id).toBe(workspace.id)
    expect(promoted.folderPath).toBe(workspace.folderPath)
    expect(promoted.projectGroupId).toBe('group-1')
    expect(promoted.quickSession?.scratchOwnership.cleanup).toBe('preserve-on-promotion')
    expect(folderWorkspaceToWorktree(promoted).id).toBe('folder:quick-1')
  })
})
