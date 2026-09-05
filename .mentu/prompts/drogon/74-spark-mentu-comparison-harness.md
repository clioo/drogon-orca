Build the deterministic paired-experiment harness; do not run inference here.

Read .mentu/plans/spark-mentu-comparison.md completely and use the official
Mentu writing-recipes and reading-run-records skills plus Electron/Playwright
CDP. This is a post-acceptance experiment, not the 16-call smoke test. Its
limited benchmark exception is authorized only for this comparison.

Deliver config/scripts/drogon-spark-mentu-comparison.mjs with prepare, run,
report and verify commands; domain-specific modules under
config/scripts/drogon-spark-mentu-comparison/ and a no-network node:test suite
config/scripts/drogon-spark-mentu-comparison.test.mjs. Put deterministic fixture
generation, seed defects, hidden evaluator and reference solution under
tests/fixtures/drogon-review-events/. Reuse its independently validated 10-defect
review-event processor, 12 visible cases, 32 hidden cases and sandboxed evaluator;
do not substitute a generic pipeline fixture. They must never be exposed to a
solver together: materialize only the broken fixture and visible tests in each
solver workspace. Do not use the real project as the repair task.

Implement every fairness, budget, isolation, preregistration and scoring rule
in the comparison plan. Reuse the bounded Pi transport from session acceptance
with a distinct policy; do not enlarge the smoke-test policy. The budget is
global across every child recipe and Pi session in an arm and survives restart.
This instrumentation lives outside the product runner. The user withdrew the
upstream inference_budget subsystem; do not restore it in Mentu or the UI.
Use the same external request/usage capture for both arms, retain each attempt
and unknown usage, and avoid double-counting parent/child run summaries.
Test enforcement locally with mocked network; never consume Spark during
harness implementation, test discovery or setup validation.

Use real Pi for both arms and the real Mentu runner only in the Mentu arm.
The outer recipe only coordinates measurement; it must not give the baseline
solver Mentu's engine, run records, state, retries or step feedback as assistance.
Generate and validate the inner four-stage recipe with check and strict doctor
before any inference. The baseline gets the same task breakdown, public tests,
skills and knowledge. Do not expose hidden evaluator results between arms.
No Codex/Claude/cloud generation, judges or summaries inside the experiment.
Compute the report from test outputs and manifests, including failures/partial
results. Catch solver failures so both outputs are evaluated; infrastructure
failures remain visible and do not count as completed evidence.

prepare verifies the session's deterministic and real Pi/Spark acceptance and
upstream decisions, validates the golden/seeded fixture, freezes hashes and
order, and refuses unsupported budget instrumentation. run is sequential and
bounded, with no hidden retries; report produces the comparison without AI;
verify recomputes hashes, checks actual route/budget receipts and rejects stale,
missing, mismatched or forged evidence. Existing validated evidence is reused
without new calls; incomplete experiments need a user decision before restarting.

Write result artifacts only under .mentu/reports/spark-mentu-comparison/ and
isolated temporary solver profiles. Capture the actual two session outcomes
through Electron/Playwright, not generated images. Integrate the no-network
experiment test suite into the session's deterministic validation. Do not
modify this plan, budgets or implementation recipe to evade failing criteria.
