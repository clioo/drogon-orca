import type { StateCreator } from 'zustand'
import type { AppState } from '../types'
import type { FolderWorkspace } from '../../../../shared/folder-workspace-types'
import type { ExecutionHostId } from '../../../../shared/execution-host'
import type {
  DrogonQuickSessionCreateInput,
  DrogonQuickSessionPromoteInput
} from '../../../../shared/drogon-quick-session'
import { callRuntimeRpc } from '../../runtime/runtime-rpc-client'
import { runtimeTargetForExecutionHostId } from '../../runtime/runtime-client-target'
import {
  folderWorkspaceWithFetchedOwner,
  getFolderWorkspaceHostId
} from './folder-workspace-catalog'
import {
  getExecutionHostIdForFolderWorkspace,
  getRuntimeEnvironmentIdForFolderWorkspace
} from '@/lib/folder-workspace-runtime-owner'
import type { RepoSlice } from '../repos/repo-state'

export function createDrogonQuickSessionMutationActions(
  set: Parameters<StateCreator<AppState>>[0],
  get: Parameters<StateCreator<AppState>>[1]
): Pick<RepoSlice, 'createDrogonQuickSession' | 'promoteDrogonQuickSession'> {
  return {
    createDrogonQuickSession: async (args: DrogonQuickSessionCreateInput) => {
      const target = runtimeTargetForExecutionHostId(args.executionHostId)
      const workspace =
        target?.kind === 'environment'
          ? (
              await callRuntimeRpc<{ folderWorkspace: FolderWorkspace }>(
                target,
                'drogonQuickSession.create',
                args,
                { timeoutMs: 15_000 }
              )
            ).folderWorkspace
          : await window.api.drogonQuickSession.create(args)
      const ownedWorkspace = folderWorkspaceWithFetchedOwner(
        workspace,
        target ?? { kind: 'local' },
        get().projectGroups
      )
      set((state) => ({
        folderWorkspaces: [ownedWorkspace, ...state.folderWorkspaces],
        folderWorkspacePathStatuses: {}
      }))
      return ownedWorkspace
    },

    promoteDrogonQuickSession: async (
      args: DrogonQuickSessionPromoteInput,
      options?: { executionHostId?: ExecutionHostId }
    ): Promise<boolean> => {
      const state = get()
      const ownerHostId = getExecutionHostIdForFolderWorkspace(
        state,
        args.folderWorkspaceId,
        options?.executionHostId
      )
      const runtimeEnvironmentId = getRuntimeEnvironmentIdForFolderWorkspace(
        state,
        args.folderWorkspaceId,
        options?.executionHostId
      )
      const target =
        runtimeTargetForExecutionHostId(ownerHostId) ??
        (runtimeEnvironmentId
          ? { kind: 'environment' as const, environmentId: runtimeEnvironmentId }
          : { kind: 'local' as const })
      const promoted =
        target.kind === 'local'
          ? await window.api.drogonQuickSession.promote(args)
          : (
              await callRuntimeRpc<{ folderWorkspace: FolderWorkspace | null }>(
                target,
                'drogonQuickSession.promote',
                args,
                { timeoutMs: 15_000 }
              )
            ).folderWorkspace
      if (!promoted) {
        return false
      }
      const ownedPromoted = folderWorkspaceWithFetchedOwner(promoted, target, get().projectGroups)
      set((current) => ({
        folderWorkspaces: current.folderWorkspaces.map((workspace) =>
          workspace.id === args.folderWorkspaceId &&
          getFolderWorkspaceHostId(workspace, current.projectGroups) === ownerHostId
            ? ownedPromoted
            : workspace
        )
      }))
      return true
    }
  }
}
