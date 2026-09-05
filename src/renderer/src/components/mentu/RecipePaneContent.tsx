import { CircleDashed, FileJson, Gauge, Network, Play, Stethoscope } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { SelectedNodeInspector } from './recipe-pane-inspector'
import { RunControls } from './recipe-pane-run-controls'
import { EmptyRecipeState, EvidenceView, GraphView, MetricsView } from './recipe-pane-views'
import type { RecipePaneController } from './use-recipe-pane-controller'

export function RecipePaneContent({
  controller
}: {
  controller: RecipePaneController
}): React.JSX.Element {
  const { graph, document, catalog } = controller
  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 py-3">
      <Tabs
        value={controller.mode}
        onValueChange={(value) => controller.setMode(value as RecipePaneController['mode'])}
        className="min-h-0 flex-1"
      >
        <TabsList variant="line" className="w-full justify-start border-b border-border">
          <TabsTrigger value="graph">
            <Network />
            Graph
          </TabsTrigger>
          <TabsTrigger value="run">
            <Play />
            Run
          </TabsTrigger>
          <TabsTrigger value="evidence">
            <FileJson />
            Evidence
          </TabsTrigger>
          <TabsTrigger value="metrics">
            <Gauge />
            Metrics
          </TabsTrigger>
        </TabsList>
        <TabsContent value="graph" className="min-h-0 flex-1 pt-3">
          {controller.loading || controller.loadingRecipe ? (
            <div className="space-y-3" data-testid="recipe-loading">
              <div className="h-20 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
              <div className="h-20 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
            </div>
          ) : graph?.valid ? (
            <div className="grid h-full min-h-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(240px,300px)]">
              <ScrollArea className="min-h-0 rounded-lg border border-border bg-card p-3">
                <GraphView
                  graph={graph}
                  evidence={controller.evidence}
                  selectedNodeId={controller.selectedNodeId}
                  onSelectNode={controller.setSelectedNodeId}
                />
                {graph.nodes.length === 0 ? (
                  <p className="p-3 text-sm text-muted-foreground">
                    This recipe has no steps or child recipes.
                  </p>
                ) : null}
              </ScrollArea>
              <SelectedNodeInspector
                node={controller.selectedNode}
                recipe={document?.recipe ?? { name: '' }}
                adapters={controller.capability?.capabilities ?? []}
                disabled={controller.capability?.status !== 'available' || controller.busy}
                saving={controller.saving}
                onSave={controller.saveSelectedStep}
              />
            </div>
          ) : graph ? (
            <div
              className="flex items-start gap-2 rounded-lg border border-border bg-card p-4 text-sm"
              role="alert"
            >
              <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div>
                <p className="font-medium">Invalid dependency graph</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {graph.cycle
                    ? `Dependency cycle: ${graph.cycle.join(' → ')}`
                    : graph.issues.join(' · ')}
                </p>
              </div>
            </div>
          ) : (
            <EmptyRecipeState invalidCount={controller.invalidCount} />
          )}
        </TabsContent>
        <TabsContent value="run" className="min-h-0 flex-1 pt-3">
          {document && catalog ? (
            <ScrollArea className="h-full">
              <div className="space-y-4 pr-2">
                <div className="flex items-start gap-2 rounded-lg border border-border bg-card p-4">
                  <Stethoscope className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">Run the selected source recipe</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Operations are routed through the execution host runtime.
                    </p>
                  </div>
                </div>
                <RunControls
                  document={document}
                  target={controller.target}
                  catalog={catalog}
                  runtimeAvailable={controller.capability?.status === 'available'}
                  dependencyGraphValid={graph?.valid === true}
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
                {controller.result ? (
                  <div className="rounded-lg border border-border bg-card p-3 text-xs">
                    <span className="font-medium">
                      {controller.result.status.replaceAll('_', ' ')}
                    </span>
                    {controller.result.stderr ? (
                      <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                        {controller.result.stderr}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <details className="rounded-lg border border-border bg-card p-3">
                  <summary className="cursor-pointer text-xs font-medium">
                    Source JSON ({controller.unknownFieldCount} unknown field
                    {controller.unknownFieldCount === 1 ? '' : 's'} preserved)
                  </summary>
                  <div className="mt-3 space-y-2">
                    <Textarea
                      value={controller.draftSource}
                      onChange={(event) => controller.setDraftSource(event.target.value)}
                      aria-label="Mentu source JSON"
                      className="min-h-48 resize-y font-mono text-[11px]"
                      disabled={!controller.document || controller.busy}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => controller.applyDraft()}
                      disabled={!controller.document || !controller.hasDraft || controller.busy}
                    >
                      Apply draft
                    </Button>
                  </div>
                </details>
              </div>
            </ScrollArea>
          ) : (
            <p className="text-sm text-muted-foreground">Select a valid recipe before running.</p>
          )}
        </TabsContent>
        <TabsContent value="evidence" className="min-h-0 flex-1 pt-3">
          <ScrollArea className="h-full">
            <EvidenceView evidence={controller.evidence} />
          </ScrollArea>
        </TabsContent>
        <TabsContent value="metrics" className="min-h-0 flex-1 pt-3">
          <ScrollArea className="h-full">
            <MetricsView evidence={controller.evidence} />
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  )
}
