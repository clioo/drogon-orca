import { ArrowLeft, Bot, CalendarDays } from 'lucide-react'
import { Button } from '../ui/button'
import { useAppStore } from '../../store'
import { translate } from '@/i18n/i18n'

export type DrogonProductSection = 'bots' | 'meetings'

const SECTION_CONTENT = {
  bots: {
    icon: Bot,
    title: 'Bots',
    description: 'Persistent bot identities and responsibilities.',
    emptyTitle: 'Bots are not configured yet',
    emptyDescription: 'The Bot recipe will add this surface when it is ready.'
  },
  meetings: {
    icon: CalendarDays,
    title: 'Meetings',
    description: 'Meeting folders, transcripts, and selected sessions.',
    emptyTitle: 'Meetings are not connected',
    emptyDescription: 'Connect the meeting companion to project transcript artifacts here.'
  }
} as const

export default function DrogonProductSectionPage({
  section
}: {
  section: DrogonProductSection
}): React.JSX.Element {
  const closePage = useAppStore((state) =>
    section === 'bots' ? state.closeBotsPage : state.closeMeetingsPage
  )
  const content = SECTION_CONTENT[section]
  const Icon = content.icon

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-5 py-3">
        <Button variant="outline" size="sm" onClick={closePage} className="shrink-0 gap-1.5">
          <ArrowLeft className="size-3.5" />
          {translate('auto.components.drogon.productSection.back', 'Back')}
        </Button>
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold text-foreground">
            {translate(`auto.components.drogon.productSection.${section}.title`, content.title)}
          </h1>
          <p className="truncate text-xs text-muted-foreground">
            {translate(
              `auto.components.drogon.productSection.${section}.description`,
              content.description
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center overflow-y-auto p-5 scrollbar-sleek">
        <div className="max-w-md space-y-2 text-center">
          <Icon className="mx-auto size-8 text-muted-foreground" aria-hidden />
          <h2 className="text-base font-semibold text-foreground">
            {translate(
              `auto.components.drogon.productSection.${section}.emptyTitle`,
              content.emptyTitle
            )}
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            {translate(
              `auto.components.drogon.productSection.${section}.emptyDescription`,
              content.emptyDescription
            )}
          </p>
        </div>
      </div>
    </div>
  )
}
