Implement persistent Drogon Bots and their responsibilities by extending Orca's existing harness and automation primitives.

Read `AGENTS.md`, `docs/STYLEGUIDE.md`, `.mentu/context/product-contract.md`, `.mentu/reports/upstream-baseline.md`, and the implemented Mentu/runtime contracts. Inspect automation definition, schedule, persistence, owner projection, dispatch, history, and harness discovery before editing.

Required behavior:

- A Bot is a persistent typed identity with character preset, display identity, harness/model policy, instructions, memories, and responsibilities. Harness sessions may rotate without changing Bot identity.
- Add a Bots route/page inside the established Drogon/Orca shell and style it with existing components and tokens.
- Keep Game of Thrones flavor light and optional; character presets must not alter the global visual system.
- Support reactive and proactive scheduled responsibilities. The Dev Day journey must exercise at
  least one proactive responsibility, but the data model must not impose a one-per-Bot limit.
- Reuse Orca scheduling and automation execution. Do not create another scheduler or ask the harness to own scheduling.
- Add an explicit Bot owner/reference to automation data using backward-compatible optional fields and migrations. Bot-owned work appears in both Bot responsibility history and existing automation administration where appropriate.
- Bind supported harnesses through existing discovery and launch contracts. Store harness default separately from an explicit model selection.
- When a responsibility invokes a Mentu recipe, link the actual recipe/run identity and evidence rather than copying or inventing status.

Add `src/shared/drogon-bot-contract.test.ts`, `src/main/bots/bot-responsibility-owner.test.ts`, and `src/renderer/src/components/bots/BotsPage.test.tsx`. Cover persistence, session rotation, automation ownership/migration, scheduling, recipe linkage, and empty/error states. Run focused tests and typechecks. Output exactly `DROGON_BOTS_COMPLETE` only after they pass.
