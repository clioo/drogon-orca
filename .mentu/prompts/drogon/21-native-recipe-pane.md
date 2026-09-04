Add Mentu Recipe as a native Orca tab/pane, using the runtime boundary from the previous step.

Read `AGENTS.md`, `docs/STYLEGUIDE.md`, `.mentu/context/product-contract.md`, `.mentu/reports/upstream-baseline.md`, and current tab/pane code completely enough to preserve its invariants. Start from `src/shared/tab-types.ts`, `TabBarCreateEntry`, `tab-create-menu-options`, `use-tab-bar-create-menu-controller`, and `TabGroupPanel`; follow their actual dependencies rather than inventing a parallel tab system.

Required vertical slice:

- Add `Recipe` to the existing `+` create flow and open it in the current group's normal work area.
- Extend the unified tab model with the smallest recipe content type and update every exhaustive projection needed for focus, persistence, split panes, close, restore, search, and remote capability negotiation.
- Discover/select workspace recipe JSON and render its steps or child recipes as a dependency graph. Mentu JSON remains source of truth.
- Provide `Graph`, `Run`, `Evidence`, and `Metrics` modes over the same selected recipe; changing modes must not replace the tab or create another shell.
- Provide a selected-node inspector for backend/model, dependency, timeout/retry, completion, verification, and expected-change fields. Round trips must preserve unknown JSON fields and refuse invalid dependency cycles.
- Use structured runtime operations to check/doctor/run/resume/retry and project local run records onto nodes.
- Label run records as run evidence. Only show Commitment Protocol vocabulary when real protocol records are present.
- Metrics must state provenance and may show only measurements actually available from the harness/run records.
- Reuse existing tokens, shadcn primitives, Lucide icons, empty/loading/error patterns, and tab chrome. Add no new color system or ornamental redesign.

Add focused tests including `src/renderer/src/components/mentu/RecipePane.test.tsx` for native tab behavior, JSON round-trip preservation, graph dependencies, evidence labeling, and an unavailable runtime. Run the focused tests and typechecks. Output exactly `DROGON_RECIPE_PANE_COMPLETE` only after they pass.
