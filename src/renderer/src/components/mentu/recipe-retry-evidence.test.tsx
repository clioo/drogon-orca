// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_RUN_EVIDENCE, type MentuRunEvidence } from '../../../../shared/mentu-recipe-contract'
import {
  buildRecipeGraph,
  groupStepAttempts,
  nodeRunRecord,
  stepAttemptRecords
} from './recipe-graph'
import { EvidenceView, GraphView, MetricsView } from './recipe-pane-views'

afterEach(cleanup)

type StepRecord = MentuRunEvidence['run']['value']['steps'][number]

function step(overrides: Partial<StepRecord> & Pick<StepRecord, 'label' | 'attempts'>): StepRecord {
  return {
    backend: 'shell',
    exit_code: 0,
    local_complete: overrides.outcome !== 'failed',
    duration_seconds: 1,
    output_file: `${overrides.label}.stdout`,
    error_file: `${overrides.label}.stderr`,
    ...overrides
  }
}

function evidenceWithSteps(steps: StepRecord[]): MentuRunEvidence {
  return {
    evidence: LOCAL_RUN_EVIDENCE,
    commitmentProtocol: { kind: 'not-present', label: 'No formal Commitment Protocol record' },
    status: 'warning',
    hostObservation: 'exited',
    owner: {
      executionHostId: 'local',
      workspacePath: '/fixture',
      workspaceKind: 'folder',
      transport: 'local'
    },
    run: {
      raw: {},
      value: {
        run_id: 'run_RETRY_FIXTURE',
        recipe_name: 'retry-fixture',
        started_at: '2026-09-05T17:25:18Z',
        outcome: 'ok',
        cloud_mode: 'local-only',
        hooks: [],
        steps
      }
    },
    events: [],
    invalidEventLines: [],
    state: null,
    baseline: null,
    // Mirrors src/main/mentu/mentu-run-evidence.ts: outputs[label] is overwritten by
    // each record in array order, so only the last (newest) attempt's files survive.
    outputs: Object.fromEntries(
      steps.map((s) => [
        s.label,
        {
          stdout: { reference: s.output_file, path: null, content: `stdout for ${s.label}` },
          stderr: { reference: s.error_file, path: null, content: null }
        }
      ])
    ),
    hookOutputs: [],
    quarantine: [],
    quarantineMetadata: []
  }
}

const failedAttempt = step({
  label: 'recovery-step',
  attempts: 1,
  outcome: 'failed',
  verification: {
    errors: [{ kind: 'command', message: 'Verification command failed: expected good, got bad' }],
    warnings: [{ kind: 'grep_present', file: 'recovery-proof.txt', message: 'retry repairs it' }]
  },
  warnings: ['Step failed boundary verification']
})

const successfulRetry = step({
  label: 'recovery-step',
  attempts: 2,
  outcome: 'warn_bookkeeping',
  verification: { errors: [], warnings: [] },
  warnings: ['no changes matched expected_changes']
})

describe('graph/attempt selection helpers', () => {
  it('orders same-label records oldest to newest and exposes the newest as current', () => {
    const records = stepAttemptRecords(
      evidenceWithSteps([failedAttempt, successfulRetry]),
      'recovery-step'
    )
    expect(records.map((r) => r.attempts)).toEqual([1, 2])

    const latest = nodeRunRecord(
      evidenceWithSteps([failedAttempt, successfulRetry]),
      'recovery-step'
    )
    expect(latest?.attempts).toBe(2)
    expect(latest?.outcome).toBe('warn_bookkeeping')
  })

  it('does not fall back to the first failed record once a later attempt succeeds', () => {
    const latest = nodeRunRecord(
      evidenceWithSteps([failedAttempt, successfulRetry]),
      'recovery-step'
    )
    expect(latest?.outcome).not.toBe('failed')
  })

  it('groups more than two attempts in recorded order, oldest first', () => {
    const third = step({ label: 'recovery-step', attempts: 3, outcome: 'successful' })
    const groups = groupStepAttempts([failedAttempt, successfulRetry, third])
    expect(groups).toHaveLength(1)
    expect(groups[0]?.attempts.map((r) => r.attempts)).toEqual([1, 2, 3])
  })

  it('treats a single-attempt step with no retries as its own one-record group', () => {
    const single = step({ label: 'build', attempts: 1, outcome: 'successful' })
    const groups = groupStepAttempts([single])
    expect(groups).toEqual([{ label: 'build', attempts: [single] }])
  })

  it('tolerates legacy records missing invocation_count metadata', () => {
    const legacy = step({ label: 'legacy-step', attempts: 1, outcome: 'successful' })
    expect(legacy.invocation_count).toBeUndefined()
    const latest = nodeRunRecord(evidenceWithSteps([legacy]), 'legacy-step')
    expect(latest?.attempts).toBe(1)
  })
})

describe('GraphView', () => {
  it('surfaces the newest attempt status on the graph node, not the first failed one', () => {
    const graph = buildRecipeGraph({
      name: 'retry-fixture',
      steps: [{ label: 'recovery-step', prompt: 'Recover' }]
    })
    render(
      <GraphView
        graph={graph}
        evidence={evidenceWithSteps([failedAttempt, successfulRetry])}
        selectedNodeId={null}
        onSelectNode={() => {}}
      />
    )
    expect(screen.getByText('warn bookkeeping')).toBeTruthy()
    expect(screen.queryByText('failed')).toBeNull()
  })
})

describe('EvidenceView retry disclosure', () => {
  it('renders a single current summary with no prior-attempt disclosure for an initial failure', () => {
    render(<EvidenceView evidence={evidenceWithSteps([failedAttempt])} />)
    expect(screen.getByText('failed')).toBeTruthy()
    expect(screen.queryByText(/prior attempt/)).toBeNull()
  })

  it('keeps failed history accessible after a successful retry without duplicating the current summary', () => {
    render(<EvidenceView evidence={evidenceWithSteps([failedAttempt, successfulRetry])} />)
    expect(screen.getAllByText('recovery-step')).toHaveLength(1)
    expect(screen.getByText('warn bookkeeping')).toBeTruthy()
    expect(screen.getByText('1 prior attempt')).toBeTruthy()
    fireEvent.click(screen.getByText('1 prior attempt'))
    expect(screen.getByText(/Attempt 1 of 2/)).toBeTruthy()
    expect(screen.getByText(/Verification command failed: expected good, got bad/)).toBeTruthy()
  })

  it('handles more than two attempts, keeping every prior attempt in the disclosure', () => {
    const third = step({
      label: 'recovery-step',
      attempts: 3,
      outcome: 'failed',
      verification: {
        errors: [{ kind: 'command', message: 'third attempt regressed' }],
        warnings: []
      }
    })
    render(<EvidenceView evidence={evidenceWithSteps([failedAttempt, successfulRetry, third])} />)
    expect(screen.getByText('2 prior attempts')).toBeTruthy()
    fireEvent.click(screen.getByText('2 prior attempts'))
    expect(screen.getByText(/Attempt 1 of 3/)).toBeTruthy()
    expect(screen.getByText(/Attempt 2 of 3/)).toBeTruthy()
    expect(screen.getByText(/Verification command failed: expected good, got bad/)).toBeTruthy()
  })

  it('does not credit stale-record outputs to a superseded attempt', () => {
    render(<EvidenceView evidence={evidenceWithSteps([failedAttempt, successfulRetry])} />)
    // Current (attempt 2) summary is eligible to claim captured output.
    expect(screen.getByText('stdout captured · stderr unavailable')).toBeTruthy()
    fireEvent.click(screen.getByText('1 prior attempt'))
    expect(screen.getByText(/stdout unavailable · stderr unavailable/)).toBeTruthy()
  })

  it('produces no duplicate-key React warnings when a label repeats across attempts', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<EvidenceView evidence={evidenceWithSteps([failedAttempt, successfulRetry])} />)
    const keyWarning = consoleError.mock.calls.some((call) =>
      call.some((arg) => typeof arg === 'string' && arg.includes('unique "key"'))
    )
    expect(keyWarning).toBe(false)
    consoleError.mockRestore()
  })
})

describe('MetricsView retry totals', () => {
  it('aggregates duration/tokens once per recorded attempt without deduplicating by label', () => {
    const attemptOne = step({
      label: 'recovery-step',
      attempts: 1,
      outcome: 'failed',
      duration_seconds: 3,
      input_tokens: 100,
      output_tokens: 50
    })
    const attemptTwo = step({
      label: 'recovery-step',
      attempts: 2,
      outcome: 'successful',
      duration_seconds: 2,
      input_tokens: 40
      // output_tokens intentionally unknown on the retry
    })
    render(<MetricsView evidence={evidenceWithSteps([attemptOne, attemptTwo])} />)
    expect(screen.getByText('Duration: 5s')).toBeTruthy()
    expect(screen.getByText('Input tokens: 140')).toBeTruthy()
    expect(screen.getByText('Output tokens: 50 + 1 unknown')).toBeTruthy()
  })

  it('labels per-attempt rows without presenting the cumulative attempt count as a per-attempt count', () => {
    render(<MetricsView evidence={evidenceWithSteps([failedAttempt, successfulRetry])} />)
    expect(screen.getByText('Attempt 1 of 2')).toBeTruthy()
    expect(screen.getByText('Attempt 2 of 2')).toBeTruthy()
    expect(screen.getByText('2 lifetime attempts')).toBeTruthy()
  })

  it('produces no duplicate-key React warnings across repeated attempt rows', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<MetricsView evidence={evidenceWithSteps([failedAttempt, successfulRetry])} />)
    const keyWarning = consoleError.mock.calls.some((call) =>
      call.some((arg) => typeof arg === 'string' && arg.includes('unique "key"'))
    )
    expect(keyWarning).toBe(false)
    consoleError.mockRestore()
  })
})
