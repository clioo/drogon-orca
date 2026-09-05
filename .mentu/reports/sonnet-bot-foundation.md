# Bot Reactive Dispatch Foundation — Corrections (Sonnet)

Status: Foundation-only library code. Not wired into production storage, event adapters, or UI.
No listeners, no scheduler, no model/API calls were added.

## Files

- `src/main/bots/bot-reactive-dispatch-types.ts` (new) — public contract types only (event,
  config, receipt, repository, gateway, result shapes). No runtime logic.
- `src/main/bots/bot-reactive-dispatch-validation.ts` (new) — pure validation/normalization
  helpers: untrusted-input guards, mention/provider normalization, the delimiter-safe key
  builder, and the timeout-override validator.
- `src/main/bots/bot-reactive-dispatch.ts` (rewritten) — `BotReactiveDispatchService`,
  `createDeterministicDispatchReceipt`, and a re-export of the full public surface so
  `from './bot-reactive-dispatch'` remains the single import path.
- `src/main/bots/bot-reactive-dispatch.test.ts` (rewritten) — 27 focused Vitest cases.
- This report.

The prior worker's file was a single 367-line file that already violated the repo's hard
`max-lines` (300) oxlint rule and used `interface` where `consistent-type-definitions` requires
`type`. Per the coordinator's explicit authorization to split `bot-reactive-dispatch-*.ts` domain
modules, the fix is a real split by concern (types / validation / service), not identifier
shortening or comment stripping. All four files are well inside their limits: 121, 146, 283 (cap
300), and 487 (cap 800) lines respectively.

## Corrections applied, mapped to the required list

1. **Delimiter-safe identity, bot isolation, opaque case preservation.**
   `normalizeBotReactiveEventKey(botId, provider, repositoryId, responsibilityId, eventId)` now
   returns `JSON.stringify([...])` (no pipe-joined string), takes `botId` so two bots configured
   against the same responsibility/event can never collide, and no longer lowercases
   `repositoryId`/`eventId` — only `provider` (a small, code-owned vocabulary) is normalized.
   Repository-scope matching (`repositoryIds.includes(event.repositoryId)`) is likewise exact,
   case-sensitive equality; provider-specific casing is left to the caller normalizing the event,
   not this generic boundary.

2. **Untrusted runtime config/event validation.** `isValidEvent`/`isValidConfig` in
   `bot-reactive-dispatch-validation.ts` check: `event`/`config` are plain objects (guards a
   null/primitive event or config passed despite the static type — added after coordinator
   review), `botId`/`responsibilityId`/`configIdentity`/`trigger`/`provider`/`eventId`/`repositoryId`
   are non-empty trimmed strings, `enabled`/`tested`/`authenticated` are checked with
   `typeof ... === 'boolean'`/`=== true` (not merely truthy), `mentions`/`repositoryIds`/
   `mentionHandles` are real arrays, and `repositoryIds`/`mentionHandles` must be **non-empty**.
   A further fix from coordinator review: a mention handle that normalizes to empty after
   stripping `@`/whitespace (e.g. `"@"`, `"  "`) is rejected — a raw-nonempty-but-semantically-empty
   handle could otherwise create an accidental "matches everything" hole identical in effect to
   an empty filter.

3. **Admission storage failure → explicit failure, zero gateway calls.** A new
   `{ kind: 'storage_failed'; reason }` result carries no receipt (nothing was persisted, so
   nothing is fabricated to look like a stored receipt). Verified by test with zero
   `gateway.dispatch` calls.

4. **Attempt persisted before gateway invocation; failure there stays zero-gateway-calls.**
   After admission, the service persists an incremented `attempts` patch *before* calling the
   gateway. If that patch throws, the result is `{ kind: 'failed', ... }` referencing the real
   (already-persisted, still-pending) receipt, and the gateway is never called. Verified by test.

5. **Session ack / host verdict validation; ambiguity, not false negatives.** The gateway ack's
   `sessionId` must be a non-empty trimmed string and `hostObservation` must be exactly
   `'live' | 'unverifiable' | 'exited'`. A missing/malformed ack, an async gateway rejection, and
   (after coordinator review) a **synchronous** gateway throw are all folded into the same
   `ambiguous` path — none of them is treated as proof the remote session never started. The
   synchronous-throw case is normalized via `Promise.resolve().then(() => this.gateway.dispatch(...))`
   so a badly-behaved gateway can never turn `dispatch()` into a rejected promise (it must always
   resolve with a `BotReactiveDispatchResult`).

6. **Preserve real evidence when post-ack persistence fails.** A shared `patchOrFallback` helper
   tries the durable patch and, on failure, returns the same evidence (`sessionId`,
   `hostObservation: 'live'`, `state: 'dispatched'`) merged in memory rather than clearing it or
   silently reporting failure. The result carries `persisted: false` so a caller can tell durable
   state apart from best-effort evidence. A retried dispatch for the same event still does not
   re-invoke the gateway (verified by test).

7. **Finite positive default timeout; validated override; no TTL-based auto-retry.**
   `DEFAULT_BOT_REACTIVE_DISPATCH_TIMEOUT_MS = 30_000`; the constructor throws for any
   `dispatchTimeoutMs` that is not finite and positive (0, negative, `NaN`, `Infinity` all
   rejected, tested). `classifyExisting` never re-dispatches a pending/ambiguous receipt no matter
   how much time has elapsed (tested with `now()` jumped to `Number.MAX_SAFE_INTEGER / 2`).
   Reconciling an ambiguous receipt is explicitly left to the owning execution host's evidence —
   this library does not attempt it.

8. **Typed mocks, union narrowing, and required test scenarios.** All gateway mocks use
   `vi.fn<BotReactiveSessionGateway['dispatch']>()` (the current Vitest single-type-parameter
   form, not the old `[Params, ReturnType]` form). Result narrowing uses `result.kind === '…'`
   checks before touching kind-specific fields throughout. Coverage (27 tests): filter rejects
   (disabled/scope), 11-case malformed-input matrix (null/primitive event or config, non-boolean
   `enabled`, non-array mentions, empty `repositoryIds`/`mentionHandles`, empty-normalizing
   handles, whitespace-only ids), deterministic-key case/bot/responsibility/repo differentiation,
   cross-bot isolation, concurrent duplicate delivery, pre-dispatch storage failure (admission),
   pre-dispatch storage failure (attempt persist), ambiguous timeout + no duplicate retry, no
   TTL-based retry, late ack after timeout is a no-op, malformed ack, invalid hostObservation
   verdict, async gateway rejection, **synchronous gateway throw**, post-ack persistence failure
   (evidence preserved), invalid timeout overrides, and the default timeout's finiteness.

## Command results (this session)

- `pnpm exec vitest run --config config/vitest.config.ts src/main/bots/bot-reactive-dispatch.test.ts`
  → **27 passed, 0 failed**.
- `tsc --noEmit -p config/tsconfig.node.json` → **0 errors** (full node typecheck, not just this
  module).
- `oxlint` on all four files → **clean** (no `max-lines`, no `consistent-type-definitions`, no
  other findings).
- `oxfmt --write` applied to all four files.
- Did not run the full `pnpm lint` (includes unrelated slow project-wide checks) or full
  `pnpm test`; ran the scoped commands above per the task's "focused" instruction.

## Remaining integration gaps (unchanged from the original foundation)

- No real `BotReactiveDispatchReceiptRepository` or `BotReactiveSessionGateway` implementation —
  both remain interfaces exercised only by in-memory test fakes. No Store schema/migration.
- No event adapter/listener wiring, no scheduler, no UI. `BotReactiveNormalizedEvent.authenticated`
  is still the caller's contract to fulfill before calling `dispatch()`.
- Reconciliation of `ambiguous` receipts against the owning execution host (per
  `docs/reference/ssh-execution-boundary.md`) is intentionally out of scope here and unimplemented.
