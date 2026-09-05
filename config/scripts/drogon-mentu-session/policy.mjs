export const SESSION_POLICY = Object.freeze({
  schemaVersion: 1,
  provider: 'spark',
  model: 'qwen3.6-35b-a3b-nvfp4-fast',
  maxRequests: 16,
  maxConcurrent: 1,
  maxRetries: 0,
  maxOutputTokens: 2048,
  maxRequestInputBytes: 64 * 1024,
  maxCumulativeInputBytes: 1024 * 1024,
  deadlineMs: 20 * 60 * 1000,
  allowedInferencePath: '/v1/chat/completions',
  allowedModelPath: '/v1/models'
})

export const DETERMINISTIC_CASES = Object.freeze([
  'unit-validators',
  'budget-enforcement',
  'runtime-lock-and-pi-isolation',
  'provider-and-credentials-isolation',
  'unknown-json-and-cycles',
  'approval-content-admission',
  'duplicate-and-concurrency-recovery',
  'runtime-absent-and-quarantine',
  'verification-failure-and-ui-retry',
  'panel-tab-shared-state',
  'session-reload-restart-isolation',
  'theme-keyboard-narrow-layout',
  'remote-disconnect-and-status-vocabulary',
  'focused-ui-tests',
  'typecheck-and-quality',
  'desktop-build-and-electron-cdp'
])

export const LIVE_CASES = Object.freeze([
  'spark-health-and-exact-model',
  'counted-chat-probe',
  'real-pi-probe',
  'ui-launched-mentu-read-only-tool',
  'panel-tab-run-identity',
  'deterministic-artifact-verification'
])

export const SKIPPED_LOCAL_SPARK = Object.freeze([
  'load-stress',
  'max-context',
  'long-running-recovery',
  'quality-comparison'
])

export function assertSessionPolicy(policy = SESSION_POLICY) {
  const integerKeys = [
    'maxRequests',
    'maxConcurrent',
    'maxRetries',
    'maxOutputTokens',
    'maxRequestInputBytes',
    'maxCumulativeInputBytes',
    'deadlineMs'
  ]
  for (const key of integerKeys) {
    if (!Number.isSafeInteger(policy[key]) || policy[key] < 0) {
      throw new Error(`Invalid session policy value: ${key}`)
    }
  }
  if (policy.maxConcurrent !== 1 || policy.maxRetries !== 0) {
    throw new Error('The session acceptance policy requires one worker and zero retries.')
  }
  if (policy.maxRequests !== 16 || policy.maxOutputTokens !== 2048) {
    throw new Error('The session acceptance policy must use the declared live ceiling.')
  }
  if (policy.maxRequestInputBytes !== 64 * 1024 || policy.maxCumulativeInputBytes !== 1024 * 1024) {
    throw new Error('The session acceptance policy must use the declared input ceiling.')
  }
  if (policy.deadlineMs !== 20 * 60 * 1000 || policy.allowedInferencePath !== '/v1/chat/completions' || policy.allowedModelPath !== '/v1/models') {
    throw new Error('The session acceptance policy must use the declared deadline and routes.')
  }
  if (policy.provider !== 'spark' || policy.model !== SESSION_POLICY.model) {
    throw new Error('The session acceptance policy is not pinned to the approved Spark model.')
  }
  return policy
}
