# Corrections to Local Preview Updater Isolation

Coordinator inbox checked via `orca orchestration check --terminal term_2bd0a094-7f6e-4dcc-a1df-eee3228570a3 --all --json` before starting and again before completion — both returned `"messages": [], "count": 0"` (no queued messages beyond this task's own instructions). All four required corrections below came from the task body itself.

## 1. Marker policy: ENOENT vs. present-but-broken

**Was:** every read/parse failure (missing file, unreadable, malformed, wrong schema) failed open to "ordinary release."

**Now (`src/main/updater-local-preview-marker.ts`):** an explicit tri-state domain,
`LocalPreviewMarkerState = 'absent' | 'preview' | 'unusable'`, one cache (no parallel read path):

- `absent` — `!app.isPackaged`, or the marker file doesn't exist (`ENOENT`), or `resourcesPath`
  itself is unavailable (only possible in a non-packaged/test process — a real packaged Electron
  app always has one). **Ordinary release, unchanged.**
- `preview` — marker file exists and validates (`isLocalPreview === true`, numeric
  `formatVersion`). Updates unavailable.
- `unusable` — marker file exists but any other read error (e.g. `EACCES`), malformed JSON, or a
  value that fails validation (wrong type, missing `formatVersion`). **Updates unavailable —
  never silently ordinary.** A marker that exists at all means packaging intended a non-updating
  build; a read/validation failure must fail closed, not open.

`isPackagedLocalPreview()` is now `state !== 'absent'` (true for both `preview` and `unusable`).

**Regression caught before completion:** my first pass also routed "packaged but `resourcesPath`
missing" through `unusable`. Since the shared test harness (`updater-test-harness.ts`) sets
`app.isPackaged = true` but never sets `process.resourcesPath`, that flipped every other updater
test's real (unmocked) `isPackagedLocalPreview()` to `true`, cascading into 149 failures across 16
files (feed URL never set, background checks skipped, remote-support reason wrong everywhere).
Fixed by keeping that specific branch as `absent` — it can only occur in a non-Electron/test
process, not a genuine broken package — and reran the full suite to confirm 0 regressions.

**Tests** (`src/main/updater-local-preview-marker.test.ts`, 10 cases): unpackaged, ENOENT (absent),
valid preview, additive/unknown-field preview (legacy metadata compatibility), `EACCES` via a
`node:fs` passthrough mock (`unusable`), malformed JSON (`unusable`), wrong-typed field
(`unusable`), missing `formatVersion` (`unusable`), missing `resourcesPath` (`absent`), and
per-process caching via `resetLocalPreviewMarkerCacheForTests`.

## 2. Copy: no branding, no unsafe "latest release" advice

**Was:** *"This is a local preview build, not an installed release, so Orca will not check for or
install updates automatically. Download and install the latest release manually if you want to
update."* — named the upstream app and pointed a Drogon Mentu preview user at "the latest
release," which could be read as the unrelated upstream Orca release.

**Now (`src/main/updater-local-preview-status.ts`):** *"Automatic updates are unavailable for this
preview. Install a newer preview build manually."* — no app name, and "a newer preview build"
instead of "the latest release." No STYLEGUIDE-governed component/token changed, only this plain
string.

## 3. Quiet boot, not an error on every launch

**Was:** `setupAutoUpdater` called `sendStatus({ state: 'error', ... })` for a marked preview
before returning. Checked the actual renderer handling, not assumptions:
`UpdateStatusSegment.tsx` renders its status-bar segment ("Update failed" icon + tooltip)
**unconditionally whenever `status.state === 'error'`**, with no `userInitiated` gate — so every
boot of a marked preview would show a permanent status-bar error segment, an unwanted "toast" for
a build that was never supposed to update. (`isUpdateCardVisible` in `update-card-visibility.ts`
does gate the full error *card* on `userInitiated`/`version`/`recovery`, but that gate does not
exist on the status-bar segment.)

**Now (`src/main/updater/updater-setup.ts`):** the marker check returns silently — no `sendStatus`
call, `currentStatus` stays at its default `'idle'`, identical in shape to the existing
unpackaged/dev early return two lines above it. A user-initiated action still gets the
explanatory, non-retryable status: `checkForUpdatesFromMenu` (all variants including
local-build/pinned-build, gated by one check before the branches), `downloadUpdate`, and
`quitAndInstall` still call `sendStatus(createLocalPreviewUnsupportedStatus())` before refusing.
`checkForUpdateNudge`'s defense-in-depth guard was already silent (no status send), so it needed
no change.

**Tests:** the isolation suite now asserts `lastStatus(send)` is `undefined` after setup (not the
error status), plus a dedicated test that no `updater:status` IPC message is sent at all during
boot; the four user-initiated entrypoints keep their existing assertions that they *do* return the
explanatory status.

## 4. Local update-support projection: `automatic:false`, existing reason, no cross-host leakage

**Was:** `getRemoteServerUpdateSupport()` had no explicit preview branch. It happened to still
report `automatic:false` for a preview (via the pre-existing `!this.autoUpdaterInitialized`
fallback, since a preview's `setupAutoUpdater` never reaches `this.autoUpdaterInitialized = true`)
— but with `reason: 'updater-unavailable'`, which reads as "the updater subsystem is broken," not
"this build only updates manually."

**Now (`src/main/updater/updater-remote-status.ts`):** an explicit branch, checked before the
`autoUpdaterInitialized` fallback, reporting `{ automatic: false, reason:
'manual-service-update-required' }` — reusing the exact existing reason value already used for the
Linux root-package/service-update-required case (no new enum member, per
`src/shared/remote-server-update.ts`'s closed `RemoteServerUpdateSupport['reason']` union — read
before editing, along with `docs/reference/remote-wire-compatibility.md` and
`docs/reference/ssh-execution-boundary.md`, and no wire shape or opcode was touched).

**Execution-host ownership / no cross-host leakage:** `getRemoteServerUpdateSupport()` takes no
target-host parameter — it only ever describes *this* process's own capability. The client-facing
remote-host code paths (`src/renderer/src/runtime/remote-server-updater-polling.ts`,
`RemoteServerUpdateStatus.tsx`, `src/main/runtime/remote-server-updater.ts`'s pluggable adapter)
receive their snapshot from whichever process is actually being queried; an independent remote
host's own `getRemoteServerUpdateSupport()` runs in that host's own process with its own marker
state, so a local preview's marker cannot suppress or otherwise affect it. No shared/global state
crosses that boundary — verified by inspection, not modified, since this is out of this task's
owned surface (local marker/status/entrypoints + this one existing projection).

**Tests:** a marked preview's `getRemoteServerUpdateSupport()` returns exactly `{ installMode:
'interactive', automatic: false, reason: 'manual-service-update-required' }`; calling
`checkForRemoteServerUpdate('runtime-1')` on a marked preview throws
`remote_update_manual_required` without ever calling into `checkForUpdatesFromMenu`/`autoUpdater`;
an unmarked (ordinary) build still reports `{ automatic: true, reason: 'available' }` (regression
guard, confirming the projection is unchanged for real releases).

## Checks run (all green)

- `src/main/updater-local-preview-marker.test.ts` — 10/10
- `src/main/updater.local-preview-isolation.test.ts` — 13/13 (was 9; +4 for quiet-boot and the
  remote-support projection)
- `config/scripts/local-preview-build-marker.test.mjs` — 5/5 (unchanged by this correction pass)
- `config/scripts/electron-builder-config.test.mjs` — unchanged assertions, still green
- Full existing updater regression suite: `vitest run --config config/vitest.config.ts
  src/main/updater` → **27 files, 314/314 passing** (0 regressions after the resourcesPath fix;
  caught and fixed a 149-test regression from the first pass of correction #1 before reporting)
- Combined run (`src/main/updater` + both config packaging test files): **29 files, 348/348**
- `pnpm run tc` (full project typecheck, all projects) — clean
- `oxlint` on every changed/added file — clean, zero `max-lines`/rule disables added
- `oxfmt --check` on every changed/added file — clean (one auto-format applied to the isolation
  test file's message-constant line wrap, reverified green after)

No inference beyond the task text was needed to resolve ambiguity — the coordinator's four points
each named an exact required behavior and, where relevant, the existing vocabulary/contract to
reuse, and the renderer files were read directly rather than assumed. No commits, resets, network
access, builds, or nested worker/task spawns were performed.
