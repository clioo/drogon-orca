# Acceptance harness audit and repair checkpoint

Date: 2026-09-05. Status: preliminary infrastructure checks passed; **not full
session acceptance and not the live with/without-Mentu comparison**.

## Why the existing draft was not accepted

The recipe author completed implementation but its second preparation attempt
failed the declared write boundary: the comparison E2E spec was missing from the
allowlist. The complete draft was preserved in commit `56282a2c8`, explicitly
unvalidated. The real failed run/state/events were not edited into success.

Independent tests reproduced substantive issues beyond that boundary failure:
duplicate API prefixes, loss of actual run IDs, trusting evidence symlinks,
silently selecting an older pass after a newer corrupt attempt, mutable case
identifiers/results, and final verdicts computed before all failures were added.

These now have permanent regressions in `drogon-mentu-evidence.test.mjs`.
Valid dates plus arbitrary artifacts/case labels no longer bypass the minimum
command-evidence requirement. This is a structural check, not an attestation
that every named behavior was genuinely exercised; each acceptance case still
needs its authoritative test/run records and assertions.

## Counted transport repairs

All transport tests use local deterministic HTTP fixtures, not model inference.

- Routes resolve `/v1` once and the provided client reaches its models endpoint.
- Unsupported methods are refused before contacting the configured provider.
- Coordinator snapshots are in-process only; the agent credential cannot fetch
  the transport's receipts through a management route.
- The deadline covers response headers **and the complete response body**.
  Disconnect and proxy shutdown cancel held upstream responses and join handlers.
- A response exceeding the 4 MiB capture bound terminates with unknown usage.
- Every admitted request is counted before completion. Live non-loopback Spark
  inference requires a fresh, exclusive, private journal, flushed before forwarding.
  Reusing the same journal refuses startup rather than resetting counters.
- Journals record admission and final reported usage, not authorization values or
  messages. Interrupted/failed responses with no usage remain unknown, never zero.
- The live wrapper closes the proxy before final collection and retains the
  journal as an artifact. No `inference_budget` subsystem was added to Mentu.

The four initial lifecycle/route cases and the pending-request counting case
were demonstrated red before repair. Additional actual HTTP tests verify journal
ordering, capture bounds and joined shutdown. The combined permanent suites now
pass **35 tests**, with zero new findings in all three changed-code quality scans.

```sh
node --test config/scripts/drogon-mentu-evidence.test.mjs \
  config/scripts/drogon-spark-transport.test.mjs \
  config/scripts/drogon-mentu-session-validation.test.mjs
```

At **09:07:40 UTC**, the repaired proxy also made read-only health and model
catalog requests to the configured Tailscale Spark endpoint. Both returned HTTP
200; the exact approved `qwen3.6-35b-a3b-nvfp4-fast` ID was present. Its counted
inference attempts were **0**. This proves current reachability and routing, not
successful Pi inference or completed product acceptance.

## Remaining before live acceptance

1. Replace the old comparison fixture/evaluator wiring with the independently
   validated review-event fixture and its isolated evaluator. The old evaluator's
   unsafe coordinator-authority import remains a red independent audit case.
2. Complete actual Pi isolation/tool-event evidence, admission-safe E2E seeding
   and case-by-case evidence verification. A marker or successful process exit
   does not prove a read tool was used or that a specific UI assertion happened.
3. Reuse the permanent real recovery journey in full acceptance; remove the
   draft's grep-only hard-failure assumption and outdated success labels.
4. Correct the preparation recipe's real write boundary, validate with the
   official check/strict doctor, and perform a bounded truthful retry. Do not
   restart an unrestricted author loop merely to obtain a green preparation step.
5. Run full deterministic acceptance, then real Pi/Spark acceptance, then the
   preregistered matched pilot. Preserve equal approved external controls, exact
   model/brief/permissions and all attempts. No paid-model fallback.

No upstream PR was merged and no user checkout, bot listener, schedule or real
review comment was changed by these tests. The original working tree remains
preserved; implementation is in the approved separate worktree.
