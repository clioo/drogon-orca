import crypto from 'node:crypto'

export class BudgetViolation extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'BudgetViolation'
    this.code = code
  }
}

function integer(value) {
  return Number.isSafeInteger(value) && value >= 0
}

function usageRecord(usage) {
  const prompt = integer(usage?.prompt_tokens) ? usage.prompt_tokens : null
  const completion = integer(usage?.completion_tokens) ? usage.completion_tokens : null
  const total = integer(usage?.total_tokens) ? usage.total_tokens : null
  return {
    promptTokens: prompt,
    completionTokens: completion,
    totalTokens: total,
    known: prompt !== null && completion !== null && total !== null
  }
}

function bodyBytes(body) {
  return Buffer.byteLength(typeof body === 'string' ? body : JSON.stringify(body))
}

export function createBudgetController(
  policy,
  { now = () => Date.now(), id = () => crypto.randomUUID(), startedAt = now() } = {}
) {
  const receipts = []
  const requestIds = new Set()
  let active = 0

  function beginAttempt({
    requestId = id(),
    provider,
    model,
    targetUrl,
    input,
    maxOutputTokens,
    retryOf = null,
    kind = 'inference'
  }) {
    const inputBytes = typeof input === 'number' ? input : bodyBytes(input)
    const elapsed = now() - startedAt
    if (kind !== 'inference') {
      throw new BudgetViolation(
        'invalid-kind',
        'Only inference attempts may use the counted budget.'
      )
    }
    if (elapsed > policy.deadlineMs) {
      throw new BudgetViolation('deadline', 'The live inference deadline has expired.')
    }
    if (provider !== policy.provider) {
      throw new BudgetViolation('provider', `Provider ${provider ?? 'unknown'} is not allowlisted.`)
    }
    if (model !== policy.model) {
      throw new BudgetViolation(
        'model',
        `Model ${model ?? 'unknown'} is not the approved exact model.`
      )
    }
    let parsedTarget
    try {
      parsedTarget = new URL(targetUrl)
    } catch {
      parsedTarget = null
    }
    if (
      !parsedTarget ||
      !['localhost', '127.0.0.1', '::1'].includes(parsedTarget.hostname) ||
      parsedTarget.pathname !== policy.allowedInferencePath
    ) {
      throw new BudgetViolation(
        'endpoint',
        'Inference forwarding is restricted to the configured Spark endpoint.'
      )
    }
    if (!integer(maxOutputTokens) || maxOutputTokens > policy.maxOutputTokens) {
      throw new BudgetViolation(
        'output-tokens',
        'The requested output token cap exceeds the acceptance policy.'
      )
    }
    if (inputBytes > policy.maxRequestInputBytes) {
      throw new BudgetViolation(
        'request-input',
        'The request input exceeds the per-request byte limit.'
      )
    }
    if (receipts.length >= policy.maxRequests) {
      throw new BudgetViolation(
        'request-count',
        'The maximum inference request count has been reached.'
      )
    }
    if (active >= policy.maxConcurrent) {
      throw new BudgetViolation(
        'concurrency',
        'Concurrent inference is refused by the acceptance policy.'
      )
    }
    if (receipts.some((receipt) => receipt.requestId === requestId) || requestIds.has(requestId)) {
      throw new BudgetViolation('duplicate', `Inference attempt ${requestId} was already admitted.`)
    }
    if (retryOf !== null || receipts.some((receipt) => receipt.retryOf === requestId)) {
      throw new BudgetViolation(
        'retry',
        'Automatic and explicit retry attempts are disabled for live acceptance.'
      )
    }
    const cumulativeInputBytes =
      receipts.reduce((sum, receipt) => sum + receipt.inputBytes, 0) + inputBytes
    if (cumulativeInputBytes > policy.maxCumulativeInputBytes) {
      throw new BudgetViolation(
        'cumulative-input',
        'The cumulative inference input exceeds the acceptance policy.'
      )
    }

    requestIds.add(requestId)
    active += 1
    const receipt = {
      attemptId: requestId,
      requestId,
      retryOf,
      provider,
      model,
      targetUrl,
      inputBytes,
      maxOutputTokens,
      status: 'in-flight',
      usage: usageRecord(null),
      admittedAt: now(),
      finishedAt: null
    }
    receipts.push(receipt)
    let finished = false
    return {
      requestId,
      finish: ({ status = 'unknown', usage } = {}) => {
        if (finished) {
          throw new Error(`Inference attempt ${requestId} was finished twice.`)
        }
        finished = true
        active -= 1
        Object.assign(receipt, {
          status,
          usage: usageRecord(usage),
          finishedAt: now()
        })
      }
    }
  }

  function snapshot() {
    const usage = receipts.map((receipt) => receipt.usage)
    const known = usage.length > 0 && usage.every((entry) => entry.known)
    return {
      policy: { ...policy },
      startedAt,
      active,
      attempts: receipts.length,
      forwardedAttempts: receipts.filter((receipt) => receipt.status === 'forwarded').length,
      unknownUsageAttempts: usage.filter((entry) => !entry.known).length,
      usage: known
        ? {
            known: true,
            promptTokens: usage.reduce((sum, entry) => sum + entry.promptTokens, 0),
            completionTokens: usage.reduce((sum, entry) => sum + entry.completionTokens, 0),
            totalTokens: usage.reduce((sum, entry) => sum + entry.totalTokens, 0)
          }
        : { known: false, promptTokens: null, completionTokens: null, totalTokens: null },
      receipts: receipts.map((receipt) => ({ ...receipt, usage: { ...receipt.usage } }))
    }
  }

  return { beginAttempt, snapshot }
}

export function mergeUniqueUsageReceipts(...snapshots) {
  const byAttempt = new Map()
  for (const snapshot of snapshots) {
    for (const receipt of snapshot?.receipts ?? []) {
      if (!byAttempt.has(receipt.attemptId)) {
        byAttempt.set(receipt.attemptId, receipt)
      }
    }
  }
  const receipts = [...byAttempt.values()]
  const known = receipts.length > 0 && receipts.every((receipt) => receipt.usage?.known === true)
  return {
    attempts: receipts.length,
    unknownUsageAttempts: receipts.filter((receipt) => receipt.usage?.known !== true).length,
    usage: known
      ? {
          known: true,
          promptTokens: receipts.reduce((sum, receipt) => sum + receipt.usage.promptTokens, 0),
          completionTokens: receipts.reduce(
            (sum, receipt) => sum + receipt.usage.completionTokens,
            0
          ),
          totalTokens: receipts.reduce((sum, receipt) => sum + receipt.usage.totalTokens, 0)
        }
      : { known: false, promptTokens: null, completionTokens: null, totalTokens: null },
    receipts
  }
}

export function assertBudgetSnapshot(snapshot, policy) {
  if (!snapshot || !Array.isArray(snapshot.receipts)) {
    throw new Error('The counted transport did not preserve per-attempt receipts.')
  }
  if (snapshot.active !== 0) {
    throw new Error('The counted transport has an unfinished inference attempt.')
  }
  const expectedForwarded = snapshot.receipts.filter(
    (receipt) => receipt.status === 'forwarded'
  ).length
  const expectedUnknown = snapshot.receipts.filter(
    (receipt) => receipt.usage?.known !== true
  ).length
  if (
    snapshot.attempts !== snapshot.receipts.length ||
    snapshot.forwardedAttempts !== expectedForwarded ||
    snapshot.unknownUsageAttempts !== expectedUnknown ||
    snapshot.attempts > policy.maxRequests ||
    snapshot.forwardedAttempts > policy.maxRequests
  ) {
    throw new Error('The counted transport exceeded the inference request limit.')
  }
  const ids = new Set()
  let cumulative = 0
  for (const receipt of snapshot.receipts ?? []) {
    if (!receipt.requestId || ids.has(receipt.requestId)) {
      throw new Error('The counted transport recorded a duplicate or missing request id.')
    }
    if (receipt.provider !== policy.provider || receipt.model !== policy.model) {
      throw new Error('The counted transport recorded a non-approved provider or model.')
    }
    if (
      !Number.isSafeInteger(receipt.inputBytes) ||
      receipt.inputBytes < 0 ||
      receipt.inputBytes > policy.maxRequestInputBytes
    ) {
      throw new Error('The counted transport recorded an over-sized request.')
    }
    if (
      !Number.isSafeInteger(receipt.maxOutputTokens) ||
      receipt.maxOutputTokens < 0 ||
      receipt.maxOutputTokens > policy.maxOutputTokens
    ) {
      throw new Error('The counted transport recorded an over-sized output request.')
    }
    if (receipt.retryOf !== null) {
      throw new Error('The counted transport recorded a retry attempt.')
    }
    const target = new URL(receipt.targetUrl)
    if (
      !['localhost', '127.0.0.1', '::1'].includes(target.hostname) ||
      target.pathname !== policy.allowedInferencePath
    ) {
      throw new Error('The counted transport recorded a non-allowlisted endpoint.')
    }
    ids.add(receipt.requestId)
    cumulative += receipt.inputBytes
  }
  if (cumulative > policy.maxCumulativeInputBytes) {
    throw new Error('The counted transport exceeded the cumulative input limit.')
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
      throw new Error('The counted transport recorded inconsistent usage totals.')
    }
  } else if (snapshot.usage?.known === true) {
    throw new Error('The counted transport converted unknown usage into a total.')
  }
  return snapshot
}
