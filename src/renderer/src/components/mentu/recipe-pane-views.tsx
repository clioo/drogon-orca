import { Activity, ArrowRight, FileJson, Gauge, Network, Clock3 } from 'lucide-react'
import type { MentuRunEvidence } from '../../../../shared/mentu-recipe-contract'
import { Badge } from '@/components/ui/badge'
import {
  groupStepAttempts,
  nodeRunRecord,
  type RecipeGraph,
  type RecipeGraphNode
} from './recipe-graph'
import { RecipeVerification } from './RecipeVerification'

const numberFormatter = new Intl.NumberFormat('en-US')

function statusLabel(status: string): string {
  return status.replaceAll('_', ' ')
}

function ownerLabel(evidence: MentuRunEvidence): string {
  return `${evidence.owner.transport} · ${evidence.hostObservation}`
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : []
}

type TokenMetric = { total: number; unknown: number }

function metricTotal(
  evidence: MentuRunEvidence,
  field: 'input_tokens' | 'output_tokens'
): TokenMetric | null {
  const values = evidence.run.value.steps.map((step) => step[field])
  const known = values.filter((value): value is number => typeof value === 'number')
  if (known.length === 0) {
    return null
  }
  return {
    total: known.reduce((total, value) => total + value, 0),
    unknown: values.length - known.length
  }
}

function MetricValue({ value, exact }: { value: string; exact: boolean }): React.JSX.Element {
  return (
    <div className="rounded-md border border-border bg-card p-3 text-xs">
      <p className="font-medium">{value}</p>
      <Badge variant="outline" className="mt-2 text-[10px]">
        {exact ? 'Exact · run record' : 'Unavailable'}
      </Badge>
    </div>
  )
}

export function GraphView({
  graph,
  evidence,
  selectedNodeId,
  onSelectNode
}: {
  graph: RecipeGraph
  evidence: MentuRunEvidence | null
  selectedNodeId: string | null
  onSelectNode: (nodeId: string) => void
}): React.JSX.Element {
  const levels = new Map<number, RecipeGraphNode[]>()
  for (const node of graph.nodes) {
    const nodesAtLevel = levels.get(node.depth) ?? []
    nodesAtLevel.push(node)
    levels.set(node.depth, nodesAtLevel)
  }
  return (
    <div
      className="@container/mentu-graph min-w-0 space-y-3"
      data-testid="recipe-graph"
      role="tree"
      aria-label="Recipe dependency graph"
    >
      {[...levels.entries()]
        .sort(([left], [right]) => left - right)
        .map(([level, nodes]) => (
          <div key={level} className="flex items-stretch gap-2" data-recipe-graph-level={level}>
            {level > 0 ? (
              <ArrowRight className="mt-3 size-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : null}
            <div className="grid min-w-0 flex-1 gap-2 @md/mentu-graph:grid-cols-2 @2xl/mentu-graph:grid-cols-3">
              {nodes.map((node) => {
                const record = nodeRunRecord(evidence, node.label)
                return (
                  <button
                    key={node.id}
                    type="button"
                    role="treeitem"
                    aria-selected={selectedNodeId === node.id}
                    data-recipe-node={node.label}
                    onClick={() => onSelectNode(node.id)}
                    className={`min-w-0 rounded-lg border p-3 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 ${selectedNodeId === node.id ? 'border-ring bg-accent text-accent-foreground' : 'border-border bg-card hover:bg-accent/50'}`}
                  >
                    <div className="flex items-center gap-2">
                      {node.kind === 'step' ? (
                        <Activity className="size-4 shrink-0" />
                      ) : (
                        <Network className="size-4 shrink-0" />
                      )}
                      <span className="min-w-0 truncate text-sm font-medium">{node.label}</span>
                      {record ? (
                        <Badge variant="outline" className="ml-auto text-[10px]">
                          {statusLabel(record.outcome ?? 'recorded')}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {node.dependencies.length > 0
                        ? `Depends on ${node.dependencies.length} node${node.dependencies.length === 1 ? '' : 's'}`
                        : 'No dependencies'}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
    </div>
  )
}

export function EvidenceView({
  evidence
}: {
  evidence: MentuRunEvidence | null
}): React.JSX.Element {
  if (!evidence) {
    return (
      <p className="text-sm text-muted-foreground">No run evidence is loaded for this recipe.</p>
    )
  }
  return (
    <div
      className="@container/mentu-evidence min-w-0 space-y-3 [overflow-wrap:anywhere]"
      data-testid="recipe-evidence"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{evidence.evidence.label}</Badge>
        <Badge variant="secondary">{statusLabel(evidence.status)}</Badge>
        <span className="text-xs text-muted-foreground">{ownerLabel(evidence)}</span>
        {evidence.commitmentProtocol.kind !== 'not-present' ? (
          <Badge variant="outline">{evidence.commitmentProtocol.label}</Badge>
        ) : null}
      </div>
      <div className="grid gap-2 @md/mentu-evidence:grid-cols-2">
        <div className="min-w-0 rounded-md border border-border bg-card p-3 text-xs">
          <p className="text-muted-foreground">Run</p>
          <p className="mt-1 font-medium">{evidence.run.value.run_id}</p>
        </div>
        <div className="min-w-0 rounded-md border border-border bg-card p-3 text-xs">
          <p className="text-muted-foreground">Outcome</p>
          <p className="mt-1 font-medium">{evidence.run.value.outcome}</p>
        </div>
      </div>
      <div className="space-y-2">
        {groupStepAttempts(evidence.run.value.steps).map(({ label, attempts }) => {
          const latest = attempts.at(-1)!
          const priorAttempts = attempts.slice(0, -1)
          const changedPaths = stringArray(latest.git?.changed_paths)
          const outputs = evidence.outputs[label]
          return (
            <div
              key={`step:${label}`}
              className="rounded-md border border-border bg-card p-3 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Activity className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 font-medium">{label}</span>
                <span className="ml-auto min-w-0 text-muted-foreground">
                  {statusLabel(latest.outcome ?? 'recorded')}
                </span>
              </div>
              <p className="mt-1 text-muted-foreground">
                {latest.backend} · {latest.attempts} lifetime attempt
                {latest.attempts === 1 ? '' : 's'}
                {latest.invocation_count !== undefined
                  ? ` · ${latest.invocation_count} invocation${latest.invocation_count === 1 ? '' : 's'}`
                  : ''}{' '}
                · {changedPaths.length} changed path{changedPaths.length === 1 ? '' : 's'}
              </p>
              <RecipeVerification verification={latest.verification} />
              <p className="mt-1 text-muted-foreground">
                stdout{' '}
                {outputs?.stdout.content !== null && outputs?.stdout.content !== undefined
                  ? 'captured'
                  : 'unavailable'}{' '}
                · stderr{' '}
                {outputs?.stderr.content !== null && outputs?.stderr.content !== undefined
                  ? 'captured'
                  : 'unavailable'}
              </p>
              {priorAttempts.length > 0 ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    {priorAttempts.length} prior attempt{priorAttempts.length === 1 ? '' : 's'}
                  </summary>
                  <ul className="mt-1 space-y-2 pl-4">
                    {priorAttempts.map((attempt) => (
                      <li
                        key={`step:${label}:attempt:${attempt.attempts}:${attempt.output_file}:${attempt.error_file}`}
                        className="border-l border-border pl-2"
                      >
                        <p className="text-muted-foreground">
                          Attempt {attempt.attempts} of {latest.attempts} ·{' '}
                          {statusLabel(attempt.outcome ?? 'recorded')}
                        </p>
                        <RecipeVerification verification={attempt.verification} />
                        <p className="mt-1 text-muted-foreground">
                          stdout unavailable · stderr unavailable (superseded by attempt{' '}
                          {latest.attempts})
                        </p>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Quarantine: {evidence.quarantine.length} captured artifact
        {evidence.quarantine.length === 1 ? '' : 's'} · {evidence.invalidEventLines.length} invalid
        event line{evidence.invalidEventLines.length === 1 ? '' : 's'}
      </p>
    </div>
  )
}

export function MetricsView({
  evidence
}: {
  evidence: MentuRunEvidence | null
}): React.JSX.Element {
  if (!evidence) {
    return (
      <p className="text-sm text-muted-foreground">
        No measurements are available until a run record is loaded.
      </p>
    )
  }
  const duration = evidence.run.value.steps.reduce(
    (total, step) => total + step.duration_seconds,
    0
  )
  const inputTokens = metricTotal(evidence, 'input_tokens')
  const outputTokens = metricTotal(evidence, 'output_tokens')
  const tokenLabel = (label: string, metric: TokenMetric | null): string =>
    `${label}: ${metric === null ? 'unavailable' : numberFormatter.format(metric.total)}${metric && metric.unknown > 0 ? ` + ${metric.unknown} unknown` : ''}`
  return (
    <div
      className="@container/mentu-metrics min-w-0 space-y-3 [overflow-wrap:anywhere]"
      data-testid="recipe-metrics"
    >
      <p className="text-xs text-muted-foreground">
        Recipe totals aggregate only values directly reported by this Mentu run record. Missing
        values remain unavailable; Drogon does not estimate them.
      </p>
      <div className="grid gap-2 @md/mentu-metrics:grid-cols-2 @2xl/mentu-metrics:grid-cols-4">
        <MetricValue value={`Duration: ${duration}s`} exact />
        <MetricValue
          value={tokenLabel('Input tokens', inputTokens)}
          exact={inputTokens !== null && inputTokens.unknown === 0}
        />
        <MetricValue
          value={tokenLabel('Output tokens', outputTokens)}
          exact={outputTokens !== null && outputTokens.unknown === 0}
        />
        <MetricValue value="Cost: unavailable" exact={false} />
      </div>
      <p className="text-xs text-muted-foreground">
        Scope: recipe · mode: {evidence.run.value.cloud_mode} · session aggregate: unavailable
      </p>
      <div className="space-y-2">
        {groupStepAttempts(evidence.run.value.steps).map(({ label, attempts }) => {
          const attemptTotal = attempts.at(-1)!.attempts
          return (
            <div key={`metric:${label}`} className="rounded-md border border-border bg-card p-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Gauge className="size-4 text-muted-foreground" />
                {label}
                <span className="ml-auto text-xs font-normal text-muted-foreground">
                  {attemptTotal} lifetime attempt{attemptTotal === 1 ? '' : 's'}
                </span>
              </div>
              <div className="mt-2 space-y-2">
                {attempts.map((step) => (
                  <div
                    key={`metric:${label}:${step.attempts}:${step.output_file}:${step.error_file}`}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
                  >
                    {attempts.length > 1 ? (
                      <Badge variant="outline" className="text-[10px]">
                        Attempt {step.attempts} of {attemptTotal}
                      </Badge>
                    ) : null}
                    <span>Outcome: {statusLabel(step.outcome ?? 'recorded')}</span>
                    <span>
                      <Clock3 className="mr-1 inline size-3" />
                      {step.duration_seconds}s
                    </span>
                    {step.invocation_count !== undefined ? (
                      <span>
                        {step.invocation_count} invocation{step.invocation_count === 1 ? '' : 's'}
                      </span>
                    ) : null}
                    <span>Process exit: {step.exit_code}</span>
                    <span>Harness: {step.backend}</span>
                    <span>Model: {step.model ?? 'unavailable'}</span>
                    <span>
                      Input tokens:{' '}
                      {step.input_tokens === undefined
                        ? 'unavailable'
                        : `${numberFormatter.format(step.input_tokens)} (exact)`}
                    </span>
                    <span>
                      Output tokens:{' '}
                      {step.output_tokens === undefined
                        ? 'unavailable'
                        : `${numberFormatter.format(step.output_tokens)} (exact)`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function EmptyRecipeState({ invalidCount }: { invalidCount: number }): React.JSX.Element {
  return (
    <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
      <div>
        <FileJson className="mx-auto mb-2 size-5" />
        <p>Select a valid workspace recipe to view its graph.</p>
        {invalidCount > 0 ? (
          <p className="mt-1 text-xs">
            {invalidCount} invalid recipe file{invalidCount === 1 ? '' : 's'} hidden from selection.
          </p>
        ) : null}
      </div>
    </div>
  )
}
