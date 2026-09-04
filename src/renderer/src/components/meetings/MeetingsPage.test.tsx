// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  DrogonHarnessModelPolicy,
  DrogonMeetingWorkspace,
  WriteThatDownMeetingsSnapshot
} from '../../../../shared/drogon-meeting-contract'
import { TooltipProvider } from '@/components/ui/tooltip'
import MeetingsPage from './MeetingsPage'

const storeMock = vi.hoisted(() => ({
  state: {
    settings: {
      defaultTuiAgent: 'codex' as const,
      agentDefaultArgs: { codex: '--model gpt-5.5' },
      disabledTuiAgents: [],
      detectedAgentIds: ['codex'] as const
    },
    closeMeetingsPage: vi.fn()
  }
}))

vi.mock('@/store', () => ({
  useAppStore: (selector: (state: typeof storeMock.state) => unknown) => selector(storeMock.state)
}))

function meeting(status: DrogonMeetingWorkspace['status'] = 'saved'): DrogonMeetingWorkspace {
  return {
    id: 'write-that-down:/home/carlos/Transcripts/2026-09-04/10-15_5min.md',
    folderPath: '/home/carlos/Transcripts/2026-09-04',
    transcript: {
      id: 'write-that-down:/home/carlos/Transcripts/2026-09-04/10-15_5min.md',
      title: 'Planning',
      fileName: '10-15_5min.md',
      filePath: '/home/carlos/Transcripts/2026-09-04/10-15_5min.md',
      folderPath: '/home/carlos/Transcripts/2026-09-04',
      dateFolder: '2026-09-04',
      durationMinutes: status === 'saved' ? 5 : null,
      status,
      preview: '# Planning\n\n## Transcript\n\nDecisions were recorded.',
      ...(status === 'failed' ? { failureReason: 'malformed-transcript' as const } : {})
    },
    status,
    harnessPolicy: {
      agent: 'codex',
      model: 'gpt-5.5',
      agentArgs: '--model gpt-5.5',
      source: 'drogon-settings'
    },
    ownership: 'write-that-down-read-only',
    workspaceKey: null
  }
}

function snapshot(
  availability: WriteThatDownMeetingsSnapshot['availability'],
  meetings: DrogonMeetingWorkspace[]
): WriteThatDownMeetingsSnapshot {
  return {
    availability,
    model: {
      state: 'available',
      engine: 'default',
      modelId: 'base',
      location: '/home/carlos/model',
      detail: 'ready'
    },
    meetings
  }
}

const enabledAvailability: WriteThatDownMeetingsSnapshot['availability'] = {
  status: 'enabled',
  reason: 'capture-adapter-not-connected',
  platform: 'darwin',
  installation: 'installed',
  configuration: 'configured',
  configured: true,
  configPath: '/home/carlos/Library/Application Support/WriteThatDown/config.json',
  transcriptRoot: '/home/carlos/Transcripts',
  transcriptRootReadable: true,
  capture: 'disabled',
  liveAdapter: 'not-connected'
}

afterEach(() => {
  cleanup()
  storeMock.state.closeMeetingsPage.mockClear()
})

function renderMeetingsPage(page: React.ReactNode): ReturnType<typeof render> {
  return render(<TooltipProvider delayDuration={0}>{page}</TooltipProvider>)
}

describe('MeetingsPage', () => {
  it('explains unavailable and non-macOS capture without offering a recording action', async () => {
    const unavailable = snapshot(
      {
        ...enabledAvailability,
        status: 'unavailable',
        reason: 'unsupported-platform',
        platform: 'linux',
        installation: 'unsupported',
        capture: 'unsupported',
        transcriptRootReadable: false
      },
      []
    )
    renderMeetingsPage(<MeetingsPage loadSnapshot={async () => unavailable} />)

    await waitFor(() =>
      expect(screen.getByText('Write That Down capture is macOS-only')).toBeTruthy()
    )
    expect(screen.getByText(/recording stays unavailable outside macOS/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /record/i })).toBeNull()
  })

  it('offers companion setup when the macOS app is missing', async () => {
    const notInstalled = snapshot(
      {
        ...enabledAvailability,
        status: 'unavailable',
        reason: 'not-installed',
        installation: 'not-installed'
      },
      []
    )

    renderMeetingsPage(<MeetingsPage loadSnapshot={async () => notInstalled} />)

    await waitFor(() => expect(screen.getByRole('button', { name: 'View setup' })).toBeTruthy())
    expect(screen.getByText(/can still list compatible transcripts/)).toBeTruthy()
  })

  it('renders saved, recording, and failed artifacts while keeping model readiness separate', async () => {
    const modelUnavailable = snapshot(enabledAvailability, [
      meeting('saved'),
      meeting('recording'),
      meeting('failed')
    ])
    modelUnavailable.model = {
      ...modelUnavailable.model,
      state: 'unavailable',
      detail: 'not-downloaded'
    }
    renderMeetingsPage(<MeetingsPage loadSnapshot={async () => modelUnavailable} />)

    await waitFor(() => expect(screen.getByText('Speech model unavailable')).toBeTruthy())
    expect(screen.getAllByText('Saved').length).toBe(1)
    expect(screen.getAllByText('Recording').length).toBe(1)
    expect(screen.getAllByText('Failed').length).toBe(1)
    expect(screen.getByText(/could not be validated safely/)).toBeTruthy()
  })

  it('mounts a meeting and delegates Q&A to the selected Drogon harness policy', async () => {
    const selectedMeeting = meeting()
    const mounted = {
      ...selectedMeeting,
      workspaceKey: 'folder:meeting-workspace' as const,
      folderWorkspace: {
        id: 'meeting-workspace',
        projectGroupId: 'meetings-group',
        name: 'Planning',
        folderPath: selectedMeeting.folderPath
      }
    }
    const mountMeeting = vi.fn(
      async (_args: { meetingId: string; harnessPolicy: DrogonHarnessModelPolicy }) => mounted
    )
    const openMeeting = vi.fn()
    const askAboutMeeting = vi.fn()
    renderMeetingsPage(
      <MeetingsPage
        loadSnapshot={async () => snapshot(enabledAvailability, [selectedMeeting])}
        mountMeeting={mountMeeting}
        onOpenMeeting={openMeeting}
        onAskAboutMeeting={askAboutMeeting}
      />
    )

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Open transcript' })).toBeTruthy()
    )
    fireEvent.click(screen.getByRole('button', { name: 'Open transcript' }))
    await waitFor(() => expect(openMeeting).toHaveBeenCalledWith(mounted))
    expect(mountMeeting).toHaveBeenCalledWith({
      meetingId: selectedMeeting.id,
      harnessPolicy: selectedMeeting.harnessPolicy
    })

    fireEvent.change(screen.getByLabelText('Ask Drogon about a transcript'), {
      target: { value: 'What was decided?' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ask Drogon' }))
    await waitFor(() =>
      expect(askAboutMeeting).toHaveBeenCalledWith({
        meeting: selectedMeeting,
        question: 'What was decided?'
      })
    )
    expect(screen.getByText(/Q&A uses Codex · gpt-5.5/)).toBeTruthy()
  })

  it('closes with Escape when focus is not in the question field', async () => {
    renderMeetingsPage(
      <MeetingsPage loadSnapshot={async () => snapshot(enabledAvailability, [])} />
    )
    await waitFor(() => expect(screen.getByText('No transcript artifacts found')).toBeTruthy())

    fireEvent.keyDown(document.body, { key: 'Escape' })

    expect(storeMock.state.closeMeetingsPage).toHaveBeenCalledOnce()
  })
})
