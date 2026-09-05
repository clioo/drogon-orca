// @vitest-environment happy-dom
import { StrictMode, useCallback, useState } from 'react'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  LOCAL_RUN_EVIDENCE,
  type MentuRunReadResult
} from '../../../../shared/mentu-recipe-contract'
import type { MentuSessionRuntimeState } from '@/store/slices/mentu-session'
import type { MentuSessionScope } from './mentu-session-identity'
import { useMentuSessionEvidenceRestore } from './use-mentu-session-evidence-restore'

const { readRun } = vi.hoisted(() => ({ readRun: vi.fn() }))
vi.mock('./recipe-pane-runtime', () => ({ getMentuApi: () => ({ readRun }) }))

const document = { name: 'recovery' }
const localScope: MentuSessionScope = {
  key: 'local-session',
  workspaceKey: 'folder:fixture',
  sessionId: 'session',
  executionHostId: 'local',
  target: { workspacePath: '/fixture', workspaceKind: 'folder', executionHostId: 'local' },
  fingerprint: 'local-fixture'
}
const unavailable: MentuRunReadResult = {
  status: 'unavailable',
  message: 'Host cannot be contacted',
  hostObservation: 'unverifiable',
  owner: {
    executionHostId: 'local',
    workspacePath: '/fixture',
    workspaceKind: 'folder',
    transport: 'local'
  }
}

function deferredRead() {
  let resolve!: (value: MentuRunReadResult) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<MentuRunReadResult>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

function mountRestore(strict = false) {
  const patches = vi.fn()
  const rendered = renderHook(
    ({ scope, runId }: { scope: MentuSessionScope; runId: string }) => {
      const [runtime, setRuntime] = useState<Partial<MentuSessionRuntimeState>>({})
      const setRuntimeState = useCallback(
        (key: string, patch: Partial<MentuSessionRuntimeState>) => {
          patches(key, patch)
          setRuntime((current) => ({ ...current, ...patch }))
        },
        []
      )
      useMentuSessionEvidenceRestore({
        scope,
        sessionKey: scope.key,
        target: scope.target,
        document,
        lastRunId: runId,
        evidenceReadRunId: runtime.evidenceReadRunId,
        setRuntimeState
      })
      return runtime
    },
    {
      initialProps: { scope: localScope, runId: 'run_A' },
      ...(strict ? { wrapper: StrictMode } : {})
    }
  )
  return { ...rendered, patches }
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Mentu evidence restoration across reactive renders', () => {
  it('settles a delayed read after publishing its loading state', async () => {
    const pending = deferredRead()
    readRun.mockReturnValueOnce(pending.promise)
    const { result } = mountRestore()
    expect(result.current.operation).toBe('read-run')
    const readIdWhilePending = result.current.evidenceReadRunId
    await act(async () => pending.resolve(unavailable))
    expect(readIdWhilePending).toBeUndefined()
    expect(result.current.runtimeMessage).toBe(unavailable.message)
    expect(result.current.operation).toBeNull()
    expect(result.current.evidenceReadRunId).toBe('run_A')
    expect(readRun).toHaveBeenCalledTimes(1)
  })

  it('restores evidence without rerunning the read after it settles', async () => {
    const pending = deferredRead()
    readRun.mockReturnValueOnce(pending.promise)
    const evidence: MentuRunReadResult = {
      evidence: LOCAL_RUN_EVIDENCE,
      commitmentProtocol: { kind: 'not-present', label: 'No formal Commitment Protocol record' },
      status: 'successful',
      hostObservation: 'exited',
      owner: unavailable.owner,
      run: {
        raw: {},
        value: {
          run_id: 'run_A',
          recipe_name: 'recovery',
          outcome: 'ok',
          started_at: '2026-09-05T00:00:00Z',
          cloud_mode: 'local-only',
          steps: [],
          hooks: []
        }
      },
      state: null,
      baseline: null,
      events: [],
      invalidEventLines: [],
      outputs: {},
      hookOutputs: [],
      quarantine: [],
      quarantineMetadata: []
    }
    const { result, rerender } = mountRestore()
    await act(async () => pending.resolve(evidence))
    expect(result.current.evidence).toBe(evidence)
    expect(result.current.evidenceReadRunId).toBe('run_A')
    expect(result.current.operation).toBeNull()
    rerender({ scope: localScope, runId: 'run_A' })
    expect(readRun).toHaveBeenCalledTimes(1)
  })

  it('surfaces a rejected read and releases the operation', async () => {
    const pending = deferredRead()
    readRun.mockReturnValueOnce(pending.promise)
    const { result } = mountRestore()
    await act(async () => pending.reject(new Error('Transport unavailable')))
    expect(result.current.runtimeMessage).toBe('Transport unavailable')
    expect(result.current.operation).toBeNull()
    expect(result.current.evidenceReadRunId).toBe('run_A')
  })

  it('shares the pending read through StrictMode cleanup and remount', async () => {
    const pending = deferredRead()
    readRun.mockReturnValueOnce(pending.promise)
    const { result } = mountRestore(true)
    await act(async () => pending.resolve(unavailable))
    await waitFor(() => expect(result.current.runtimeMessage).toBe(unavailable.message))
    expect(readRun).toHaveBeenCalledTimes(1)
  })

  it('discards the old host response and never substitutes a local read', async () => {
    const oldRead = deferredRead()
    const newRead = deferredRead()
    readRun.mockReturnValueOnce(oldRead.promise).mockReturnValueOnce(newRead.promise)
    const { result, rerender, patches } = mountRestore()
    const remoteScope: MentuSessionScope = {
      ...localScope,
      key: 'remote-session',
      executionHostId: 'ssh:fixture',
      fingerprint: 'remote-fixture',
      target: { ...localScope.target, executionHostId: 'ssh:fixture' }
    }
    rerender({ scope: remoteScope, runId: 'run_A' })
    patches.mockClear()
    await act(async () => oldRead.resolve({ ...unavailable, message: 'Old host' }))
    expect(patches).not.toHaveBeenCalled()
    await act(async () => newRead.resolve(unavailable))
    expect(result.current.runtimeMessage).toBe(unavailable.message)
    expect(readRun.mock.calls.map(([request]) => request.workspace.executionHostId)).toEqual([
      'local',
      'ssh:fixture'
    ])
  })

  it('ignores an outstanding response after the surface unmounts', async () => {
    const pending = deferredRead()
    readRun.mockReturnValueOnce(pending.promise)
    const { unmount, patches } = mountRestore()
    unmount()
    patches.mockClear()
    await act(async () => pending.resolve(unavailable))
    expect(patches).not.toHaveBeenCalled()
  })
})
