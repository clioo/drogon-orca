# Review-event comparison fixture: pre-inference validation

Validated on 2026-09-05 using Node 24 on macOS. This is fixture preparation,
not product acceptance and not a Spark comparison result. No model was called.

The draft generic job pipeline did not implement the approved review-event
processor task. `tests/fixtures/drogon-review-events/` now provides thirteen
dependency-free ESM modules, a public contract, twelve runnable visible tests,
thirty-two reserved cases, and ten individually seeded defects. It covers
delivery identity, repository/actor isolation, sequence watermarks, leases,
retries, cancellation, stale results, interrupted persistence, remote verdicts
and truthful public results, including a combined lifecycle scenario.

## Measured controls

- Reference: **44/44** cases pass.
- All ten defects together: **20/44** cases pass, **24 fail**.
- Every defect alone is detected; none depends on another defect being present.
- Materialized solver directories contain only `TASK.md`, `package.json`,
  thirteen `src` modules and `tests/visible-tests.mjs`. No seed manifest,
  reference or reserved evaluator is placed there.
- The visible test command independently runs all twelve cases successfully
  against the reference.

| Single seeded defect | Detecting cases |
| --- | ---: |
| Delivery identity scope | 1 |
| Sequence watermark | 4 |
| Actor isolation | 2 |
| Lease exclusivity | 3 |
| Retry ceiling | 2 |
| Terminal cancellation | 6 |
| Lease-token fencing | 2 |
| Interrupted persistence | 2 |
| Remote verdict | 5 |
| Failed-result presentation | 1 |

`validateReferenceAndSeeds()` repeats these controls and returns the complete
case matrix and content hashes for preregistration. It must run before the
comparison; it does not infer or evaluate either model arm.

## Evaluator authority

Candidate code is never imported into the coordinator process. A bounded
child process uses macOS sandbox-exec plus Node's permission system, a
sanitized environment, read-only candidate source and exact evaluator files.
The reference directory is not readable. There is no network, filesystem
write or child-process permission. Unsupported platforms fail closed instead
of falling back to unrestricted execution. This is a macOS experiment harness,
not a new cross-platform product sandbox.

Regression probes verify rejected outside writes, source-snapshot writes,
child-process creation, reference imports and even loopback network access.
They use disposable fixtures; the network probe's local server receives zero
requests. Evaluation allows at most fifteen seconds and 128 KiB of output.
Reserved tests are not available to either agent during solving.

## Scope and next step

This module is prepared in the separate packaging checkout while the approved
Mentu writer owns the product checkout. Its adoption into comparison preparation
is still pending. Do not treat these controls as the model-arm results. Freeze
hashes and randomized order only after adoption and product acceptance; preserve
the same task, decomposition and tools for both Pi arms. Spark remains the sole
inference provider, with the already approved external measurement policy.
