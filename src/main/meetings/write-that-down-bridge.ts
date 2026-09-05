import { join } from 'node:path'
import { app, dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import {
  buildDrogonMeetingWorkspace,
  selectDrogonHarnessModelPolicy,
  WRITE_THAT_DOWN_TRANSCRIPT_MAX_BYTES,
  type DrogonHarnessModelPolicy,
  type WriteThatDownMeetingsSnapshot
} from '../../shared/drogon-meeting-contract'
import type { TuiAgent } from '../../shared/tui-agent'
import { isTuiAgent } from '../../shared/tui-agent-config'
import { readMeetingTranscriptRoot, saveMeetingTranscriptRoot } from './meeting-transcript-root'
import { notifyReposChanged } from '../ipc/repos/repos-changed-notification'
import { isTrustedUIRenderer } from '../ipc/ui'
import { buildWriteThatDownAvailability } from './write-that-down-availability'
import {
  defaultWriteThatDownAppCandidates,
  inspectWriteThatDownModel,
  readWriteThatDownConfiguration,
  writeThatDownConfigPath
} from './write-that-down-configuration'
import {
  defaultWriteThatDownFileSystem,
  inspectReadableDirectory,
  pathStats,
  type BridgeFileSystem
} from './write-that-down-filesystem'
import { discoverWriteThatDownTranscripts } from './write-that-down-transcripts'
import {
  mountWriteThatDownMeetingWorkspace,
  type MeetingWorkspaceStore
} from './write-that-down-workspace'

export type { MeetingWorkspaceStore } from './write-that-down-workspace'

export type WriteThatDownBridgeOptions = {
  platform?: string
  homeDirectory?: string
  appCandidates?: string[]
  configPath?: string
  environment?: Record<string, string | undefined>
  maxTranscriptBytes?: number
  fileSystem?: BridgeFileSystem
  store?: MeetingWorkspaceStore
  transcriptRoot?: () => string | null
}

const DEFAULT_HARNESS_POLICY = selectDrogonHarnessModelPolicy({ defaultTuiAgent: 'codex' })

function asHarnessPolicy(policy?: DrogonHarnessModelPolicy): DrogonHarnessModelPolicy {
  return policy ?? DEFAULT_HARNESS_POLICY
}

export function createWriteThatDownBridge(options: WriteThatDownBridgeOptions = {}) {
  const platform = options.platform ?? process.platform
  const homeDirectory = options.homeDirectory ?? process.env.HOME ?? process.cwd()
  const fileSystem = options.fileSystem ?? defaultWriteThatDownFileSystem
  const configPath = writeThatDownConfigPath(homeDirectory, options.configPath)
  const appCandidates = options.appCandidates ?? defaultWriteThatDownAppCandidates(homeDirectory)
  const environment = options.environment ?? process.env
  const maxTranscriptBytes = options.maxTranscriptBytes ?? WRITE_THAT_DOWN_TRANSCRIPT_MAX_BYTES

  async function isInstalled(): Promise<boolean> {
    if (platform !== 'darwin') {
      return false
    }
    for (const candidate of appCandidates) {
      const stats = await pathStats(fileSystem, candidate)
      const executable = await pathStats(
        fileSystem,
        join(candidate, 'Contents', 'MacOS', 'WriteThatDown')
      )
      if (stats?.isDirectory() && executable?.isFile()) {
        return true
      }
    }
    return false
  }

  async function listMeetings(
    harnessPolicy?: DrogonHarnessModelPolicy
  ): Promise<WriteThatDownMeetingsSnapshot> {
    const [installed, configuration] = await Promise.all([
      isInstalled(),
      readWriteThatDownConfiguration(fileSystem, homeDirectory, configPath, environment)
    ])
    const transcriptRoot = options.transcriptRoot?.() ?? configuration.outputDir
    const transcriptRootState = await inspectReadableDirectory(fileSystem, transcriptRoot)
    const [model, transcripts] = await Promise.all([
      inspectWriteThatDownModel(fileSystem, configuration, homeDirectory),
      transcriptRootState === 'readable'
        ? discoverWriteThatDownTranscripts(fileSystem, transcriptRoot, maxTranscriptBytes)
        : Promise.resolve([])
    ])
    const policy = asHarnessPolicy(harnessPolicy)
    return {
      availability: buildWriteThatDownAvailability({
        platform,
        installed,
        configuration,
        configPath,
        transcriptRoot,
        transcriptRootState
      }),
      model,
      meetings: transcripts.map((transcript) => buildDrogonMeetingWorkspace(transcript, policy))
    }
  }

  async function mountMeetingWorkspace(
    meetingId: string,
    harnessPolicy?: DrogonHarnessModelPolicy
  ) {
    if (!options.store) {
      return null
    }
    const policy = asHarnessPolicy(harnessPolicy)
    const snapshot = await listMeetings(policy)
    return mountWriteThatDownMeetingWorkspace({
      store: options.store,
      snapshot,
      meetingId,
      harnessPolicy: policy
    })
  }

  return { listMeetings, mountMeetingWorkspace }
}

const HarnessPolicySchema = z
  .object({
    agent: z
      .string()
      .refine((value): value is TuiAgent => isTuiAgent(value))
      .nullable(),
    model: z.string().max(512).nullable(),
    agentArgs: z.string().max(32_768).nullable(),
    source: z.enum(['drogon-settings', 'drogon-default', 'blank'])
  })
  .strict()

const ListArgsSchema = z
  .object({ harnessPolicy: HarnessPolicySchema.optional() })
  .strict()
  .optional()
const MountArgsSchema = z
  .object({
    meetingId: z.string().min(1).max(16_384),
    harnessPolicy: HarnessPolicySchema.optional()
  })
  .strict()

function assertTrustedMeetingSender(event: IpcMainInvokeEvent): void {
  if (!isTrustedUIRenderer(event.sender)) {
    throw new Error('Unauthorized Meetings IPC sender')
  }
}

export function registerWriteThatDownBridgeHandlers(
  mainWindow: BrowserWindow,
  store: MeetingWorkspaceStore
): void {
  const rootConfigPath = () => join(app.getPath('userData'), 'drogon-meetings.json')
  const bridge = createWriteThatDownBridge({
    store,
    transcriptRoot: () => readMeetingTranscriptRoot(rootConfigPath())
  })
  ipcMain.removeHandler('meetings:list')
  ipcMain.removeHandler('meetings:mount')
  ipcMain.removeHandler('meetings:select-root')
  ipcMain.handle('meetings:select-root', async (event, rawArgs: unknown) => {
    assertTrustedMeetingSender(event)
    const args = ListArgsSchema.parse(rawArgs ?? {})
    const selected = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose transcript folder',
      buttonLabel: 'Use folder',
      properties: ['openDirectory']
    })
    if (selected.canceled || !selected.filePaths[0]) {
      return null
    }
    saveMeetingTranscriptRoot(rootConfigPath(), selected.filePaths[0])
    return bridge.listMeetings(args?.harnessPolicy)
  })
  ipcMain.handle('meetings:list', (event, rawArgs: unknown) => {
    assertTrustedMeetingSender(event)
    const args = ListArgsSchema.parse(rawArgs ?? {})
    return bridge.listMeetings(args?.harnessPolicy)
  })
  ipcMain.handle('meetings:mount', async (event, rawArgs: unknown) => {
    assertTrustedMeetingSender(event)
    const args = MountArgsSchema.parse(rawArgs)
    const workspace = await bridge.mountMeetingWorkspace(args.meetingId, args.harnessPolicy)
    if (workspace) {
      notifyReposChanged(mainWindow)
    }
    return workspace
  })
}
