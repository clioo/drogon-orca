Implement Quick Session as a secondary path through Orca's existing workspace/session creation flow.

Read `AGENTS.md`, `docs/STYLEGUIDE.md`, `.mentu/context/product-contract.md`, and `.mentu/reports/upstream-baseline.md`. Inspect the current new-workspace composer, folder-workspace model, harness launch path, terminal ownership, and persistence before editing.

Required behavior:

- Keep Workspace Session visually and behaviorally primary.
- Add a restrained secondary Quick Session action to the existing creation UI; do not replace the modal/composer.
- Create a safe scratch working directory through the main process, with explicit ownership and cleanup semantics.
- Launch the selected existing harness through Orca's current launch machinery rather than a new runner.
- Persist enough identity to restore or accurately mark the session unavailable; support folder workspaces and respect execution-host ownership.
- Provide a later promotion path from Quick Session to a normal folder/workspace without losing the live session when technically possible.
- Keep all filesystem and shortcut behavior cross-platform.

Add `src/shared/drogon-quick-session.test.ts` and `src/renderer/src/components/new-workspace/DrogonQuickSession.test.tsx` covering primary/secondary hierarchy, scratch ownership, launch routing, restore, and promotion. Run focused tests and typechecks. Output exactly `DROGON_QUICK_SESSIONS_COMPLETE` only after they pass.
