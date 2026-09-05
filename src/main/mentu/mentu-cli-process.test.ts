import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMentuCliContext } from './mentu-cli-process'
import { pinnedRunnerIdentity, resolvePinnedMentuExecutable } from './mentu-runtime-identity'

vi.mock('./mentu-runtime-identity', () => ({
  resolvePinnedMentuExecutable: vi.fn(),
  pinnedRunnerIdentity: vi.fn(),
  resolvePiIdentity: vi.fn()
}))

beforeEach(() => vi.resetAllMocks())

describe('Mentu executable startup ordering', () => {
  it('does not resolve the application root while constructing the singleton', () => {
    createMentuCliContext()
    expect(resolvePinnedMentuExecutable).not.toHaveBeenCalled()
  })

  it('resolves probes and identity after the application environment is installed', async () => {
    vi.mocked(resolvePinnedMentuExecutable).mockReturnValue('/early/resources/mentu-recipes')
    const context = createMentuCliContext()
    vi.mocked(resolvePinnedMentuExecutable).mockReturnValue(
      '/ready/app/.mentu/runtime/bin/mentu-recipes'
    )
    expect(context.command).toBe('/ready/app/.mentu/runtime/bin/mentu-recipes')
    await context.runnerIdentity()
    expect(pinnedRunnerIdentity).toHaveBeenCalledWith('/ready/app/.mentu/runtime/bin/mentu-recipes')
  })

  it('preserves explicit executable injection independently of application startup', async () => {
    const context = createMentuCliContext({ command: '/injected/mentu-recipes' })
    expect(context.command).toBe('/injected/mentu-recipes')
    await context.runnerIdentity()
    expect(pinnedRunnerIdentity).toHaveBeenCalledWith('/injected/mentu-recipes')
    expect(resolvePinnedMentuExecutable).not.toHaveBeenCalled()
  })
})
