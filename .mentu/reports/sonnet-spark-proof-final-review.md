# Spark generation tool-chain proof: offline correction (final review)

Bounded, offline correction of `drogon-spark-generation-tool-chain-proof.mjs` and its direct
callers/tests. No network probes, no live preflight invocation, no run reconstruction were
performed in this dispatch.

## Gaps fixed

1. **Ground truth was the outgoing request-replay history, not the provider's response.**
   `extractOrderedCalls` used to read assistant `tool_calls` out of the last replayed request
   (something the client asserts about itself). It now uses the shared `responseCalls` parser
   (additively exported, unchanged, from `drogon-mentu-session/live-proof.mjs`) against each
   provider `exchange.responseText`/`contentType`, so call id/name/args are only ever trusted
   from what the provider actually emitted. A `tool_call_id` re-issued by the provider with
   conflicting name/args across turns is now rejected as conflicting evidence instead of silently
   keeping the first occurrence; a tool result whose id was never actually issued by any provider
   response is never credited to anything (dangling/spoofed).

2. **Pi corroboration only checked tool name + result text; `isError` treated missing as false.**
   `parsePiToolEvents` now preserves `isError` and start/end presence (`hasStart`/`hasEnd`) raw,
   uncoerced. `piCorroborates` now requires: both a real start and end event recorded (no partial
   corroboration), `isError === false` exactly (missing/undefined no longer passes), and the
   Pi-recorded start args to match the provider-declared args exactly — canonical-path comparison
   for `path`, exact equality for other fields (e.g. `content`, so a path- or byte-tamper between
   what the provider claimed and what Pi actually executed is caught).

3. **Ordering compared when calls were *issued*, not when a dependent call's own request already
   contained its predecessor's *result*.** `resultAvailableBeforeIssue` now checks, precisely,
   that the request which produced the write call already carries the read(input) tool result
   message verbatim (source result before dependent write), and that the request which produced
   the read(output) call already carries the write(output) result verbatim (successful write
   result before output read). A new `finalFollowsReadOutput` check rejects any further tool call
   issued once the matched output-read result was in context, so the chain must proceed straight
   to the final completion (matched output read result before final).

4. **Conflicting/duplicated result evidence.** A second, differing tool result recorded for the
   same `tool_call_id` across requests is now rejected rather than silently overwritten or
   averaged.

## Reuse

`responseCalls` was made an additive export of `drogon-mentu-session/live-proof.mjs` with no
change to its behavior or to any other exported function; regression tests for it were added to
`drogon-mentu-live-proof.test.mjs` (non-streamed calls by id, streamed delta reassembly, and the
no-tool-call/plain-completion case).

## Callers updated

- `drogon-spark-generation-live.mjs`: now passes the full `exchanges` array (previously mapped to
  `requests: exchanges.map((e) => e.request)`, discarding response bodies) into
  `proveGenerationToolChain`.
- `drogon-spark-generation-preflight.mjs` / `-preflight-fixture.mjs`: the deterministic fixture
  now also records each exchange's real response body/content-type (`exchanges` array, alongside
  the existing `requests` array used by other assertions in that file), and the call site passes
  `exchanges` instead of `requests`.

## Prompt strengthened (existing checks preserved)

The observed live-run failure was a real read → write → readback chain that then prefixed the
exact completion keyword with a sentence. Per instruction, the exact-keyword assertion
(`assertPiCompleted(..., { exact: true })`) was **not** relaxed. Instead the live prompt text in
both `drogon-spark-generation-live.mjs` and `drogon-spark-generation-preflight.mjs` was
strengthened to explicitly prohibit acknowledgement/preamble/explanation before or after the
keyword:

> "...Then, with no acknowledgement, preamble, or explanation before or after it, reply with
> exactly \"...\"."

`src/shared/drogon-bot-prompt.ts` (an unrelated dirty file already modified by another session)
was left untouched, per scope.

## Tests

New/updated tests in `drogon-spark-generation-tool-chain-proof.test.mjs` build realistic
multi-turn `exchanges` (request + real provider `responseText`) instead of a bare `requests`
array, and add focused negative tests for each concrete attack: forged write content, canonical
success-text impersonation, dangling/spoofed results, out-of-order readback-before-write,
write-issued-before-read-result-in-context, Pi-reported error despite a claimed-success exchange,
missing (not `false`) `isError`, Pi start-arg path tamper, duplicated/conflicting call evidence,
conflicting tool results, and an extra call issued after the matched readback result instead of
going straight to final. All 16 tests in that file pass.

## Verification run in this dispatch

- `node --test config/scripts/drogon-spark-generation-tool-chain-proof.test.mjs` — 16/16 pass.
- `node --test config/scripts/drogon-mentu-live-proof.test.mjs` — 9/9 pass (6 pre-existing + 3 new
  `responseCalls` regression tests).
- `node --test config/scripts/drogon-spark-generation-preflight.test.mjs` — 10/10 pass, including
  the deterministic mock-fixture end-to-end proof
  ("the mock-fixture preflight proves read, readback, write, and a clean final turn through the
  real counted transport and real Pi") exercising the new `exchanges`-based path end to end.
- `oxfmt --check` and `oxlint` on all touched files — clean.

No live Spark run was executed or reconstructed in this dispatch, per the bounded-offline
constraint; the coordinator owns the next live-preflight run against the real DGX Spark endpoint
to confirm the strengthened prompt actually stops the keyword-prefix failure in practice.

## Follow-up round (coordinator review)

The coordinator flagged four remaining physical contradictions this module did not yet fail
closed on:

1. `parsePiToolEvents` silently merged (last-write-wins) a duplicate `tool_execution_start` or
   duplicate `tool_execution_end` for the same `toolCallId`. Now any duplicate start, duplicate
   end, an end with no prior start (end-before-start), or an end whose `toolName` disagrees with
   its own start's `toolName` marks that event `invalid`, and `piCorroborates` now requires
   `!event.invalid` -- none of these can corroborate anything.
2. `collectIssuedCalls` only flagged a re-issued `tool_call_id` across provider responses when its
   name/args differed, silently accepting identical re-issuance. A real provider issues a given
   `tool_call_id` exactly once, in one response, so any second response issuing the same id --
   identical content or not -- is now rejected as `"issued by more than one provider response"`.
   This is unrelated to, and does not affect, the same id ordinarily reappearing across many later
   *requests* as history is replayed.
3. `attachResults` used `Array.find`, which silently picks only the first matching tool result
   inside a single request's own message list, hiding a second, conflicting result for the same
   id within that same request. It now collects all matches per request and rejects when they
   disagree, in addition to the existing cross-request conflict check.

Six new regression tests cover: duplicate Pi start, duplicate Pi end, end-before-start, start/end
toolName mismatch, identical-content tool_call_id re-issuance by two provider responses, and
intra-request duplicate/conflicting tool results — plus one explicit test confirming the ordinary,
still-allowed case (a matched result reappearing verbatim across later replayed requests). All 42
tests in the module now pass; `oxfmt`/`oxlint` remain clean. No live requests were made.

## Remaining uncertainty

- The strengthened prompt has only been verified against the deterministic mock fixture (which
  emits the completion text verbatim, unaffected by prompt wording) and was not exercised against
  the real model, since live invocation was out of scope for this dispatch. Whether the added
  instruction actually stops Qwen/Spark from prefixing the keyword can only be confirmed by a real
  run.
- `argsMatch`'s non-`path` field comparison is a strict `===`; if Pi ever records tool args with a
  different (but semantically equivalent) JSON shape than the provider declared (e.g. key
  ordering or numeric formatting differences it does not currently produce), that would be
  flagged as a mismatch. This has not been observed in practice and is consistent with the
  existing exact-byte philosophy of the rest of the proof.
