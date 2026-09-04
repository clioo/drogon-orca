import { useCallback } from 'react'
import { Input } from '@/components/ui/input'
import { useAppStore } from '@/store'
import { MeetingTranscriptRow } from './MeetingTranscriptRow'
import { MeetingsNotices } from './MeetingsNotices'
import { MeetingsPageHeader } from './MeetingsPageHeader'
import { WRITE_THAT_DOWN_SETUP_URL } from './meetings-page-copy'
import { useMeetingsPageController, type MeetingsPageProps } from './use-meetings-page-controller'
import { useMeetingsPageEscape } from './use-meetings-page-escape'

function MeetingsLoadingState(): React.JSX.Element {
  return (
    <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
      {[0, 1, 2].map((index) => (
        <div key={index} className="space-y-3 px-5 py-4" aria-hidden>
          <div className="h-4 w-40 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          <div className="h-3 w-64 max-w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
          <div className="h-3 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
        </div>
      ))}
      <span className="sr-only" role="status">
        Loading meetings
      </span>
    </div>
  )
}

function MeetingsEmptyState(): React.JSX.Element {
  return (
    <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
      <p className="text-sm font-medium text-foreground">No transcript artifacts found</p>
      <p className="mx-auto mt-1 max-w-lg text-sm leading-6 text-muted-foreground">
        The default root is{' '}
        <code className="rounded bg-muted px-1 py-0.5 text-xs">~/Transcripts</code>. Files outside
        Write That Down&apos;s date-folder Markdown convention stay out of this list.
      </p>
    </div>
  )
}

export default function MeetingsPage(props: MeetingsPageProps = {}): React.JSX.Element {
  const closeMeetingsPage = useAppStore((state) => state.closeMeetingsPage)
  const controller = useMeetingsPageController(props)
  const meetingCount = controller.snapshot?.meetings.length ?? 0
  const openSetup = useCallback((): void => {
    void window.api.shell.openUrl(WRITE_THAT_DOWN_SETUP_URL)
  }, [])
  useMeetingsPageEscape(closeMeetingsPage)

  return (
    <main className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <MeetingsPageHeader
        count={meetingCount}
        loading={controller.loading}
        onClose={closeMeetingsPage}
        onRefresh={() => void controller.load()}
      />
      <div className="flex-1 overflow-y-auto scrollbar-sleek">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-5 sm:p-7">
          <div>
            <h2 className="text-base font-semibold">Meeting transcripts</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              Browse Write That Down&apos;s existing Markdown artifacts, open one as a read-only
              folder workspace, or ask through your current Drogon harness.
            </p>
          </div>

          <MeetingsNotices
            snapshot={controller.snapshot}
            error={controller.error}
            onOpenSetup={openSetup}
          />

          <section aria-labelledby="meeting-list-title" className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 id="meeting-list-title" className="text-sm font-semibold">
                  Meetings
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Ask uses the transcript you choose below.
                </p>
              </div>
              <div className="w-full max-w-md">
                <label
                  htmlFor="meeting-question"
                  className="mb-1.5 block text-xs font-medium text-foreground"
                >
                  Ask Drogon about a transcript
                </label>
                <Input
                  id="meeting-question"
                  value={controller.question}
                  maxLength={4000}
                  onChange={(event) => controller.setQuestion(event.target.value)}
                  placeholder="What decisions were made?"
                />
              </div>
            </div>

            {controller.loading ? (
              <MeetingsLoadingState />
            ) : controller.snapshot?.meetings.length ? (
              <div
                role="list"
                className="divide-y divide-border overflow-hidden rounded-lg border border-border"
              >
                {controller.snapshot.meetings.map((meeting) => (
                  <div role="listitem" key={meeting.id}>
                    <MeetingTranscriptRow
                      meeting={meeting}
                      question={controller.question}
                      busy={controller.busyMeetingId !== null}
                      onOpen={(entry) => void controller.openMeeting(entry)}
                      onAsk={(entry) => void controller.askAboutMeeting(entry)}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <MeetingsEmptyState />
            )}
          </section>
        </div>
      </div>
    </main>
  )
}
