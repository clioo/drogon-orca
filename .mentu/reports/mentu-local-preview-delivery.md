# Drogon Mentu Preview: package delivery checkpoint

## Current status — 2026-09-05, 17:50 UTC

The Keychain blocker described below is historical and has been resolved by
the user. The installed preview subsequently completed actual approval,
controlled verification failure, retry, evidence inspection and renderer reload.
Latest inspected run: `run_0074CD2A27C342F7B3C3E9F0D1910E89`, under
`session-mentu/package/attempt-20260905172515075-80587453-d65a-4163-9848-89b54d893891`.
It ended `ok` after a failed first attempt and a `warn_bookkeeping` retry.
Before/after installed runtime, app.asar and executable hashes matched;
owned-process cleanup succeeded. This proves that journey on the installed
version below, not the newer uncommitted source changes.

Final acceptance metadata and retry-history UI corrections are currently being
developed by Claude Code Sonnet 5. Preview updater isolation independently
passed 348 tests but is not in the installed build yet. A fresh build and
installed acceptance remain required. The first difficult comparison ran and
failed to repair the fixture in both arms; it is not evidence of equal useful
performance. Version 2 is prepared, but effective native Pi profile parity
must be proven before executing it. All experimental inference remains Pi +
DGX Spark. See `sonnet-coordinator-checkpoint-20260905.md` for current evidence.

## Historical package checkpoint (preserved)

2026-09-05. **Installed preview; rendered acceptance BLOCKED at macOS Keychain.**
This is not a finalized or notarized release. The approved local development
acceptance and difficult comparison remain independently complete.

## Built and installed

- Source revision: `722e4d7aee4dfef5e4e3e74196b1153439124c2c`, a report-only
  descendant of the freshly accepted product revision `8594ce2368d4`.
- Packaging checkout: `/Users/carlos/Documents/Drogon-mentu-packaging`, branch
  `codex/mentu-local-package`, clean after building. Its prior signing branch
  remains preserved. The source and tested output in the session checkout were
  not rebuilt, switched, or modified by this package attempt.
- App: `/Users/carlos/Applications/Drogon Mentu Preview.app`.
- Bundle ID: `com.clioo.drogon.mentu-preview`; CFBundleName: `Drogon Mentu Preview`;
  displayed runtime name: `Drogon`.
- Version: `1.4.197-mentu-preview.722e4d7aee4d`, macOS arm64, Electron 43.4.1.
- Separate preview identity, no URL protocol registration or file associations,
  no publishing, and no replacement of `/Applications/Orca.app` or a user's CLI.
- Local ad-hoc signing only. `codesign --verify --deep --strict` passed on the
  build output and again after copying into the user's Applications directory.
- Main executable SHA-256:
  `cbdf60b5e97aa9a79396dd72de66904d01b8fd7ca9193aefafb87d34f549836b`.
- Info.plist SHA-256:
  `b4a7458fd622e60ef3e0c0ddc340a5d3cbbd18fa258f3f5d904337592427c911`.
- The installed Mentu executable matches the unchanged lock byte-for-byte:
  revision `b72a1203d46c1d930be1aead65388ddfbe9a8fc4`, SHA-256
  `124ef7391cf060051f45307c88bb10509f5fd9e7d7a10e66516b3bdaf14aa504`.
  The installed executable ran and reported `mentu-recipes 0.4.0`.

Typecheck, relay, CLI compilation/layout verification, production desktop build,
packaged-skills CLI check, web projection, native computer/keyboard/notification
helpers, native runtime check, and packaging all exited 0. The notification
helper uses the preview bundle ID. No global CLI installer was called.
The unchanged package hooks verified daemon boot, runtime dependencies, skills,
bundled plugins, and pinned Mentu identity before/after signing.

## Actual launch result, not a build-only success claim

Playwright launched the real packaged executable in background/headless mode
with a disposable profile. Main-process inspection confirmed `isPackaged: true`,
the exact version/resources path, and that `userData` pointed to that disposable
profile rather than Orca's data. No test-only renderer store was injected.

The renderer did not reach a visible body within 30 seconds. The app's own hang
record reported 45 seconds of unresponsiveness. A read-only native sample of
the exact launched process showed the main thread waiting in
`SecItemCopyMatching` → `SecKeychainItemCopyContent` → `SecurityServer::decrypt`.
This establishes a wait in the macOS Keychain; it does not prove which item or
whether a permission dialog was visible. No Keychain password, secret content,
or permission was read, changed, deleted, or bypassed.

The same attempt also recorded `listen EINVAL` for a daemon socket inside the
long temporary profile path, followed by the app's local-PTY fallback. A shorter
disposable profile is prepared at `/tmp/drogon-pkg-qa.cfJfWs` for the next check;
it has not yet been used to claim daemon recovery. Neither problem is hidden by
a passing package result.

The hung test process did not respond to graceful termination and was force
stopped by its verified PID, 98552. Only this owned disposable preview was
stopped; its controller then exited 1 with the original timeout. Orca PID 694
remained running. No user sessions or workspace files were removed. No model
inference, second comparison, upstream merge, or global provider change occurred.

## Evidence and remaining action

Preserved evidence is under
`.mentu/reports/session-mentu/package/attempt-20260905-722e4d7aee4d/`:

- `build-preview.mjs` and `build-receipts.json`: exact steps and package overrides.
- `package.log`: original packaging, verification, signing and non-notarization output.
- `inspect-preview.mjs`: actual packaged-launch probe, not a mocked app.
- `boot-app.log` and `boot-hang.sample.txt`: original startup failure and Keychain wait.

The original complete build logs remain at
`/var/folders/8g/w9x4n8ws4mx6vxjhmnrnwy640000gn/T/drogon-preview-build.zwKrBx/`.
The installed app is a separate preview, **not yet accepted as ready to use**.
The user must handle any macOS Keychain authorization directly; the agent must
not disable encryption or change Keychain access rules to make a test pass.
After that, resume packaged rendering and Mentu UI checks using a short isolated
profile. The development acceptance must not be relabeled as installed-app proof.

## Follow-up isolation check, without launching the blocked app

A native Node socket probe reproduced `listen EINVAL` at a new, private socket
name in the original 112-byte temporary path. The same operation passed at a
new 59-byte path under `/private/tmp/drogon-pkg-qa.cfJfWs/socket-probe/` and
closed normally. No existing socket was replaced. This isolates the secondary
failure to the test's long path; it is not a successful packaged-daemon or
renderer test, and it does not resolve the separate Keychain wait.

The prepared follow-up probe is
`/tmp/drogon-pkg-qa.cfJfWs/inspect-installed-preview.mjs`, preserved alongside
the original evidence as `follow-up-inspect-installed-preview.mjs`. It uses
the installed app, creates a fresh short profile, verifies the actual profile
and packaged identity, and reuses the repository's bounded Electron shutdown
and owned-daemon cleanup. It records failure before cleanup, so a timeout does
not disappear behind a hanging close. It does not inject a renderer store.

Its syntax/import/runtime self-check passed without launching Electron. Its
handoff guard was also tested: without `DROGON_PREVIEW_KEYCHAIN_HANDLED=yes`,
it exits 1 before launch. Supply that workflow flag only after the user has
handled the OS handoff; it is not proof of permission and never bypasses the
Keychain. The real renderer check has not been rerun. Zero new inference,
Keychain operations, global configuration writes, or app launches occurred in
this follow-up. Orca remained running; the preview was not running at recheck.
