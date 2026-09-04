import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '@/store'
import {
  selectDrogonHarnessModelPolicy,
  type DrogonHarnessModelPolicy,
  type DrogonMeetingWorkspace,
  type WriteThatDownMeetingsSnapshot
} from '../../../../shared/drogon-meeting-contract'
import {
  askAboutMeetingThroughDrogon,
  loadMeetingsSnapshot,
  mountMeetingThroughDrogon,
  unavailableMeetingsSnapshot
} from './meetings-page-runtime'

export type MeetingsPageProps = {
  loadSnapshot?: (policy: DrogonHarnessModelPolicy) => Promise<WriteThatDownMeetingsSnapshot>
  mountMeeting?: (args: {
    meetingId: string
    harnessPolicy: DrogonHarnessModelPolicy
  }) => Promise<DrogonMeetingWorkspace | null>
  onOpenMeeting?: (meeting: DrogonMeetingWorkspace) => Promise<void> | void
  onAskAboutMeeting?: (args: {
    meeting: DrogonMeetingWorkspace
    question: string
  }) => Promise<void> | void
}

export function useMeetingsPageController({
  loadSnapshot: loadSnapshotOverride,
  mountMeeting: mountMeetingOverride,
  onOpenMeeting,
  onAskAboutMeeting
}: MeetingsPageProps) {
  const settings = useAppStore((state) => state.settings)
  const detectedTuiAgents = useAppStore((state) => state.detectedAgentIds)
  const disabledTuiAgents = useAppStore((state) => state.settings?.disabledTuiAgents)
  const policy = useMemo(
    () =>
      selectDrogonHarnessModelPolicy({
        defaultTuiAgent: settings?.defaultTuiAgent,
        agentDefaultArgs: settings?.agentDefaultArgs,
        detectedTuiAgents,
        disabledTuiAgents
      }),
    [detectedTuiAgents, disabledTuiAgents, settings?.agentDefaultArgs, settings?.defaultTuiAgent]
  )
  const [snapshot, setSnapshot] = useState<WriteThatDownMeetingsSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyMeetingId, setBusyMeetingId] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  const [error, setError] = useState<string | null>(null)
  const loadGeneration = useRef(0)

  const load = useCallback(async (): Promise<void> => {
    const generation = ++loadGeneration.current
    setLoading(true)
    setError(null)
    try {
      const nextSnapshot = await (loadSnapshotOverride ?? loadMeetingsSnapshot)(policy)
      if (generation === loadGeneration.current) {
        setSnapshot(nextSnapshot)
      }
    } catch (loadError) {
      if (generation === loadGeneration.current) {
        setSnapshot(unavailableMeetingsSnapshot())
        setError(loadError instanceof Error ? loadError.message : 'Could not read meeting state.')
      }
    } finally {
      if (generation === loadGeneration.current) {
        setLoading(false)
      }
    }
  }, [loadSnapshotOverride, policy])

  useEffect(() => {
    void load()
    return () => {
      loadGeneration.current += 1
    }
  }, [load])

  const openMeeting = useCallback(
    async (meeting: DrogonMeetingWorkspace): Promise<void> => {
      if (busyMeetingId) {
        return
      }
      setBusyMeetingId(meeting.id)
      setError(null)
      try {
        const mounted = await (
          mountMeetingOverride ?? ((args) => mountMeetingThroughDrogon(meeting, args.harnessPolicy))
        )({ meetingId: meeting.id, harnessPolicy: policy })
        if (!mounted) {
          throw new Error('The meeting folder could not be mounted.')
        }
        await onOpenMeeting?.(mounted)
      } catch (openError) {
        setError(openError instanceof Error ? openError.message : 'Could not open this meeting.')
      } finally {
        setBusyMeetingId(null)
      }
    },
    [busyMeetingId, mountMeetingOverride, onOpenMeeting, policy]
  )

  const askAboutMeeting = useCallback(
    async (meeting: DrogonMeetingWorkspace): Promise<void> => {
      const trimmedQuestion = question.trim()
      if (!trimmedQuestion || busyMeetingId) {
        return
      }
      setBusyMeetingId(meeting.id)
      setError(null)
      try {
        await (onAskAboutMeeting
          ? onAskAboutMeeting({ meeting, question: trimmedQuestion })
          : askAboutMeetingThroughDrogon({
              meeting,
              question: trimmedQuestion,
              harnessPolicy: policy
            }))
        setQuestion('')
      } catch (askError) {
        setError(askError instanceof Error ? askError.message : 'Could not ask about this meeting.')
      } finally {
        setBusyMeetingId(null)
      }
    },
    [busyMeetingId, onAskAboutMeeting, policy, question]
  )

  return {
    snapshot,
    loading,
    busyMeetingId,
    question,
    error,
    setQuestion,
    load,
    openMeeting,
    askAboutMeeting
  }
}
