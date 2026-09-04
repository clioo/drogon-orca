import React from 'react'
import { LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'

export type DrogonQuickSessionProps = {
  disabled?: boolean
  creating?: boolean
  onCreate: () => void
}

export function DrogonQuickSession({
  disabled = false,
  creating = false,
  onCreate
}: DrogonQuickSessionProps): React.JSX.Element {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="text-xs text-muted-foreground"
      onClick={onCreate}
      disabled={disabled || creating}
      title={translate(
        'auto.components.newWorkspace.DrogonQuickSession.title',
        'Start the selected harness in an Orca-owned scratch folder'
      )}
      aria-label={translate(
        'auto.components.newWorkspace.DrogonQuickSession.ariaLabel',
        'Start Quick Session'
      )}
      data-secondary-action="quick-session"
    >
      {creating ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
      {translate('auto.components.newWorkspace.DrogonQuickSession.label', 'Quick Session')}
    </Button>
  )
}

export default DrogonQuickSession
