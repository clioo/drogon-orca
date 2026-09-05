import crypto from 'node:crypto'
import { BudgetViolation } from '../drogon-mentu-session/budget.mjs'

export { BudgetViolation }

function unknownUsage() {
  return { known: false, promptTokens: null, completionTokens: null, totalTokens: null }
}

export function createComparisonBudget(
  policy,
  { now = () => Date.now(), startedAt = now(), initialReceipts = [], onAdmission, onReceipt } = {}
) {
  const attempts = initialReceipts.map((entry) => ({
    ...entry,
    usage: entry.usage?.known ? { ...entry.usage } : unknownUsage()
  }))
  const active = new Set()
  const ids = new Set(attempts.map((entry) => entry.requestId ?? entry.attemptId))
  if (ids.has(undefined) || ids.size !== attempts.length) {
    throw new Error('Comparison budget ledger contains duplicate or missing request ids.')
  }

  function admit({
    arm,
    requestId = crypto.randomUUID(),
    model,
    provider,
    inputBytes,
    outputTokens,
    retryOf = null
  }) {
    if (!['baseline', 'mentu'].includes(arm)) {
      throw new BudgetViolation('arm', 'Unknown comparison arm.')
    }
    if (model !== policy.model) {
      throw new BudgetViolation('model', 'Comparison model is not exact.')
    }
    if (provider !== policy.provider) {
      throw new BudgetViolation('provider', 'Comparison provider is not exact.')
    }
    if (retryOf !== null || attempts.some((entry) => entry.retryOf !== null)) {
      throw new BudgetViolation('retry', 'Comparison retries are disabled.')
    }
    if (ids.has(requestId)) {
      throw new BudgetViolation('duplicate', 'Comparison request id was already admitted.')
    }
    if (active.size >= policy.maxConcurrent) {
      throw new BudgetViolation('concurrency', 'Comparison concurrency is greater than one.')
    }
    const armCount = attempts.filter((entry) => entry.arm === arm).length
    if (armCount >= policy.maxRequestsPerArm || attempts.length >= policy.maxTotalRequests) {
      throw new BudgetViolation('count', 'Comparison request budget exceeded.')
    }
    if (
      !Number.isSafeInteger(inputBytes) ||
      inputBytes < 0 ||
      inputBytes > policy.maxRequestInputBytes
    ) {
      throw new BudgetViolation('input', 'Comparison request input is too large.')
    }
    const cumulative = attempts.reduce((sum, entry) => sum + entry.inputBytes, 0) + inputBytes
    if (cumulative > policy.maxCumulativeInputBytes) {
      throw new BudgetViolation('cumulative-input', 'Comparison cumulative input is too large.')
    }
    if (
      !Number.isInteger(outputTokens) ||
      outputTokens < 0 ||
      outputTokens > policy.maxOutputTokens
    ) {
      throw new BudgetViolation('output', 'Comparison output ceiling exceeded.')
    }
    if (now() - startedAt > policy.maxDurationMs) {
      throw new BudgetViolation('deadline', 'Comparison duration exceeded.')
    }
    ids.add(requestId)
    active.add(requestId)
    const reservation = {
      arm,
      attemptId: requestId,
      requestId,
      retryOf,
      model,
      provider,
      inputBytes,
      outputTokens,
      status: 'in-flight',
      usage: unknownUsage()
    }
    try {
      onAdmission?.(reservation)
    } catch (error) {
      active.delete(requestId)
      ids.delete(requestId)
      throw error
    }
    let done = false
    return {
      finish({ status = 'unknown', usage } = {}) {
        if (done) {
          throw new Error('Comparison attempt finished twice.')
        }
        done = true
        active.delete(requestId)
        const known =
          Number.isInteger(usage?.prompt_tokens) &&
          Number.isInteger(usage?.completion_tokens) &&
          Number.isInteger(usage?.total_tokens)
        const receipt = {
          arm,
          attemptId: requestId,
          requestId,
          retryOf,
          model,
          provider,
          inputBytes,
          outputTokens,
          status,
          usage: known
            ? {
                known: true,
                promptTokens: usage.prompt_tokens,
                completionTokens: usage.completion_tokens,
                totalTokens: usage.total_tokens
              }
            : unknownUsage()
        }
        attempts.push(receipt)
        onReceipt?.(receipt)
      }
    }
  }

  function snapshot() {
    const usageKnown = attempts.length > 0 && attempts.every((entry) => entry.usage.known)
    return {
      attempts: attempts.length,
      active: active.size,
      byArm: {
        baseline: attempts.filter((entry) => entry.arm === 'baseline').length,
        mentu: attempts.filter((entry) => entry.arm === 'mentu').length
      },
      unknownUsageAttempts: attempts.filter((entry) => !entry.usage.known).length,
      usage: usageKnown
        ? {
            known: true,
            promptTokens: attempts.reduce((sum, entry) => sum + entry.usage.promptTokens, 0),
            completionTokens: attempts.reduce(
              (sum, entry) => sum + entry.usage.completionTokens,
              0
            ),
            totalTokens: attempts.reduce((sum, entry) => sum + entry.usage.totalTokens, 0)
          }
        : unknownUsage(),
      receipts: attempts.map((entry) => ({ ...entry, usage: { ...entry.usage } }))
    }
  }

  return { admit, snapshot }
}

export function assertComparisonBudgetSnapshot(snapshot, policy) {
  if (!snapshot || !Array.isArray(snapshot.receipts)) {
    throw new Error('Comparison budget did not preserve per-attempt receipts.')
  }
  if (snapshot.active !== 0) {
    throw new Error('Comparison budget has unfinished inference attempts.')
  }
  const expectedByArm = {
    baseline: snapshot.receipts.filter((receipt) => receipt.arm === 'baseline').length,
    mentu: snapshot.receipts.filter((receipt) => receipt.arm === 'mentu').length
  }
  const expectedUnknown = snapshot.receipts.filter(
    (receipt) => receipt.usage?.known !== true
  ).length
  if (
    snapshot.attempts !== snapshot.receipts.length ||
    snapshot.unknownUsageAttempts !== expectedUnknown ||
    snapshot.byArm?.baseline !== expectedByArm.baseline ||
    snapshot.byArm?.mentu !== expectedByArm.mentu ||
    snapshot.attempts > policy.maxTotalRequests
  ) {
    throw new Error('Comparison budget exceeded its global request limit.')
  }
  if (
    expectedByArm.baseline > policy.maxRequestsPerArm ||
    expectedByArm.mentu > policy.maxRequestsPerArm
  ) {
    throw new Error('Comparison budget exceeded an arm request limit.')
  }
  const ids = new Set()
  let cumulative = 0
  for (const receipt of snapshot.receipts ?? []) {
    if (!['baseline', 'mentu'].includes(receipt.arm) || ids.has(receipt.requestId)) {
      throw new Error('Comparison budget contains an invalid or duplicate receipt.')
    }
    if (receipt.provider !== policy.provider || receipt.model !== policy.model) {
      throw new Error('Comparison budget contains a non-approved route.')
    }
    if (receipt.retryOf !== null) {
      throw new Error('Comparison budget contains a retry receipt.')
    }
    if (
      !Number.isSafeInteger(receipt.inputBytes) ||
      receipt.inputBytes < 0 ||
      receipt.inputBytes > policy.maxRequestInputBytes
    ) {
      throw new Error('Comparison budget contains an over-sized request.')
    }
    if (
      !Number.isSafeInteger(receipt.outputTokens) ||
      receipt.outputTokens < 0 ||
      receipt.outputTokens > policy.maxOutputTokens
    ) {
      throw new Error('Comparison budget contains an over-sized output request.')
    }
    ids.add(receipt.requestId)
    cumulative += receipt.inputBytes
  }
  if (cumulative > policy.maxCumulativeInputBytes) {
    throw new Error('Comparison budget exceeded its cumulative input limit.')
  }
  const allUsageKnown =
    snapshot.receipts.length > 0 &&
    snapshot.receipts.every((receipt) => receipt.usage?.known === true)
  if (allUsageKnown) {
    const expectedUsage = {
      known: true,
      promptTokens: snapshot.receipts.reduce((sum, receipt) => sum + receipt.usage.promptTokens, 0),
      completionTokens: snapshot.receipts.reduce(
        (sum, receipt) => sum + receipt.usage.completionTokens,
        0
      ),
      totalTokens: snapshot.receipts.reduce((sum, receipt) => sum + receipt.usage.totalTokens, 0)
    }
    if (JSON.stringify(snapshot.usage) !== JSON.stringify(expectedUsage)) {
      throw new Error('Comparison budget recorded inconsistent usage totals.')
    }
  } else if (snapshot.usage?.known === true) {
    throw new Error('Comparison budget fabricated totals from unknown usage.')
  }
  return snapshot
}
