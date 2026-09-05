import crypto from 'node:crypto'

const STATUS_VOCABULARY = new Set(['live', 'unverifiable', 'exited'])

export function stableDigest(value) {
  const normalize = (entry) => {
    if (Array.isArray(entry)) {
      return entry.map(normalize)
    }
    if (entry && typeof entry === 'object') {
      return Object.fromEntries(
        Object.entries(entry)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, child]) => [key, normalize(child)])
      )
    }
    return entry
  }
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(normalize(value)))
    .digest('hex')
}

export function validateRecipeDocument(document) {
  const failures = []
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    return ['recipe must be a JSON object']
  }
  if (typeof document.name !== 'string' || document.name.trim() === '') {
    failures.push('recipe name is required')
  }
  if (!Array.isArray(document.steps) || document.steps.length === 0) {
    failures.push('recipe steps are required')
  }
  const labels = new Set()
  const graph = new Map()
  for (const step of document.steps ?? []) {
    if (!step || typeof step !== 'object' || typeof step.label !== 'string' || step.label === '') {
      failures.push('every step needs a label')
      continue
    }
    if (labels.has(step.label)) {
      failures.push(`duplicate step label: ${step.label}`)
    }
    labels.add(step.label)
    const dependencies = Array.isArray(step.depends_on) ? step.depends_on : []
    graph.set(step.label, dependencies)
    if (
      step.allowed_tools !== undefined &&
      (!Array.isArray(step.allowed_tools) ||
        step.allowed_tools.some((tool) => typeof tool !== 'string'))
    ) {
      failures.push(`invalid allowed_tools: ${step.label}`)
    }
    if (
      step.max_output_tokens !== undefined &&
      (!Number.isInteger(step.max_output_tokens) || step.max_output_tokens < 1)
    ) {
      failures.push(`invalid max_output_tokens: ${step.label}`)
    }
  }
  for (const [label, dependencies] of graph) {
    for (const dependency of dependencies) {
      if (!labels.has(dependency)) {
        failures.push(`unknown dependency ${dependency} for ${label}`)
      }
    }
  }
  const visiting = new Set()
  const visited = new Set()
  function visit(label) {
    if (visiting.has(label)) {
      return true
    }
    if (visited.has(label)) {
      return false
    }
    visiting.add(label)
    const cycle = (graph.get(label) ?? []).some(
      (dependency) => graph.has(dependency) && visit(dependency)
    )
    visiting.delete(label)
    visited.add(label)
    return cycle
  }
  for (const label of graph.keys()) {
    if (visit(label)) {
      failures.push('recipe dependency graph contains a cycle')
    }
  }
  return [...new Set(failures)]
}

export function validateEvidenceContract(evidence) {
  const failures = []
  if (!evidence || typeof evidence !== 'object') {
    return ['evidence is missing']
  }
  if (typeof evidence.runId !== 'string' || evidence.runId.length === 0) {
    failures.push('run id is missing')
  }
  if (!STATUS_VOCABULARY.has(evidence.hostStatus)) {
    failures.push('host status is not live/unverifiable/exited')
  }
  if (
    evidence.usage?.known === false &&
    [evidence.usage.promptTokens, evidence.usage.completionTokens, evidence.usage.totalTokens].some(
      (value) => value !== null && value !== undefined
    )
  ) {
    failures.push('unknown usage was converted into a token measurement')
  }
  const attempts = evidence.steps?.flatMap((step) => step.attempts ?? []) ?? []
  const attemptIds = new Set()
  for (const attempt of attempts) {
    if (!attempt.attemptId || attemptIds.has(attempt.attemptId)) {
      failures.push('duplicate or missing attempt id')
    }
    attemptIds.add(attempt.attemptId)
  }
  const parentSummaryIds = new Set(evidence.parentSummaryAttemptIds ?? [])
  const childIds = new Set(attempts.map((attempt) => attempt.attemptId))
  for (const id of parentSummaryIds) {
    if (childIds.has(id)) {
      failures.push(`parent summary counted a child attempt twice: ${id}`)
    }
  }
  if (evidence.recovery?.automaticRetry === true) {
    failures.push('automatic retry is present')
  }
  if (evidence.recovery?.resumePreservedFailedAttempt !== true) {
    failures.push('failed attempt was not preserved on resume')
  }
  return [...new Set(failures)]
}

export function validateVerificationRecovery(record) {
  const failures = []
  if (record?.first?.verification?.status !== 'failed') {
    failures.push('first verification failure is missing')
  }
  if (record?.retry?.kind !== 'explicit-ui-retry') {
    failures.push('recovery was not an explicit UI retry')
  }
  if (record?.retry?.verification?.status !== 'passed') {
    failures.push('retry verification did not pass')
  }
  if (record?.artifact?.preservedBeforeRetry !== true) {
    failures.push('pre-retry artifact evidence was not preserved')
  }
  if (
    typeof record?.artifact?.beforeHash !== 'string' ||
    typeof record?.artifact?.hash !== 'string'
  ) {
    failures.push('artifact hashes are missing')
  }
  if (record?.retry?.lifetimeAttempts !== 2) {
    failures.push('retry did not record two lifetime attempts')
  }
  return [...new Set(failures)]
}

export function validateApprovalAdmission({
  review,
  approval,
  currentBindingDigest,
  currentRoute
}) {
  const failures = []
  if (!review?.bindingDigest || review.bindingDigest !== currentBindingDigest) {
    failures.push('review binding digest is stale')
  }
  if (approval?.bindingDigest !== currentBindingDigest) {
    failures.push('approval content is stale')
  }
  if (currentRoute?.api !== 'pi') {
    failures.push('approval route is not the native Pi adapter')
  }
  if (currentRoute?.api === 'http' || currentRoute?.runner === 'http') {
    failures.push('direct HTTP was labelled Pi')
  }
  if (currentRoute?.hostStatus && !STATUS_VOCABULARY.has(currentRoute.hostStatus)) {
    failures.push('invalid host status')
  }
  return [...new Set(failures)]
}

export function validateTransportPolicy(
  { endpoint, model, provider, retry = false, outputTokens, inputBytes },
  policy
) {
  const failures = []
  let target
  try {
    target = new URL(endpoint)
  } catch {
    failures.push('transport endpoint is not an absolute URL')
  }
  if (target && !['localhost', '127.0.0.1', '::1'].includes(target.hostname)) {
    failures.push('transport endpoint is not loopback')
  }
  if (target && target.pathname !== policy.allowedInferencePath) {
    failures.push('transport endpoint path is not allowlisted')
  }
  if (provider !== policy.provider) {
    failures.push('wrong provider was admitted')
  }
  if (model !== policy.model) {
    failures.push('wrong model was admitted')
  }
  if (retry) {
    failures.push('retry was admitted')
  }
  if (
    !Number.isSafeInteger(outputTokens) ||
    outputTokens < 0 ||
    outputTokens > policy.maxOutputTokens
  ) {
    failures.push('output token ceiling was bypassed')
  }
  if (
    !Number.isSafeInteger(inputBytes) ||
    inputBytes < 0 ||
    inputBytes > policy.maxRequestInputBytes
  ) {
    failures.push('request input ceiling was bypassed')
  }
  return [...new Set(failures)]
}

export function validateFreshCaseSet(caseResults, requiredCases) {
  const passed = new Set(
    (caseResults ?? []).filter((entry) => entry.status === 'passed').map((entry) => entry.id)
  )
  return requiredCases.filter((id) => !passed.has(id))
}

export function validateSkippedLocalSpark(skipped, expected) {
  const actual = new Set(skipped ?? [])
  return expected.filter((id) => !actual.has(id))
}
