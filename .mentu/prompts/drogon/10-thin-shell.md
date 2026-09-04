Implement Drogon's thinnest viable product shell on top of the existing Orca checkout.

Read `AGENTS.md`, `docs/STYLEGUIDE.md`, `.mentu/context/product-contract.md`, `.mentu/reports/upstream-baseline.md`, and `.mentu/reports/upstream-boundary.md` completely. Treat the reports as a map, but verify every referenced seam in current code before editing.

Required outcome:

- User-facing product identity is Drogon where appropriate, while internal Orca protocol, compatibility, profile, CLI, migration, and wire identifiers remain unchanged unless renaming is proven safe.
- The existing Orca window, sidebar, workspace/session behavior, terminal/file/browser surfaces, tabs, panes, spacing, and tokens remain visually intact.
- Add the minimum route/navigation affordance for `SESSIONS`, `BOTS`, and `MEETINGS`. Bots and Meetings may be honest empty/disabled states until their recipes run; do not build their feature internals here.
- Sessions continues to route to Orca's existing primary workspace/session surface.
- Hide cloud account/profile affordances that are not technically required in local Drogon mode; retain underlying Orca code needed for compatibility.
- Add a small typed Drogon product-mode contract rather than scattering product-name booleans.
- Add `src/shared/drogon-product-mode.test.ts` proving the local-only visibility and branding decisions.

Do not introduce packages, new design tokens, a new sidebar, a dashboard redesign, or broad search-and-replace renames. Preserve upstream-friendly diffs. Run `pnpm tc` and the focused product-mode test. Output exactly `DROGON_SHELL_COMPLETE` only after they pass.
