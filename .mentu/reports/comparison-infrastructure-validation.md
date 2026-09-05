# Matched-comparison infrastructure validation

Status: deterministic infrastructure controls passed; **the scientific Spark comparison has not run**.

## Protocol

Both arms receive the same synthetic review-event processor, public contract, 12 visible checks and four-stage task: analyze, repair, verify, deliver. There are 13 modules, 10 interacting seeded defects and 32 reserved checks. Only the external evaluator sees the reserved cases. The order is randomized once before inference and stored with a digest. Both solver inputs must initially match, and their directories must be distinct.

Both arms use Pi 0.84.1 and the exact Spark model `qwen3.6-35b-a3b-nvfp4-fast`. Mentu adds explicit stage boundaries, file-based handoff, commits and hard verification. No `inference_budget` product support is required. Reported input/output/total tokens are measured at the external transport; unknown usage remains unknown. The experiment controls are 128 requests, 90 minutes, 12 MiB cumulative request input per arm, 8192 output tokens per request, one concurrent request and no automatic retries. The clock includes arm setup. These are experiment controls, not a product token-budget feature.

A completed experiment is not necessarily a solved task. A provider failure or an unsuccessful solver is retained as that arm's outcome; neither is silently rerun. Both arms finish before reserved scoring begins. Infrastructure failures produce a partial report rather than a claim of a fair completed comparison. This is one matched pilot, not evidence of general model superiority.

## Controls completed on 2026-09-05

- `fixture/attempt-1788606026018-7f620298-d2cf-45b3-99a7-1dae6ff22eec`: real isolated Electron, Pi and locally built Mentu, with a scripted synthetic HTTP provider. Direct Pi made 2 synthetic requests; Mentu made 8 across four actual Pi invocations. Both scripted reference deliveries passed all 44 checks. This validates plumbing and evaluation, **not model performance**.
- `fixture/attempt-1788606291545-0285cfb3-23a0-409d-9a55-b3f26d8c44dc`: injected a provider failure into the Mentu arm. Direct Pi still completed its scripted delivery; Mentu preserved a failed real run after exactly one request, with no retry. The comparison collection completed and retained the unsuccessful solver outcome.
- Both controls used **zero inference requests**. Their journals, launcher identities, native run files, screenshots, process results, final source and patches are under `.mentu/cache/comparison-fixture-check/`.
- Native Pi's sandbox denied writes to the task, visible tests, package manifest and Git configuration. It cannot write the recipe/run records, read evaluator material or use another model endpoint. Visible verification executes candidate code inside the sandbox with networking denied.
- Transport tests cover real streaming usage receipts, exact route normalization, server-owned arm attribution, distinct credentials, per-arm ceilings, rejected restarts, joined cancellation and unknown usage. Combined receipts are checked against the original per-arm records.

The pinned Mentu runtime remains application-owned; no global Mentu install, user app profile, upstream merge or external Bot listener was changed by these controls. Final source/build acceptance is a separate gate and must pass on the exact revision used for the Spark experiment.
