Build the acceptance harness; DO NOT run live model requests in this step.

Read AGENTS.md, .mentu/plans/session-mentu-experience.md, the official installed
writing-recipes and reading-run-records skills, and the electron skill. Inspect
the existing Pi launch integration, MentuRuntime, Drogon journey E2E test,
Electron isolation helpers and native-runtime build scripts before adding code.

Also read .mentu/reports/upstream-cancellation-validation.md and the coordinator's
ignored .mentu/cache/goal-harness-isolation-handoff.md. Reuse and formalize the
real Pi isolation/cancellation prototype described there. It is prerequisite
evidence, not final acceptance. The pinned runtime now includes upstream PR #11;
do not revert to a runtime that leaves Pi's detached tool alive on cancellation.

Deliver config/scripts/drogon-mentu-session-validation.mjs with commands
deterministic, live, verify-deterministic, verify-live, verify-all and
verify-report; split domain-specific modules under
config/scripts/drogon-mentu-session/ where needed. Include a node:test suite
config/scripts/drogon-mentu-session-validation.test.mjs covering the validators
and budget enforcement, without real network/model access. Do not edit this
implementation recipe or its policy to make it pass.

Also read .mentu/prompts/drogon/74-spark-mentu-comparison-harness.md and build
that post-acceptance experiment harness under its declared paths. It has a
separate policy and must not execute Spark requests during this step. Include
its no-network tests in deterministic validation; do not expand the 16-call
session smoke budget or confuse experimental quality scores with UI acceptance.

Reuse the current Pi harness and process APIs and follow the approved upstream
assessment. The tested pinned runtime in .mentu/mentu-runtime-lock.json has a
native Pi adapter and reported usage, with no inference_budget subsystem or
embedded gateway. The user explicitly withdrew that product requirement.
Build the already-approved counted transport as external test instrumentation
for probes and all Pi children, not as another product runner. Capture usage
per actual attempt for both arms; unknown is not zero and parent/child summaries
must not be counted twice. Read its integrated validation report and use it,
not the older global Homebrew runtime. Do not invent a backend or label a direct
HTTP request Pi. New gaps require updating the declared upstream reports,
marking needs-maintainer-decision and discussing the proposed PR before
continuing dependent work. Any tool-using Pi child
belongs to the approved execution host. Keep provider configuration per test
process/profile, without rewriting the user's global models/auth files. Do not
fork or install an unrelated runtime; the documented pinned revision is already approved.

Create tests/e2e/drogon-session-mentu.spec.ts and
tests/e2e/drogon-session-mentu-spark.spec.ts, reusing existing fixtures. Neither
may be skipped in its applicable acceptance phase. Ordinary test discovery must
never call Spark: live execution needs an explicit gate from the orchestrator.
Cover the full contract in the plan. The deterministic phase uses the real
Mentu runner with bounded shell fixtures and exercises a deliberate verify
failure followed by explicit UI retry and evidence preservation. No model is
needed for recovery, duplicate-event or concurrency tests.

The deterministic command must run all new node tests, the focused existing
and new Mentu/UI tests, typechecks, changed-code quality, a fresh desktop build
and Electron/Playwright CDP E2E. Use bounded child processes and single-worker
E2E. Capture both themes and before/after panel/tab/recovery states. Do not use
computer-use, mock HTML or a generated image as rendered-UI evidence.

The live command enforces ALL limits in the plan before it allows traffic:
health and exact model discovery, one brief chat probe, one brief real Pi probe,
then one UI-launched Mentu recipe that invokes real Pi with a harmless read-only
tool over a tiny fixture. Verify the resulting artifact deterministically and
assert that the same real run is visible in panel and tab. A no-tools echo alone
does not satisfy the final case. Never use fake harness scripts in this phase.

Enforce at most 16 inference requests total, one concurrent, zero automatic
retries, at most 2048 output tokens and 64 KiB request input (1 MiB cumulative), and a twenty-minute
overall deadline. Use an isolated counted/allowlisted test transport or another
demonstrably enforced mechanism for BOTH probes and the Pi child. It may only
forward to the configured Spark model endpoint. No cloud fallback or inherited
paid-provider credentials. Prove with local tests that excess requests, retries,
wrong models and other providers are refused before forwarding. If current Pi
cannot be constrained or observed, report BLOCKED rather than bypassing limits.

The user authorized generous Spark consumption; do not skip normal agent work
as token abuse. Record load/stress/max-context scenarios as SKIPPED_LOCAL_SPARK.
On a failed live prerequisite, preserve the failure evidence and stop. Do not
retry the live phase automatically. Tests that could write product files run
only in disposable fixtures; no actual PR comments, Bot schedules or external
messages. Do not modify the companion app or global agent settings.

Write evidence only under .mentu/reports/session-mentu/ and ignored test output
directories. Every phase creates a fresh attempt directory with a manifest,
commands/exit codes, case outcomes, timestamps, exact tested model/versions,
inference counts, actual run IDs, screenshots and artifact hashes. Validators
must recompute source/build/artifact digests, reject old or fabricated/missing
evidence, fail on omitted required cases, and distinguish mocks from live Pi.
Do not infer readiness from an agent-written report, grep text or overall ok.
Subsequent documentation-only commits may differ from the tested Git head.

verify-report must compare the closing report's claims and cited artifacts to
the verified manifests. Report no total-token guarantee from an output-only
cap; record token measurements only when supplied by the real backend. Redact
credentials and avoid preserving private prompts or unrelated transcripts.

Run only the no-network node tests while authoring the harness. If a seam falls
outside the declared write boundary, stop and request a change.
Only after they pass output DROGON_SESSION_MENTU_HARNESS_COMPLETE.
