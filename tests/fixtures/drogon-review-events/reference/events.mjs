export function validateEvent(event) {
  if (!event || !['request', 'cancel'].includes(event.kind)) {
    throw new Error('Invalid event kind')
  }
  for (const field of ['id', 'repo', 'actor', 'review']) {
    if (typeof event[field] !== 'string' || !event[field].trim()) {
      throw new Error(`Invalid ${field}`)
    }
  }
  if (!Number.isSafeInteger(event.seq) || event.seq < 0) {
    throw new Error('Invalid event sequence')
  }
  return structuredClone(event)
}
