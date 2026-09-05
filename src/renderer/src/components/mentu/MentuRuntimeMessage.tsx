import type { MentuRuntimeMessageKind } from '../../../../shared/mentu-pane-types'
import { Button } from '@/components/ui/button'

const LABELS: Record<MentuRuntimeMessageKind, string> = {
  unavailable: 'Mentu Recipes unavailable:',
  invalid: 'Recipe source invalid:',
  conflict: 'Recipe changed on disk:',
  'execution-failed': 'Recipe execution failed:'
}

export function MentuRuntimeMessage({
  kind,
  message,
  onOpenEvidence
}: {
  kind: MentuRuntimeMessageKind
  message: string
  onOpenEvidence: () => void
}): React.JSX.Element {
  return (
    <div className="min-w-0 break-words">
      <span className="font-medium text-foreground">{LABELS[kind]}</span> {message}
      {kind === 'execution-failed' ? (
        <div className="mt-2">
          <Button size="xs" variant="outline" onClick={onOpenEvidence}>
            View evidence
          </Button>
        </div>
      ) : null}
    </div>
  )
}
