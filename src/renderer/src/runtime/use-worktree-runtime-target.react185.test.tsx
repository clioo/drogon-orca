// @vitest-environment happy-dom

import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/store', async () => {
  const { create } = await import('zustand')
  return {
    useAppStore: create<{ executionHostId: string }>()(() => ({
      executionHostId: 'runtime:env-1'
    }))
  }
})

vi.mock('@/lib/worktree-runtime-owner', () => ({
  getExecutionHostIdForWorktree: (state: { executionHostId: string }) => state.executionHostId
}))

import { useWorktreeRuntimeTarget } from './use-worktree-runtime-target'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useWorktreeRuntimeTarget external-store snapshot', () => {
  it('settles when the execution host has not changed', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const view = renderHook(() => useWorktreeRuntimeTarget('repo::worktree'))

    expect(view.result.current).toEqual({ kind: 'environment', environmentId: 'env-1' })
    expect(consoleError).not.toHaveBeenCalledWith(
      expect.stringContaining('The result of getSnapshot should be cached')
    )

    view.unmount()
  })
})
