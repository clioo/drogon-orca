import { RecipePaneContent } from './RecipePaneContent'
import { RecipePaneHeader } from './RecipePaneHeader'
import { useRecipePaneController } from './use-recipe-pane-controller'

export default function RecipePane({ worktreeId }: { worktreeId: string }): React.JSX.Element {
  const controller = useRecipePaneController(worktreeId)
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-background" data-testid="recipe-pane">
      <RecipePaneHeader controller={controller} />
      <RecipePaneContent controller={controller} />
    </div>
  )
}
