import type { MentuOperationStatus } from './mentu-run-contract'

export function classifyMentuRunStatus(
  outcome: string | undefined,
  hasWarnings = false
): MentuOperationStatus {
  if (outcome === 'running') {
    return 'running'
  }
  if (outcome === 'failed') {
    return 'failed'
  }
  if (outcome === 'warn_bookkeeping' || hasWarnings) {
    return 'warning'
  }
  if (outcome === 'ok') {
    return 'successful'
  }
  return 'invalid'
}
