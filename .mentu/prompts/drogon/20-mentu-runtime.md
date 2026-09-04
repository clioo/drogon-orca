Implement the host-side Mentu Recipes capability for Drogon without adding UI yet.

Read `AGENTS.md`, `.mentu/context/product-contract.md`, `.mentu/reports/upstream-baseline.md`, and the installed `writing-recipes` and `reading-run-records` skill contracts. Inspect the installed `mentu-recipes` CLI and its public schema before coding.

Build a cohesive typed boundary under `src/main/mentu/` plus the narrow preload/shared contracts needed by the renderer. It must:

- detect whether `mentu-recipes` is available and report its version/capabilities;
- discover workspace recipes from `.mentu/recipes` without treating unrelated Orca VM recipes as Mentu recipes;
- load and validate recipe JSON while preserving unknown fields for later round-trip editing;
- expose safe explicit operations for `check`, `doctor`, `run`, `resume`, and `retry-step` using the repository's existing child-process boundary and no shell interpolation;
- read structured `.mentu/runs/<run-id>/run.json`, `events.jsonl`, state, stdout/stderr references, and quarantine metadata;
- distinguish local run evidence from formal Commitment Protocol records in types and labels;
- represent unavailable, invalid, running, failed, warning, and successful states without inferring process death from lost remote contact;
- account for local, folder-workspace, WSL, SSH, and paired-runtime ownership using existing execution-host patterns;
- avoid automatic network installation or hidden mutation. Installation must remain an explicit user action surfaced as a capability state.

Add deterministic coverage at `src/main/mentu/mentu-runtime.test.ts` and `src/shared/mentu-recipe-contract.test.ts`. Use fixtures under the same Mentu directories if needed. Run those tests and relevant typechecks. Output exactly `DROGON_MENTU_RUNTIME_COMPLETE` only when the runtime boundary is complete and green.
