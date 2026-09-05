// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import type { Tab } from '../../../../shared/tab-types'
import {
  LOCAL_RUN_EVIDENCE,
  parseMentuRecipeJson,
  serializeMentuRecipeDocument,
  type MentuRecipeDocument,
  type MentuRunEvidence
} from '../../../../shared/mentu-recipe-contract'
import { buildOrderedTabItems, findActiveVisibleTabId } from '../tab-bar/tab-bar-item-model'
import { buildRecipeGraph } from './recipe-graph'
import { EvidenceView, MetricsView } from './recipe-pane-views'
import RecipePane from './RecipePane'

vi.mock('@/store', async () => {
  const { create } = await import('zustand')
  const emptyRuntime = {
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
  } as const
  const defaultSession = { selectedPath: null, mode: 'graph', draftSourceByPath: {} } as const
  const useAppStore = create((set) => ({
    activeWorkspaceExecutionHostId: undefined,
    activeWorktreeId: 'wt-1',
    getKnownWorktreeById: () => ({ path: '/repo' }),
    getActiveTab: () => ({
      id: 'terminal-session-1',
      entityId: 'terminal-session-1',
      groupId: 'group-1',
      worktreeId: 'wt-1',
      contentType: 'terminal',
      label: 'Terminal',
      customLabel: null,
      color: null,
      sortOrder: 0,
      createdAt: 1
    }),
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

vi.mock('@/lib/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: vi.fn(() => 'local')
}))

function recipeTab(id: string): Tab {
  return {
    id,
    entityId: id,
    groupId: 'group-1',
    worktreeId: 'wt-1',
    contentType: 'recipe',
    label: 'Recipe',
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 1
  }
}

function runEvidence(): MentuRunEvidence {
  return {
    evidence: LOCAL_RUN_EVIDENCE,
    commitmentProtocol: { kind: 'not-present', label: 'No formal Commitment Protocol record' },
    status: 'successful',
    owner: {
      executionHostId: 'local',
      workspacePath: '/repo',
      workspaceKind: 'worktree',
      transport: 'local'
    },
    hostObservation: 'live',
    run: {
      value: {
        run_id: 'run-1',
        recipe_name: 'demo',
        started_at: '2026-09-04T00:00:00Z',
        outcome: 'ok',
        cloud_mode: 'local-only',
        steps: [
          {
            label: 'build',
            backend: 'shell',
            exit_code: 0,
            local_complete: true,
            duration_seconds: 1,
            attempts: 1,
            output_file: 'build.stdout',
            error_file: 'build.stderr'
          }
        ],
        hooks: []
      },
      raw: {}
    },
    events: [],
    invalidEventLines: [],
    state: null,
    baseline: null,
    outputs: {},
    hookOutputs: [],
    quarantine: [],
    quarantineMetadata: []
  }
}

function editableRecipeDocument(): MentuRecipeDocument {
  const source = `${JSON.stringify({
    name: 'demo',
    future_root: { keep: true },
    steps: [
      { label: 'prepare', prompt: 'Prepare' },
      { label: 'build', prompt: 'Build', depends_on: ['prepare'], future_step: ['keep'] }
    ]
  })}\n`
  const parsed = parseMentuRecipeJson(JSON.parse(source))
  if (!parsed.ok) {
    throw new Error('fixture recipe did not parse')
  }
  return {
    path: '/repo/.mentu/recipes/demo.json',
    source,
    recipe: parsed.recipe,
    raw: parsed.raw,
    unknownFields: parsed.unknownFields
  }
}

describe('RecipePane', () => {
  afterEach(() => {
    cleanup()
    useAppStore.setState({ mentuSessionStatesByKey: {}, mentuRuntimeBySessionKey: {} })
  })

  it('projects recipe tabs through the native order and focus model', () => {
    const tab = recipeTab('recipe-1')
    const items = buildOrderedTabItems({
      tabBarOrder: ['recipe-1'],
      terminalIds: [],
      editorFileIds: [],
      browserTabIds: [],
      simulatorTabIds: [],
      agentSessionTabIds: [],
      recipeTabIds: ['recipe-1'],
      terminalMap: new Map(),
      editorMap: new Map(),
      browserMap: new Map(),
      agentSessionMap: new Map(),
      recipeMap: new Map([[tab.id, tab as Tab & { contentType: 'recipe' }]]),
      unifiedTabByVisibleId: new Map([[tab.id, tab]])
    })

    expect(items).toMatchObject([{ type: 'recipe', id: 'recipe-1' }])
    expect(
      findActiveVisibleTabId(items, {
        activeTabId: null,
        activeTabType: 'editor',
        activeRecipeTabId: 'recipe-1'
      })
    ).toBe('recipe-1')
  })

  it('round-trips source JSON fields that the pane does not know', () => {
    const parsed = parseMentuRecipeJson({
      name: 'demo',
      future_root: { keep: true },
      steps: [{ label: 'build', prompt: 'Build', future_step: ['keep'] }]
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) {
      return
    }
    const serialized = serializeMentuRecipeDocument({
      path: '/repo/.mentu/recipes/demo.json',
      recipe: { ...parsed.recipe, description: 'edited' },
      raw: parsed.raw,
      unknownFields: parsed.unknownFields
    })
    expect(serialized.future_root).toEqual({ keep: true })
    expect(serialized.steps).toEqual([{ label: 'build', prompt: 'Build', future_step: ['keep'] }])
    expect(serialized.description).toBe('edited')
  })

  it('builds dependencies from steps and refuses cycles', () => {
    const graph = buildRecipeGraph({
      name: 'demo',
      steps: [
        { label: 'build', prompt: 'Build' },
        { label: 'test', prompt: 'Test', depends_on: ['build'] }
      ]
    })
    expect(graph.valid).toBe(true)
    expect(graph.nodes.find((node) => node.label === 'test')?.dependencies).toEqual(['step:build'])

    const cycle = buildRecipeGraph({
      name: 'cycle',
      steps: [
        { label: 'one', prompt: 'One', depends_on: ['two'] },
        { label: 'two', prompt: 'Two', depends_on: ['one'] }
      ]
    })
    expect(cycle.valid).toBe(false)
    expect(cycle.nodes).toEqual([])
    expect(cycle.cycle).not.toBeNull()
  })

  it('labels run records as local evidence without inventing protocol status', () => {
    render(<EvidenceView evidence={runEvidence()} />)
    expect(screen.getByText('Local run evidence')).toBeTruthy()
    expect(screen.queryByText('Formal Commitment Protocol record')).toBeNull()
  })

  it('marks missing usage and cost as unavailable instead of estimating them', () => {
    render(<MetricsView evidence={runEvidence()} />)
    expect(screen.getAllByText('Input tokens: unavailable')).toHaveLength(2)
    expect(screen.getAllByText('Output tokens: unavailable')).toHaveLength(2)
    expect(screen.getByText('Cost: unavailable')).toBeTruthy()
    expect(screen.getByText(/Harness: shell/)).toBeTruthy()
    expect(screen.getByText(/Model: unavailable/)).toBeTruthy()
  })

  it('writes supported node edits back through the Mentu source contract', async () => {
    const document = editableRecipeDocument()
    const saveRecipe = vi.fn(async (request: { document: MentuRecipeDocument }) => ({
      status: 'saved' as const,
      document: {
        ...request.document,
        source: `${JSON.stringify(serializeMentuRecipeDocument(request.document), null, 2)}\n`
      }
    }))
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        mentu: {
          capability: vi.fn(async () => ({
            status: 'available',
            label: 'Mentu Recipes',
            installation: 'explicit-user-action',
            networkInstallation: false,
            owner: {
              executionHostId: 'local',
              workspacePath: '/repo',
              workspaceKind: 'worktree',
              transport: 'local'
            },
            executable: 'mentu-recipes',
            capabilities: [{ name: 'codex', available: true, raw: {} }],
            operations: [],
            hostObservation: 'exited'
          })),
          listRecipes: vi.fn(async () => ({
            status: 'available',
            owner: {
              executionHostId: 'local',
              workspacePath: '/repo',
              workspaceKind: 'worktree',
              transport: 'local'
            },
            root: '/repo/.mentu/recipes',
            entries: [
              {
                path: '/repo/.mentu/recipes/demo.json',
                name: 'demo',
                status: 'valid',
                issues: []
              }
            ]
          })),
          loadRecipe: vi.fn(async () => ({ status: 'valid', document })),
          saveRecipe
        }
      }
    })

    render(<RecipePane worktreeId="wt-1" />)
    const buildNode = await screen.findByRole('treeitem', { name: /build/i })
    fireEvent.click(buildNode)
    fireEvent.change(screen.getByLabelText('Depends on'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save to Mentu JSON' }))

    await waitFor(() => expect(saveRecipe).toHaveBeenCalledTimes(1))
    const request = saveRecipe.mock.calls[0]![0]
    expect(request.document.recipe.steps?.[1]?.depends_on).toBeUndefined()
    expect(serializeMentuRecipeDocument(request.document).future_root).toEqual({ keep: true })
    expect(serializeMentuRecipeDocument(request.document).steps).toEqual([
      { label: 'prepare', prompt: 'Prepare' },
      { label: 'build', prompt: 'Build', future_step: ['keep'] }
    ])
  })

  it('shows an honest unavailable runtime state when the bridge is absent', async () => {
    Object.defineProperty(window, 'api', { configurable: true, value: {} })
    render(<RecipePane worktreeId="wt-1" />)
    await waitFor(() => {
      expect(screen.getByTestId('recipe-runtime-status').textContent).toContain(
        'Mentu Recipes unavailable'
      )
    })
    expect(screen.getByText('Mentu Recipes is not available in this Orca runtime.')).toBeTruthy()
  })
})
