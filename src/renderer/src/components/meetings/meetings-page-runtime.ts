import { launchAgentInNewTab } from '@/lib/launch-agent-in-new-tab'
import { useAppStore } from '@/store'
import type { MeetingsApi } from '../../../../preload/api/meetings-api'
import type {
  DrogonHarnessModelPolicy,
  DrogonMeetingWorkspace,
  WriteThatDownMeetingsSnapshot
} from '../../../../shared/drogon-meeting-contract'

export function unavailableMeetingsSnapshot(): WriteThatDownMeetingsSnapshot {
  return {
    availability: {
      status: 'unavailable',
      reason: 'bridge-unavailable',
      platform: 'unknown',
      installation: 'unsupported',
      configuration: 'defaults',
      configured: false,
      configPath: '',
      transcriptRoot: '',
      transcriptRootReadable: false,
      capture: 'unsupported',
      liveAdapter: 'not-connected'
    },
    model: {
      state: 'unknown',
      engine: 'unknown',
      modelId: null,
      location: null,
      detail: 'unknown'
    },
    meetings: []
  }
}

function meetingsApi(): MeetingsApi | null {
  return (window as Window & { api?: { meetings?: MeetingsApi } }).api?.meetings ?? null
}

export async function loadMeetingsSnapshot(
  policy: DrogonHarnessModelPolicy
): Promise<WriteThatDownMeetingsSnapshot> {
  return (await meetingsApi()?.list({ harnessPolicy: policy })) ?? unavailableMeetingsSnapshot()
}

export async function mountMeetingThroughDrogon(
  meeting: DrogonMeetingWorkspace,
  harnessPolicy: DrogonHarnessModelPolicy
): Promise<DrogonMeetingWorkspace | null> {
  const mounted = await meetingsApi()?.mount({ meetingId: meeting.id, harnessPolicy })
  if (!mounted?.workspaceKey || !mounted.folderWorkspace) {
    return mounted ?? null
  }

  const store = useAppStore.getState()
  await store.fetchProjectGroups({ runtimeEnvironmentId: null })
  await store.fetchFolderWorkspaces({ runtimeEnvironmentId: null })
  store.setActiveFolderWorkspace(mounted.folderWorkspace.id, 'local')
  const groupId = store.ensureWorktreeRootGroup(mounted.workspaceKey)
  await window.api.fs.authorizeExternalPath({ targetPath: mounted.transcript.filePath })
  store.openFile(
    {
      filePath: mounted.transcript.filePath,
      relativePath: mounted.transcript.fileName,
      worktreeId: mounted.workspaceKey,
      language: 'markdown',
      mode: 'edit',
      readOnly: true,
      runtimeEnvironmentId: null
    },
    {
      preview: false,
      targetGroupId: groupId,
      focusEditor: true,
      suppressActiveRuntimeFallback: true
    }
  )
  store.setActiveView('terminal')
  return mounted
}

export async function askAboutMeetingThroughDrogon(args: {
  meeting: DrogonMeetingWorkspace
  question: string
  harnessPolicy: DrogonHarnessModelPolicy
}): Promise<void> {
  const mounted = await mountMeetingThroughDrogon(args.meeting, args.harnessPolicy)
  if (!mounted?.workspaceKey || !mounted.harnessPolicy.agent) {
    throw new Error('No Drogon harness is selected for meeting Q&A.')
  }
  const store = useAppStore.getState()
  const groupId =
    store.activeGroupIdByWorktree[mounted.workspaceKey] ??
    store.ensureWorktreeRootGroup(mounted.workspaceKey)
  const result = launchAgentInNewTab({
    agent: mounted.harnessPolicy.agent,
    worktreeId: mounted.workspaceKey,
    groupId,
    initialCwd: mounted.folderPath,
    prompt: `Read ${mounted.transcript.fileName} and answer this question about the meeting transcript:\n\n${args.question}`
  })
  if (!result) {
    throw new Error('Could not start the selected Drogon harness.')
  }
}
