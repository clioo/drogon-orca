export function setHost(state, host, verdict) {
  if (!['live', 'unverifiable', 'exited'].includes(verdict)) {
    throw new Error('Invalid host verdict')
  }
  state.hosts[host] = verdict
}
export const hostVerdict = (state, host) => state.hosts[host] ?? 'live'
