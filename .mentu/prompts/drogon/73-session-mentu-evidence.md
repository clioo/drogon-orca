Review the completed session-Mentu acceptance evidence, without changing code.

Use the official installed reading-run-records skill. Read
.mentu/plans/session-mentu-experience.md, both fresh phase manifests under
.mentu/reports/session-mentu/, and their actual test output, screenshots and
Mentu run/state/events records. Inspect verification errors, warnings, attempts
and quarantine even when the overall runner says ok. Do not rerun model calls,
resume recipes, ignore failing assertions or fabricate missing screenshots.

Write only .mentu/reports/session-mentu-readiness.md. Record PASS/FAIL/BLOCKED per
acceptance criterion, separate deterministic tests from live Pi/Spark results,
cite real evidence paths, and identify residual unsupported platform/remote
capabilities. Also verify the upstream assessment, actual maintainer decisions,
integrated revisions and tests. An open PR or unintegrated change is not a
working capability; an unresolved gap means not ready. Include a short
maintainer walkthrough for opening Mentu from the
right panel and + menu, approving a plan, reading evidence and retrying a failed
step. Explicitly state that Bots' persistent chat, reactive event adapters and
the formal Commitment Protocol are not newly implemented by this recipe.

Run the deterministic verify-all and verify-report validators. Their generated
verification reports are declared outputs; do not edit the underlying acceptance
manifests, screenshots or run evidence. A failed or
missing mandatory case means not ready. Do not label the feature ready based
on a previous Spark probe or the image mockup. Only after evidence checks pass
output DROGON_SESSION_MENTU_EVIDENCE_COMPLETE.
