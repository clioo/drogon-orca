import type { FolderWorkspace, WorkspaceKey } from './folder-workspace-types'
import type { TuiAgent } from './tui-agent'
import { pickTuiAgent } from './tui-agent-selection'

export const WRITE_THAT_DOWN_BUNDLE_ID = 'com.writethatdown.app'
export const WRITE_THAT_DOWN_DEFAULT_TRANSCRIPT_ROOT = '~/Transcripts'
export const WRITE_THAT_DOWN_CONFIG_RELATIVE_PATH =
  'Library/Application Support/WriteThatDown/config.json'
export const WRITE_THAT_DOWN_MODEL_RELATIVE_ROOT =
  'Library/Application Support/WriteThatDown/SpeechModels'
export const WRITE_THAT_DOWN_DEFAULT_SPEECH_MODEL = 'parakeet-tdt-0.6b-v3-int8'
export const WRITE_THAT_DOWN_TRANSCRIPT_MAX_BYTES = 5 * 1024 * 1024

export type MeetingStatus = 'recording' | 'saved' | 'failed'

export type MeetingTranscriptFailureReason =
  | 'malformed-transcript'
  | 'unreadable-transcript'
  | 'oversized-transcript'

export type WriteThatDownInstallationState = 'unsupported' | 'not-installed' | 'installed'
export type WriteThatDownConfigurationState = 'defaults' | 'configured' | 'invalid'
export type WriteThatDownModelState = 'available' | 'unavailable' | 'not-required' | 'unknown'
export type WriteThatDownCaptureState = 'unsupported' | 'disabled' | 'enabled' | 'recording'
export type WriteThatDownIntegrationState = 'unavailable' | 'disabled' | 'enabled'

export type DrogonHarnessModelPolicy = {
  agent: TuiAgent | null
  model: string | null
  agentArgs: string | null
  source: 'drogon-settings' | 'drogon-default' | 'blank'
}

export type WriteThatDownTranscript = {
  id: string
  title: string
  fileName: string
  filePath: string
  folderPath: string
  dateFolder: string
  durationMinutes: number | null
  status: MeetingStatus
  preview: string
  failureReason?: MeetingTranscriptFailureReason
}

export type DrogonMeetingWorkspace = {
  id: string
  folderPath: string
  transcript: WriteThatDownTranscript
  status: MeetingStatus
  harnessPolicy: DrogonHarnessModelPolicy
  ownership: 'write-that-down-read-only'
  workspaceKey: WorkspaceKey | null
  folderWorkspace?: Pick<FolderWorkspace, 'id' | 'projectGroupId' | 'name' | 'folderPath'>
}

export type WriteThatDownAvailability = {
  status: WriteThatDownIntegrationState
  reason:
    | 'unsupported-platform'
    | 'bridge-unavailable'
    | 'not-installed'
    | 'invalid-configuration'
    | 'transcript-root-unavailable'
    | 'transcript-root-unreadable'
    | 'capture-adapter-not-connected'
  platform: string
  installation: WriteThatDownInstallationState
  configuration: WriteThatDownConfigurationState
  configured: boolean
  configPath: string
  transcriptRoot: string
  transcriptRootReadable: boolean
  capture: WriteThatDownCaptureState
  /** The bridge never starts this adapter; it is reserved for a future Kit integration. */
  liveAdapter: 'not-connected' | 'connected'
}

export type WriteThatDownModel = {
  state: WriteThatDownModelState
  engine: 'default' | 'sherpa' | 'native' | 'unknown'
  modelId: string | null
  location: string | null
  detail: 'ready' | 'not-downloaded' | 'missing-files' | 'not-required' | 'unknown'
}

export type WriteThatDownMeetingsSnapshot = {
  availability: WriteThatDownAvailability
  model: WriteThatDownModel
  meetings: DrogonMeetingWorkspace[]
}

export type WriteThatDownLiveEvent =
  | { kind: 'capture-state'; state: WriteThatDownCaptureState }
  | { kind: 'transcript-saved'; transcript: WriteThatDownTranscript }
  | { kind: 'capture-failed'; message: string }

/**
 * Future boundary for observing the upstream Kit. The first bridge intentionally
 * leaves this absent so Drogon cannot imply that it owns capture lifecycle.
 */
export type WriteThatDownLiveAdapter = {
  getSnapshot: () => Promise<{ capture: WriteThatDownCaptureState }>
  subscribe: (listener: (event: WriteThatDownLiveEvent) => void) => () => void
}

/** Future shared Parakeet cache boundary; downloading is deliberately not part of it. */
export type SharedParakeetModelStorageAdapter = {
  resolveModel: (modelId: string) => Promise<{ directory: string } | null>
}

export type DrogonMeetingHarnessInput = {
  defaultTuiAgent?: TuiAgent | 'blank' | null
  agentDefaultArgs?: Partial<Record<TuiAgent, string>>
  /** When supplied, mirrors Drogon's detected-agent auto-pick behavior exactly. */
  detectedTuiAgents?: readonly TuiAgent[] | null
  disabledTuiAgents?: readonly TuiAgent[]
}

export type WriteThatDownTranscriptFilename = {
  status: MeetingStatus
  hour: number
  minute: number
  durationMinutes: number | null
}

export function isWriteThatDownDateFolderName(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) {
    return false
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  )
}

export function parseWriteThatDownTranscriptFilename(
  value: string
): WriteThatDownTranscriptFilename | null {
  const match = /^(\d{2})-(\d{2})_(recording_|(\d+)min(?:_(\d+))?)\.md$/.exec(value)
  if (!match) {
    return null
  }
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) {
    return null
  }
  const durationMinutes = match[4] ? Number(match[4]) : null
  return {
    status: durationMinutes === null ? 'recording' : 'saved',
    hour,
    minute,
    durationMinutes
  }
}

export type ParsedWriteThatDownTranscript = {
  title: string
  date: string
  durationMinutes: number | null
}

export function parseWriteThatDownTranscriptMarkdown(
  content: string,
  dateFolder: string,
  filename: WriteThatDownTranscriptFilename
): ParsedWriteThatDownTranscript | null {
  const lines = content.split(/\r?\n/)
  const title = lines[0]?.match(/^# (.+)$/)?.[1]?.trim()
  const date = lines
    .find((line) => line.startsWith('**Date:**'))
    ?.match(/^\*\*Date:\*\* (.+)$/)?.[1]
  const duration = lines
    .find((line) => line.startsWith('**Duration:**'))
    ?.match(/^\*\*Duration:\*\* (.+)$/)?.[1]
  const hasTranscriptHeading = lines.some((line) => line === '## Transcript')
  const dateParts = date?.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})$/)
  if (
    !title ||
    !dateParts ||
    !hasTranscriptHeading ||
    dateParts[1] !== dateFolder ||
    Number(dateParts[2]) !== filename.hour ||
    Number(dateParts[3]) !== filename.minute ||
    Number(dateParts[2]) > 23 ||
    Number(dateParts[3]) > 59
  ) {
    return null
  }

  const recording = duration === 'recording…' || duration === 'recording_'
  const savedDuration = duration?.match(/^(\d+) min$/)?.[1]
  if (filename.status === 'recording' && !recording) {
    return null
  }
  if (filename.status === 'saved' && savedDuration === undefined) {
    return null
  }
  if (filename.status === 'saved' && Number(savedDuration) !== filename.durationMinutes) {
    return null
  }
  return {
    title: title!,
    date: dateParts[0]!,
    durationMinutes: recording ? null : Number(savedDuration)
  }
}

export function extractDrogonModelFromArgs(agentArgs: string | null | undefined): string | null {
  if (!agentArgs) {
    return null
  }
  const match = /(?:^|\s)(?:--model|-m)(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s]+))/.exec(agentArgs)
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? null
}

export function selectDrogonHarnessModelPolicy(
  input: DrogonMeetingHarnessInput = {}
): DrogonHarnessModelPolicy {
  const configuredAgent = input.defaultTuiAgent
  if (configuredAgent === 'blank') {
    return {
      agent: null,
      model: null,
      agentArgs: null,
      source: 'blank'
    }
  }
  const agent =
    input.detectedTuiAgents !== undefined
      ? pickTuiAgent(configuredAgent, input.detectedTuiAgents ?? [], input.disabledTuiAgents)
      : (configuredAgent ?? 'codex')
  if (!agent) {
    return {
      agent: null,
      model: null,
      agentArgs: null,
      source: 'drogon-default'
    }
  }
  const agentArgs = input.agentDefaultArgs?.[agent] ?? null
  return {
    agent,
    model: extractDrogonModelFromArgs(agentArgs),
    agentArgs,
    source: configuredAgent === agent ? 'drogon-settings' : 'drogon-default'
  }
}

export function buildDrogonMeetingWorkspace(
  transcript: WriteThatDownTranscript,
  harnessPolicy: DrogonHarnessModelPolicy,
  workspaceKey: WorkspaceKey | null = null,
  folderWorkspace?: Pick<FolderWorkspace, 'id' | 'projectGroupId' | 'name' | 'folderPath'>
): DrogonMeetingWorkspace {
  return {
    id: transcript.id,
    folderPath: transcript.folderPath,
    transcript,
    status: transcript.status,
    harnessPolicy,
    ownership: 'write-that-down-read-only',
    workspaceKey,
    ...(folderWorkspace ? { folderWorkspace } : {})
  }
}

export function createWriteThatDownTranscriptId(filePath: string): string {
  return `write-that-down:${filePath}`
}
