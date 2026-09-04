import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWriteThatDownBridge, type MeetingWorkspaceStore } from './write-that-down-bridge'
import type { FolderWorkspace } from '../../shared/folder-workspace-types'
import type { ProjectGroup } from '../../shared/project-group-types'
import { selectDrogonHarnessModelPolicy } from '../../shared/drogon-meeting-contract'

const temporaryRoots: string[] = []

async function createFixture(): Promise<{
  home: string
  transcriptRoot: string
  appPath: string
  configPath: string
}> {
  const root = await fs.mkdtemp(join(tmpdir(), 'drogon-write-that-down-'))
  temporaryRoots.push(root)
  const home = join(root, 'home')
  const transcriptRoot = join(home, 'Transcripts')
  const appPath = join(root, 'WriteThatDown.app')
  const configPath = join(home, 'Library', 'Application Support', 'WriteThatDown', 'config.json')
  await fs.mkdir(join(transcriptRoot, '2026-09-04'), { recursive: true })
  await fs.mkdir(join(appPath, 'Contents', 'MacOS'), { recursive: true })
  await fs.writeFile(join(appPath, 'Contents', 'MacOS', 'WriteThatDown'), '')
  await fs.mkdir(join(configPath, '..'), { recursive: true })
  await fs.writeFile(configPath, JSON.stringify({ outputDir: transcriptRoot, engine: 'sherpa' }))
  return { home, transcriptRoot, appPath, configPath }
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true }))
  )
})

function validTranscript(duration: string, time = '10:15'): string {
  return `# Planning\n**Date:** 2026-09-04 ${time}\n**Duration:** ${duration}\n\n## Transcript\n\n[00:00:05] Decisions were recorded.\n`
}

describe('Write That Down bridge', () => {
  it('discovers only the upstream date-folder Markdown convention and preserves statuses', async () => {
    const fixture = await createFixture()
    const dateFolder = join(fixture.transcriptRoot, '2026-09-04')
    await fs.writeFile(join(dateFolder, '10-15_5min.md'), validTranscript('5 min'))
    await fs.writeFile(
      join(dateFolder, '11-00_recording_.md'),
      validTranscript('recording…', '11:00')
    )
    await fs.writeFile(join(dateFolder, '12-00_2min.md'), '# malformed')
    await fs.writeFile(join(dateFolder, 'summary.md'), '# unrelated')
    await fs.writeFile(join(fixture.transcriptRoot, 'outside.md'), '# unrelated')
    await fs.mkdir(join(fixture.transcriptRoot, '2026-02-30'), { recursive: true })

    const snapshot = await createWriteThatDownBridge({
      platform: 'darwin',
      homeDirectory: fixture.home,
      appCandidates: [fixture.appPath],
      configPath: fixture.configPath
    }).listMeetings()

    expect(snapshot.availability).toMatchObject({
      status: 'enabled',
      installation: 'installed',
      configuration: 'configured',
      capture: 'disabled',
      liveAdapter: 'not-connected'
    })
    expect(snapshot.model).toMatchObject({ state: 'unavailable', engine: 'sherpa' })
    expect(
      snapshot.meetings.map((meeting) => [meeting.transcript.fileName, meeting.status])
    ).toEqual([
      ['12-00_2min.md', 'failed'],
      ['11-00_recording_.md', 'recording'],
      ['10-15_5min.md', 'saved']
    ])
  })

  it('reports missing installation and unsupported capture without hiding safe transcript reads', async () => {
    const fixture = await createFixture()
    await fs.writeFile(
      join(fixture.transcriptRoot, '2026-09-04', '10-15_5min.md'),
      validTranscript('5 min')
    )
    const missing = await createWriteThatDownBridge({
      platform: 'darwin',
      homeDirectory: fixture.home,
      appCandidates: [join(fixture.home, 'Missing.app')],
      configPath: fixture.configPath
    }).listMeetings()
    expect(missing.availability).toMatchObject({
      status: 'unavailable',
      reason: 'not-installed',
      installation: 'not-installed'
    })
    expect(missing.meetings).toHaveLength(1)

    const linux = await createWriteThatDownBridge({
      platform: 'linux',
      homeDirectory: fixture.home,
      configPath: fixture.configPath
    }).listMeetings()
    expect(linux.availability).toMatchObject({
      status: 'unavailable',
      reason: 'unsupported-platform',
      capture: 'unsupported'
    })
    expect(linux.meetings).toHaveLength(1)

    const defaults = await createWriteThatDownBridge({
      platform: 'linux',
      homeDirectory: fixture.home,
      configPath: join(fixture.home, 'missing-config.json'),
      environment: {}
    }).listMeetings()
    expect(defaults.availability).toMatchObject({
      configuration: 'defaults',
      configured: false,
      transcriptRoot: fixture.transcriptRoot
    })
  })

  it('mounts a discovered folder through existing project-group and folder-workspace persistence', async () => {
    const fixture = await createFixture()
    await fs.writeFile(
      join(fixture.transcriptRoot, '2026-09-04', '10-15_5min.md'),
      validTranscript('5 min')
    )
    let groups: ProjectGroup[] = []
    let workspaces: FolderWorkspace[] = []
    const store: MeetingWorkspaceStore = {
      getProjectGroups: () => groups,
      getFolderWorkspaces: () => workspaces,
      createProjectGroup: (input) => {
        const group = {
          id: 'meetings-group',
          name: input.name,
          parentPath: input.parentPath
        } as ProjectGroup
        groups = [group]
        return group
      },
      createFolderWorkspace: (input) => {
        const workspace = {
          id: 'meeting-workspace',
          ...input
        } as FolderWorkspace
        workspaces = [workspace]
        return workspace
      }
    }
    const bridge = createWriteThatDownBridge({
      platform: 'darwin',
      homeDirectory: fixture.home,
      appCandidates: [fixture.appPath],
      configPath: fixture.configPath,
      store
    })
    const snapshot = await bridge.listMeetings(
      selectDrogonHarnessModelPolicy({ defaultTuiAgent: 'codex' })
    )
    const mounted = await bridge.mountMeetingWorkspace(
      snapshot.meetings[0].id,
      snapshot.meetings[0].harnessPolicy
    )

    expect(groups[0]).toMatchObject({
      name: 'Meetings',
      parentPath: fixture.transcriptRoot
    })
    expect(workspaces[0]).toMatchObject({
      projectGroupId: 'meetings-group',
      folderPath: join(fixture.transcriptRoot, '2026-09-04'),
      createdWithAgent: 'codex'
    })
    expect(mounted).toMatchObject({
      workspaceKey: 'folder:meeting-workspace',
      ownership: 'write-that-down-read-only',
      harnessPolicy: { agent: 'codex' }
    })
  })

  it('marks malformed configuration unavailable and does not attempt model downloads', async () => {
    const fixture = await createFixture()
    await fs.writeFile(fixture.configPath, '{not-json')
    const snapshot = await createWriteThatDownBridge({
      platform: 'darwin',
      homeDirectory: fixture.home,
      appCandidates: [fixture.appPath],
      configPath: fixture.configPath
    }).listMeetings()
    expect(snapshot.availability).toMatchObject({
      status: 'unavailable',
      reason: 'invalid-configuration',
      configuration: 'invalid'
    })
    expect(snapshot.meetings).toEqual([])
  })

  it('rejects an oversized configuration even when its JSON is otherwise valid', async () => {
    const fixture = await createFixture()
    const validConfiguration = JSON.stringify({
      outputDir: fixture.transcriptRoot,
      engine: 'native'
    })
    await fs.writeFile(fixture.configPath, `${validConfiguration}${' '.repeat(300_000)}`)

    const snapshot = await createWriteThatDownBridge({
      platform: 'darwin',
      homeDirectory: fixture.home,
      appCandidates: [fixture.appPath],
      configPath: fixture.configPath
    }).listMeetings()

    expect(snapshot.availability).toMatchObject({
      status: 'unavailable',
      reason: 'invalid-configuration',
      configuration: 'invalid'
    })
  })

  it('does not reuse a same-path folder workspace owned by another runtime', async () => {
    const fixture = await createFixture()
    await fs.writeFile(
      join(fixture.transcriptRoot, '2026-09-04', '10-15_5min.md'),
      validTranscript('5 min')
    )
    const remoteWorkspace = {
      id: 'remote-meeting-workspace',
      projectGroupId: 'remote-group',
      name: 'Planning',
      folderPath: join(fixture.transcriptRoot, '2026-09-04'),
      executionHostId: 'runtime:remote',
      linkedTask: null,
      comment: '',
      isArchived: false,
      isUnread: false,
      isPinned: false,
      sortOrder: 0,
      lastActivityAt: 0,
      createdAt: 0,
      updatedAt: 0
    } satisfies FolderWorkspace
    const createFolderWorkspace = vi.fn((input) => ({
      id: 'local-meeting-workspace',
      ...input
    }))
    const store = {
      getProjectGroups: () => [],
      getFolderWorkspaces: () => [remoteWorkspace],
      createProjectGroup: () =>
        ({ id: 'local-group', parentPath: fixture.transcriptRoot }) as ProjectGroup,
      createFolderWorkspace
    } as MeetingWorkspaceStore
    const bridge = createWriteThatDownBridge({
      platform: 'darwin',
      homeDirectory: fixture.home,
      appCandidates: [fixture.appPath],
      configPath: fixture.configPath,
      store
    })
    const snapshot = await bridge.listMeetings()

    const mounted = await bridge.mountMeetingWorkspace(snapshot.meetings[0].id)

    expect(createFolderWorkspace).toHaveBeenCalledOnce()
    expect(mounted?.folderWorkspace?.id).toBe('local-meeting-workspace')
  })
})
