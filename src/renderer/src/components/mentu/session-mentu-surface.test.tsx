// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Tab } from '../../../../shared/tab-types'
import {
  parseMentuRecipeJson,
  type MentuRecipeDocument
} from '../../../../shared/mentu-recipe-contract'
import type {
  MentuSessionPersistedState,
  MentuSessionStatesByKey
} from '../../../../shared/mentu-session-state-types'
import { buildMentuSessionKey } from '../../../../shared/mentu-session-state-types'
import { getMentuSessionIdForTab } from '../../../../shared/mentu-session-identity'
import { useAppStore } from '@/store'
import type { MentuSessionRuntimeState } from '@/store/slices/mentu-session'
import MentuPanel from './MentuPanel'
import RecipePane from './RecipePane'

vi.mock('@/lib/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: vi.fn(() => 'local')
}))

type TestStoreState = {
  activeWorkspaceExecutionHostId: string | undefined
  activeWorktreeId: string | null
  activeTabsByWorktree: Record<string, Tab | null>
  getKnownWorktreeById: (worktreeId: string) => { path: string } | null
  getActiveTab: (worktreeId: string) => Tab | null
  mentuSessionStatesByKey: MentuSessionStatesByKey
  mentuRuntimeBySessionKey: Record<string, MentuSessionRuntimeState>
  setMentuSessionState: (sessionKey: string, patch: Partial<MentuSessionPersistedState>) => void
  setMentuRuntimeState: (sessionKey: string, patch: Partial<MentuSessionRuntimeState>) => void
}

vi.mock('@/store', async () => {
  const { create } = await import('zustand')
  const emptyRuntime: MentuSessionRuntimeState = {
    targetFingerprint: null,
    loadedRecipePath: null,
    catalog: null,
    document: null,
    sourceBaseline: null,
    capability: null,
    loading: false,
    loadingRecipe: false,
    runtimeMessage: null,
    runtimeMessageKind: 'unavailable',
    result: null,
    evidence: null,
    selectedNodeId: null,
    saving: false,
    operation: null
  }
  const defaultSession: MentuSessionPersistedState = {
    selectedPath: null,
    mode: 'graph',
    draftSourceByPath: {}
  }
  const useAppStore = create<TestStoreState>()((set, get) => ({
    activeWorkspaceExecutionHostId: undefined,
    activeWorktreeId: 'wt-1',
    activeTabsByWorktree: {} as Record<string, Tab | null>,
    getKnownWorktreeById: (worktreeId: string) => ({ path: `/repo/${worktreeId}` }),
    getActiveTab: (worktreeId: string) => get().activeTabsByWorktree[worktreeId] ?? null,
    mentuSessionStatesByKey: {},
    mentuRuntimeBySessionKey: {},
    setMentuSessionState: (sessionKey: string, patch: Record<string, unknown>) =>
      set((state) => ({
        mentuSessionStatesByKey: {
          ...state.mentuSessionStatesByKey,
          [sessionKey]: {
            ...defaultSession,
            ...state.mentuSessionStatesByKey[sessionKey],
            ...patch
          }
        }
      })),
    setMentuRuntimeState: (sessionKey: string, patch: Record<string, unknown>) =>
      set((state) => ({
        mentuRuntimeBySessionKey: {
          ...state.mentuRuntimeBySessionKey,
          [sessionKey]: {
            ...emptyRuntime,
            ...state.mentuRuntimeBySessionKey[sessionKey],
            ...patch
          }
        }
      }))
  }))
  return { useAppStore }
})

const testStore = useAppStore as unknown as {
  getState: () => TestStoreState
  setState: (partial: Partial<TestStoreState>) => void
}

function sessionTab(id: string): Tab {
  return {
    id,
    entityId: id,
    groupId: `group-${id}`,
    worktreeId: 'wt-1',
    contentType: 'terminal',
    label: 'Terminal',
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 1
  }
}

function recipeDocument(path: string): MentuRecipeDocument {
  const source = `${JSON.stringify({
    name: 'demo',
    future_root: { retained: true },
    steps: [{ label: 'build', prompt: 'Build' }]
  })}\n`
  const parsed = parseMentuRecipeJson(JSON.parse(source) as unknown)
  if (!parsed.ok) {
    throw new Error('invalid test recipe')
  }
  return {
    path,
    source,
    recipe: parsed.recipe,
    raw: parsed.raw,
    unknownFields: parsed.unknownFields
  }
}

function installMentuApi() {
  const document = recipeDocument('/repo/wt-1/.mentu/recipes/demo.json')
  const api = {
    capability: vi.fn(async () => ({
      status: 'available' as const,
      label: 'Mentu Recipes' as const,
      installation: 'explicit-user-action' as const,
      networkInstallation: false as const,
      owner: {
        executionHostId: 'local' as const,
        workspacePath: '/repo/wt-1',
        workspaceKind: 'worktree' as const,
        transport: 'local' as const
      },
      executable: 'mentu-recipes',
      capabilities: [{ name: 'codex', available: true, raw: {} }],
      operations: [],
      hostObservation: 'live' as const
    })),
    listRecipes: vi.fn(async () => ({
      status: 'available' as const,
      owner: {
        executionHostId: 'local' as const,
        workspacePath: '/repo/wt-1',
        workspaceKind: 'worktree' as const,
        transport: 'local' as const
      },
      root: '/repo/wt-1/.mentu/recipes',
      entries: [{ path: document.path, name: 'demo', status: 'valid' as const, issues: [] }]
    })),
    loadRecipe: vi.fn(async () => ({ status: 'valid' as const, document })),
    run: vi.fn()
  }
  Object.defineProperty(window, 'api', { configurable: true, value: { mentu: api } })
  return api
}

function resetStore(): void {
  testStore.setState({
    activeWorktreeId: 'wt-1',
    activeTabsByWorktree: { 'wt-1': sessionTab('session-a') },
    mentuSessionStatesByKey: {},
    mentuRuntimeBySessionKey: {}
  })
}

describe('session-native Mentu surfaces', () => {
  afterEach(() => {
    cleanup()
    resetStore()
    Object.defineProperty(window, 'api', { configurable: true, value: {} })
  })

  it('keeps native recipe tabs on their originating session identity', () => {
    const tab = {
      ...sessionTab('recipe-tab'),
      contentType: 'recipe' as const,
      mentuSessionId: 'session-a'
    }
    expect(getMentuSessionIdForTab(tab)).toBe('session-a')
  })

  it('hands the same plan, draft and mode between the panel and native pane', async () => {
    const api = installMentuApi()
    render(
      <div>
        <MentuPanel />
        <RecipePane worktreeId="wt-1" />
      </div>
    )

    const panel = await screen.findByTestId('mentu-panel-plan')
    expect(panel).toBeTruthy()
    expect(api.capability).toHaveBeenCalledTimes(1)
    expect(api.listRecipes).toHaveBeenCalledTimes(1)
    expect(api.loadRecipe).toHaveBeenCalledTimes(1)

    fireEvent.click(
      within(screen.getByTestId('mentu-panel')).getByRole('tab', { name: 'Evidence' })
    )
    const sessionKey = buildMentuSessionKey({
      executionHostId: 'local',
      workspaceKey: 'worktree:wt-1',
      sessionId: 'session-a'
    })
    await waitFor(() =>
      expect(testStore.getState().mentuSessionStatesByKey[sessionKey]?.mode).toBe('evidence')
    )

    fireEvent.click(within(screen.getByTestId('mentu-panel')).getByRole('tab', { name: 'Plan' }))
    const draft = '{\n  "name": "draft",\n  "steps": [{"label": "build", "prompt": "Draft"}]\n}\n'
    const panelSource = within(screen.getByTestId('mentu-panel')).getByLabelText(
      'Mentu source JSON'
    )
    fireEvent.change(panelSource, { target: { value: draft } })
    await waitFor(() =>
      expect(testStore.getState().mentuSessionStatesByKey[sessionKey]?.draftSourceByPath).toEqual({
        '/repo/wt-1/.mentu/recipes/demo.json': draft
      })
    )
    expect((panelSource as HTMLTextAreaElement).value).toBe(draft)
    expect(api.run).not.toHaveBeenCalled()
  })

  it('isolates two session keys and restores the persisted selection/draft after a restart', async () => {
    const api = installMentuApi()
    render(<MentuPanel />)
    await screen.findByTestId('mentu-panel-plan')
    const sessionA = buildMentuSessionKey({
      executionHostId: 'local',
      workspaceKey: 'worktree:wt-1',
      sessionId: 'session-a'
    })
    const sessionB = buildMentuSessionKey({
      executionHostId: 'local',
      workspaceKey: 'worktree:wt-1',
      sessionId: 'session-b'
    })
    const selectedPath = '/repo/wt-1/.mentu/recipes/demo.json'
    const draft = '{"name":"session-a-draft","steps":[{"label":"build","prompt":"A"}]}\n'
    testStore.getState().setMentuSessionState(sessionA, {
      selectedPath,
      mode: 'evidence',
      draftSourceByPath: { [selectedPath]: draft }
    })
    testStore.setState({ activeTabsByWorktree: { 'wt-1': sessionTab('session-b') } })
    await waitFor(() =>
      expect(testStore.getState().mentuSessionStatesByKey[sessionB]).toBeDefined()
    )
    expect(testStore.getState().mentuSessionStatesByKey[sessionA]?.draftSourceByPath).toEqual({
      [selectedPath]: draft
    })
    expect(testStore.getState().mentuSessionStatesByKey[sessionB]?.draftSourceByPath).toEqual({})

    cleanup()
    testStore.setState({
      mentuRuntimeBySessionKey: {},
      activeTabsByWorktree: { 'wt-1': sessionTab('session-a') }
    })
    render(<MentuPanel />)
    await screen.findByText('No run evidence is loaded for this recipe.')
    await waitFor(() => expect(api.loadRecipe).toHaveBeenCalledTimes(3))
    expect(testStore.getState().mentuSessionStatesByKey[sessionA]?.mode).toBe('evidence')
    expect(testStore.getState().mentuSessionStatesByKey[sessionA]?.draftSourceByPath).toEqual({
      [selectedPath]: draft
    })
  })

  it('shows unavailable context without starting a runner operation', async () => {
    Object.defineProperty(window, 'api', { configurable: true, value: {} })
    testStore.setState({ activeWorktreeId: null, activeTabsByWorktree: {} })
    render(<MentuPanel />)
    expect((await screen.findByTestId('mentu-panel-status')).textContent).toContain(
      'Select an active workspace session'
    )
    expect(
      (screen.getByRole('button', { name: 'Open full tab' }) as HTMLButtonElement).disabled
    ).toBe(true)
  })

  it('keeps failed execution evidence reachable without calling the runtime unavailable', async () => {
    const api = installMentuApi()
    render(
      <>
        <MentuPanel />
        <RecipePane worktreeId="wt-1" />
      </>
    )
    await screen.findByTestId('mentu-panel-plan')
    const sessionKey = buildMentuSessionKey({
      executionHostId: 'local',
      workspaceKey: 'worktree:wt-1',
      sessionId: 'session-a'
    })
    testStore.getState().setMentuRuntimeState(sessionKey, {
      runtimeMessageKind: 'execution-failed',
      runtimeMessage: 'Completion policy was not satisfied.'
    })
    for (const id of ['mentu-panel-status', 'recipe-runtime-status']) {
      const status = await screen.findByTestId(id)
      expect(status.getAttribute('role')).toBe('alert')
      expect(status.textContent).toContain('Recipe execution failed:')
      expect(status.textContent).toContain('Completion policy was not satisfied.')
      expect(status.textContent).not.toContain('unavailable')
    }
    fireEvent.click(
      within(screen.getByTestId('mentu-panel-status')).getByRole('button', {
        name: 'View evidence'
      })
    )
    await waitFor(() =>
      expect(testStore.getState().mentuSessionStatesByKey[sessionKey]?.mode).toBe('evidence')
    )
    expect(api.run).not.toHaveBeenCalled()
  })
})
