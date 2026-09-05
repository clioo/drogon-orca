import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { getAgentLabel } from '@/lib/agent-catalog'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { drogonBotDisplayName } from '../../../../shared/drogon-bot-characters'
import { applyBotCharacterPreset, type BotForm } from './bots-page-model'
import { BotCharacterPicker } from './BotCharacterPicker'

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
  const name = drogonBotDisplayName(form.displayName, form.preset)
  return (
    <form
      aria-label="Create a Bot"
      className="mx-auto w-full max-w-xl space-y-5"
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy && name && harnesses.length) {
          onSubmit()
        }
      }}
    >
      <div>
        <h2 className="text-base font-semibold">Create a Bot</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose a character and give it a purpose.
        </p>
      </div>
      <fieldset disabled={busy} className="space-y-5">
        <BotCharacterPicker
          value={form.preset}
          onChange={(preset) => onChange(applyBotCharacterPreset(form, preset))}
        />
        <label className="block space-y-1.5 text-xs font-medium">
          Name <span className="font-normal text-muted-foreground">(optional)</span>
          <Input
            aria-label="Name (optional)"
            value={form.displayName}
            maxLength={160}
            onChange={(event) => onChange({ displayName: event.target.value })}
            placeholder={drogonBotDisplayName('', form.preset)}
          />
        </label>
        <label className="block space-y-1.5 text-xs font-medium">
          Purpose
          <Textarea
            value={form.instructions}
            rows={3}
            onChange={(event) => onChange({ instructions: event.target.value })}
            placeholder="What should this Bot help you with?"
          />
        </label>
        <details className="group border-t border-border pt-3">
          <summary className="cursor-pointer rounded-sm text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring">
            Advanced · {getAgentLabel(form.harness)}
          </summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs font-medium">
              Agent
              <select
                aria-label="Agent"
                value={form.harness}
                disabled={!harnesses.length}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                onChange={(event) =>
                  onChange({ harness: event.target.value as TuiAgent, model: '' })
                }
              >
                {harnesses.length ? (
                  harnesses.map((harness) => (
                    <option key={harness} value={harness}>
                      {getAgentLabel(harness)}
                    </option>
                  ))
                ) : (
                  <option value={form.harness}>No agent detected</option>
                )}
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              Model
              <Input
                aria-label="Model"
                value={form.model}
                disabled={form.harness !== 'pi'}
                onChange={(event) => onChange({ model: event.target.value })}
                placeholder={form.harness === 'pi' ? 'provider/model-id' : 'Agent default'}
              />
              {form.harness === 'pi' ? (
                <span className="block font-normal text-muted-foreground">
                  Use an exact Pi provider/model ID. Blank uses Pi settings.
                </span>
              ) : null}
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              Handle
              <Input
                value={form.handle}
                onChange={(event) => onChange({ handle: event.target.value })}
                placeholder="Optional"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              Title
              <Input
                value={form.title}
                onChange={(event) => onChange({ title: event.target.value })}
                placeholder="Optional"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium sm:col-span-2">
              Memories
              <Textarea
                value={form.memories}
                onChange={(event) => onChange({ memories: event.target.value })}
                placeholder="One fact per line"
              />
            </label>
          </div>
        </details>
      </fieldset>
      {!harnesses.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          Install or refresh a supported agent before creating a Bot.
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !name || !harnesses.includes(form.harness)}>
          {busy ? 'Creating…' : 'Create Bot'}
        </Button>
      </div>
    </form>
  )
}
