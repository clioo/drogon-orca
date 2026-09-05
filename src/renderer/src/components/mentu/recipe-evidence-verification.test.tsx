// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LOCAL_RUN_EVIDENCE, type MentuRunEvidence } from '../../../../shared/mentu-recipe-contract'
import { EvidenceView } from './recipe-pane-views'

afterEach(cleanup)

function evidence(
  verification?: MentuRunEvidence['run']['value']['steps'][number]['verification']
): MentuRunEvidence {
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
        run_id: 'run_FIXTURE',
        recipe_name: 'warning',
        started_at: '2026-09-05T00:00:00Z',
        outcome: 'ok',
        cloud_mode: 'local-only',
        hooks: [],
        steps: [
          {
            label: 'verify',
            backend: 'shell',
            exit_code: 0,
            local_complete: true,
            duration_seconds: 1,
            attempts: 1,
            output_file: 'verify.stdout',
            error_file: 'verify.stderr',
            verification
          }
        ]
      }
    },
    events: [],
    invalidEventLines: [],
    state: null,
    baseline: null,
    outputs: {},
    hookOutputs: [],
    quarantine: [],
    quarantineMetadata: []
  }
}

describe('actual Mentu verification receipts', () => {
  it('counts structured Swift issues and exposes their messages', () => {
    render(
      <EvidenceView
        evidence={evidence({
          errors: [{ kind: 'command', message: 'Actual command failed' }],
          warnings: [
            { kind: 'grep_present', file: 'proof.txt', message: 'Expected proof is absent' }
          ]
        })}
      />
    )
    expect(screen.getByText('Verification: 1 error, 1 warning')).toBeTruthy()
    fireEvent.click(screen.getByText('Verification details'))
    expect(screen.getByText('Actual command failed')).toBeTruthy()
    expect(screen.getByText('Expected proof is absent')).toBeTruthy()
  })

  it('retains legacy string issues and does not discard mixed-format arrays', () => {
    render(
      <EvidenceView
        evidence={evidence({
          errors: [],
          warnings: ['Legacy warning', { kind: 'future', message: 'New warning' }]
        })}
      />
    )
    expect(screen.getByText('Verification: 0 errors, 2 warnings')).toBeTruthy()
  })

  it('does not translate an absent verification result into zero errors', () => {
    render(<EvidenceView evidence={evidence()} />)
    expect(screen.getByText('Verification: not recorded')).toBeTruthy()
    expect(screen.queryByText(/Verification: 0 errors/)).toBeNull()
  })
})
