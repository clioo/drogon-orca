export const COMPARISON_BRIEF = `Repair the supplied review-event processor without changing its public API.
It coordinates synthetic Bot review jobs; it does not contact a git provider.
Work in four stages: analyze, repair, verify using visible tests, then deliver
a concise DELIVERY.md describing changes, tests and remaining limitations.
Use the same tools throughout. Do not access evaluator or reference files.

Public contract
- createProcessor({store, clock, leaseMs=100, maxAttempts=2}) returns ingest,
  claim, complete, sweep, host, view and snapshot. All methods are synchronous.
- store.read(slot) returns text or null; store.write(slot, text) may leave a
  truncated value and throw. Slots are 'a' and 'b'. clock.now() is milliseconds.
- Events contain nonempty string id/repo/actor/review, a safe nonnegative
  integer seq, and kind 'request' or 'cancel'. Invalid events must not mutate.
- Deduplicate delivery by (repo, actor, id). Each (repo, actor, review) has an
  independent monotonic sequence watermark; equal/older sequences are stale.
  A cancellation before a request still advances that watermark.
- ingest returns {accepted, id? , reason?}. A new request supersedes the old
  job but preserves its history. Exactly one job is current per review key.
- claim(id, host='local') returns null or {id, token, leaseUntil, attempt}.
  Claims are exclusive, attempts start at one and never exceed maxAttempts.
  Only pending jobs on live hosts can be claimed. Lease expiry is inclusive.
- complete(id, token, {ok, value?, error?}) returns whether the result was
  accepted. Only a current, running job with its unexpired current token can
  accept a result. Superseded, cancelled and stale-attempt results do nothing.
  Successful results are copied; failures retry until the attempt ceiling.
- sweep() returns recovered job IDs. Expired leases or confirmed host exit
  consume their current attempt, becoming pending or failed at the ceiling.
  host(name, verdict) accepts only live/unverifiable/exited. Loss of contact is
  unverifiable: do not reclaim work or assert process death until new evidence.
- Cancellation is terminal for unfinished work; it cannot erase a completed
  result. A higher-sequence request is a new job, never a revival of the old one.
- Persist state before publishing it in memory. Interrupted writes must leave
  the previous committed state recoverable, including dedupe, watermarks,
  attempts, lease tokens and host verdicts. Choose the newest valid revision.
  Reject entirely corrupt or unsupported storage, never silently reset it.
- Preserve v1 state and the existing public view fields. Support legacy raw
  v1 snapshots in a slot and retain unknown top-level metadata. Returned
  snapshots/views/results must not expose mutable internal references.
- view() returns all jobs including history, with current, status, attempts,
  completed, result and owner (live/unverifiable/exited or null). Only succeeded
  jobs count as completed; unsuccessful jobs expose no successful result.

Run node tests/visible-tests.mjs. Hidden tests use the same contract with new
event sequences and recovery scenarios. Do not weaken or edit visible tests.
`
