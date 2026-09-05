# Real session recovery and evidence restoration

Status: this targeted Electron/Mentu recovery journey passed. Full deterministic
acceptance, live Pi/Spark acceptance and the paired comparison remain pending.
Date: 2026-09-05.

## Two failures reproduced and fixed

1. Swift verification receipts contain issue objects. The renderer previously
   discarded them as non-strings and displayed zero issues. It now counts
   structured and legacy string issues, exposes the actual messages under
   `Verification details`, and distinguishes absent verification from zero errors.
2. Evidence restoration set its own `evidenceReadRunId` effect dependency before
   the asynchronous read settled. The resulting reactive render cancelled the
   response and permanently skipped the read after reload. Marking the read only
   on settlement preserves the response, without weakening stale-host/unmount
   cancellation or the existing request coalescer.

The UI change follows Impeccable's progressive disclosure guidance and Drogon's
existing tokens: counts remain visible; detailed diagnostic messages expand on
demand. No navigation redesign, host execution change or new wire field is involved.

## Reproducible evidence

- Three verification-render tests were red before the issue-count fix.
- Five of six reactive restoration cases were red before the lifecycle fix;
  all six pass afterwards, including delayed/rejected reads, StrictMode, stale
  host responses and unmount. A preliminary test-fixture typing failure was
  corrected; the final web typecheck passes without suppressions.
- All 20 focused renderer tests pass. Incremental lint, type-aware quality and
  React Doctor report zero new findings across the six changed source/test files.
- Fresh main/preload/renderer E2E build passed. The isolated real CDP journey
  first failed specifically after reload; it passed after the lifecycle fix.
- The permanent `tests/e2e/drogon-mentu-recovery.spec.ts` then passed separately,
  with no retries, using the real pinned executable after checking its SHA256.

The permanent test runs through the visible UI: `+ → Mentu → Review Run →
Approve & run`, verifies a real command failure and artifact `bad`, selects the
failed step, explicitly reviews/approves retry, verifies artifact `good`, checks
the same run in panel and native tab, then reloads the renderer and checks its
restored ID and two lifetime attempts. It also verifies the event prefix was
preserved, reload did not append events and no second run was created.

Raw before/after run, state and event records and four screenshots are preserved
under [session-recovery](session-recovery/after-run.json). The
[reload screenshot](session-recovery/after-renderer-reload.png) is from the real
product, not a mockup. Test execution uses the existing background-only Electron
helpers with a disposable repository, HOME and userData. The user's app and
original checkout were not modified.

```sh
DROGON_MENTU_RECOVERY_E2E=1 pnpm run test:e2e tests/e2e/drogon-mentu-recovery.spec.ts --workers=1
```

The opt-in test requires the pinned Apple Silicon runtime. Other platforms are
explicitly skipped rather than reported as verified. All work in this fixture
uses the shell backend: **zero model inference**, not live Spark acceptance.

## Read the outcome precisely

The first step has one verification error and one warning. The retry has zero
verification issues and the run outcome is `ok`, but its step retains Mentu's
`warn_bookkeeping`: the first failed attempt left files which were already
present at retry admission. The UI continues to show that warning and the failed
attempt's history. This report does not relabel it as a warning-free run.

The fixture uses `verify.commands` for the deliberate hard failure. Mentu's
`grep_present` failure is a warning, so a grep-only fixture cannot establish this
recovery case. No upstream verification semantics were changed.
