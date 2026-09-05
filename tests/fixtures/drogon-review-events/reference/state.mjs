export function emptyState() {
  return {
    version: 1,
    revision: 0,
    deliveries: [],
    watermarks: {},
    latest: {},
    jobs: {},
    hosts: {}
  }
}
export function restoreState(value) {
  if (value?.version !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0) {
    throw new Error('Unsupported state')
  }
  for (const key of ['watermarks', 'latest', 'jobs', 'hosts']) {
    if (!value[key] || typeof value[key] !== 'object' || Array.isArray(value[key])) {
      throw new Error(`Invalid state ${key}`)
    }
  }
  if (!Array.isArray(value.deliveries)) {
    throw new Error('Invalid deliveries')
  }
  return structuredClone(value)
}
