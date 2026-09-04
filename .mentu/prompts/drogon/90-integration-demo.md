Harden the completed Drogon vertical slices into one reproducible Dev Day journey. This is integration work, not an invitation to redesign finished surfaces.

Read `AGENTS.md`, `docs/STYLEGUIDE.md`, `.mentu/context/product-contract.md`, all `.mentu/reports/` baseline files, and the implemented contracts. Inspect the actual diff and preserve unrelated pre-existing work.

Required outcome:

- The shell still reads as Orca, with only Drogon identity and the new native capabilities.
- A user can create/open a workspace session, add a Recipe from `+`, inspect its graph, change a supported node field without losing unknown JSON, run it, and inspect real status/evidence/metrics.
- A user can create a Quick Session through the secondary path.
- A Bot can own a proactive Orca-scheduled responsibility linked to a real run history.
- Meetings clearly handles both unavailable and enabled Write That Down states and mounts a transcript folder as a workspace-like object.
- Failure/retry/recovery states remain accurate. Run evidence is never mislabeled as formal Commitment Protocol data.
- Existing terminal, browser, editor, split-pane, workspace, automation, SSH, folder-workspace, and mixed-version behavior is not regressed.
- Accessibility, keyboard navigation, localization, loading/empty/error states, and persistence are covered.

Add a focused Electron journey at `tests/e2e/drogon-mentu-journey.spec.ts` using existing E2E fixtures and conventions. Add only the reliability gates justified by concrete regressions. Update `README.md` with a concise local setup/demo path and create `.mentu/reports/demo-readiness.md` listing exact commands run, outcomes, known gaps, and whether each evidence source is a run record or real protocol data.

Safety boundary: automated validation must use disposable E2E repositories, an isolated HOME, and fake harness executables. Do not invoke a developer's real Codex/Claude/Pi installation, do not run unrelated workspace recipes as an exploratory check, and do not write sample artifacts into the Drogon checkout. The focused journey may execute only the recipe fixture it creates inside its disposable E2E workspace.

Run `pnpm tc`, changed-file quality checks, focused feature tests, and the new E2E journey before completion. Do not claim unsupported platforms were tested. Output exactly `DROGON_INTEGRATION_COMPLETE` only when the report reflects real results.
