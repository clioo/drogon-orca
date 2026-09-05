import { options } from './config.mjs'
import { load, save } from './persistence.mjs'
import { ingest } from './ingest.mjs'
import { claim, sweep } from './leases.mjs'
import { complete } from './results.mjs'
import { setHost } from './connectivity.mjs'
import { project } from './view.mjs'
export function createProcessor({ store, clock, ...input }) {
  const config = options(input)
  let state = load(store)
  function transaction(action) {
    const next = structuredClone(state)
    const result = action(next)
    next.revision += 1
    save(store, next)
    state = next
    return structuredClone(result)
  }
  return {
    ingest: (event) => transaction((next) => ingest(next, event)),
    claim: (id, host = 'local') =>
      transaction((next) => claim(next, id, host, clock.now(), config)),
    complete: (id, token, result) =>
      transaction((next) => complete(next, id, token, result, clock.now(), config)),
    sweep: () => transaction((next) => sweep(next, clock.now(), config)),
    host: (host, verdict) =>
      transaction((next) => {
        setHost(next, host, verdict)
        return verdict
      }),
    view: () => project(state),
    snapshot: () => structuredClone(state)
  }
}
