import { describe, expect, it } from 'vitest'
import {
  hasBlockingMentuSessionFindings,
  sameMentuSessionIntent,
  type MentuSessionReview
} from './mentu-session-approval'

function review(
  findings: MentuSessionReview['scope']['findings'],
  intent: MentuSessionReview['scope']['intent'] = 'run',
  stepLabel?: string
): MentuSessionReview {
  return {
    reviewId: 'review-1',
    bindingDigest: 'digest-1',
    scope: {
      owner: {
        executionHostId: 'local',
        workspacePath: '/repo',
        workspaceKind: 'folder',
        transport: 'local'
      },
      sessionId: 'session-1',
      intent,
      ...(stepLabel ? { stepLabel } : {}),
      recipe: {
        name: 'demo',
        path: '/repo/.mentu/recipes/demo.json',
        treeDigest: 'tree',
        inputs: []
      },
      substitutions: [],
      effectiveSteps: [],
      policy: { cloud: false, allowedTools: [], disallowedTools: [], policyDigest: 'policy' },
      runner: { path: '/app/mentu-recipes', sha256: 'runner', revision: 'rev', lockSha256: 'lock' },
      planDigest: 'plan',
      requestKey: 'request',
      checks: {
        check: { status: 'passed', message: 'ok' },
        doctor: { status: 'passed', message: 'ok' },
        plan: { status: 'passed', message: 'ok' }
      },
      findings
    }
  }
}

describe('Mentu session approval contract', () => {
  it('blocks only on hard findings and preserves warnings for review', () => {
    expect(
      hasBlockingMentuSessionFindings(
        review([{ severity: 'warning', code: 'doctor', message: 'review' }])
      )
    ).toBe(false)
    expect(
      hasBlockingMentuSessionFindings(
        review([{ severity: 'error', code: 'check', message: 'blocked' }])
      )
    ).toBe(true)
  })

  it('matches retry intent by both operation and selected step', () => {
    const target = review([], 'retry-step', 'build')
    expect(sameMentuSessionIntent(target, 'retry-step', 'build')).toBe(true)
    expect(sameMentuSessionIntent(target, 'retry-step', 'test')).toBe(false)
    expect(sameMentuSessionIntent(target, 'resume')).toBe(false)
  })
})
