# Session Mentu upstream assessment

Status: **clear for implementation; downstream acceptance pending**.

The current runtime is the isolated 0.4.0-based revision
`8b0f3fedfea72bd553916b64e259c0be574c44c9`, selected by
[the runtime lock](../mentu-runtime-lock.json). The source branch is published
and the installed executable hash matches the lock. Global Mentu is unchanged.
[Cancellation validation](upstream-cancellation-validation.md) records the
current 86-test combined suite and real Pi process-barrier regression.
[Earlier integrated validation](upstream-integrated-validation.md) and the
[82-test output](upstream-v040-tests.txt) remain historical evidence for 35656eb.

## Resolved upstream dependencies

1. **Content-bound admission:** official 0.4.0 includes the maintainer's direct
   incorporation of PR #8 and follow-ups. The runner captures resolved root/child
   recipe inputs, revalidates the digest before starting work, and records plan
   and admission artifacts. Session-scoped excluded environment is explicitly
   reported as unbound; arbitrary tool reads are not frozen.
2. **Single execution ownership:** host-local workspace leases and durable
   request receipts deduplicate an identical intent. Different or unverifiable
   active ownership fails closed. Drogon must use these entrypoints, not replace
   them with a renderer mutex.
3. **Recovery:** tests cover same-run attempts, unchanged approval, changed-input
   rejection, dependent evidence invalidation and preserved child IDs. Keep
   legacy records readable without representing them as admitted evidence.
4. **Pi:** PR #9 now adds only the explicit real agent CLI adapter, isolated
   configuration, completion parsing and usage in existing run fields. Eight
   real Pi tests ran against deterministic local HTTP fixtures; no live model
   result is claimed. The adapter is opt-in, not automatically selected.

PR #10 independently fixes misleading quarantine wording after failed process
or verification: it claims a patch only if one was actually recorded. Three
regression tests and the full combined suite pass. No write-boundary semantics
were loosened.

PR #11 fixes cooperative cancellation across Foundation's separate adapter
process group. The locally compiled release passed the actual Drogon barrier
with real Pi and a detached tool: exit 143, no surviving tool, no manual cleanup,
and a persisted failed attempt. Both CLI signals and explicit admitted resume
are covered by standalone debug/release tests. This is not a guarantee for
arbitrary detached daemons or SIGKILL of the supervisor.

## Superseded requirement, not an implemented capability

MNTU-SESSION-005 (an upstream `inference_budget` subsystem) was explicitly
withdrawn by the user. It is recorded separately in the structured assessment,
not disguised as a resolved budget capability. Product integration needs reported
token usage only for now; no embedded gateway, ledger or budget UI is required.

The approved difficult comparison still uses equal generous Spark-only controls.
Those are external test instrumentation, shared by both conditions, with per-attempt
request/usage capture and no paid fallback. The measurement harness and actual
acceptance are pending; the new runner is not claimed to enforce those controls.

## Remaining Drogon work and limits

The session surface was committed at `eae79c310`; the authorized-execution step
completed at `2485042a2` with 132 focused tests. The runtime now includes the
cooperative cancellation correction. Full deterministic UI and live acceptance
remain required. A UI state or completion keyword alone is not proof.
Reuse Mentu's runner and recovery semantics, Drogon's execution-host routing, and
the existing Pi integration. Preserve `live` / `unverifiable` / `exited`.

Only local macOS runtime behavior has been verified. Unsupported WSL, SSH and
paired routes stay unavailable; folder workspaces and supported git worktrees
need explicit coverage. Do not imply a sandbox or formal Commitment Protocol.

The user approved technically justified English PRs and pinned local integration.
No repeated approval is needed for those scoped actions; genuine scope expansion
still needs discussion. PR #9 is conflict-free with green CI at inspection, but
the maintainer's first-class-adapter decision and real-Pi CI job remain upstream
merge gates, not permission to misstate production acceptance.
