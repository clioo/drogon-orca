Implement real authorization and execution for the session-native Mentu surface.

Resume from the coordinator's preserved admission implementation checkpoint.
The surface completed at eae79c310. Attempt one stopped before changes for a
runtime/scope update; attempt two stopped deliberately with exit 15 after real
CLI probes exposed incompatible prompt roots, Pi provider validation and nested
plan parsing. The coordinator preserved all draft files and corrected these
contracts, actual skill snapshots, request-key freshness, strict-doctor failure
handling, cancellation during revalidation and process/evidence precedence.
Read .mentu/reports/session-mentu-execution-status.md for the current evidence.
Audit and finish this implementation; do not rebuild a parallel subsystem or
repeat already corrected work. No runner records were manually edited.
Read .mentu/reports/session-mentu-runtime-update.md. The current pin
is the 0.4.0-based 35656eb revision, not the superseded 6d111cd budget runtime.
The user explicitly withdrew inference_budget: implement reported token usage,
not a budget subsystem, gateway, reservation ledger or product budget UI.
External matched Spark test controls belong to the next harness step. Preserve
unknown usage and distinguish invocation counters from lifetime retry totals.

The user approved upstream changes and installation; see the approval record
and upstream-integrated-validation.md under .mentu/reports. The tested pinned
runtime is specified in .mentu/mentu-runtime-lock.json and is on this recipe's
explicit process PATH. Do not select a workspace-provided binary implicitly.
Bind approval to the actual runner/Pi executable identities and the selected
profile/explicit skill snapshots, in addition to the runner plan. The upstream
digest does not freeze arbitrary tool-readable files. Preserve the runtime pin
in the eventual packaged launch without replacing the user's global Mentu.

Read AGENTS.md, docs/STYLEGUIDE.md, .mentu/plans/session-mentu-experience.md,
docs/reference/ssh-execution-boundary.md and
docs/reference/remote-wire-compatibility.md. Use the installed official Mentu
writing-recipes and reading-run-records skills; inspect actual runner behavior
where skill prose and implementation differ. Reuse MentuRuntime and the existing
IPC/RPC/preload boundaries. Do not add another runner, scheduler or ledger.

Follow the upstream assessment and approved integration revision. If admission,
execution uniqueness or recovery needs a reusable primitive that Mentu lacks,
update the declared upstream reports, mark needs-maintainer-decision and discuss
the smallest upstream PR with the maintainer. Do not fake the guarantee in a
UI wrapper or reduce the contract to fit today's runner. Technical upstream
PRs and pinned local integration for this objective are already authorized;
do not request the same approval again. Keep external work in a separate scope.
Material expansion beyond the approved objective still requires discussion.

Implement a backend-checked admission flow shared by panel, tab, resume and
retry. Resolve the effective recipe, child recipes, prompt files, substitutions,
workspace/session owner, harness/provider/model overrides and relevant policy.
Present the reviewable scope without leaking secrets. Run check and strict
doctor, surface findings, and refuse execution on failure. Bind the user approval
to the approved content and revalidate immediately before launch. File edits,
model/host/policy changes and changed child inputs invalidate it. Old direct-run
entry points must not bypass admission. Preserve older-wire clients safely;
unsupported operations return unavailable instead of weakening controls.

Reuse actual harness capabilities: a favorite harness is not permission to
guess a model or silently use a different provider. No shell text assembled
from uncontrolled user input. Read the existing cross-platform child-process
contracts. No live model calls or external mutations during this step; source
research for an upstream proposal is allowed.

Serialize conflicting writes on the execution host using existing ownership
mechanisms, not only disabled UI buttons. Repeated clicks/requests and changing
surfaces do not create duplicate runs. Preserve real run IDs and restore status
from evidence after restart. Disconnection is unverifiable, not exited. Keep
unsupported remote runtimes honest; do not implement an unapproved SSH service.

Clearly distinguish process exit, verification errors/warnings, user review,
quarantine and unknown usage. Retry only a reviewed target, explain repeated
effects, and require renewed approval if inputs changed. Suggestions never
execute; preauthorized Bot workflows remain a future integration, not a new
implicit permission in this step. UI approval is not Commitment Protocol data.

Add src/shared/mentu-session-approval.test.ts and
src/main/mentu/mentu-session-execution.test.ts. Retain and execute the actual pinned
CLI regressions in src/main/mentu/mentu-session-real-cli.test.ts and the strict
gate cases in src/main/mentu/mentu-doctor.test.ts; no inference in those tests.
The original shell success test now requires process exit, parsed run evidence
and the honest folder bookkeeping warning, not only a written artifact.
Cover invalidation, required hard
checks, old entrypoint bypass, effective nested provider routing, simultaneous
surfaces, bounded cancellation, evidence restoration, folder scope and remote
unverifiable state. Use mocks for provider/network failure, never Spark here.
If the approved write boundary is insufficient, stop; do not expand it yourself.

The coordinator explicitly added config/electron-builder.config.cjs and narrow
config/scripts/mentu-runtime-* paths to the boundary. Preserve the draft resource
copy and finish safe provisioning/packaged resolution of the approved local
runtime. Do not silently fall back to global Mentu or a workspace executable.
Keep test state, prompts, run logs and caches out of the application package.
Account for signing changing executable bytes: do not waive integrity validation
or claim a signed artifact works from a resource-path mock alone. Keep unsupported
platform/architecture states explicit. Full rendered build acceptance remains a
later step; establish tested packaging contracts and document remaining checks.

The coordinator last verified 60 focused tests, Node/web typechecks and all three
changed-code quality scans. Re-run after your changes, including renderer tests.
Keep report prose honest about what those tests cover. The inherited Bot UI test
debt is not authorization to change unrelated Bots source during this step.

Run focused tests. Only after they pass output DROGON_SESSION_MENTU_EXECUTION_COMPLETE.
