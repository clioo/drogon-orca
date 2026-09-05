export function scenario(createProcessor, input = {}) {
  const slots = { a: null, b: null }
  let now = 0
  let tear = false
  const store = {
    read: (key) => slots[key],
    write: (key, value) => {
      slots[key] = tear ? value.slice(0, Math.floor(value.length / 2)) : value
      if (tear) {
        tear = false
        throw new Error('simulated interrupted write')
      }
    }
  }
  const config = { store, clock: { now: () => now }, ...input }
  let processor = createProcessor(config)
  let next = 0
  return {
    get p() {
      return processor
    },
    slots,
    restart: () => {
      processor = createProcessor(config)
      return processor
    },
    time: (value) => {
      now = value
    },
    tear: () => {
      tear = true
    },
    event: (patch = {}) => ({
      id: `delivery-${++next}`,
      repo: 'org/repo',
      actor: 'arya',
      review: '42',
      seq: next,
      kind: 'request',
      ...patch
    }),
    request(patch = {}) {
      return processor.ingest(this.event(patch)).id
    },
    row: (id) => processor.view().find((job) => job.id === id)
  }
}
