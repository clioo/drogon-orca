import { randomUUID } from 'node:crypto'
import process from 'node:process'
import type { MentuCommandResult, MentuRunReadResult } from '../../shared/mentu-recipe-contract'
import type {
  MentuSessionApproval,
  MentuSessionApprovalResult,
  MentuSessionCancelResult,
  MentuSessionExecutionRequest,
  MentuSessionReviewResult
} from '../../shared/mentu-session-approval'
import { hasBlockingMentuSessionFindings } from '../../shared/mentu-session-approval'
import { createMentuCliContext, mentuOwnerFor, type MentuCliContext } from './mentu-cli-process'
import { buildMentuSessionReview } from './mentu-session-review-builder'
import {
  executeApprovedMentuSession,
  type MentuStoredSessionApproval
} from './mentu-session-launch'
import { mentuSessionCommandFailure } from './mentu-session-result'
import { mentuSessionDigest } from './mentu-session-digest'

type StoredReview = MentuStoredSessionApproval['stored']

export class MentuSessionExecutionService {
  private readonly reviewsById = new Map<string, StoredReview>()
  private readonly reviewsByKey = new Map<string, Promise<MentuSessionReviewResult>>()
  private readonly approvalsById = new Map<string, MentuStoredSessionApproval>()
  private readonly inFlight = new Map<string, Promise<MentuCommandResult>>()
  private readonly completed = new Map<string, MentuCommandResult>()
  private readonly cancellation = new Map<string, AbortController>()

  constructor(
    private readonly context: MentuCliContext = createMentuCliContext(),
    private readonly readRun: (request: {
      runId: string
      workspace: MentuSessionExecutionRequest['workspace']
    }) => Promise<MentuRunReadResult>
  ) {}

  async review(request: MentuSessionExecutionRequest): Promise<MentuSessionReviewResult> {
    const requestKey = mentuSessionDigest(request)
    const existing = this.reviewsByKey.get(requestKey)
    if (existing) {
      return existing
    }
    const promise = this.buildReview(request, `request-${randomUUID()}`)
    this.reviewsByKey.set(requestKey, promise)
    void promise.then(
      () => {
        if (this.reviewsByKey.get(requestKey) === promise) {
          this.reviewsByKey.delete(requestKey)
        }
      },
      () => {
        if (this.reviewsByKey.get(requestKey) === promise) {
          this.reviewsByKey.delete(requestKey)
        }
      }
    )
    return promise
  }

  async approve(reviewId: string): Promise<MentuSessionApprovalResult> {
    const stored = this.reviewsById.get(reviewId)
    if (!stored) {
      return {
        status: 'invalid',
        owner: mentuOwnerFor({ workspacePath: process.cwd() }),
        message: 'The Mentu review is no longer available; review the target again.'
      }
    }
    if (hasBlockingMentuSessionFindings(stored.review)) {
      return {
        status: 'invalid',
        owner: stored.review.scope.owner,
        message:
          'The Mentu review has blocking findings; review the target again after fixing them.'
      }
    }
    const existing = [...this.approvalsById.values()].find(
      (entry) => entry.stored.review.reviewId === reviewId
    )
    if (existing) {
      return { status: 'approved', approval: existing.approval }
    }
    const approval: MentuSessionApproval = {
      approvalId: `approval-${randomUUID()}`,
      reviewId,
      bindingDigest: stored.review.bindingDigest,
      approvedAt: new Date().toISOString()
    }
    this.approvalsById.set(approval.approvalId, { approval, stored })
    return { status: 'approved', approval }
  }

  execute(approvalId: string): Promise<MentuCommandResult> {
    const storedApproval = this.approvalsById.get(approvalId)
    if (!storedApproval) {
      return Promise.resolve(
        mentuSessionCommandFailure(
          {
            sessionId: 'unknown',
            intent: 'run',
            workspace: { workspacePath: process.cwd() },
            recipe: ''
          },
          'invalid',
          'The Mentu approval is no longer available; review the target again.'
        )
      )
    }
    const completed = this.completed.get(approvalId)
    if (completed) {
      return Promise.resolve(completed)
    }
    const existing = this.inFlight.get(approvalId)
    if (existing) {
      return existing
    }
    const controller = new AbortController()
    this.cancellation.set(approvalId, controller)
    const promise = executeApprovedMentuSession({
      approvalId,
      storedApproval,
      controller,
      context: this.context,
      readRun: this.readRun,
      revalidate: (request, requestKey) => this.buildReview(request, requestKey, controller.signal)
    }).then((result) => {
      this.completed.set(approvalId, result)
      return result
    })
    this.inFlight.set(approvalId, promise)
    void promise.then(
      () => this.finishExecution(approvalId, storedApproval),
      () => this.finishExecution(approvalId, storedApproval)
    )
    return promise
  }

  cancel(approvalId: string): MentuSessionCancelResult {
    const controller = this.cancellation.get(approvalId)
    if (!controller) {
      return {
        status: 'not-running',
        message: 'No active Mentu process is attached to this approval.'
      }
    }
    controller.abort()
    return {
      status: 'cancelled',
      message: 'Cancellation requested; host evidence remains authoritative.'
    }
  }

  private buildReview(
    request: MentuSessionExecutionRequest,
    requestKey: string,
    signal?: AbortSignal
  ): Promise<MentuSessionReviewResult> {
    const reviewId = `review-${randomUUID()}`
    return buildMentuSessionReview(
      this.context,
      this.readRun,
      request,
      requestKey,
      reviewId,
      signal
    ).then((result) => {
      if (result.review) {
        this.reviewsById.set(result.review.reviewId, { request, review: result.review })
      }
      return result
    })
  }

  private finishExecution(approvalId: string, storedApproval: MentuStoredSessionApproval): void {
    this.inFlight.delete(approvalId)
    this.cancellation.delete(approvalId)
    this.reviewsByKey.delete(mentuSessionDigest(storedApproval.stored.request))
  }
}
