export function cancelJob(job, reason = 'cancelled') {
  if (!job || ['succeeded', 'failed', 'cancelled'].includes(job.status)) {
    return false
  }
  job.status = 'cancelled'
  job.reason = reason
  job.token = null
  job.leaseUntil = null
  return true
}
