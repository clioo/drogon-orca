# Mentu runtime resolution after application startup

Validated locally on 2026-09-05. This is a focused real-Electron regression,
not the full session acceptance or Spark comparison.

## Defect and correction

`mentuRuntime` is created during module import, before the desktop installs its
`AppEnvironment`. `createMentuCliContext` captured the fallback Electron
Resources path at that point. The correct frozen executable existed beneath
the application root, but capability detection continued using the stale path.
The rendered UI loaded the recipe and disabled its execution controls.

The context now resolves its default command when used, after startup; runner
identity uses the same resolver. An explicitly injected executable remains
fixed. The resolver still accepts only application-owned locations, not PATH
or workspace executables. No remote routing, wire shape, approval policy,
hash verification, or runtime revision changed.

## Evidence

- Two failing startup-order unit cases reproduced the eager lookup; the
  explicit-injection control passed. All three pass after the correction.
- Thirty-seven tests passed across CLI context, host runtime, session execution,
  and real-CLI regression suites. Node typecheck and all three changed-code
  quality scans passed. Both changed files were formatted.
- Fresh CLI/main/preload/renderer build and Electron native-runtime validation
  succeeded in the separate packaging worktree.
- An isolated Playwright/Electron test went through the real `+ → Mentu`
  interface, loaded a shell recipe, reviewed it, approved it, executed it,
  checked its output file, and read the same run in the full tab and sidebar.
  Recipe `check` and `doctor --strict` passed, doctor score100/no findings.
- The UI smoke passed twice after the correction; the last run additionally
  saved raw records and verified sidebar/full-tab identity.

Last real run: `run_DEA22B37ED574F389F128712DF4A9DBD`, 07:58:21Z, outcome `ok`,
one shell step, exit0, one attempt, no verification errors/warnings/quarantine.
No model inference or Pi was used. There is no formal Commitment Protocol claim.

Copied original evidence:

- [Run](runtime-startup/real-run.json), [state](runtime-startup/real-state.json),
  [events](runtime-startup/real-events.jsonl).
- [Before: executable unavailable](runtime-startup/missing-runtime-before.png).
- [After: same run in panel and tab](runtime-startup/mentu-panel-and-tab.png).

Frozen Mentu revision: `8b0f3fedfea72bd553916b64e259c0be574c44c9`.
Binary SHA256: `cad5b2df029dd9f8dc0e43e04bba2812cb54798bc0ec5d62ea1c789972dc7687`.
Tested main bundle SHA256: `44f0b744e37c47009810c60dde2efc65cefa99198ce8f1ac63f4ecd9c6b83383`.
After screenshot SHA256: `8408b6d88165d760ba1d2f236a52d48b8061e35bfc74d2d7cdc894ca8e61192f`.

The coordinator smoke source and complete attempt outputs remain in the
packaging worktree's ignored `.mentu/cache/goal-mentu-smoke.*` and
`goal-mentu-smoke-attempt-1788595099877/`. Its first attempt had a coordinator
fixture-path mistake before UI; subsequent red attempts established the actual
startup defect. Fixtures, isolated profiles and owned test processes were
cleaned up by the existing E2E fixture; the user's open app was not touched.

This change is ready to integrate after the active implementation writer
releases the session checkout. Full recovery/theming/isolation tests and the
real Pi/Spark journey remain required before final acceptance.
