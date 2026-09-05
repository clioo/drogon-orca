Implement the session-native Mentu surface, not a Bot profile or new app shell.

Resume note: attempt 1 was deliberately stopped after the implementation needed
client UI persistence seams outside its original write boundary. The partial
changes are preserved in the current checkpoint; they are not tested or complete.
Read .mentu/reports/session-mentu-boundary-adjustment.md and continue from them.
The recipe now declares the exact shared types, client-local pairing filters,
UI persistence writer/read/update and corresponding tests that this feature
needs. Keep them pairing-local. Before every edit, confirm the path is within
expected_changes; do not silently cross it again. There is no new upstream gap
or missing user approval in this boundary correction. Finish the existing
controller/session identity and both surfaces; do not restart broad research.

The existing upstream decisions are approved: read the approval record and
upstream-integrated-validation.md under .mentu/reports. Do not reopen those
same decisions; the tested pinned revision is in .mentu/mentu-runtime-lock.json.
Current checkpoint: this step completed at eae79c310. Do not rerun it on resume.
The user subsequently withdrew inference_budget; current reports supersede the
historical broader proposal, while external matched test controls remain.

Read AGENTS.md, docs/STYLEGUIDE.md, PRODUCT.md, the official installed
writing-recipes and mentu-navigator skills, and
.mentu/plans/session-mentu-experience.md completely. This plan is the acceptance
contract. Read the existing code before extending it. Preserve unrelated work.

Read the upstream assessment and follow its maintainer-approved decisions.
Do not constrain the UX to a missing runner capability or reproduce Mentu
semantics in the UI. If a new gap appears, update the declared upstream reports,
mark needs-maintainer-decision, explain the proposed upstream change and stop
the dependent work. Never self-approve that change or silently weaken acceptance.

Start with RecipePane, useRecipePaneController, the native recipe tab, the tab
create menu, useRightSidebarActivityItems and RightSidebarPanelContent. Use
Mentu Navigator to find their real store, scope, persistence and test contracts.
Read any relevant nested instructions. Read SSH execution boundary and remote
wire compatibility references before changing shared serialized state.

Add Mentu beside the existing right-sidebar tools, available for relevant git
and folder workspaces. Reuse the existing Recipe content type from the + menu,
displayed as Mentu. Both surfaces project the same scoped controller/model;
opening or closing either must not start or duplicate a run. Scope selection
and drafts by actual workspace/session identity, not workspace alone. Restore
selection after restart and keep two sessions isolated.

Use a compact Plan/Evidence inspector, explicit scope, a link to the full native
tab/graph, and progressive disclosure for JSON, sources and settings. Do not
replace the terminal or invent a second chat. Keep suggestions passive and
deterministically triggered; no model calls, polling agents or automatic
execution to populate the UI. Keep draft generation explicit and unavailable
where the active harness does not support it.

Approval controls remain fail-closed until the next step supplies a backend
admission contract. Reuse the current graph/JSON editing and preserve unknown
fields. Maintain themes, contrast, keyboard focus, platform shortcuts and narrow
layouts. Do not treat the image mockup as evidence of a working feature.

Add src/renderer/src/components/mentu/session-mentu-surface.test.tsx and extend
the existing panel, recipe, routing and persistence tests. Cover both entry
points, same-state handoff, session isolation, restart restoration, no duplicate
run and unavailable context. Do not launch models or write outside the recipe's
declared paths. If a necessary seam is outside them, stop and request a boundary
change rather than altering the recipe yourself.

Run the focused tests. Only after they pass output DROGON_SESSION_MENTU_SURFACE_COMPLETE.
