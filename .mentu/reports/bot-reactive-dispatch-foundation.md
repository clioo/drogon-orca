# Bot Reactive Dispatch Foundation (Non-wired)

Status: Foundation-only. This is **not wired into production services/UI** yet.

## Files changed

- `src/main/bots/bot-reactive-dispatch.ts`
- `src/main/bots/bot-reactive-dispatch.test.ts`
- `.mentu/reports/bot-reactive-dispatch-foundation.md`

## Implemented contract surfaces

### Repository interface
- `BotReactiveDispatchReceiptRepository`
  - `admit(input: BotReactiveDispatchAdmissionRequest): Promise<BotReactiveDispatchAdmissionResult>`
  - `patchReceipt(id, patch): Promise<BotReactiveDispatchReceipt>`
  - `getById(id): Promise<BotReactiveDispatchReceipt | null>`
- `BotReactiveDispatchReceipt`
  - fields include deterministic `eventKey`, `dispatchGatewayIdempotencyKey`, `state`, `attempts`, `sessionId`, `hostObservation`, `failureReason`.
- `BotReactiveDispatchAdmissionRequest`
  - includes `event`, `config`, normalized/scoped `eventKey`, `dispatchGatewayIdempotencyKey`, `now`.

### Gateway interface
- `BotReactiveSessionGateway`
  - `dispatch(input: BotReactiveDispatchGatewayCreate): Promise<BotReactiveDispatchGatewayAck>`
- `BotReactiveDispatchGatewayCreate`
  - includes `provider`, `repositoryId`, `trigger`, `eventId`, `botId`, `responsibilityId`, `configIdentity`, `dispatchGatewayIdempotencyKey`.
- `BotReactiveDispatchGatewayAck`
  - requires `sessionId` and `hostObservation`.

## Behavior covered

- Deterministic admission filtering:
  - provider/trigger/repo scope/mention scope + enabled + tested + authenticated event.
- Deterministic event key:
  - `${provider}|${repositoryId}|${responsibilityId}|${eventId}` with provider/repo normalization.
- Durable-first intent:
  - admit creates persisted pending receipt before gateway dispatch.
  - second/replayed calls consult receipt and do not dispatch duplicates for same key.
- Out-of-scope/invalid events are ignored with no dispatch.
- Timeout produces `in_progress`/`ambiguous` and keeps non-final state for retry/recovery.
- Missing `sessionId` from gateway ack or gateway failures are actionable failures, never success.
- No-contact outcomes use `hostObservation: 'unverifiable'`.
- `dispatch` returns explicit `failed`, `ignored`, `in_progress`, `already_dispatched`, `dispatched`.

## Targeted test results (Vitest)

- Command: `PATH=/Users/carlos/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Users/carlos/.npm/_npx/dcaed4a5e34df4a1/node_modules/.bin:/opt/homebrew/bin:/usr/bin:/bin pnpm exec vitest run src/main/bots/bot-reactive-dispatch.test.ts`
- Result: `8 passed`, `0 failed`.

## Suggested integration touchpoints (non-exhaustive, concrete)

1. **Persist receipts in Store domain**
   - Add a bot-dispatch-receipt domain similar to existing persistence domain installers under `src/main/persistence/loading-store/`.
   - Plumb a repository implementation into `src/main/bots` service construction using the `BotReactiveDispatchReceiptRepository` contract.

2. **Gateway adapter for session creation**
   - Implement `BotReactiveSessionGateway` in a new gateway adapter near orchestration entry points.
   - Use existing evidence/session creation paths in Mentu/agent/session orchestration as the external side effect.

3. **Service wiring (entrypoint only, no model change yet)**
   - Keep public RPC contracts unchanged; wire this dispatch service from current event ingestion path when/if one is available.
   - Ensure event adapters only pass normalized, authenticated events already trusted at the boundary (`BotReactiveNormalizedEvent.authenticated` true).

## Unresolved

- Not wired: no event adapters, no Store schema or migration updates, and no UI/runtime activation included.
- Not durable end-to-end here: repository implementations in this change are test fakes; durable persistence is still parent-facing integration work.
