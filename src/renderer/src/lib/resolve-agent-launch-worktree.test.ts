import { describe, expect, it } from 'vitest'
import { buildDrogonQuickSessionWorkspace } from '../../../shared/drogon-quick-session'
import { resolveAgentLaunchWorktree } from './resolve-agent-launch-worktree'

describe('resolveAgentLaunchWorktree', () => {
  it('projects a newly created Quick Session through the normal folder worktree shape', () => {
    const workspace = buildDrogonQuickSessionWorkspace({
      id: 'quick-1',
      folderPath: '/tmp/drogon-quick-1',
      executionHostId: 'runtime:paired-host',
      agent: 'codex',
      now: 1
    })
    const resolved = resolveAgentLaunchWorktree(
      { allWorktrees: () => [], folderWorkspaces: [workspace] } as never,
      'folder:quick-1'
    )
    expect(resolved).toMatchObject({
      id: 'folder:quick-1',
      path: '/tmp/drogon-quick-1',
      hostId: 'runtime:paired-host'
    })
  })

  it('does not invent a worktree for an unrelated missing id', () => {
    expect(
      resolveAgentLaunchWorktree(
        { allWorktrees: () => [], folderWorkspaces: [] } as never,
        'worktree:missing'
      )
    ).toBeUndefined()
  })
})
