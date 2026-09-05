import { reviewKey, deliveryKey, jobId } from './identity.mjs'
import { validateEvent } from './events.mjs'
import { cancelJob } from './cancel.mjs'
export function ingest(state, raw) {
  const event = validateEvent(raw)
  const delivery = deliveryKey(event)
  if (state.deliveries.includes(delivery)) {
    return { accepted: false, reason: 'duplicate' }
  }
  state.deliveries.push(delivery)
  const key = reviewKey(event)
  if (event.seq <= (state.watermarks[key] ?? -1)) {
    return { accepted: false, reason: 'stale' }
  }
  state.watermarks[key] = event.seq
  cancelJob(state.jobs[state.latest[key]], event.kind === 'cancel' ? 'cancelled' : 'superseded')
  if (event.kind === 'cancel') {
    return { accepted: true, id: state.latest[key] ?? null }
  }
  const id = jobId(key, event.seq)
  state.jobs[id] = {
    id,
    key,
    repo: event.repo,
    actor: event.actor,
    review: event.review,
    sequence: event.seq,
    status: 'pending',
    attempts: 0,
    token: null,
    leaseUntil: null,
    host: null,
    result: null
  }
  state.latest[key] = id
  return { accepted: true, id }
}
