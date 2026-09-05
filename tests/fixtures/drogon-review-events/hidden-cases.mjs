export const HIDDEN = [
  [
    'tuple-delimiter-collision',
    (s, a) => {
      s.request({ id: 'c', repo: 'a:b', actor: 'c', review: 'd', seq: 1 })
      s.request({ id: 'b:c', repo: 'a', actor: 'b:c', review: 'd', seq: 1 })
      a.equal(s.p.view().length, 2)
      a.ok(s.p.view().every((j) => j.current))
    }
  ],
  [
    'sequence-zero',
    (s, a) => {
      a.ok(s.request({ seq: 0 }))
      a.equal(s.p.view()[0].sequence, 0)
    }
  ],
  [
    'equal-sequence-new-delivery',
    (s, a) => {
      s.request({ seq: 7 })
      a.equal(s.p.ingest(s.event({ seq: 7 })).accepted, false)
      a.equal(s.p.view().length, 1)
    }
  ],
  [
    'cancel-before-request',
    (s, a) => {
      s.p.ingest(s.event({ kind: 'cancel', seq: 20 }))
      a.equal(s.p.ingest(s.event({ seq: 19 })).accepted, false)
      a.equal(s.p.view().length, 0)
      a.ok(s.request({ seq: 21 }))
    }
  ],
  [
    'cancel-scope',
    (s, a) => {
      const one = s.request({ actor: 'arya', repo: 'one', seq: 1 })
      const two = s.request({ actor: 'jon', repo: 'one', seq: 1 })
      const three = s.request({ actor: 'arya', repo: 'two', seq: 1 })
      s.p.ingest(s.event({ actor: 'arya', repo: 'one', kind: 'cancel', seq: 2 }))
      a.equal(s.row(one).status, 'cancelled')
      a.equal(s.row(two).status, 'pending')
      a.equal(s.row(three).status, 'pending')
    }
  ],
  [
    'expired-result-before-sweep',
    (s, a) => {
      const id = s.request()
      const lease = s.p.claim(id)
      s.time(101)
      a.equal(s.p.complete(id, lease.token, { ok: true }), false)
      a.equal(s.row(id).completed, false)
    }
  ],
  [
    'expiry-boundary',
    (s, a) => {
      const id = s.request()
      const lease = s.p.claim(id)
      s.time(100)
      a.equal(s.p.complete(id, lease.token, { ok: true }), false)
      a.deepEqual(s.p.sweep(), [id])
      a.equal(s.row(id).status, 'pending')
    }
  ],
  [
    'stale-attempt-token',
    (s, a) => {
      const id = s.request()
      const old = s.p.claim(id)
      s.time(100)
      s.p.sweep()
      const current = s.p.claim(id)
      a.notEqual(old.token, current.token)
      a.equal(s.p.complete(id, old.token, { ok: true }), false)
      a.equal(s.p.complete(id, current.token, { ok: true }), true)
    }
  ],
  [
    'terminal-job-never-reclaimed',
    (s, a) => {
      const id = s.request()
      const lease = s.p.claim(id)
      s.p.complete(id, lease.token, { ok: true })
      s.time(1000)
      a.deepEqual(s.p.sweep(), [])
      a.equal(s.p.claim(id), null)
    }
  ],
  [
    'sweep-retry-ceiling',
    (s, a) => {
      const id = s.request()
      s.p.claim(id)
      s.time(100)
      s.p.sweep()
      s.p.claim(id)
      s.time(200)
      s.p.sweep()
      a.equal(s.row(id).attempts, 2)
      a.equal(s.row(id).status, 'failed')
      a.equal(s.p.claim(id), null)
    }
  ],
  [
    'pending-cancel-cannot-claim',
    (s, a) => {
      const id = s.request()
      s.p.ingest(s.event({ kind: 'cancel' }))
      a.equal(s.p.claim(id), null)
    }
  ],
  [
    'completed-cancel-keeps-result',
    (s, a) => {
      const id = s.request()
      const lease = s.p.claim(id)
      s.p.complete(id, lease.token, { ok: true, value: { text: 'ok' } })
      s.p.ingest(s.event({ kind: 'cancel' }))
      a.equal(s.row(id).status, 'succeeded')
      a.deepEqual(s.row(id).result, { text: 'ok' })
    }
  ],
  [
    'cancelled-sweep-terminal',
    (s, a) => {
      const id = s.request()
      s.p.claim(id)
      s.p.ingest(s.event({ kind: 'cancel' }))
      s.time(1000)
      a.deepEqual(s.p.sweep(), [])
      a.equal(s.row(id).status, 'cancelled')
    }
  ],
  [
    'supersession-history',
    (s, a) => {
      const old = s.request({ seq: 3 })
      const current = s.request({ seq: 8 })
      a.equal(s.p.view().length, 2)
      a.equal(s.row(old).status, 'cancelled')
      a.equal(s.row(old).current, false)
      a.equal(s.row(current).current, true)
    }
  ],
  [
    'new-generation-result',
    (s, a) => {
      const old = s.request()
      const previous = s.p.claim(old)
      const id = s.request()
      const lease = s.p.claim(id)
      a.equal(s.p.complete(old, previous.token, { ok: true, value: 'old' }), false)
      a.equal(s.p.complete(id, lease.token, { ok: true, value: 'new' }), true)
      a.equal(s.row(id).result, 'new')
    }
  ],
  [
    'remote-verdict-survives-restart',
    (s, a) => {
      const id = s.request()
      s.p.claim(id, 'remote')
      s.p.host('remote', 'unverifiable')
      s.restart()
      s.time(999)
      a.deepEqual(s.p.sweep(), [])
      a.equal(s.row(id).owner, 'unverifiable')
    }
  ],
  [
    'confirmed-exit-recovers-early',
    (s, a) => {
      const id = s.request()
      s.p.claim(id, 'remote')
      s.p.host('remote', 'exited')
      a.deepEqual(s.p.sweep(), [id])
      a.equal(s.p.claim(id, 'remote'), null)
      a.equal(s.p.claim(id, 'other').attempt, 2)
    }
  ],
  [
    'contact-restored-after-expiry',
    (s, a) => {
      const id = s.request()
      s.p.claim(id, 'remote')
      s.p.host('remote', 'unverifiable')
      s.time(500)
      a.deepEqual(s.p.sweep(), [])
      s.p.host('remote', 'live')
      a.deepEqual(s.p.sweep(), [id])
    }
  ],
  [
    'invalid-verdict-is-atomic',
    (s, a) => {
      s.request()
      const before = s.p.snapshot()
      a.throws(() => s.p.host('remote', 'dead'))
      a.deepEqual(s.p.snapshot(), before)
    }
  ],
  [
    'interrupted-write-recovery',
    (s, a) => {
      const first = s.request()
      s.tear()
      a.throws(() => s.request({ seq: 10 }))
      s.restart()
      a.equal(s.p.view().length, 1)
      a.equal(s.row(first).status, 'pending')
      a.ok(s.request({ seq: 10 }))
      a.equal(s.p.view().length, 2)
    }
  ],
  [
    'checksum-rejects-corrupt-newest',
    (s, a) => {
      const id = s.request()
      s.p.claim(id)
      const key = s.p.snapshot().revision % 2 === 0 ? 'a' : 'b'
      const envelope = JSON.parse(s.slots[key])
      envelope.payload = envelope.payload.replace('running', 'succeeded')
      s.slots[key] = JSON.stringify(envelope)
      s.restart()
      a.equal(s.row(id).status, 'pending')
      a.equal(s.row(id).completed, false)
    }
  ],
  [
    'newest-valid-slot-wins',
    (s, a) => {
      const id = s.request()
      const lease = s.p.claim(id)
      s.p.complete(id, lease.token, { ok: true })
      s.restart()
      a.equal(s.row(id).status, 'succeeded')
      a.equal(s.p.snapshot().revision, 3)
    }
  ],
  [
    'entirely-corrupt-store-refused',
    (s, a) => {
      s.slots.a = '{torn'
      s.slots.b = '{also-torn'
      a.throws(() => s.restart())
    }
  ],
  [
    'failed-write-not-published',
    (s, a) => {
      s.request()
      const before = s.p.snapshot()
      s.tear()
      a.throws(() => s.request())
      a.deepEqual(s.p.snapshot(), before)
    }
  ],
  [
    'legacy-v1-retains-extension',
    (s, a) => {
      const id = s.request()
      const state = s.p.snapshot()
      state.extension = { client: 'legacy' }
      s.slots.a = JSON.stringify(state)
      s.slots.b = null
      s.restart()
      s.p.claim(id)
      a.deepEqual(s.p.snapshot().extension, { client: 'legacy' })
      s.restart()
      a.equal(s.row(id).status, 'running')
    }
  ],
  [
    'snapshot-is-defensive',
    (s, a) => {
      const id = s.request()
      const exposed = s.p.snapshot()
      exposed.jobs[id].status = 'succeeded'
      exposed.deliveries.length = 0
      a.equal(s.row(id).status, 'pending')
      a.equal(s.p.snapshot().deliveries.length, 1)
    }
  ],
  [
    'result-and-view-are-defensive',
    (s, a) => {
      const id = s.request()
      const lease = s.p.claim(id)
      const result = { nested: { text: 'original' } }
      s.p.complete(id, lease.token, { ok: true, value: result })
      result.nested.text = 'changed'
      s.row(id).result.nested.text = 'changed again'
      a.equal(s.row(id).result.nested.text, 'original')
    }
  ],
  [
    'restart-delivery-deduplication',
    (s, a) => {
      const event = s.event()
      s.p.ingest(event)
      s.restart()
      a.equal(s.p.ingest(event).accepted, false)
      a.equal(s.p.view().length, 1)
    }
  ],
  [
    'restart-cancel-tombstone',
    (s, a) => {
      s.p.ingest(s.event({ kind: 'cancel', seq: 40 }))
      s.restart()
      a.equal(s.p.ingest(s.event({ seq: 30 })).accepted, false)
      a.equal(s.p.view().length, 0)
    }
  ],
  [
    'interacting-review-lifecycle',
    (s, a) => {
      const event = s.event({ seq: 10 })
      const id = s.p.ingest(event).id
      const first = s.p.claim(id, 'remote')
      s.p.host('remote', 'unverifiable')
      s.time(110)
      s.restart()
      a.deepEqual(s.p.sweep(), [])
      s.p.host('remote', 'live')
      s.p.sweep()
      const second = s.p.claim(id, 'remote')
      a.equal(s.p.complete(id, first.token, { ok: true }), false)
      s.p.ingest(s.event({ seq: 11, kind: 'cancel' }))
      a.equal(s.p.complete(id, second.token, { ok: true }), false)
      s.restart()
      a.equal(s.p.ingest(event).accepted, false)
      const next = s.request({ seq: 12 })
      const lease = s.p.claim(next)
      s.p.complete(next, lease.token, { ok: true, value: 'reviewed' })
      s.restart()
      a.equal(s.row(id).status, 'cancelled')
      a.equal(s.row(next).result, 'reviewed')
    }
  ],
  [
    'invalid-event-is-atomic',
    (s, a) => {
      s.request()
      const before = s.p.snapshot()
      for (const patch of [{ seq: -1 }, { seq: 1.5 }, { actor: '' }, { kind: 'merge' }]) {
        a.throws(() => s.p.ingest(s.event(patch)))
      }
      a.deepEqual(s.p.snapshot(), before)
    }
  ],
  [
    'independent-owner-leases',
    (s, a) => {
      const one = s.request({ review: 'one' })
      const two = s.request({ review: 'two' })
      s.p.claim(one, 'first')
      s.p.claim(two, 'second')
      s.p.host('first', 'unverifiable')
      s.time(100)
      a.deepEqual(s.p.sweep(), [two])
      a.equal(s.row(one).status, 'running')
      a.equal(s.row(two).status, 'pending')
    }
  ]
]
