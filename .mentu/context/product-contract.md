# Drogon product contract for implementation recipes

This is the durable implementation contract consumed by the Mentu recipes in this repository. The full working product and UX specification supplied by the maintainers remains authoritative; this file records the non-negotiable constraints needed by implementation agents.

## Product posture

- Drogon is a thin, local-first fork of Orca.
- Work in the order **Rename → Prune → Extend**.
- Preserve upstream architecture and keep future Orca merges manageable.
- Prefer hiding cloud/account/profile surfaces over deleting their internals during the first implementation.
- Do not add accounts, billing, organization management, or another application shell.

## UI contract

- The product must feel like Orca evolved, not redesigned.
- Preserve the current window layout, session/workspace navigation, terminals, file browser, tabs, split panes, workspace flow, and automation infrastructure.
- Follow `AGENTS.md`, `docs/STYLEGUIDE.md`, the tokens in `src/renderer/src/assets/main.css`, and existing shadcn primitives.
- Add only the minimum new top-level product navigation needed for `SESSIONS`, `BOTS`, and `MEETINGS`.
- Add `Recipe` to Orca's existing `+` tab/pane flow. A recipe opens in the normal main work area and obeys existing tab, focus, split, persistence, and close behavior.
- Do not introduce a separate visual system, ornamental dashboard, gratuitous gradients, custom shadows, or a second workspace shell.

## Mentu contract

- Mentu recipe JSON is the workflow source of truth. The graph is a projection and editor of that JSON, not a Drogon-owned workflow format.
- Preserve unknown recipe fields when editing.
- Support the installed `mentu-recipes` CLI first; consume structured recipe and `.mentu/runs/<run-id>/` data rather than scraping terminal prose.
- Graph, Run, Evidence, and Metrics are modes over one recipe graph.
- Run records are execution evidence. Never label them as formal Commitment Protocol commitments, claims, submissions, or approvals unless corresponding protocol data exists.
- If Drogon needs a generally useful semantic primitive that Mentu does not expose, document the gap and propose an upstream Mentu change instead of faking it in the UI.

## Sessions contract

- Workspace Session remains the primary existing Orca flow.
- Quick Session is a secondary escape hatch that uses existing harness launch machinery and a safe scratch working directory.
- Quick Session can later be promoted to a workspace without losing the session.

## Bots and responsibilities contract

- Bots are persistent identities; their underlying harness sessions may rotate.
- A Bot binds identity, character preset, harness/model policy, instructions, memories, and responsibilities.
- Scheduling belongs to Drogon/Orca. Reuse Orca's automation persistence and scheduler for proactive responsibilities.
- Bot-owned automation appears both in the Bot responsibility history and in the existing global automation surface where appropriate.

## Meetings contract

- Meetings are optional and powered by `clioo/write-that-down-patrick`.
- Reuse Write That Down's meeting detection, audio capture, transcription, transcript persistence, and `WriteThatDownKit` orchestration boundaries when practical.
- Do not port its SwiftUI application shell or its narrow Pi-only assistant UI into Drogon.
- Treat each meeting folder as a workspace-like object: folder + transcript + selected Drogon harness session.
- Keep Write That Down as a separate maintained repository. The initial Drogon bridge may detect an installation and read a configured transcript root; do not vendor, fork, or mutate the companion repository without a demonstrated integration gap and maintainer approval.
- Avoid duplicate Parakeet/audio model downloads where an explicit shared capability can be designed safely.

## Quality and evidence

- Preserve macOS, Linux, Windows, SSH, folder-workspace, and mixed-version behavior unless a feature is explicitly macOS-only.
- Add focused tests for every new contract and run `pnpm tc` plus targeted tests before a recipe step claims completion.
- Keep files cohesive and under the repository's size ratchets; do not disable them.
- Every recipe step must end with its declared completion keyword. Mentu's run record is the evidence that the step ran and its deterministic checks passed.
