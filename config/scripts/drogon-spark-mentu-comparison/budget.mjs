import { assertBudgetSnapshot, mergeUniqueUsageReceipts } from '../drogon-mentu-session/budget.mjs'

export function comparisonArmPolicy(policy) {
  return {
    ...policy,
    maxRequests: policy.maxRequestsPerArm,
    deadlineMs: policy.maxDurationMs,
    allowedInferencePath: '/v1/chat/completions'
  }
}

export function comparisonSnapshot(arms, policy) {
  const snapshots = Object.entries(arms).map(([arm, snapshot]) => {
    assertBudgetSnapshot(snapshot, comparisonArmPolicy(policy))
    return {
      ...snapshot,
      receipts: snapshot.receipts.map((receipt) => ({
        ...receipt,
        arm,
        outputTokens: receipt.maxOutputTokens
      }))
    }
  })
  const merged = mergeUniqueUsageReceipts(...snapshots)
  if (merged.attempts !== snapshots.reduce((count, snapshot) => count + snapshot.attempts, 0)) {
    throw new Error('Comparison arm request identities collided.')
  }
  return assertComparisonBudgetSnapshot(
    {
      ...merged,
      active: 0,
      byArm: Object.fromEntries(
        ['baseline', 'mentu'].map((arm) => [arm, arms[arm]?.attempts ?? 0])
      ),
      armSnapshots: arms
    },
    policy
  )
}

export function assertComparisonBudgetSnapshot(snapshot, policy) {
  if (!snapshot || !Array.isArray(snapshot.receipts)) {
    throw new Error('Comparison budget did not preserve per-attempt receipts.')
  }
  if (snapshot.active !== 0) {
    throw new Error('Comparison budget has unfinished inference attempts.')
  }
  if (!snapshot.armSnapshots || typeof snapshot.armSnapshots !== 'object') {
    throw new Error('Comparison lost its independently clocked arm receipts.')
  }
  const rawReceipts = Object.entries(snapshot.armSnapshots).flatMap(([arm, raw]) => {
    if (!['baseline', 'mentu'].includes(arm)) {
      throw new Error('Unknown comparison arm receipts.')
    }
    assertBudgetSnapshot(raw, comparisonArmPolicy(policy))
    return raw.receipts.map((receipt) => ({
      ...receipt,
      arm,
      outputTokens: receipt.maxOutputTokens
    }))
  })
  if (JSON.stringify(rawReceipts) !== JSON.stringify(snapshot.receipts)) {
    throw new Error('Combined receipts differ from their original arm records.')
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
  const cumulative = { baseline: 0, mentu: 0 }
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
    cumulative[receipt.arm] += receipt.inputBytes
  }
  if (Object.values(cumulative).some((bytes) => bytes > policy.maxCumulativeInputBytes)) {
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
