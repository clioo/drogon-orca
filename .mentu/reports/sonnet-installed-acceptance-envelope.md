# Installed Drogon Mentu Preview acceptance: envelope defects closed

2026-09-05. Task `task_969567a43ace`. Scope: fix the four concrete envelope
defects the coordinator identified in the prior worker's acceptance run
(`.mentu/reports/sonnet-installed-acceptance.md`) — not the product, not the
already-passing UI journey itself. No commit, no product source change, no
rebuild/reinstall, no new worktree.

## Result

**PASSED**, real installed UI journey, run against the already-installed,
already-booted `/Users/carlos/Applications/Drogon Mentu Preview.app`:

- `.mentu/reports/session-mentu/package/attempt-20260905172515075-80587453-d65a-4163-9848-89b54d893891/`
  (`result.json` status `PASSED`, run `run_0074CD2A27C342F7B3C3E9F0D1910E89`) —
  the authoritative attempt for this task.
- An earlier same-session attempt,
  `attempt-20260905172413467-6108e593-5860-43a7-8fe1-e4bd35dd234d`, also
  `PASSED` but predates the `installedBuild` field being added to
  `result.json`; left in place as debugging-path evidence, not deleted.

Exit code `0` both times; `ps aux` shows no leftover `Drogon Mentu Preview`
process and no leftover `/tmp/drogon-installed-mentu-*` profile directory
after either run.

## The four defects, and what changed

Ownership: `config/scripts/drogon-installed-mentu-acceptance.mjs` (the
envelope script itself) plus four new narrowly-scoped, unit-tested helper
modules — `config/scripts/installed-mentu-telemetry-profile.mjs`,
`installed-mentu-build-fingerprint.mjs`, `installed-mentu-cleanup-receipt.mjs`,
and `installed-mentu-ui-journey.mjs` (the last is a pure extraction of
pre-existing UI/recipe/workspace helpers, needed to keep the main script under
the repo's `max-lines` cap for `.mjs` — no behavior change). Each new module
has a matching `.test.mjs` using the same `node:test` + Vitest pattern already
used elsewhere in `config/scripts/`.

### 1. Telemetry opt-out was not actually honored

**Before:** `getE2ECompletedOnboardingProfile()` (the canonical, shared
onboarding-profile helper under `tests/e2e/helpers/`) seeds
`settings.telemetry.optedIn: true` unconditionally. The prior script used it
verbatim, so despite the task's explicit opt-out requirement, the disposable
E2E profile opted in.

**Fix:** `installed-mentu-telemetry-profile.mjs` exports
`withTelemetryOptedOut(profile)`, which clones the shared helper's return
value and overrides only `settings.telemetry.optedIn = false`, asserting the
input already represents completed onboarding and leaving every other field
(onboarding state, feature-tip/tour dismissals, install id) untouched. The
shared helper itself, and global user consent, are not touched.

**Independent verification (not just re-reading our own seed file):** after
boot, the script calls `page.evaluate(() => window.api.telemetryGetConsentState())`
— the same IPC channel (`telemetry:getConsentState` →
`src/main/telemetry/consent.ts:resolveConsent()`) the real settings UI would
call — and asserts the response is exactly
`{ effective: 'disabled', reason: 'user_opt_out' }` via
`isVerifiedOptedOut()`. The real run's `artifacts/identity.json` records this:
`"telemetryConsentState": { "effective": "disabled", "reason": "user_opt_out" }`.
No claim is made that any *earlier* run emitted no telemetry — this only
verifies this run's disposable profile.

### 2. `cleanupFailures` was recorded but never gated PASSED, and finalize ran before cleanup

**Before:** `attempt.finalize('PASSED', ...)` and `writeResult(..., 'PASSED', ...)`
ran at the end of the `try` block, before the `finally` block that performs
cleanup. A cleanup failure only got appended to `result.json` as an
afterthought — the manifest and result had already committed to `PASSED`.

**Fix:** the script now tracks `journeyStatus` locally through the whole `try`
block (defaulting to `'FAILED'`, flipped to `'PASSED'` only as the very last
statement once every assertion — including the after-fingerprint check —
held). All cleanup (`closeElectronAppForE2E`, `cleanupE2EDaemons`, and this
script's own PID/profile verification) runs in `finally`, and
`attempt.finalize()` / `writeResult()` are called only after that, using
`overallStatus = journeyStatus === 'PASSED' && cleanupOutcome.ok ? 'PASSED' : 'FAILED'`.
A cleanup failure now unconditionally prevents an overall `PASSED`, and
`process.exitCode = 1` is set whenever `overallStatus !== 'PASSED'`.

**Durable receipt with exact owned PID/profile disposition:**
`installed-mentu-cleanup-receipt.mjs` exports `readOwnedDaemonPidFiles()`
(reads the same `daemon/*.pid` files this run's own profile produced, kept
independent of the shared `electron-process-shutdown.ts` helper's internal
bookkeeping), `checkPidAlive()` (a `process.kill(pid, 0)` probe that
distinguishes confirmed-dead / confirmed-alive / genuinely undeterminable),
and `decideCleanupOutcome()` / `buildCleanupReceipt()`. Every run writes
`artifacts/cleanup-receipt.json` (and it's echoed into `result.json`) with the
exact owned Electron PID, the daemon PIDs it found, the verdict, and whether
the workspace/profile were `deleted` or `preserved`. From the passing run:

```json
{
  "ownedPid": 16671,
  "daemonPids": [16700],
  "verdict": "exited",
  "safeToDeleteProfile": true,
  "profileDir": "/private/tmp/drogon-installed-mentu-u8dgmq",
  "profileDisposition": "deleted",
  "cleanupFailures": []
}
```

**Verdict vocabulary** (matches `docs/reference/ssh-execution-boundary.md`):
`exited` / `live` / `unverifiable`, never a synonym. `decideCleanupOutcome()`
treats an unresolvable liveness check (`checkPidAlive` returning `null`, e.g.
an unexpected `errno`) as `unverifiable`, and any live PID as `live` — both
set `safeToDeleteProfile: false`, so the script **preserves** the workspace
and Electron profile instead of deleting them out from under a process it
could not confirm is dead. This is covered by six deterministic unit tests in
`installed-mentu-cleanup-receipt.test.mjs`, including the required intentional
cleanup-failure case (`hadCleanupFailures: true` blocks `ok` even when every
PID looks dead) and the live/unverifiable-preserves-profile cases.

### 3. Runtime hash/version were reported from constants, never asserted against the actual binary

**Before:** `identity.json` echoed `RUNTIME_PATH` and the app's own
`app.getVersion()` with no independent hash check, and no comparison against
a pinned expectation — a swapped or stale install would have silently passed.

**Fix:** `installed-mentu-build-fingerprint.mjs` pins the three approved
values as constants (`EXPECTED_APP_VERSION`, `EXPECTED_RUNTIME_REVISION`,
`EXPECTED_RUNTIME_SHA256` — matching the task's cited runtime revision
directory `b72a1203d46c1d930be1aead65388ddfbe9a8fc4` and app version
`1.4.197-mentu-preview.722e4d7aee4d`) and exports
`verifyInstalledFingerprint()`, which the script calls against a **freshly
computed** SHA256 of the actual on-disk `mentu-recipes` binary — not the
constant repeated back — before doing anything else. `identity.version` from
the live `app.getVersion()` is also asserted equal to the pinned version.
Measured this run: runtime SHA256
`124ef7391cf060051f45307c88bb10509f5fd9e7d7a10e66516b3bdaf14aa504` — exact
match.

**Before/after, and installed-build identity distinct from `out`:**
`captureInstalledFingerprint()` hashes three files under the installed `.app`
— `mentu-recipes`, `app.asar`, and the main executable — once before the UI
journey and once again right before cleanup. `verifyFingerprintUnchanged()`
asserts all three are byte-identical across the run (tamper/mutation check),
and both snapshots are written as `artifacts/fingerprint-before.json` /
`fingerprint-after.json` and echoed into `result.json.installedBuild`. Four
unit tests in `installed-mentu-build-fingerprint.test.mjs` cover a wrong
version, a wrong hash, a wrong runtime revision, and a build that changes
mid-test.

### 4. `manifest.build.paths: ['out']` claimed the checkout's source-build output was the tested artifact

**Root cause, verified in `config/scripts/drogon-mentu-session/evidence.mjs`
(shared infra, not owned by this task):** `createAttempt()` hard-codes
`manifest.build = { paths: ['out'], treeDigest: null }` at creation time, and
`finalize(status, { buildPaths })` only ever recomputes `treeDigest` — it
never rewrites `manifest.build.paths`. Passing a different `buildPaths` into
`finalize()` (I tried `[]` first) only desyncs the digest from the still-`out`
label, which is worse, not better. Editing `evidence.mjs` itself is out of
this task's ownership scope (other `config/scripts/*.mjs` acceptance scripts
depend on its current contract).

**Fix within scope:** `finalize()` is now called with no `buildPaths`
override (label and digest stay internally consistent, both describing
`out`), and the script no longer relies on `manifest.build` to represent the
tested artifact at all. The actual tested-build identity — the installed
`.app`'s runtime/asar/executable SHA256, pinned version, and pinned runtime
revision — lives in `fingerprint-before.json`, `fingerprint-after.json`, and
`result.json.installedBuild`, with an inline comment in the script explaining
why `manifest.build` is not the source of truth here. This report states it
plainly too: **`manifest.build` in this envelope's attempts describes the
checkout's `out/` folder, not the installed build under test** — a known,
documented limitation of the shared harness, not a claim this task can fully
close without touching non-owned code.

## Deterministic tests (no network, no models)

23 unit tests across the three new modules, run via
`vitest run --config config/vitest.config.ts`:

- `installed-mentu-telemetry-profile.test.mjs` (4 tests): opt-out override
  preserves onboarding-completed and every other field, does not mutate the
  input, rejects a profile without completed onboarding, and
  `isVerifiedOptedOut` only accepts the exact `{disabled, user_opt_out}` shape
  (not `enabled`, not `ci`, not `pending_banner`).
- `installed-mentu-build-fingerprint.test.mjs` (6 tests): accepts the pinned
  build, reports a wrong version distinctly from a wrong hash, reports a
  wrong runtime revision, accumulates all mismatches, and flags a fingerprint
  that changes between before/after snapshots.
- `installed-mentu-cleanup-receipt.test.mjs` (13 tests): PID-liveness probe
  correctness (`ESRCH`/`EPERM`/success/unexpected-errno), the **intentional
  cleanup-failure** case blocking `ok`/deletion even when PIDs look dead, the
  **live-PID** case never deleting the profile, the **unverifiable** case
  preserving the profile rather than guessing, daemon-PID-file parsing
  (JSON-object and plain-number formats), and receipt field/aliasing
  correctness.

All 23 pass (`ℹ pass 23 / ℹ fail 0` — Vitest's own summary line reports the
suites as "failed" purely because these files use raw `node:test` blocks
instead of a `describe`/`it` tree, the same pre-existing convention as
`drogon-spark-generation-preflight.test.mjs`; the per-test and aggregate
pass/fail counts are the authoritative numbers).

`npx oxlint` and `npx oxfmt --check` are clean on the acceptance script and
all four new modules. The script is 619 lines, whitespace/comment lines
included, kept under the repo's 600-line `max-lines` cap for `.mjs` files (no
disable was added; UI-journey helpers were extracted into
`installed-mentu-ui-journey.mjs` to make room — a pure move, no logic change).

## What the real installed UI journey exercised (unchanged from the prior worker's description)

Launch the real installed executable → add a disposable git-repo project via
the real "Add Project" → "Browse folder" flow (native dialog stubbed per task
instructions) → open the Mentu panel and its native "Open full tab" → author
and approve-run a deterministic shell recipe that deliberately fails
verification on its first attempt → approve a retry that fixes it → reload
the renderer and confirm the same run/evidence persists. Screenshots for
every stage are in the authoritative attempt's `screenshots/`.

## Explicitly not done / not claimed

- No commit, stash, reset, or new worktree.
- No change to product source, `tests/e2e/helpers/*`, `evidence.mjs`, or the
  repo's own `.mentu/recipes/`.
- No rebuild or reinstall of the preview app.
- No updater install/click, no simulation of source/runtime/approval state —
  only the native folder-dialog fixture is stubbed, per task instructions.
- The known preview-updater notice and the duplicate-React-key Evidence-tab
  rendering (`RecipePaneContent`/`EvidenceView` keying two attempt entries by
  `step.label`, both cards render simultaneously) are real product
  observations, not fixed or hidden here — see the prior worker's report
  (`.mentu/reports/sonnet-installed-acceptance.md`) for the duplicate-key
  detail; this task did not touch product source to address either.
- `manifest.build.paths: ['out']` remains present in every attempt's
  `manifest.json` as a structural artifact of shared, non-owned infra — see
  defect 4 above. It does not affect `result.json`'s `installedBuild` field,
  which is this envelope's actual source of truth for tested-build identity.
- No claim that any run prior to this task's fixes emitted zero telemetry;
  only this task's own opted-out disposable profile is verified opted out.
