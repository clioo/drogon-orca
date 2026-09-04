import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { WriteThatDownMeetingsSnapshot } from '../../../../shared/drogon-meeting-contract'
import { meetingsAvailabilityCopy, meetingsModelNotice } from './meetings-page-copy'

function Notice({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 px-4 py-3">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">{description}</p>
    </div>
  )
}

export function MeetingsNotices({
  snapshot,
  error,
  onOpenSetup
}: {
  snapshot: WriteThatDownMeetingsSnapshot | null
  error: string | null
  onOpenSetup: () => void
}): React.JSX.Element {
  const availability = snapshot ? meetingsAvailabilityCopy(snapshot) : null
  const modelNotice = snapshot ? meetingsModelNotice(snapshot) : null
  return (
    <div className="space-y-3">
      {availability ? (
        <div className="rounded-lg border border-border bg-muted/30 px-4 py-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-foreground">{availability.title}</p>
              <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">
                {availability.description}
              </p>
            </div>
            {snapshot?.availability.reason === 'not-installed' ? (
              <Button size="sm" variant="outline" onClick={onOpenSetup}>
                <ExternalLink className="size-3.5" />
                View setup
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {modelNotice ? <Notice title="Speech model unavailable" description={modelNotice} /> : null}
      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </div>
      ) : null}
    </div>
  )
}
