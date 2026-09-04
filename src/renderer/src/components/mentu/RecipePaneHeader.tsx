import { AlertCircle, Network } from 'lucide-react'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import type { RecipePaneController } from './use-recipe-pane-controller'

function runtimeStatusLabel(kind: RecipePaneController['runtimeMessageKind']): string {
  if (kind === 'invalid') {
    return 'Recipe source invalid:'
  }
  if (kind === 'conflict') {
    return 'Recipe changed on disk:'
  }
  return 'Mentu Recipes unavailable:'
}

export function RecipePaneHeader({
  controller
}: {
  controller: RecipePaneController
}): React.JSX.Element {
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-card px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Network className="size-4 text-muted-foreground" aria-hidden />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-medium">Mentu Recipe</h1>
            <p className="truncate text-xs text-muted-foreground">
              Workspace source: .mentu/recipes
            </p>
          </div>
        </div>
        <div className="ml-auto flex min-w-[220px] items-center gap-2">
          <Label htmlFor="recipe-selector" className="sr-only">
            Recipe
          </Label>
          <Select
            value={controller.selectedPath ?? undefined}
            onValueChange={controller.setSelectedPath}
            disabled={controller.loading || controller.busy || controller.validEntries.length === 0}
          >
            <SelectTrigger id="recipe-selector" size="sm" className="min-w-0 flex-1">
              <SelectValue
                placeholder={controller.loading ? 'Discovering recipes…' : 'Select a recipe'}
              />
            </SelectTrigger>
            <SelectContent>
              {controller.validEntries.map((entry) => (
                <SelectItem key={entry.path} value={entry.path}>
                  {entry.name ?? entry.path}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {controller.runtimeMessage ? (
        <div
          className="flex shrink-0 items-start gap-2 border-b border-border bg-card px-4 py-3 text-xs text-muted-foreground"
          role={controller.runtimeMessageKind === 'invalid' ? 'alert' : 'status'}
          data-testid="recipe-runtime-status"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium text-foreground">
              {runtimeStatusLabel(controller.runtimeMessageKind)}
            </span>{' '}
            {controller.runtimeMessage}
          </span>
        </div>
      ) : null}
    </>
  )
}
