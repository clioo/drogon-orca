import type {
  DrogonHarnessModelPolicy,
  DrogonMeetingWorkspace,
  WriteThatDownMeetingsSnapshot
} from '../../shared/drogon-meeting-contract'

export type MeetingsApi = {
  selectRoot?: (args?: { harnessPolicy?: DrogonHarnessModelPolicy }) => Promise<WriteThatDownMeetingsSnapshot | null>
  list: (args?: {
    harnessPolicy?: DrogonHarnessModelPolicy
  }) => Promise<WriteThatDownMeetingsSnapshot>
  mount: (args: {
    meetingId: string
    harnessPolicy?: DrogonHarnessModelPolicy
  }) => Promise<DrogonMeetingWorkspace | null>
}
