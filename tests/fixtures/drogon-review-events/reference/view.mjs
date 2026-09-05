import { hostVerdict } from './connectivity.mjs'
export function project(state) {
  return Object.values(state.jobs)
    .map((job) => ({
      id: job.id,
      repo: job.repo,
      actor: job.actor,
      review: job.review,
      sequence: job.sequence,
      status: job.status,
      attempts: job.attempts,
      completed: job.status === 'succeeded',
      result: job.status === 'succeeded' ? structuredClone(job.result) : null,
      owner: job.host ? hostVerdict(state, job.host) : null,
      current: state.latest[job.key] === job.id
    }))
    .sort((a, b) => a.id.localeCompare(b.id))
}
