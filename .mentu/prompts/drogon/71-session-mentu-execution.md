Implement real authorization and execution for the session-native Mentu surface.

Resume from the completed surface at eae79c310. This step's first attempt was
stopped at its start with exit 15 and no source changes, to update the runtime
and scope. Read .mentu/reports/session-mentu-runtime-update.md. The current pin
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
src/main/mentu/mentu-session-execution.test.ts. Cover invalidation, required hard
checks, old entrypoint bypass, effective nested provider routing, simultaneous
surfaces, bounded cancellation, evidence restoration, folder scope and remote
unverifiable state. Use mocks for provider/network failure, never Spark here.
If the approved write boundary is insufficient, stop; do not expand it yourself.

Run focused tests. Only after they pass output DROGON_SESSION_MENTU_EXECUTION_COMPLETE.
