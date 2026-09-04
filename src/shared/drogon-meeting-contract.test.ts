import { describe, expect, it } from 'vitest'
import {
  buildDrogonMeetingWorkspace,
  createWriteThatDownTranscriptId,
  isWriteThatDownDateFolderName,
  parseWriteThatDownTranscriptFilename,
  parseWriteThatDownTranscriptMarkdown,
  selectDrogonHarnessModelPolicy,
  type WriteThatDownTranscript
} from './drogon-meeting-contract'

function transcript(overrides: Partial<WriteThatDownTranscript> = {}): WriteThatDownTranscript {
  return {
    id: 'write-that-down:/home/carlos/Transcripts/2026-09-04/10-15_5min.md',
    title: 'Planning',
    fileName: '10-15_5min.md',
    filePath: '/home/carlos/Transcripts/2026-09-04/10-15_5min.md',
    folderPath: '/home/carlos/Transcripts/2026-09-04',
    dateFolder: '2026-09-04',
    durationMinutes: 5,
    status: 'saved',
    preview: '# Planning',
    ...overrides
  }
}

describe('Drogon meeting contract', () => {
  it('accepts only Write That Down date folders and transcript filenames', () => {
    expect(isWriteThatDownDateFolderName('2026-09-04')).toBe(true)
    expect(isWriteThatDownDateFolderName('2026-02-30')).toBe(false)
    expect(parseWriteThatDownTranscriptFilename('10-15_recording_.md')).toEqual({
      status: 'recording',
      hour: 10,
      minute: 15,
      durationMinutes: null
    })
    expect(parseWriteThatDownTranscriptFilename('10-15_5min_2.md')?.durationMinutes).toBe(5)
    expect(parseWriteThatDownTranscriptFilename('summary.md')).toBeNull()
    expect(createWriteThatDownTranscriptId('/tmp/transcript.md')).toBe(
      'write-that-down:/tmp/transcript.md'
    )
  })

  it('validates the upstream Markdown header against the filename and date folder', () => {
    const filename = parseWriteThatDownTranscriptFilename('10-15_5min.md')
    expect(filename).not.toBeNull()
    expect(
      parseWriteThatDownTranscriptMarkdown(
        '# Planning\n**Date:** 2026-09-04 10:15\n**Duration:** 5 min\n\n## Transcript\n',
        '2026-09-04',
        filename!
      )
    ).toEqual({ title: 'Planning', date: '2026-09-04 10:15', durationMinutes: 5 })
    expect(
      parseWriteThatDownTranscriptMarkdown(
        '# Planning\n**Date:** 2026-09-03 10:15\n**Duration:** 5 min\n\n## Transcript\n',
        '2026-09-04',
        filename!
      )
    ).toBeNull()
  })

  it('selects the existing Drogon harness and model policy without exposing Pi providers', () => {
    expect(
      selectDrogonHarnessModelPolicy({
        defaultTuiAgent: 'codex',
        agentDefaultArgs: { codex: '--model gpt-5.5 --sandbox read-only' }
      })
    ).toEqual({
      agent: 'codex',
      model: 'gpt-5.5',
      agentArgs: '--model gpt-5.5 --sandbox read-only',
      source: 'drogon-settings'
    })
    expect(selectDrogonHarnessModelPolicy({ defaultTuiAgent: 'blank' }).agent).toBeNull()
    expect(
      selectDrogonHarnessModelPolicy({
        defaultTuiAgent: null,
        detectedTuiAgents: ['claude'],
        disabledTuiAgents: ['claude']
      }).agent
    ).toBeNull()
  })

  it('models a meeting as a read-only workspace until Drogon mounts it', () => {
    const meeting = buildDrogonMeetingWorkspace(
      transcript(),
      selectDrogonHarnessModelPolicy({ defaultTuiAgent: 'codex' })
    )
    expect(meeting.workspaceKey).toBeNull()
    expect(meeting.ownership).toBe('write-that-down-read-only')
    expect(meeting.status).toBe('saved')
  })
})
