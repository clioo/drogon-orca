import { createHash } from 'node:crypto'
import { emptyState, restoreState } from './state.mjs'
const digest = (payload) => createHash('sha256').update(payload).digest('hex')
function decode(raw) {
  if (!raw) {
    return null
  }
  try {
    const envelope = JSON.parse(raw)
    if (envelope.version === 1) {
      return restoreState(envelope)
    }
    if (envelope.format !== 1 || digest(envelope.payload) !== envelope.sha256) {
      return null
    }
    return restoreState(JSON.parse(envelope.payload))
  } catch {
    return null
  }
}
export function load(store) {
  const raw = [store.read('a'), store.read('b')]
  const valid = raw
    .map(decode)
    .filter(Boolean)
    .sort((a, b) => b.revision - a.revision)
  if (valid.length) {
    return valid[0]
  }
  if (raw.some(Boolean)) {
    throw new Error('No recoverable state')
  }
  return emptyState()
}
export function save(store, state) {
  const payload = JSON.stringify(state)
  const envelope = JSON.stringify({ format: 1, payload, sha256: digest(payload) })
  store.write(state.revision % 2 === 0 ? 'a' : 'b', envelope)
}
