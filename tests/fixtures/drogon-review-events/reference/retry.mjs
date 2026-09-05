export function failAttempt(job, error, maxAttempts) {
  job.status = job.attempts < maxAttempts ? 'pending' : 'failed'
  job.error = String(error)
  job.token = null
  job.leaseUntil = null
  job.result = null
}
