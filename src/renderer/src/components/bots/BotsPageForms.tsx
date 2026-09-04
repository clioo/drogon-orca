import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { getAgentLabel } from '@/lib/agent-catalog'
import type { TuiAgent } from '../../../../shared/tui-agent'
import {
  applyBotCharacterPreset,
  PRESETS,
  type BotForm,
  type ResponsibilityForm
} from './bots-page-model'
import { DrogonBotAvatar } from './DrogonBotAvatar'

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
          <div className="flex items-center gap-2">
            <select
              aria-label="Character preset"
              className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm font-normal text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              value={form.preset}
              onChange={(event) =>
                onChange(applyBotCharacterPreset(form, event.target.value as BotForm['preset']))
              }
            >
              {PRESETS.map((preset) => (
                <option key={preset.value} value={preset.value}>
                  {preset.label}
                </option>
              ))}
            </select>
            <DrogonBotAvatar
              preset={form.preset}
              alt="Selected character avatar"
              className="size-9"
            />
          </div>
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Default harness
          <select
            aria-label="Default harness"
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-normal text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            value={form.harness}
            onChange={(event) => onChange({ harness: event.target.value as TuiAgent })}
            disabled={!harnesses.length}
          >
            {harnesses.length ? (
              harnesses.map((harness) => (
                <option key={harness} value={harness}>
                  {getAgentLabel(harness)}
                </option>
              ))
            ) : (
              <option value={form.harness}>No supported harness detected</option>
            )}
          </select>
          <span className="block font-normal text-muted-foreground">
            {harnesses.length
              ? "Uses Drogon's detected harness launch contract."
              : 'Install or refresh a supported harness before creating a Bot.'}
          </span>
        </label>
        <label className="space-y-1.5 text-xs font-medium">
          Model
          <Input aria-label="Model" value="Harness default" disabled />
          <span className="block font-normal text-muted-foreground">
            Specific models appear only when the harness reports them deterministically.
          </span>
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
          <Button
            onClick={onSubmit}
            disabled={busy || !form.displayName.trim() || !harnesses.length}
          >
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
