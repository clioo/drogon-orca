You are preparing the evidence-backed architecture baseline for Drogon. Do not change product code.

Read `AGENTS.md`, `docs/STYLEGUIDE.md`, and `.mentu/context/product-contract.md` completely. Inspect the current Orca checkout before drawing conclusions. Inspect the public `mentu-ai/mentu-recipes` and `clioo/write-that-down-patrick` repositories read-only when local source is not available; do not fork or modify either repository.

Create exactly these two reports:

1. `.mentu/reports/upstream-baseline.md`
2. `.mentu/reports/upstream-boundary.md`

The baseline report must map concrete files, types, and extension seams for:

- Orca application shell and route/navigation ownership;
- unified tab types, `TabBarCreateEntry`, create-menu dispatch, `TabGroupPanel`, split/focus/persistence/close behavior;
- workspace and folder-workspace creation plus harness launch abstractions;
- automation scheduling, persistence, run attribution, and owner projection;
- existing audio/transcription/Parakeet-related code;
- Mentu recipe discovery, schema, child DAGs, completion signals, expected-change boundaries, run records, and structured event fields;
- Write That Down's `WriteThatDownKit`, `SessionOrchestrator`, audio/transcription boundaries, `TranscriptWriter`, default transcript root, and the separable SwiftUI/Pi layers.

For every proposed seam, record whether it is reused unchanged, minimally extended, wrapped, hidden, or deferred. Cite file paths and symbol names. Flag mixed-version, SSH, folder-workspace, and platform implications.

The boundary report must define a thin-fork guardrail checklist. It must contain the phrase `Orca evolved` and explicitly reject a standalone visual shell, a proprietary workflow format, fake Commitment Protocol semantics, a second scheduler, and a rewrite of Write That Down.

Do not write implementation code, install dependencies, or alter configuration. Before finishing, confirm both reports are internally consistent and output exactly `DROGON_BASELINE_COMPLETE`.
