Implement the first optional Write That Down integration without rewriting or vendoring its app.

Read `AGENTS.md`, `docs/STYLEGUIDE.md`, `.mentu/context/product-contract.md`, and `.mentu/reports/upstream-baseline.md`. Inspect the current public `clioo/write-that-down-patrick` repository read-only, especially `WriteThatDownKit`, `SessionOrchestrator`, detection/audio/transcription abstractions, `TranscriptWriter`, configuration, and tests. Do not fork or modify that repository unless a concrete missing reusable boundary is proven; if so, document the gap instead of expanding scope silently.

Required first slice:

- Detect whether Write That Down is installed/configured and model unavailable, disabled, enabled, recording, saved, and failed states honestly.
- Read a configured transcript root, defaulting compatibly to `~/Transcripts`, and parse its date-folder/Markdown transcript convention without taking ownership of unrelated files.
- Model each meeting as a workspace-like object containing its folder, transcript, status, and selected existing Drogon harness/model policy.
- Add a Meetings route/page inside the existing shell. When unavailable, show a restrained enable/install explanation; do not clone the SwiftUI UI.
- Open a meeting through existing folder/workspace and harness-session machinery where possible.
- Exclude the Write That Down Pi-only assistant/provider UI. Meeting Q&A uses Drogon's existing harness selection.
- Define, but do not fake, a future adapter seam for live detection/events and shared Parakeet model storage. Never start recording or download a speech model without explicit user action.
- Preserve macOS-only capture boundaries while keeping transcript browsing and unavailable states safe on Linux, Windows, SSH, and paired clients.

Add `src/shared/drogon-meeting-contract.test.ts`, `src/main/meetings/write-that-down-bridge.test.ts`, and `src/renderer/src/components/meetings/MeetingsPage.test.tsx`. Cover transcript discovery, malformed files, installation state, workspace mounting, harness selection, and platform gating. Run focused tests and typechecks. Output exactly `DROGON_MEETINGS_COMPLETE` only after they pass.
