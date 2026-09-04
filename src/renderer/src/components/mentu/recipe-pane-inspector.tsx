import { useEffect, useMemo, useState } from 'react'
import { Save, ShieldCheck } from 'lucide-react'
import type {
  MentuAdapterCapability,
  MentuRecipeDefinition
} from '../../../../shared/mentu-recipe-contract'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { RecipeGraphNode } from './recipe-graph'
import {
  deterministicAdapterModels,
  draftForRecipeStep,
  type RecipeStepDraft
} from './recipe-pane-editor'

const INHERIT_VALUE = '__inherit__'

function ReadOnlyField({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input value={value} readOnly aria-label={label} className="h-8 text-xs" />
    </div>
  )
}

export function SelectedNodeInspector({
  node,
  recipe,
  adapters,
  disabled,
  saving,
  onSave
}: {
  node: RecipeGraphNode | null
  recipe: MentuRecipeDefinition
  adapters: MentuAdapterCapability[]
  disabled: boolean
  saving: boolean
  onSave: (draft: RecipeStepDraft) => Promise<void>
}): React.JSX.Element {
  const step = node?.step
  const [draft, setDraft] = useState<RecipeStepDraft>(() =>
    step
      ? draftForRecipeStep(step)
      : { backend: '', model: '', dependencies: '', timeout: '', retries: '' }
  )
  useEffect(() => {
    setDraft(
      step
        ? draftForRecipeStep(step)
        : { backend: '', model: '', dependencies: '', timeout: '', retries: '' }
    )
  }, [node?.id, step])

  const backendOptions = useMemo(() => {
    const available = adapters
      .filter((adapter) => adapter.available !== false)
      .map((adapter) => adapter.name)
    return [...new Set(step?.backend ? [step.backend, ...available] : available)]
  }, [adapters, step?.backend])
  const effectiveBackend = draft.backend || recipe.backend || ''
  const selectedAdapter = adapters.find((adapter) => adapter.name === effectiveBackend)
  const modelOptions = deterministicAdapterModels(selectedAdapter)
  const modelIsEditable = modelOptions.length > 0
  const verification = step?.verify
    ? [
        ...(step.verify.commands?.length ? [`commands: ${step.verify.commands.join(', ')}`] : []),
        ...(step.verify.grep_present?.length
          ? [`grep present: ${step.verify.grep_present.length}`]
          : []),
        ...(step.verify.grep_absent?.length
          ? [`grep absent: ${step.verify.grep_absent.length}`]
          : []),
        ...(step.verify.file_absent?.length
          ? [`file absent: ${step.verify.file_absent.length}`]
          : [])
      ].join(' · ') || 'Configured'
    : 'Not configured'

  return (
    <section
      className="flex min-h-0 flex-col gap-3 rounded-lg border border-border bg-card p-3"
      data-testid="recipe-node-inspector"
    >
      <div className="flex items-center gap-2">
        <ShieldCheck className="size-4 text-muted-foreground" />
        <div>
          <h2 className="text-sm font-medium">Selected node</h2>
          <p className="text-xs text-muted-foreground">
            Step edits are written back to the Mentu JSON.
          </p>
        </div>
      </div>
      {node && step ? (
        <ScrollArea className="min-h-0 flex-1 pr-2">
          <div className="space-y-3">
            <ReadOnlyField label="Node" value={`${node.label} (${node.kind})`} />
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Harness / backend</Label>
              <Select
                value={draft.backend || INHERIT_VALUE}
                onValueChange={(value) =>
                  setDraft((current) => ({
                    ...current,
                    backend: value === INHERIT_VALUE ? '' : value,
                    model: ''
                  }))
                }
                disabled={disabled || backendOptions.length === 0}
              >
                <SelectTrigger size="sm" aria-label="Harness / backend">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={INHERIT_VALUE}>
                    Inherit {recipe.backend ?? 'Mentu default'}
                  </SelectItem>
                  {backendOptions.map((backend) => (
                    <SelectItem key={backend} value={backend}>
                      {backend}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="recipe-step-model" className="text-xs text-muted-foreground">
                Model
              </Label>
              {modelIsEditable ? (
                <Select
                  value={draft.model || INHERIT_VALUE}
                  onValueChange={(value) =>
                    setDraft((current) => ({
                      ...current,
                      model: value === INHERIT_VALUE ? '' : value
                    }))
                  }
                  disabled={disabled}
                >
                  <SelectTrigger id="recipe-step-model" size="sm" aria-label="Model">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={INHERIT_VALUE}>
                      Inherit {recipe.model ?? 'harness default'}
                    </SelectItem>
                    {modelOptions.map((model) => (
                      <SelectItem key={model} value={model}>
                        {model}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <>
                  <Input
                    id="recipe-step-model"
                    value={step.model ?? recipe.model ?? 'Harness default'}
                    readOnly
                    className="h-8 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    This adapter does not publish a deterministic model catalog, so Drogon will not
                    guess.
                  </p>
                </>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="recipe-step-dependencies" className="text-xs text-muted-foreground">
                Depends on
              </Label>
              <Input
                id="recipe-step-dependencies"
                value={draft.dependencies}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, dependencies: event.target.value }))
                }
                placeholder="build, frontend"
                disabled={disabled}
                className="h-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="recipe-step-timeout" className="text-xs text-muted-foreground">
                  Timeout (seconds)
                </Label>
                <Input
                  id="recipe-step-timeout"
                  inputMode="numeric"
                  value={draft.timeout}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, timeout: event.target.value }))
                  }
                  disabled={disabled}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="recipe-step-retries" className="text-xs text-muted-foreground">
                  Retries
                </Label>
                <Input
                  id="recipe-step-retries"
                  inputMode="numeric"
                  value={draft.retries}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, retries: event.target.value }))
                  }
                  disabled={disabled}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <ReadOnlyField
              label="Completion"
              value={step.completion_keyword ?? 'Harness default'}
            />
            <ReadOnlyField label="Verification" value={verification} />
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Expected changes</Label>
              <Textarea
                value={step.expected_changes?.join('\n') ?? 'Not specified'}
                readOnly
                aria-label="Expected changes"
                className="min-h-16 resize-none text-xs"
              />
            </div>
            <Button
              size="sm"
              className="w-full"
              disabled={disabled || saving}
              onClick={() => void onSave(draft)}
            >
              <Save />
              {saving ? 'Saving…' : 'Save to Mentu JSON'}
            </Button>
          </div>
        </ScrollArea>
      ) : node ? (
        <p className="text-xs text-muted-foreground">
          Child recipes are inspected from their own source file. Select a step to edit runtime
          configuration.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Select a node to inspect its execution contract.
        </p>
      )}
    </section>
  )
}
