import { useState } from 'react'
import { Check, Play, RefreshCw, RotateCcw, Stethoscope } from 'lucide-react'
import type {
  MentuCommandResult,
  MentuRecipeCatalog,
  MentuRecipeDocument,
  MentuRunEvidence,
  MentuRunReadResult,
  MentuWorkspaceTarget
} from '../../../../shared/mentu-recipe-contract'
import { Button } from '@/components/ui/button'
import { getMentuApi, isRunEvidence } from './recipe-pane-runtime'
import { recipeReferenceForCatalogEntry, type RecipeGraphNode } from './recipe-graph'

export function RunControls({
  document,
  target,
  catalog,
  runtimeAvailable,
  dependencyGraphValid,
  executionAdmitted,
  operationRunning,
  evidence,
  selectedNode,
  onResult,
  onEvidence,
  onOperationChange,
  onRuntimeUnavailable
}: {
  document: MentuRecipeDocument
  target: MentuWorkspaceTarget
  catalog: MentuRecipeCatalog
  runtimeAvailable: boolean
  dependencyGraphValid: boolean
  executionAdmitted: boolean
  operationRunning: boolean
  evidence: MentuRunEvidence | null
  selectedNode: RecipeGraphNode | null
  onResult: (result: MentuCommandResult) => void
  onEvidence: (next: MentuRunEvidence) => void
  onOperationChange: (running: boolean) => void
  onRuntimeUnavailable: (message: string) => void
}): React.JSX.Element {
  const [operation, setOperation] = useState<string | null>(null)
  const recipe = recipeReferenceForCatalogEntry(catalog.root, document.path)
  const runId = evidence?.run.value.run_id
  const run = async (name: 'check' | 'doctor' | 'run' | 'resume' | 'retry-step' | 'read-run') => {
    const api = getMentuApi()
    if (!api) {
      onRuntimeUnavailable('Mentu Recipes is not available in this Orca runtime.')
      return
    }
    if ((name === 'check' || name === 'doctor' || name === 'run') && !recipe) {
      onRuntimeUnavailable('The selected recipe is outside the workspace recipe root.')
      return
    }
    if ((name === 'resume' || name === 'retry-step' || name === 'read-run') && !runId) {
      return
    }
    if (!executionAdmitted && (name === 'run' || name === 'resume' || name === 'retry-step')) {
      onRuntimeUnavailable(
        'Execution approval is unavailable until the backend admission contract is connected.'
      )
      return
    }
    setOperation(name)
    onOperationChange(true)
    try {
      let result: MentuCommandResult | MentuRunReadResult
      if (name === 'check') {
        result = await api.check({ workspace: target, recipe: recipe! })
      } else if (name === 'doctor') {
        result = await api.doctor({ workspace: target, recipe: recipe!, strict: true })
      } else if (name === 'run') {
        result = await api.run({ workspace: target, recipe: recipe! })
      } else if (name === 'resume') {
        result = await api.resume({ workspace: target, runId: runId! })
      } else if (name === 'retry-step') {
        if (!selectedNode || selectedNode.kind !== 'step') {
          return
        }
        result = await api.retryStep({
          workspace: target,
          runId: runId!,
          stepLabel: selectedNode.label
        })
      } else {
        result = await api.readRun({ workspace: target, runId: runId! })
      }
      if (isRunEvidence(result)) {
        onEvidence(result)
      } else if ('operation' in result) {
        onResult(result)
        if (result.status === 'unavailable') {
          onRuntimeUnavailable(
            result.stderr || 'Mentu Recipes is unavailable on the execution host.'
          )
        }
        if (result.run) {
          onEvidence(result.run)
        }
      } else if (result.status === 'unavailable' || result.status === 'invalid') {
        onRuntimeUnavailable(result.message)
      }
    } catch (error) {
      onRuntimeUnavailable(error instanceof Error ? error.message : String(error))
    } finally {
      setOperation(null)
      onOperationChange(false)
    }
  }
  const disabled =
    !runtimeAvailable || !dependencyGraphValid || operationRunning || operation !== null
  const executionDisabled = disabled || !executionAdmitted
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" disabled={disabled} onClick={() => void run('check')}>
        <Check /> Check
      </Button>
      <Button size="sm" variant="outline" disabled={disabled} onClick={() => void run('doctor')}>
        <Stethoscope /> Doctor
      </Button>
      <Button size="sm" disabled={executionDisabled} onClick={() => void run('run')}>
        <Play /> Run
      </Button>
      {runId ? (
        <>
          <Button
            size="sm"
            variant="outline"
            disabled={executionDisabled}
            onClick={() => void run('resume')}
          >
            <RotateCcw /> Resume
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={executionDisabled || !selectedNode || selectedNode.kind !== 'step'}
            onClick={() => void run('retry-step')}
          >
            <RefreshCw /> Retry step
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => void run('read-run')}
          >
            Refresh evidence
          </Button>
        </>
      ) : null}
      {operation ? <span className="text-xs text-muted-foreground">{operation}…</span> : null}
      {!dependencyGraphValid ? (
        <span className="text-xs text-muted-foreground">
          Run blocked until dependency cycles and references are resolved.
        </span>
      ) : null}
      {!executionAdmitted ? (
        <span className="text-xs text-muted-foreground">
          Run, resume and retry stay disabled until an admitted backend supplies the approval
          contract.
        </span>
      ) : null}
    </div>
  )
}
