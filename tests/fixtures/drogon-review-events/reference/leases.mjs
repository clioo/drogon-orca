import { hostVerdict } from './connectivity.mjs'
import { failAttempt } from './retry.mjs'
export function claim(state, id, host, now, config) {
  const job = state.jobs[id]
  if (!job || job.status !== 'pending' || hostVerdict(state, host) !== 'live') {
    return null
  }
  if (job.attempts >= config.maxAttempts) {
    return null
  }
  job.attempts += 1
  job.status = 'running'
  job.host = host
  job.token = JSON.stringify([id, job.attempts])
  job.leaseUntil = now + config.leaseMs
  return { id, token: job.token, leaseUntil: job.leaseUntil, attempt: job.attempts }
}
export function sweep(state, now, config) {
  const recovered = []
  for (const job of Object.values(state.jobs)) {
    if (job.status !== 'running') {
      continue
    }
    const verdict = hostVerdict(state, job.host)
    if (verdict === 'unverifiable') {
      continue
    }
    if (verdict === 'exited' || now >= job.leaseUntil) {
      failAttempt(job, 'lease lost', config.maxAttempts)
      recovered.push(job.id)
    }
  }
  return recovered
}
