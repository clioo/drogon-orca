import { useState } from 'react'
import { Check, Play, RefreshCw, RotateCcw, Stethoscope, X } from 'lucide-react'
import type {
  MentuCommandResult,
  MentuRecipeCatalog,
  MentuRecipeDocument,
  MentuRunEvidence,
  MentuRunReadResult,
  MentuWorkspaceTarget
} from '../../../../shared/mentu-recipe-contract'
import type {
  MentuSessionExecutionIntent,
  MentuSessionReview
} from '../../../../shared/mentu-session-approval'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getMentuApi, isRunEvidence } from './recipe-pane-runtime'
import { recipeReferenceForCatalogEntry, type RecipeGraphNode } from './recipe-graph'

function checkLabel(status: string): string {
  return status.replaceAll('_', ' ')
}

function sameReview(
  review: MentuSessionReview | null,
  intent: MentuSessionExecutionIntent,
  stepLabel?: string
): boolean {
  return Boolean(review && review.scope.intent === intent && review.scope.stepLabel === stepLabel)
}

function ReviewScope({ review }: { review: MentuSessionReview }): React.JSX.Element {
  const errors = review.scope.findings.filter((finding) => finding.severity === 'error')
  const findingKeys = new Map<string, number>()
  return (
    <div
      className="@container/mentu-review min-w-0 space-y-3 rounded-lg border border-border bg-card p-3 [overflow-wrap:anywhere]"
      data-testid="mentu-review"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">Review before execution</p>
        <Badge variant={errors.length > 0 ? 'destructive' : 'secondary'}>
          {errors.length > 0 ? 'Blocked' : 'Ready'}
        </Badge>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-2 text-xs @md/mentu-review:grid-cols-2 [&>p]:min-w-0">
        <p>
          <span className="text-muted-foreground">Recipe:</span> {review.scope.recipe.name}
        </p>
        <p>
          <span className="text-muted-foreground">Intent:</span> {review.scope.intent}
        </p>
        <p>
          <span className="text-muted-foreground">Plan:</span> {review.scope.planDigest}
        </p>
        <p>
          <span className="text-muted-foreground">Inputs:</span> {review.scope.recipe.inputs.length}{' '}
          frozen snapshots
        </p>
        <p>
          <span className="text-muted-foreground">Runner:</span>{' '}
          {review.scope.runner.version ?? review.scope.runner.revision}
        </p>
        <p>
          <span className="text-muted-foreground">Owner:</span> {review.scope.owner.transport} ·{' '}
          {review.scope.owner.workspaceKind}
        </p>
      </div>
      <div className="space-y-1 text-xs">
        <p className="font-medium">Effective harness routing</p>
        {review.scope.effectiveSteps.map((step) => (
          <p key={step.label} className="text-muted-foreground">
            {step.label}: {step.backend} · {step.model ?? 'model unavailable'}
            {step.provider ? ` · provider ${step.provider}` : ''}
          </p>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-[10px]">
        {(['check', 'doctor', 'plan'] as const).map((name) => (
          <Badge key={name} variant="outline">
            {name}: {checkLabel(review.scope.checks[name].status)}
          </Badge>
        ))}
      </div>
      {review.scope.substitutions.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Substitutions: {review.scope.substitutions.map((item) => item.key).join(', ')} (values
          hidden)
        </p>
      ) : null}
      {review.scope.findings.length > 0 ? (
        <div className="space-y-1 text-xs" role="alert">
          {review.scope.findings.map((finding) => {
            const baseKey = `${finding.severity}:${finding.code}:${finding.location ?? ''}:${finding.message}`
            const occurrence = findingKeys.get(baseKey) ?? 0
            findingKeys.set(baseKey, occurrence + 1)
            return (
              <p
                key={`${baseKey}:${occurrence}`}
                className={
                  finding.severity === 'error' ? 'text-destructive' : 'text-muted-foreground'
                }
              >
                {finding.severity}: {finding.message}
              </p>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export function RunControls({
  document,
  target,
  catalog,
  runtimeAvailable,
  dependencyGraphValid,
  operationRunning,
  evidence,
  selectedNode,
  hasDraft,
  admission,
  onResult,
  onEvidence,
  onOperationChange,
  onRuntimeUnavailable,
  onReview,
  onExecute,
  onCancel,
  onClearReview
}: {
  document: MentuRecipeDocument
  target: MentuWorkspaceTarget
  catalog: MentuRecipeCatalog
  runtimeAvailable: boolean
  dependencyGraphValid: boolean
  operationRunning: boolean
  evidence: MentuRunEvidence | null
  selectedNode: RecipeGraphNode | null
  hasDraft: boolean
  admission: {
    review: MentuSessionReview | null
    operation: MentuSessionExecutionIntent | null
    approvalId?: string
  }
  onResult: (result: MentuCommandResult) => void
  onEvidence: (next: MentuRunEvidence) => void
  onOperationChange: (running: boolean) => void
  onRuntimeUnavailable: (message: string) => void
  onReview: (intent: MentuSessionExecutionIntent, stepLabel?: string) => Promise<unknown>
  onExecute: (intent: MentuSessionExecutionIntent, stepLabel?: string) => Promise<void>
  onCancel: () => Promise<void>
  onClearReview: () => void
}): React.JSX.Element {
  const [diagnosticOperation, setDiagnosticOperation] = useState<string | null>(null)
  const recipe = recipeReferenceForCatalogEntry(catalog.root, document.path)
  const runId = evidence?.run.value.run_id
  const runDiagnostic = async (name: 'check' | 'doctor' | 'read-run') => {
    const api = getMentuApi()
    if (!api) {
      onRuntimeUnavailable('Mentu Recipes is not available in this Orca runtime.')
      return
    }
    if ((name === 'check' || name === 'doctor') && !recipe) {
      onRuntimeUnavailable('The selected recipe is outside the workspace recipe root.')
      return
    }
    if (name === 'read-run' && !runId) {
      return
    }
    setDiagnosticOperation(name)
    onOperationChange(true)
    try {
      let result: MentuCommandResult | MentuRunReadResult
      if (name === 'check') {
        result = await api.check({ workspace: target, recipe: recipe! })
      } else if (name === 'doctor') {
        result = await api.doctor({ workspace: target, recipe: recipe!, strict: true })
      } else {
        result = await api.readRun({ workspace: target, runId: runId! })
      }
      if (isRunEvidence(result)) {
        onEvidence(result)
      } else if ('operation' in result) {
        onResult(result)
        if (result.run) {
          onEvidence(result.run)
        }
        if (result.status === 'unavailable') {
          onRuntimeUnavailable(
            result.stderr || 'Mentu Recipes is unavailable on the execution host.'
          )
        }
      } else if (result.status === 'unavailable' || result.status === 'invalid') {
        onRuntimeUnavailable(result.message)
      }
    } catch (error) {
      onRuntimeUnavailable(error instanceof Error ? error.message : String(error))
    } finally {
      setDiagnosticOperation(null)
      onOperationChange(false)
    }
  }
  const disabled =
    !runtimeAvailable || !dependencyGraphValid || operationRunning || diagnosticOperation !== null
  const review = admission.review
  const retryLabel = selectedNode?.kind === 'step' ? selectedNode.label : undefined
  const executeButton = (
    intent: MentuSessionExecutionIntent,
    label: string,
    icon: React.ReactNode,
    stepLabel?: string
  ) => {
    const reviewed = sameReview(review, intent, stepLabel)
    const blocked =
      reviewed && review!.scope.findings.some((finding) => finding.severity === 'error')
    return (
      <Button
        key={intent}
        size="sm"
        variant={reviewed ? 'secondary' : 'default'}
        disabled={disabled || hasDraft || blocked}
        onClick={() => void (reviewed ? onExecute(intent, stepLabel) : onReview(intent, stepLabel))}
      >
        {icon} {reviewed ? `Approve & ${label.toLowerCase()}` : `Review ${label}`}
      </Button>
    )
  }
  return (
    <div className="space-y-3">
      {review ? <ReviewScope review={review} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => void runDiagnostic('check')}
        >
          <Check /> Check
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => void runDiagnostic('doctor')}
        >
          <Stethoscope /> Doctor
        </Button>
        {executeButton('run', 'Run', <Play />)}
        {runId ? executeButton('resume', 'Resume', <RotateCcw />) : null}
        {runId && retryLabel
          ? executeButton('retry-step', 'Retry step', <RefreshCw />, retryLabel)
          : null}
        {runId ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => void runDiagnostic('read-run')}
          >
            Refresh evidence
          </Button>
        ) : null}
        {operationRunning && admission.approvalId ? (
          <Button size="sm" variant="outline" onClick={() => void onCancel()}>
            <X /> Cancel
          </Button>
        ) : null}
        {review ? (
          <Button size="sm" variant="ghost" disabled={operationRunning} onClick={onClearReview}>
            Dismiss review
          </Button>
        ) : null}
        {diagnosticOperation ? (
          <span className="text-xs text-muted-foreground">{diagnosticOperation}…</span>
        ) : null}
      </div>
      {hasDraft ? (
        <p className="text-xs text-muted-foreground">
          Save or discard the source draft before execution.
        </p>
      ) : null}
      {!dependencyGraphValid ? (
        <p className="text-xs text-muted-foreground">
          Run blocked until dependency cycles and references are resolved.
        </p>
      ) : null}
      {!runtimeAvailable ? (
        <p className="text-xs text-muted-foreground">
          Mentu is unavailable on this execution host.
        </p>
      ) : null}
    </div>
  )
}
