export const COMPARISON_POLICY = Object.freeze({
  schemaVersion: 1,
  maxRequestsPerArm: 128,
  maxConcurrent: 1,
  maxRetries: 0,
  maxOutputTokens: 8192,
  maxRequestInputBytes: 96 * 1024,
  maxCumulativeInputBytes: 12 * 1024 * 1024,
  maxDurationMs: 90 * 60 * 1000,
  maxTotalRequests: 257,
  model: 'qwen3.6-35b-a3b-nvfp4-fast',
  provider: 'spark'
})

export const COMPARISON_PHASES = Object.freeze(['prepare', 'baseline', 'mentu', 'report', 'verify'])

export function assertComparisonPolicy(policy = COMPARISON_POLICY) {
  if (
    policy.schemaVersion !== 1 ||
    policy.maxRequestsPerArm !== 128 ||
    policy.maxTotalRequests !== 257
  ) {
    throw new Error('Comparison smoke budget was changed.')
  }
  if (policy.maxConcurrent !== 1 || policy.maxRetries !== 0) {
    throw new Error('Comparison requires one worker and zero retries.')
  }
  if (
    policy.maxOutputTokens !== 8192 ||
    policy.maxRequestInputBytes !== 96 * 1024 ||
    policy.maxCumulativeInputBytes !== 12 * 1024 * 1024 ||
    policy.maxDurationMs !== 90 * 60 * 1000
  ) {
    throw new Error('Comparison budget does not match the declared policy.')
  }
  if (policy.provider !== 'spark' || policy.model !== COMPARISON_POLICY.model) {
    throw new Error('Comparison route is not pinned to the approved Spark model.')
  }
  return policy
}
