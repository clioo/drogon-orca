import type { FolderWorkspace } from '../../shared/folder-workspace-types'
import type { ProjectGroup } from '../../shared/project-group-types'
import {
  buildDrogonMeetingWorkspace,
  type DrogonHarnessModelPolicy,
  type DrogonMeetingWorkspace,
  type WriteThatDownMeetingsSnapshot
} from '../../shared/drogon-meeting-contract'
import type { TuiAgent } from '../../shared/tui-agent'
import { pathIsInside, pathsEqual } from './write-that-down-filesystem'

export type MeetingWorkspaceStore = {
  getProjectGroups: () => ProjectGroup[]
  getFolderWorkspaces: () => FolderWorkspace[]
  createProjectGroup: (input: {
    name: string
    parentPath: string
    connectionId: null
    parentGroupId: null
    createdFrom: 'manual'
  }) => ProjectGroup
  createFolderWorkspace: (input: {
    projectGroupId: string
    name: string
    folderPath: string
    connectionId: null
    creatorProvenance: { kind: 'host' }
    createdWithAgent?: TuiAgent
  }) => FolderWorkspace
}

function isLocalOwner(value: { connectionId?: string | null; executionHostId?: string | null }) {
  return !value.connectionId && (!value.executionHostId || value.executionHostId === 'local')
}

function findExistingWorkspace(
  store: MeetingWorkspaceStore,
  folderPath: string
): FolderWorkspace | null {
  return (
    store
      .getFolderWorkspaces()
      .find(
        (workspace) => isLocalOwner(workspace) && pathsEqual(workspace.folderPath, folderPath)
      ) ?? null
  )
}

function findOrCreateMeetingsGroup(
  store: MeetingWorkspaceStore,
  transcriptRoot: string
): ProjectGroup {
  const existing = store
    .getProjectGroups()
    .find(
      (candidate) =>
        isLocalOwner(candidate) &&
        candidate.parentPath !== null &&
        pathsEqual(candidate.parentPath, transcriptRoot)
    )
  return (
    existing ??
    store.createProjectGroup({
      name: 'Meetings',
      parentPath: transcriptRoot,
      connectionId: null,
      parentGroupId: null,
      createdFrom: 'manual'
    })
  )
}

export function mountWriteThatDownMeetingWorkspace(args: {
  store: MeetingWorkspaceStore
  snapshot: WriteThatDownMeetingsSnapshot
  meetingId: string
  harnessPolicy: DrogonHarnessModelPolicy
}): DrogonMeetingWorkspace | null {
  const meeting = args.snapshot.meetings.find((entry) => entry.id === args.meetingId)
  if (!meeting || !pathIsInside(args.snapshot.availability.transcriptRoot, meeting.folderPath)) {
    return null
  }
  const existingWorkspace = findExistingWorkspace(args.store, meeting.folderPath)
  if (existingWorkspace) {
    return buildDrogonMeetingWorkspace(
      meeting.transcript,
      args.harnessPolicy,
      `folder:${existingWorkspace.id}`,
      existingWorkspace
    )
  }
  const group = findOrCreateMeetingsGroup(args.store, args.snapshot.availability.transcriptRoot)
  const folderWorkspace = args.store.createFolderWorkspace({
    projectGroupId: group.id,
    name: meeting.transcript.title,
    folderPath: meeting.folderPath,
    connectionId: null,
    creatorProvenance: { kind: 'host' },
    ...(args.harnessPolicy.agent ? { createdWithAgent: args.harnessPolicy.agent } : {})
  })
  return buildDrogonMeetingWorkspace(
    meeting.transcript,
    args.harnessPolicy,
    `folder:${folderWorkspace.id}`,
    folderWorkspace
  )
}
