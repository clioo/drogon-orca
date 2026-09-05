import { failAttempt } from './retry.mjs'
export function complete(state, id, token, outcome, now, config) {
  const job = state.jobs[id]
  if (!job || job.status !== 'running') {
    return false
  }
  if (state.latest[job.key] !== id || job.token !== token || now >= job.leaseUntil) {
    return false
  }
  if (!outcome || typeof outcome.ok !== 'boolean') {
    throw new Error('Invalid outcome')
  }
  if (!outcome.ok) {
    failAttempt(job, outcome.error ?? 'review failed', config.maxAttempts)
  } else {
    job.status = 'succeeded'
    job.result = structuredClone(outcome.value ?? null)
    job.token = null
    job.leaseUntil = null
  }
  return true
}
