import { FileText, MessageSquare } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { DrogonMeetingWorkspace } from '../../../../shared/drogon-meeting-contract'
import { meetingHarnessLabel, meetingStatusLabel, meetingStatusVariant } from './meetings-page-copy'

function transcriptExcerpt(preview: string): string {
  const transcript = preview.split(/^## Transcript\s*$/m)[1]?.trim() ?? preview.trim()
  return transcript || 'No transcript text was saved yet.'
}

export function MeetingTranscriptRow({
  meeting,
  question,
  busy,
  onOpen,
  onAsk
}: {
  meeting: DrogonMeetingWorkspace
  question: string
  busy: boolean
  onOpen: (meeting: DrogonMeetingWorkspace) => void
  onAsk: (meeting: DrogonMeetingWorkspace) => void
}): React.JSX.Element {
  const duration =
    meeting.transcript.durationMinutes === null
      ? 'In progress'
      : `${meeting.transcript.durationMinutes} min`
  return (
    <article className="px-4 py-4 sm:px-5" aria-busy={busy || undefined}>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium text-foreground">
            {meeting.transcript.title}
          </h3>
          <p className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>{meeting.transcript.dateFolder}</span>
            <span aria-hidden>·</span>
            <span>{duration}</span>
            <span aria-hidden>·</span>
            <span className="truncate">{meeting.transcript.fileName}</span>
          </p>
        </div>
        <Badge variant={meetingStatusVariant(meeting.status)}>
          {meetingStatusLabel(meeting.status)}
        </Badge>
      </div>
      <p className="mt-3 line-clamp-2 whitespace-pre-wrap text-sm leading-5 text-muted-foreground">
        {transcriptExcerpt(meeting.transcript.preview)}
      </p>
      {meeting.status === 'failed' ? (
        <p className="mt-2 text-xs text-destructive">
          This transcript could not be validated safely
          {meeting.transcript.failureReason ? ` (${meeting.transcript.failureReason}).` : '.'}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => onOpen(meeting)} disabled={busy}>
          <FileText className="size-3.5" />
          Open transcript
        </Button>
        <Button
          size="sm"
          onClick={() => onAsk(meeting)}
          disabled={
            busy || !question.trim() || !meeting.harnessPolicy.agent || meeting.status === 'failed'
          }
        >
          <MessageSquare className="size-3.5" />
          Ask Drogon
        </Button>
        <span className="text-xs text-muted-foreground">
          Q&amp;A uses {meetingHarnessLabel(meeting.harnessPolicy)}
        </span>
      </div>
    </article>
  )
}
