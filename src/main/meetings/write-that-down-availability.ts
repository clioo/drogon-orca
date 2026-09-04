import type { WriteThatDownAvailability } from '../../shared/drogon-meeting-contract'
import type { ParsedWriteThatDownConfiguration } from './write-that-down-configuration'
import type { ReadableDirectoryState } from './write-that-down-filesystem'

export function buildWriteThatDownAvailability(args: {
  platform: string
  installed: boolean
  configuration: ParsedWriteThatDownConfiguration
  configPath: string
  transcriptRoot: string
  transcriptRootState: ReadableDirectoryState
}): WriteThatDownAvailability {
  const installation =
    args.platform === 'darwin' ? (args.installed ? 'installed' : 'not-installed') : 'unsupported'
  const transcriptRootReadable = args.transcriptRootState === 'readable'
  let status: WriteThatDownAvailability['status'] = 'unavailable'
  let reason: WriteThatDownAvailability['reason']

  if (args.platform !== 'darwin') {
    reason = 'unsupported-platform'
  } else if (!args.installed) {
    reason = 'not-installed'
  } else if (args.configuration.invalid) {
    reason = 'invalid-configuration'
  } else if (args.transcriptRootState === 'missing') {
    reason = 'transcript-root-unavailable'
  } else if (args.transcriptRootState === 'unreadable') {
    reason = 'transcript-root-unreadable'
  } else {
    status = 'enabled'
    reason = 'capture-adapter-not-connected'
  }

  return {
    status,
    reason,
    platform: args.platform,
    installation,
    configuration: args.configuration.configuration,
    configured: args.configuration.configured,
    configPath: args.configPath,
    transcriptRoot: args.transcriptRoot,
    transcriptRootReadable,
    capture: args.platform === 'darwin' ? 'disabled' : 'unsupported',
    liveAdapter: 'not-connected'
  }
}
