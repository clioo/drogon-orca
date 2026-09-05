# Local package signing prerequisite

Verified on macOS arm64 on 2026-09-05, independently of the active acceptance
harness writer. This is not a claim that the full Drogon app was packaged,
installed, or accepted through its UI.

## Reproduction and correction

The installed electron-builder signing dependency re-signs the nested Mentu
Mach-O executable when sealing a local app. This changes its bytes, so the
existing post-sign SHA256 check correctly rejects it. The new signing test
failed before the correction with the changed executable hash.

Local packaging now preserves only the exact locked runtime path under
`Contents/Resources/mentu-runtime/<revision>/bin/mentu-recipes`. It keeps the
Swift linker's existing signature. The rest of the app is still signed; the
signing library's deep and strict verification remains enabled. Full-byte
runtime verification before and after signing is unchanged. No approved
runtime file or expected hash was modified.

Release, hourly, daily, and ad-hoc release channels retain their existing
Developer ID signing path, with no added signing exclusion. The current
local-only pinned artifact is not thereby declared suitable for notarized
release distribution; a reviewed release-signed artifact remains a distinct
requirement. The preserved local signature is not a notarization ticket.

## Evidence

`config/scripts/mentu-runtime-signing.test.mjs` creates a disposable minimal
app with two copies of the real pinned runtime. The installed signing library
signs the outer app and its main executable using an ad-hoc identity. Tests
prove that the nested Mentu bytes remain exact, the main executable bytes
change, deep/strict signing verification succeeds, the package hash verifier
passes, and the original runtime source stays unchanged. The test removes
only its unique temporary fixture afterward.

The three new tests failed before the fix and passed afterward. The final
combined run passed **19 tests across three files**, including existing
packaging/tamper checks and macOS release-channel configuration tests:

```text
vitest run --config config/vitest.config.ts
  config/scripts/mentu-runtime-signing.test.mjs
  config/scripts/mentu-runtime-package.test.mjs
  config/scripts/electron-builder-mac-channel-config.test.mjs
```

Formatting, diff checks, and all three changed-code quality scans passed.
No model inference, user app installation, global signing setting, runtime
approval waiver, or upstream PR change was involved.
