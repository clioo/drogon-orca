import { useAppStore } from '@/store'
import { getMentuSessionIdForTab, resolveMentuSessionScope } from './mentu-session-identity'
import type { Tab } from '../../../../shared/tab-types'

function findNativeTabForSession(
  tabs: readonly Tab[],
  sessionId: string,
  executionHostId: string
): (Tab & { contentType: 'recipe' }) | null {
  return (
    tabs.find(
      (tab): tab is Tab & { contentType: 'recipe' } =>
        tab.contentType === 'recipe' &&
        getMentuSessionIdForTab(tab) === sessionId &&
        (!tab.executionHostId || tab.executionHostId === executionHostId)
    ) ?? null
  )
}

/** Focus an existing native surface for the active session, or create one. */
export function openMentuNativeTab(worktreeId: string): Tab | null {
  const state = useAppStore.getState()
  const scope = resolveMentuSessionScope(state, worktreeId)
  if (!scope) {
    return null
  }

  const tabs = state.unifiedTabsByWorktree[worktreeId] ?? []
  const existing = findNativeTabForSession(tabs, scope.sessionId, scope.executionHostId)
  if (existing) {
    state.activateTab(existing.id, { worktreeId })
    state.focusGroup(worktreeId, existing.groupId)
    state.setActiveTabType('editor')
    return existing
  }

  const targetGroupId =
    state.activeGroupIdByWorktree[worktreeId] ?? state.groupsByWorktree[worktreeId]?.[0]?.id
  if (!targetGroupId) {
    return null
  }
  const created = state.createUnifiedTab(worktreeId, 'recipe', {
    targetGroupId,
    label: 'Mentu',
    mentuSessionId: scope.sessionId
  })
  state.activateTab(created.id, { worktreeId })
  state.focusGroup(worktreeId, targetGroupId)
  state.setActiveTabType('editor')
  return created
}
