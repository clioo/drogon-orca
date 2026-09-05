import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { ResponsibilityForm } from "./bots-page-model"
export { BotFormCard } from "./BotCreationForm"

export function ResponsibilityFormCard({
  form,
  busy,
  onChange,
  onCancel,
  onSubmit
}: {
  form: ResponsibilityForm
  busy: boolean
  onChange: (updates: Partial<ResponsibilityForm>) => void
  onCancel: () => void
  onSubmit: () => void
}): React.JSX.Element {
  return (
    <Card className="mt-4">
      <CardHeader className="border-b">
        <CardTitle className="text-sm">Add responsibility</CardTitle>
        <CardDescription>
          Reactive work responds to an event. Scheduled work is persisted as a Drogon automation and
          uses the existing scheduler.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
        <label className="space-y-1.5 text-xs font-medium">
          Name
          <Input
            value={form.name}
            onChange={(event) => onChange({ name: event.target.value })}
            placeholder="Review incoming work"
          />
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Trigger type
          <select
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-normal text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            value={form.kind}
            onChange={(event) =>
              onChange({ kind: event.target.value as ResponsibilityForm['kind'] })
            }
          >
            <option value="reactive">Reactive</option>
            <option value="scheduled">Proactive schedule</option>
          </select>
        </label>
        <label className="space-y-1.5 text-xs font-medium sm:col-span-2">
          Instructions
          <Textarea
            value={form.instructions}
            onChange={(event) => onChange({ instructions: event.target.value })}
            placeholder="Describe the work to perform."
          />
        </label>
        {form.kind === 'reactive' ? (
          <label className="space-y-1.5 text-xs font-medium sm:col-span-2">
            Event key <span className="font-normal text-muted-foreground">(optional)</span>
            <Input
              value={form.event}
              onChange={(event) => onChange({ event: event.target.value })}
              placeholder="pull-request.opened"
            />
          </label>
        ) : (
          <>
            <label className="space-y-1.5 text-xs font-medium">
              Repository id
              <Input
                value={form.projectId}
                onChange={(event) => onChange({ projectId: event.target.value })}
                placeholder="repo-id"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              First run
              <Input
                type="datetime-local"
                value={form.dtstart}
                onChange={(event) => onChange({ dtstart: event.target.value })}
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium sm:col-span-2">
              RRULE
              <Input
                value={form.rrule}
                onChange={(event) => onChange({ rrule: event.target.value })}
                placeholder="FREQ=DAILY;BYHOUR=9;BYMINUTE=0"
              />
              <span className="block font-normal text-muted-foreground">
                The existing Drogon automation scheduler owns proactive execution.
              </span>
            </label>
          </>
        )}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            onClick={onSubmit}
            disabled={
              busy ||
              !form.name.trim() ||
              !form.instructions.trim() ||
              (form.kind === 'scheduled' && (!form.projectId.trim() || !form.rrule.trim()))
            }
          >
            {busy ? 'Saving…' : 'Save responsibility'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
