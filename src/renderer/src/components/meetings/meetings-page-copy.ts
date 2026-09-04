import { getAgentLabel } from '@/lib/agent-catalog'
import type {
  DrogonHarnessModelPolicy,
  DrogonMeetingWorkspace,
  WriteThatDownMeetingsSnapshot
} from '../../../../shared/drogon-meeting-contract'

export const WRITE_THAT_DOWN_SETUP_URL = 'https://github.com/clioo/write-that-down-patrick'

export function meetingStatusLabel(status: DrogonMeetingWorkspace['status']): string {
  return status === 'recording' ? 'Recording' : status === 'failed' ? 'Failed' : 'Saved'
}

export function meetingStatusVariant(
  status: DrogonMeetingWorkspace['status']
): 'default' | 'secondary' | 'destructive' {
  return status === 'recording' ? 'default' : status === 'failed' ? 'destructive' : 'secondary'
}

export function meetingHarnessLabel(policy: DrogonHarnessModelPolicy): string {
  if (!policy.agent) {
    return 'No harness selected'
  }
  const agent = getAgentLabel(policy.agent)
  return policy.model ? `${agent} · ${policy.model}` : agent
}

export function meetingsAvailabilityCopy(snapshot: WriteThatDownMeetingsSnapshot): {
  title: string
  description: string
} {
  const { availability } = snapshot
  if (availability.reason === 'unsupported-platform') {
    return {
      title: 'Write That Down capture is macOS-only',
      description:
        'Drogon can browse compatible transcript folders on this host, but recording stays unavailable outside macOS.'
    }
  }
  if (availability.reason === 'not-installed') {
    return {
      title: 'Write That Down is not installed',
      description:
        'Install the companion on this Mac to capture meetings. Drogon can still list compatible transcripts without taking ownership of them.'
    }
  }
  if (availability.reason === 'invalid-configuration') {
    return {
      title: 'Write That Down configuration needs attention',
      description:
        'The companion configuration could not be read safely. Existing transcript files remain untouched.'
    }
  }
  if (availability.reason === 'transcript-root-unavailable') {
    return {
      title: 'Transcript folder is unavailable',
      description:
        'Drogon checks the configured Write That Down root without creating it or claiming unrelated files.'
    }
  }
  if (availability.reason === 'transcript-root-unreadable') {
    return {
      title: 'Transcript folder cannot be read',
      description:
        'The configured folder exists, but this Drogon process does not currently have permission to inspect it.'
    }
  }
  if (availability.reason === 'capture-adapter-not-connected') {
    return {
      title: 'Transcript browsing is enabled; live capture is disabled',
      description:
        'Live capture events are not connected yet. Drogon will not start recording or download a speech model from this page.'
    }
  }
  return {
    title: 'Meetings are unavailable',
    description: 'This client cannot reach the local Write That Down bridge.'
  }
}

export function meetingsModelNotice(snapshot: WriteThatDownMeetingsSnapshot): string | null {
  if (snapshot.model.state !== 'unavailable') {
    return null
  }
  return 'The configured speech model is not ready. Transcript browsing remains available; open Write That Down to manage its model.'
}
