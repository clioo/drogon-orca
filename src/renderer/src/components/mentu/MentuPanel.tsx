import { ExternalLink, FileJson, Network, Settings2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useAppStore } from '@/store'
import { EvidenceView, GraphView } from './recipe-pane-views'
import { RunControls } from './recipe-pane-run-controls'
import { openMentuNativeTab } from './mentu-session-navigation'
import { useRecipePaneController } from './use-recipe-pane-controller'
import { MentuRuntimeMessage } from './MentuRuntimeMessage'

function scopeLabel(controller: ReturnType<typeof useRecipePaneController>): string {
  if (!controller.scope) {
    return 'Unavailable'
  }
  return `${controller.scope.target.workspaceKind} · ${controller.scope.target.workspacePath} · session ${controller.scope.sessionId}`
}

export default function MentuPanel(): React.JSX.Element {
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  const controller = useRecipePaneController(activeWorktreeId ?? '')
  const showingEvidence = controller.mode === 'evidence'

  const openNativeTab = (): void => {
    if (!activeWorktreeId || !openMentuNativeTab(activeWorktreeId)) {
      controller.setRuntimeUnavailable(
        'Open a workspace session before opening the native Mentu tab.'
      )
    }
  }

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-3 py-3"
      data-testid="mentu-panel"
    >
      <div className="flex shrink-0 items-start gap-2">
        <Network className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0">
          <h1 className="truncate text-sm font-medium">Mentu</h1>
          <p className="text-xs text-muted-foreground">Session-native recipe inspector</p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto shrink-0"
          onClick={openNativeTab}
          disabled={!controller.sessionKey}
        >
          <ExternalLink />
          Open full tab
        </Button>
      </div>

      <div
        className="shrink-0 rounded-md border border-border bg-card px-3 py-2"
        data-testid="mentu-scope"
      >
        <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          Scope
        </p>
        <p className="mt-1 truncate text-xs" title={scopeLabel(controller)}>
          {scopeLabel(controller)}
        </p>
      </div>

      <Select
        value={controller.selectedPath ?? ''}
        onValueChange={controller.setSelectedPath}
        disabled={controller.loading || controller.busy || controller.validEntries.length === 0}
      >
        <SelectTrigger size="sm" className="shrink-0">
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

      <div
        className="grid shrink-0 grid-cols-2 gap-1 rounded-md border border-border bg-card p-1"
        role="tablist"
        aria-label="Mentu inspector view"
      >
        <Button
          size="sm"
          variant={showingEvidence ? 'ghost' : 'secondary'}
          role="tab"
          aria-selected={!showingEvidence}
          onClick={() => controller.setMode('graph')}
        >
          Plan
        </Button>
        <Button
          size="sm"
          variant={showingEvidence ? 'secondary' : 'ghost'}
          role="tab"
          aria-selected={showingEvidence}
          onClick={() => controller.setMode('evidence')}
        >
          Evidence
        </Button>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-3 pr-2">
          {controller.runtimeMessage ? (
            <div
              className="rounded-md border border-border bg-card p-3 text-xs text-muted-foreground"
              role={
                ['invalid', 'execution-failed'].includes(controller.runtimeMessageKind)
                  ? 'alert'
                  : 'status'
              }
              data-testid="mentu-panel-status"
            >
              <MentuRuntimeMessage
                kind={controller.runtimeMessageKind}
                message={controller.runtimeMessage}
                onOpenEvidence={() => controller.setMode('evidence')}
              />
            </div>
          ) : null}
          {controller.loading || controller.loadingRecipe ? (
            <div className="space-y-2" data-testid="mentu-panel-loading">
              <div className="h-16 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
              <div className="h-16 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
            </div>
          ) : showingEvidence ? (
            <EvidenceView evidence={controller.evidence} />
          ) : controller.graph?.valid ? (
            <div data-testid="mentu-panel-plan">
              <GraphView
                graph={controller.graph}
                evidence={controller.evidence}
                selectedNodeId={controller.selectedNodeId}
                onSelectNode={controller.setSelectedNodeId}
              />
              {controller.selectedNode ? (
                <div className="mt-3 rounded-md border border-border bg-card p-3 text-xs">
                  <p className="font-medium">{controller.selectedNode.label}</p>
                  <p className="mt-1 text-muted-foreground">
                    {controller.selectedNode.kind === 'step'
                      ? 'Step selected. Open the full tab for editing and validation.'
                      : 'Child recipe selected. Its source remains host-owned.'}
                  </p>
                </div>
              ) : null}
              {controller.document && controller.catalog ? (
                <div className="mt-3">
                  <RunControls
                    document={controller.document}
                    target={controller.target}
                    catalog={controller.catalog}
                    runtimeAvailable={controller.capability?.status === 'available'}
                    dependencyGraphValid={controller.graph.valid}
                    operationRunning={controller.operationRunning}
                    evidence={controller.evidence}
                    selectedNode={controller.selectedNode}
                    hasDraft={controller.hasDraft}
                    admission={controller.admission}
                    onResult={controller.setResult}
                    onEvidence={controller.setEvidence}
                    onOperationChange={controller.setOperationRunning}
                    onRuntimeUnavailable={controller.setRuntimeUnavailable}
                    onReview={controller.reviewExecution}
                    onExecute={controller.executeExecution}
                    onCancel={controller.cancelExecution}
                    onClearReview={controller.clearAdmission}
                  />
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Select a valid recipe to inspect its plan.
            </p>
          )}
        </div>
      </ScrollArea>

      <details
        className="shrink-0 rounded-md border border-border bg-card p-3"
        data-testid="mentu-advanced"
      >
        <summary className="flex cursor-pointer items-center gap-2 text-xs font-medium">
          <Settings2 className="size-3.5 text-muted-foreground" />
          Sources and settings
        </summary>
        <div className="mt-3 space-y-2">
          <p className="text-[11px] text-muted-foreground">
            Source JSON is client-local until you explicitly apply and save it. Unknown fields are
            retained by the Mentu source contract.
          </p>
          <Textarea
            value={controller.draftSource}
            onChange={(event) => controller.setDraftSource(event.target.value)}
            aria-label="Mentu source JSON"
            className="min-h-32 resize-y font-mono text-[11px]"
            disabled={!controller.document || controller.busy}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => controller.applyDraft()}
            disabled={!controller.document || !controller.hasDraft || controller.busy}
          >
            <FileJson />
            Apply draft
          </Button>
        </div>
      </details>

      <Badge variant="outline" className="w-fit shrink-0 text-[10px]">
        Review required before host execution
      </Badge>
    </div>
  )
}
