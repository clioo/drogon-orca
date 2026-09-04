import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { getAgentLabel } from '@/lib/agent-catalog'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { PRESETS, type BotForm, type ResponsibilityForm } from './bots-page-model'

export function BotFormCard({
  form,
  harnesses,
  busy,
  onChange,
  onCancel,
  onSubmit
}: {
  form: BotForm
  harnesses: readonly TuiAgent[]
  busy: boolean
  onChange: (updates: Partial<BotForm>) => void
  onCancel: () => void
  onSubmit: () => void
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle className="text-sm">Create a Bot</CardTitle>
        <CardDescription>
          The identity stays stable while its harness session can be replaced over time.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
        <label className="space-y-1.5 text-xs font-medium">
          Display name
          <Input
            value={form.displayName}
            onChange={(event) => onChange({ displayName: event.target.value })}
            placeholder="The Night Watch"
          />
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Handle <span className="font-normal text-muted-foreground">(optional)</span>
          <Input
            value={form.handle}
            onChange={(event) => onChange({ handle: event.target.value })}
            placeholder="night-watch"
          />
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Display title <span className="font-normal text-muted-foreground">(optional)</span>
          <Input
            value={form.title}
            onChange={(event) => onChange({ title: event.target.value })}
            placeholder="Keeper of context"
          />
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Character preset{' '}
          <span className="font-normal text-muted-foreground">(optional flavor)</span>
          <select
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-normal text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            value={form.preset}
            onChange={(event) => onChange({ preset: event.target.value as BotForm['preset'] })}
          >
            {PRESETS.map((preset) => (
              <option key={preset.value} value={preset.value}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Default harness
          <select
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-normal text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            value={form.harness}
            onChange={(event) => onChange({ harness: event.target.value as TuiAgent })}
          >
            {harnesses.map((harness) => (
              <option key={harness} value={harness}>
                {getAgentLabel(harness)}
              </option>
            ))}
          </select>
          <span className="block font-normal text-muted-foreground">
            Uses Orca&apos;s detected harness launch contract.
          </span>
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Explicit model <span className="font-normal text-muted-foreground">(optional)</span>
          <Input
            value={form.explicitModel}
            onChange={(event) => onChange({ explicitModel: event.target.value })}
            placeholder="gpt-5.5"
          />
        </label>
        <label className="space-y-1.5 text-xs font-medium sm:col-span-2">
          Instructions
          <Textarea
            value={form.instructions}
            onChange={(event) => onChange({ instructions: event.target.value })}
            placeholder="What should this Bot consistently do?"
          />
        </label>
        <label className="space-y-1.5 text-xs font-medium sm:col-span-2">
          Memories <span className="font-normal text-muted-foreground">(one per line)</span>
          <Textarea
            value={form.memories}
            onChange={(event) => onChange({ memories: event.target.value })}
            placeholder="The project prefers small, reviewable changes."
          />
        </label>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={onSubmit} disabled={busy || !form.displayName.trim()}>
            {busy ? 'Saving…' : 'Save Bot'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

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
          Reactive work responds to an event. Scheduled work is persisted as an Orca automation and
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
                The existing Orca automation scheduler owns proactive execution.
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
            disabled={busy || !form.name.trim() || !form.instructions.trim()}
          >
            {busy ? 'Saving…' : 'Save responsibility'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
