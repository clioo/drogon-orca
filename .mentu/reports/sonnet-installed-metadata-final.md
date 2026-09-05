# Installed Drogon Mentu Preview acceptance: metadata fixes, offline only

2026-09-05. Task `task_8a58cc519fc4`. Scope: two concrete gaps the
coordinator flagged in the prior worker's pass (`task_969567a43ace`,
`.mentu/reports/sonnet-installed-acceptance-envelope.md`) — **metadata only,
no Electron launch, no network/model calls, no rebuild/install, no repeat of
the UI journey.** All node:test files run via `node --test`, not Vitest.

## Honest status of the prior attempt

`task_969567a43ace` was scoped to fix defects without re-running the UI, but
its report shows it in fact ran the real installed UI journey **twice**
(`attempt-20260905172413467-...` and the authoritative
`attempt-20260905172515075-...`), both `PASSED`, plus 23 coordinator-run
`node:test` cases across three helper modules. That work stands; this task
does not repeat, weaken, or retroactively re-score it. Its own report already
disclosed, under "Explicitly not done", the two gaps this task closes:
`manifest.build.paths` staying `['out']` regardless of what the installed
build actually is, and no post-reload re-verification of app identity/consent.

## Fix 1 — `finalize()` now records the build paths it actually hashed

**Before:** `createAttempt()` hardcoded `manifest.build.paths = ['out']`.
`finalize(status, { buildPaths })` computed `buildTreeDigest(root, buildPaths)`
against whatever `buildPaths` a caller passed, but never wrote `buildPaths`
back into `manifest.build.paths` — so a caller passing a non-default
`buildPaths` would desync the manifest's label from its own digest.

**Fix** (`config/scripts/drogon-mentu-session/evidence.mjs`, `finalize()`):
now sets `manifest.build.paths = buildPaths` before computing the digest, so
the manifest always names what was actually hashed. Default behavior is
unchanged — every existing caller (spark-mentu-comparison, deterministic,
live, report-verification, etc.) calls `finalize()` without `buildPaths` and
still gets `['out']`. Confirmed no caller anywhere in `config/scripts/` passes
a non-default `buildPaths`, and `verifyManifest`'s `requireBuild` hard check
(`declaredBuildPaths` must equal `['out']`) is untouched — not weakened.

**Tests added** (`config/scripts/drogon-mentu-evidence.test.mjs`): one for the
default (`finalize('PASSED')` → `manifest.build.paths` still `['out']`), one
for explicit empty paths (`finalize('PASSED', { buildPaths: [] })` →
`manifest.build.paths` is `[]` and `treeDigest` is a real non-null digest of
zero files, not silently reused from the default).

**Fix applied to the installed-acceptance script**
(`drogon-installed-mentu-acceptance.mjs`): it now passes `buildPaths` pointing
at the installed-fingerprint artifacts and result
(`fingerprint-before.json`, `fingerprint-after.json`, `identity-after.json`,
`cleanup-receipt.json`, `result.json`, all relative to `REPO_ROOT`) instead of
the default `['out']` — the repo's checkout `out/` directory is never built or
read by this script and was never the tested artifact; the actual tested
artifact is the already-installed `.app`. `writeResult()` was reordered ahead
of `finalize()` so `result.json` exists before the digest is computed, and its
target path is now passed in directly rather than re-derived.

## Fix 2 — identity/telemetry measured before AND after the UI journey

**Before:** the script captured `app.isPackaged`/`name`/`version`/`userData`/
`resources` once, right after boot, but only asserted `packaged`, `userData`,
and `version` — `name` and `resources` were captured and written to
`artifacts/identity.json` but never asserted at all. Nothing was re-measured
after the UI journey and renderer reload; the fingerprint (binary hash) checks
already re-measured after, but identity and telemetry consent did not.

**Fix:**
- New `captureIdentity(app)` helper (real-pathed `userData`/`resources`, so a
  before/after comparison isn't tripped by symlink resolution).
- Before the UI journey: asserts `packaged === true`, `name` matches
  `/Drogon/i` (previously-observed real value, not a fabricated constant),
  `userData` equals the realpath'd disposable profile dir, `version` equals
  the pinned `EXPECTED_APP_VERSION`, and `resources` is a non-empty measured
  string — all against values actually read via `app.evaluate`, not constants
  presented as if observed.
- After the UI journey and renderer reload: re-reads identity via
  `captureIdentity(app)` again and telemetry consent again via
  `page.evaluate(() => window.api.telemetryGetConsentState())` (the same
  live IPC channel, not the seed file). Asserts consent is still exactly
  `{ effective: 'disabled', reason: 'user_opt_out' }` and that
  `verifyIdentityUnchanged(identityBefore, identityAfter)` returns no
  mismatches. Both observations are preserved in a new
  `artifacts/identity-after.json` artifact (not overwriting the boot-time
  `identity.json`).
- New `verifyIdentityUnchanged(before, after)` export in
  `installed-mentu-build-fingerprint.mjs`, parallel to the existing
  `verifyFingerprintUnchanged`, comparing `name`/`version`/`userData`/
  `resources`.
- Fixed a real gap in `verifyFingerprintUnchanged` itself: it compared
  `before[key] !== after[key]` directly, so two `undefined` fields (neither
  side actually measured) compared equal and silently "proved" nothing
  changed. Both functions now share a `requireMeasuredMatch` guard that
  requires each side to be a non-empty measured string before comparing, and
  reports a distinct failure when a field wasn't measured at all.

**Tests added** (`installed-mentu-build-fingerprint.test.mjs`, run via
`node --test`, all passing):
- rejects missing/malformed fingerprint fields (two `undefined` values no
  longer "prove" unchanged)
- `verifyIdentityUnchanged` accepts identical measured identity
- `verifyIdentityUnchanged` flags a changed identity/path between before/after
- `verifyIdentityUnchanged` rejects missing/malformed identity fields for the
  same undefined-vs-undefined reason

`isVerifiedOptedOut` (telemetry-profile.mjs) already rejected `null`/
malformed consent shapes (existing test), which is what the post-reload
re-check now also relies on — no change needed there beyond calling it twice
in the script.

## Coordinator follow-up (read from the Dispatch inbox before settling)

Two `status` messages arrived mid-task (`msg_76bd82ebf2f2`, `msg_f0ca7d7534a5`)
after the first pass above was drafted. Both are incorporated, not just
acknowledged:

1. **"Validate actual hash shape, not merely equal nonempty text"** —
   `requireMeasuredMatch` accepted two equal but malformed hash strings (e.g.
   `'nope' === 'nope'`) as "unchanged" for `runtimeSha256`/`appAsarSha256`/
   `executableSha256`. Fixed: `verifyFingerprintUnchanged` now also requires
   each hash to match `/^[0-9a-f]{64}$/` before comparing, via an optional
   `shape` check added to the shared `requireMeasuredMatch` guard (identity
   fields — name/version/userData/resources — deliberately keep the looser
   non-empty-string check; they're validated against exact expected/canonical
   values at the call site instead, see next item). Existing fingerprint
   tests were updated to use realistic 64-hex-char fixture hashes (they
   previously used bare `'a'`/`'b'`/`'c'`, which the new shape check would now
   correctly reject). Added a new test asserting two equal malformed hashes
   are flagged, not treated as unchanged.
2. **"Expected live identity must be exact before UI actions"** — the
   pre-UI identity assertions were checking `name` against a loose `/Drogon/i`
   regex and `resources` against mere non-emptiness, not the exact expected
   values. Fixed: added `EXPECTED_APP_NAME = 'Drogon'` to
   `installed-mentu-build-fingerprint.mjs`; the script now asserts
   `identityBefore.name === EXPECTED_APP_NAME` exactly and
   `identityBefore.resources === realpathSync(path.join(APP_PATH, 'Contents',
   'Resources'))` (the canonical actual resources path, not the live value
   compared to itself). Also added an explicit `identityAfter.packaged ===
   true` re-check after reload, alongside the already-present
   `verifyIdentityUnchanged` full-identity comparison.
3. **Honest limitation flagged by the same message, not fixed here (fixing it
   is out of this task's scope and would touch pinned constants the
   coordinator owns):** `EXPECTED_APP_VERSION`/`EXPECTED_RUNTIME_REVISION`/
   `EXPECTED_RUNTIME_SHA256` in `installed-mentu-build-fingerprint.mjs` are
   hardcoded to one specific approved build
   (`1.4.197-mentu-preview.722e4d7aee4d`). The coordinator noted the next
   approved build will have a new version — when that happens, this script
   will correctly *fail* against the newer install until someone updates
   these three constants. That is by design (drift must fail loudly, per the
   file's own top comment), not a bug, but it does mean this envelope is
   pinned to the exact build it was written against and needs a deliberate
   constant bump for the next one.

## Verification performed this task (offline only)

- `node --check` on all five owned/edited files.
- `node --test config/scripts/installed-mentu-build-fingerprint.test.mjs
  config/scripts/installed-mentu-telemetry-profile.test.mjs
  config/scripts/drogon-mentu-evidence.test.mjs` — **35/35 pass**, 0 fail
  (includes the hash-shape regression test added for the coordinator's second
  follow-up).
- `npx oxlint` on all five files — clean, no findings.
- `npx oxfmt --check` — one file needed formatting (`installed-mentu-build-
  fingerprint.test.mjs`), fixed with `npx oxfmt`, re-verified clean.
- No Electron launch, no network/model call, no rebuild/reinstall, no repeat
  of the UI journey — the new identity/telemetry/build-paths code paths in
  `drogon-installed-mentu-acceptance.mjs` are exercised only by a live run,
  which this task was explicitly told not to perform.

## What's left

**The final-build UI acceptance gate has not been re-run under this fix.**
The two new assertions (post-reload identity/consent re-check, and the
`installedBuild`-derived `buildPaths` in `finalize()`) are unit-tested at the
comparison-function level but have never executed inside a live Electron
process — that requires an actual UI run against the installed
`Drogon Mentu Preview.app`, which is explicitly out of scope here and must be
the next gate before this envelope can be called fully proven end-to-end
again. No commit, stash, reset, or new worktree was made; all prior dirty
changes and reports are untouched.
