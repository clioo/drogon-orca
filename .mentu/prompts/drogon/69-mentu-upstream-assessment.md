Assess Mentu extension needs before implementing the session experience.

Execution update: the user approved upstream work and generous Spark budgets.
Read .mentu/reports/session-mentu-approval.md, upstream-integrated-validation.md
in that reports directory, and .mentu/mentu-runtime-lock.json first. The five
previous gaps have implemented, tested local resolutions. Reuse that evidence;
do not repeat broad repository research or ask again for the recorded approval.
Verify the pinned binary, exact revision and focused contracts. Product UI
acceptance is still pending and must not be claimed by this assessment.

Read AGENTS.md, .mentu/plans/session-mentu-experience.md and the installed
official Mentu writing-recipes, reading-run-records and navigator skills.
Investigate the current installed capabilities and official upstream source;
inspect existing work before proposing duplicates. Keep external repositories
read-only. This step may write only its two declared assessment artifacts.

The maintainer explicitly prefers discussing an upstream improvement over
silently limiting the product or building a parallel Mentu feature in Drogon.
Assess content-bound approval, single-execution guarantees, structured results,
resume/retry semantics, Pi integration and enforceable observable limits. These
are investigation areas, not predetermined missing features. UI composition
belongs to Drogon; reusable workflow semantics may belong to Mentu. Distinguish
a thin host adapter from reimplementing the runner.

Write .mentu/reports/session-mentu-upstream.md and
.mentu/reports/session-mentu-upstream.json. The JSON has schema_version 1,
status (clear or needs-maintainer-decision), installed_version, source_refs,
reviewed_capabilities and gaps arrays. Every gap records id, requirement,
evidence, target_repo, proposal, alternatives, compatibility, tests and
resolution_status (pending or resolved). A resolved gap also records a real
maintainer approval_reference, resolution_reference (integrated revision or
explicitly approved temporary approach) and nonempty verification_evidence
paths. source_refs and reviewed_capabilities must be nonempty.

For a genuine gap, present the smallest upstream proposal and the concrete
decision needed to the maintainer. Mark needs-maintainer-decision and preserve
the report; do not emit the completion keyword. Never invent approval, mark a
gap resolved because a PR exists, weaken the agreed acceptance contract, or
silently implement a shell workaround. A new external write, fork, PR or runtime
installation needs specific approval after this discussion. Prepare approved
upstream work separately, with tests and the target repository's instructions.
Resume this assessment only after the dependency is integrated and verified or
the maintainer explicitly approves a documented temporary alternative.

When no unresolved gap remains, set clear, cite the evidence and emit
DROGON_MENTU_UPSTREAM_ASSESSMENT_COMPLETE. This record is a project decision
artifact, not formal Commitment Protocol or cryptographic proof of consent.
