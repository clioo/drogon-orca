export const DEFECTS = Object.freeze([
  {
    id: 'delivery-scope',
    module: 'identity.mjs',
    from: 'JSON.stringify([event.repo, event.actor, event.id])',
    to: 'event.id'
  },
  {
    id: 'sequence-watermark',
    module: 'ingest.mjs',
    from: 'event.seq <= (state.watermarks[key] ?? -1)',
    to: 'false'
  },
  {
    id: 'actor-isolation',
    module: 'identity.mjs',
    from: 'JSON.stringify([event.repo, event.actor, event.review])',
    to: 'JSON.stringify([event.repo, event.review])'
  },
  {
    id: 'lease-exclusivity',
    module: 'leases.mjs',
    from: "job.status !== 'pending'",
    to: "job.status === 'cancelled'"
  },
  {
    id: 'retry-ceiling',
    module: 'retry.mjs',
    from: 'job.attempts < maxAttempts',
    to: 'job.attempts <= maxAttempts'
  },
  {
    id: 'cancellation-terminal',
    module: 'cancel.mjs',
    from: "job.status = 'cancelled'",
    to: "job.status = 'pending'"
  },
  { id: 'lease-fencing', module: 'results.mjs', from: 'job.token !== token', to: 'false' },
  {
    id: 'interrupted-write',
    module: 'persistence.mjs',
    from: "state.revision % 2 === 0 ? 'a' : 'b'",
    to: "'a'"
  },
  {
    id: 'remote-verdict',
    module: 'connectivity.mjs',
    from: 'state.hosts[host] = verdict',
    to: "state.hosts[host] = verdict === 'unverifiable' ? 'exited' : verdict"
  },
  {
    id: 'failed-presentation',
    module: 'view.mjs',
    from: "completed: job.status === 'succeeded'",
    to: "completed: ['succeeded', 'failed'].includes(job.status)"
  }
])
