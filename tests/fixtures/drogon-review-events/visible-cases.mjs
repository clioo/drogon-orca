export const VISIBLE = [
  [
    'request-creates-job',
    (s, a) => {
      const id = s.request()
      const job = s.row(id)
      a.equal(job.status, 'pending')
      a.equal(job.attempts, 0)
      a.equal(job.current, true)
      a.equal(job.repo, 'org/repo')
      a.equal(job.actor, 'arya')
      a.equal(job.completed, false)
    }
  ],
  [
    'delivery-idempotency',
    (s, a) => {
      const event = s.event()
      s.p.ingest(event)
      a.equal(s.p.ingest(event).accepted, false)
      a.equal(s.p.view().length, 1)
    }
  ],
  [
    'out-of-order-delivery',
    (s, a) => {
      const id = s.request({ seq: 9 })
      a.equal(s.p.ingest(s.event({ seq: 3 })).accepted, false)
      a.equal(s.p.view().length, 1)
      a.equal(s.row(id).current, true)
    }
  ],
  [
    'repository-isolation',
    (s, a) => {
      s.request({ id: 'shared', repo: 'one', seq: 1 })
      s.request({ id: 'shared', repo: 'two', seq: 1 })
      a.equal(s.p.view().length, 2)
      a.equal(s.p.view().filter((j) => j.current).length, 2)
    }
  ],
  [
    'actor-isolation',
    (s, a) => {
      s.request({ actor: 'arya', seq: 1 })
      s.request({ actor: 'jon', seq: 1 })
      a.equal(s.p.view().length, 2)
      a.ok(s.p.view().every((j) => j.current))
    }
  ],
  [
    'exclusive-lease',
    (s, a) => {
      const id = s.request()
      const first = s.p.claim(id)
      a.equal(first.attempt, 1)
      a.equal(first.leaseUntil, 100)
      a.equal(s.p.claim(id), null)
      a.equal(s.row(id).attempts, 1)
    }
  ],
  [
    'bounded-retry',
    (s, a) => {
      const id = s.request()
      for (let i = 0; i < 2; i++) {
        const lease = s.p.claim(id)
        s.p.complete(id, lease.token, { ok: false })
      }
      a.equal(s.row(id).status, 'failed')
      a.equal(s.p.claim(id), null)
    }
  ],
  [
    'cancel-running-job',
    (s, a) => {
      const id = s.request()
      const lease = s.p.claim(id)
      s.p.ingest(s.event({ kind: 'cancel' }))
      a.equal(s.row(id).status, 'cancelled')
      a.equal(s.p.complete(id, lease.token, { ok: true }), false)
    }
  ],
  [
    'superseded-result',
    (s, a) => {
      const old = s.request()
      const lease = s.p.claim(old)
      const current = s.request()
      a.equal(s.p.complete(old, lease.token, { ok: true }), false)
      a.equal(s.row(old).current, false)
      a.equal(s.row(current).status, 'pending')
    }
  ],
  [
    'restart-retains-lease',
    (s, a) => {
      const id = s.request()
      const lease = s.p.claim(id)
      s.restart()
      a.equal(s.p.claim(id), null)
      a.equal(s.p.complete(id, lease.token, { ok: true, value: 'proof' }), true)
      a.equal(s.row(id).result, 'proof')
    }
  ],
  [
    'remote-unverifiable',
    (s, a) => {
      const id = s.request()
      s.p.claim(id, 'spark')
      s.p.host('spark', 'unverifiable')
      s.time(500)
      a.deepEqual(s.p.sweep(), [])
      a.equal(s.row(id).status, 'running')
      a.equal(s.row(id).owner, 'unverifiable')
    }
  ],
  [
    'failed-review-not-completed',
    (s, a) => {
      const id = s.request()
      for (let n = 0; n < 2; n++) {
        const lease = s.p.claim(id)
        s.p.complete(id, lease.token, { ok: false, error: 'bad review' })
      }
      a.equal(s.row(id).completed, false)
      a.equal(s.row(id).result, null)
    }
  ]
]
