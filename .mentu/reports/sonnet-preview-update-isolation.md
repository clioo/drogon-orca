# Local Drogon Mentu Preview: Updater Isolation

## Problem

`.mentu/reports/session-mentu/package/attempt-20260905170302312-14be890a-3014-4615-8473-08de79400bf4/retry-success.png`
showed a packaged local preview build (`com.clioo.drogon.mentu-preview`, version
`1.4.197-mentu-preview.*`) reporting "Update Available for v1.4.197" against the real
`stablyai/orca` GitHub release feed (`src/main/updater/updater-setup.ts` sets that feed
unconditionally on `activeUpdateSource === 'release'`). A preview build's distinct bundle id and
version string are packaging-script conveniences, not a contract the updater ever reads, so the
preview inherited every ordinary-release update behavior: background checks on an interval, daily
resume/focus polling, stale campaign nudges, and menu-triggered checks/downloads/installs, all
against the real feed.

## Fix: an immutable packaged marker, not a name or env check

Added a single boolean fact, written once at package time and never mutated, that every update
entrypoint consults before doing anything network- or install-affecting.

- **`src/shared/local-preview-marker-contract.json`** — the marker's shape:
  `{ "formatVersion": 1, "isLocalPreview": true }`. Single source of truth for the writer.
- **`config/scripts/local-preview-build-marker.cjs`** (new) — `isLocalPreviewPackageBuild()` reads
  the explicit `ORCA_LOCAL_PREVIEW_BUILD=1` env var (the only way in; no default-on path);
  `writeLocalPreviewMarker(resourcesDir)` writes the contract verbatim to
  `orca-local-preview.json` in the packaged resources directory.
- **`config/electron-builder.config.cjs`** — `afterPack` now calls `writeLocalPreviewMarker` when
  requested, for every platform (unlike the Linux-only `package-type` file, this must hold on
  macOS/Windows too since the evidence build was a macOS DMG-preview).
- **`src/main/updater-local-preview-marker.ts`** (new) — `isPackagedLocalPreview()` reads and
  validates the marker at runtime, mirroring the existing `linux-update-package-type.ts` marker
  pattern (cached per process, read-once). Any absence, unpackaged run, missing
  `resourcesPath`, unreadable file, or malformed JSON **fails open** (`false`, ordinary build) —
  the opposite of the Linux marker's fail-closed default, deliberately: this marker only *removes*
  capability, so a corrupt marker must never disable updates for a real user install. A marker
  with additive/unknown fields still validates (legacy metadata compatibility), since only
  `isLocalPreview === true` (boolean, strict) and a numeric `formatVersion` are checked.
- **`src/main/updater-local-preview-status.ts`** (new) — `createLocalPreviewUnsupportedStatus()`
  returns `{ state: 'error', message: '...', retryable: false }`, reusing the exact `UpdateStatus`
  idiom already used for the Linux externally-managed-install refusal
  (`linux-package-downloaded-status.ts`), not a new state or a hidden toast.

## Entrypoints gated (all in `src/main/updater/`)

| File | Guard added |
|---|---|
| `updater-setup.ts` (`setupAutoUpdater`) | Returns immediately after the marker check — **no** feed URL is set, no `registerAutoUpdaterHandlers`, no resume/focus listeners, no initial or scheduled background check, no nudge poll ever start. |
| `updater-menu-checks.ts` (`checkForUpdatesFromMenu`) | Single gate before the default/prerelease/perf/local-build/pinned-build branches — covers every menu-driven variant in one place. |
| `updater-download-install.ts` (`downloadUpdate`, `quitAndInstall`) | Refuses before touching `autoUpdater`/timers; `quitAndInstall` guard covers a direct IPC call even though `downloadUpdate` already prevents ever reaching a downloaded state. |
| `updater-nudge.ts` (`checkForUpdateNudge`) | Defense in depth — unreachable via the normal path since `setupAutoUpdater` never calls it for a marked preview, but guarded directly too. |

Remote-server update paths (`updater-remote-status.ts`, `runtime/remote-server-updater.ts`,
`checkForRemoteServerUpdate`/`downloadRemoteServerUpdate`/`installRemoteServerUpdate`) were
**not** touched — those operate on an independent remote host's own update state
(execution-host ownership per `docs/reference/ssh-execution-boundary.md`), unrelated to this
local packaged binary's identity. `docs/reference/remote-wire-compatibility.md` was reviewed;
no wire param, stream opcode, or published content changed.

## Tests

- `src/main/updater-local-preview-marker.test.ts` (new, 9 tests) — marker read/validate logic:
  unpackaged, missing marker, valid marker, additive-field legacy compatibility, malformed JSON,
  wrong-typed field, missing `resourcesPath`, and per-process caching.
- `src/main/updater.local-preview-isolation.test.ts` (new, 9 tests) — end-to-end against the real
  `updater.ts` module (same harness/mocking pattern as
  `updater.linux-externally-managed.test.ts`): marked preview never sets the feed URL, never
  starts a background check, never registers resume/focus listeners, never polls the nudge
  campaign, and refuses menu/local-build/download/quit-and-install actions with the honest
  unsupported status and zero calls into the mocked `autoUpdater`/`app.quit`; an unmarked build
  still checks and updates normally (regression guard).
- `config/scripts/local-preview-build-marker.test.mjs` (new, 5 tests) — packaging-side writer:
  env-var gate, verbatim contract write, filename/runtime-reader agreement.
- `config/scripts/electron-builder-config.test.mjs` (+2 tests) — confirms `afterPack` wires the
  marker call unconditionally on platform (not Linux/macOS-only) and that the env gate defaults
  off.

All new/changed tests run green together with the full existing updater suite
(`src/main/updater*`: 27 files, 308 tests passed) and the config packaging suite (3 files, 42
tests passed). `pnpm tc` (full) and `oxlint` on every changed/added file are clean. No `max-lines`
disables were added; the new isolation test carries its own standalone `isPackagedLocalPreview`
mock rather than growing the shared `updater-test-harness.ts`, which was already at its line
budget.

## Verified properties

- Signature verification untouched — no `verifyUpdateCodeSignature` override added or changed.
- No network request, download, install, or app rebuild/replacement was performed as part of this
  task; everything above is exercised through mocks and unit-level file I/O against temp
  directories.
- The marker is never visible-name-based: `productName`/`appId` overrides (as in the prior
  preview packaging attempt) have zero bearing on `isPackagedLocalPreview()`.

## Residual: rebuilt installed acceptance

This task did not repackage or reinstall Drogon Mentu preview. To close the loop end-to-end, a
follow-up needs to:
1. Package a preview build with `ORCA_LOCAL_PREVIEW_BUILD=1` set (alongside the existing preview
   appId/version overrides from the prior packaging attempt).
2. Confirm `orca-local-preview.json` lands in the packaged `Resources`/`resources` directory.
3. Launch the installed preview and confirm no update check fires (no network call to
   `github.com/stablyai/orca`), the Settings/menu update action reports the unsupported message,
   and an ordinary (non-preview) installed release still checks/updates normally.
