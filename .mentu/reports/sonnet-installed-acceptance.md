# Installed Drogon Mentu Preview: full acceptance journey, completed

2026-09-05. Task `task_63f6d4ee9bae`. Scope: fix
`config/scripts/drogon-installed-mentu-acceptance.mjs` and run it for real
against the already-installed, already-booted preview app. No product source,
no commit, no rebuild/reinstall.

## Result

**PASSED**, three times in a row, against the real installed app:

- `.mentu/reports/session-mentu/package/attempt-20260905170639911-76ad6122-0040-4fa1-b84e-de8c355e03c6/` (`result.json` status `PASSED`, run `run_164F36591B3A48349999B372F32EAD11`)
- `.mentu/reports/session-mentu/package/attempt-20260905170820930-4449a67b-bd52-4dc7-b5d8-d916450b8ef2/` (`result.json` status `PASSED`, run `run_8D43BE17561645EA8D1468D8DD71B3D9`)
- `.mentu/reports/session-mentu/package/attempt-20260905171014056-6f17d178-34b4-4d2e-88d9-88788876b272/` (`result.json` status `PASSED`, run `run_27025488E97848A18D27A3879BCD8866` — re-run after fixing the two `oxlint` findings below, confirming the lint cleanup didn't change behavior)

All three attempts recorded all four cases `passed` in `manifest.json`:
`installed-mentu-preview-boot`, `mentu-first-run-fails-by-design`,
`mentu-retry-fixes-verification`, `mentu-evidence-survives-reload`.

App identity confirmed live via `app.evaluate` inside the real Electron main
process (`artifacts/identity.json` in each attempt): `packaged: true`,
`name: "Drogon"`, `version: "1.4.197-mentu-preview.722e4d7aee4d"`,
`resources` under `/Users/carlos/Applications/Drogon Mentu Preview.app`.
Bundled Mentu runtime path
`.../mentu-runtime/b72a1203d46c1d930be1aead65388ddfbe9a8fc4/bin/mentu-recipes`
(`mentu-recipes 0.4.0`) — the same revision cited in the task
(`124ef7391cf060051f45307c88bb10509f5fd9e7d7a10e66516b3bdaf14aa504`).

`mentu-recipes check` and `mentu-recipes doctor --strict` both exited 0
against the authored fixture recipe (`manifest.json` → `commands`), score 100,
no findings — validated directly against the bundled runtime before wiring it
into the Electron run.

## What the passing run actually exercised

No injected store, no mocked runtime, no faked approval state. Only the
native file-dialog `showOpenDialog` is intercepted (per task instructions),
returning a disposable temp git repo.

1. Launch the real installed executable, `ORCA_BACKGROUND_LAUNCH=1` +
   `ORCA_E2E_HEADLESS=1`, isolated short `/tmp` profile, telemetry opted in
   via a seeded `orca-data.json` (no telemetry network calls occur in this
   harness; the flag only skips the onboarding prompt).
2. Add a disposable git-repo project through the real "Add Project" →
   "Browse folder" UI flow (native dialog stubbed to return the fixture path).
3. Open the Mentu right-sidebar panel and its "Open full tab" native tab
   (same underlying state, per task requirement).
4. Review + "Approve & run" a deterministic shell recipe
   (`installed-preview-recovery.json`, authored fresh per run in the
   disposable workspace, never touching the repo's own `.mentu/recipes/`).
5. The recipe's first attempt deliberately fails verification (`grep_present`
   expects `recovery-proof.txt` to contain `good`; the script's step writes
   `bad` on the first attempt by design) — confirmed in the real UI:
   `Recipe execution failed:` status, evidence panel `Verification: 1 error`.
6. Review + "Approve & retry step" on the same run — the retry writes `good`
   and the run evidence updates to `2 lifetime attempts`,
   `Verification: 0 errors`, run outcome `ok`.
7. Reload the renderer (`page.reload()`) and re-verify the same run id,
   attempt count and verification result are still shown, proving the
   evidence is read from the real run record, not in-memory state.

Screenshots for every stage are under each attempt's `screenshots/`: `boot`,
`review-run`, `verification-failed`, `review-retry`, `retry-success`,
`after-renderer-reload`. Raw run records copied into `artifacts/`:
`before-run`, `before-events`, `before-state`, `after-run`, `after-events`,
`after-state`, `proof-after-retry`. `app.log` captures the real process
stdout/stderr for the whole session.

## Bugs found and fixed in the script (all within the owned file)

The script existed before this task (prior worker, stopped) and had never
completed a real UI pass. Fixing it required working through five distinct,
real failures, each confirmed by an actual run against the installed app —
no guesswork:

1. **Daemon socket `listen EINVAL`** — the Electron `--user-data-dir` was
   nested under the long `.mentu/reports/session-mentu/package/attempt-.../`
   path. macOS caps a Unix domain socket's `sun_path` at ~104 bytes, and the
   daemon socket inside `userData/daemon/` overflowed it (this exact failure
   is recorded in `.mentu/reports/mentu-local-preview-delivery.md`, the
   preceding worker's evidence). Fixed by using a short, explicit `/tmp/...`
   profile directory (not `os.tmpdir()`, which resolves to a long
   `/var/folders/.../T` path) and copying only the needed evidence back into
   the attempt directory afterward.
2. **Non-reusable onboarding-profile literal** — the script hand-duplicated
   the completed-onboarding JSON instead of the canonical
   `tests/e2e/helpers/e2e-completed-onboarding-profile.ts` (missing the real
   `featureTipsSeenIds`/`featureInteractions`/tour data). Plain `node` can't
   `require()` that helper directly because Node's native TypeScript support
   only strips types — it does not resolve the helper's own extensionless
   relative imports the way a bundler does. Fixed by bundling the helper
   (and `electron-process-shutdown.ts`) with `esbuild` — already a
   devDependency — at require time, so the canonical source is reused
   verbatim instead of re-implemented.
3. **Wrong dialog copy** — the script waited for a dialog named exactly
   `"Add Project"`. The real empty-state button opens the `add-repo` wizard
   (`AddRepoStartSteps.tsx`), whose actual `DialogTitle` is `"Add a project"`;
   `"Add Project"` only labels the trigger button and a separate
   `confirm-add-project-from-folder` dialog that a clean single git repo
   never reaches. Fixed the locator and dropped the now-unreachable second
   "confirm" step.
4. **Anchored button-name regex vs. concatenated accessible name** — the
   "Browse folder" primary action's accessible name is its title *and*
   description text concatenated (`"Browse folder" + "Local project, Git
   repo, or folder with many repos"`), so `/^Browse folder$/` never matched.
   Loosened to a substring match.
5. **Strict-mode ambiguous text locator** — after adding the project, the
   same name string legitimately renders in three places at once (sidebar
   row, a nested label span, and the "Project added" toast), so an exact
   single-match `getByText` locator threw. Fixed with `.first()`, since the
   assertion only needs to prove the workspace appears somewhere, not which
   surface renders it.
6. **A stray `.toBeVisible()` called on a locator instead of
   `expect(locator).toBeVisible()`** — a plain `TypeError`, not a product
   issue.
7. **Cleanup could hang the process** — `cleanupE2EDaemons`/
   `closeElectronAppForE2E` are unref'd internally; racing them against an
   *unref'd* local timeout still let Node report "unsettled top-level await"
   and force-exit(13) before the bound ever fired, because an unref'd timer
   doesn't keep the loop alive when nothing else is pending. Added a local
   `boundedCleanup()` with a **ref'd** deadline timer per cleanup step,
   recording any timeout into the result JSON instead of hanging or silently
   swallowing it.
8. **Reload re-collapses the right sidebar, but the center tab survives** —
   the script tried to reopen the right-sidebar Mentu panel after
   `page.reload()`; observed via a real error-state screenshot
   (`.mentu/reports/session-mentu/package/attempt-20260905170459830-.../screenshots/error-state.png`)
   that the right sidebar comes back collapsed post-reload, and its "More
   sidebar tabs" affordance was intermittently covered by another header
   element, causing pointer-event interception. The already-open center
   "Mentu" full tab (`[data-testid="recipe-pane"]`) survives the reload
   unchanged, so the fix reads state from that tab directly instead of
   re-navigating the collapsed side panel.

Added a best-effort `error-state.png` capture on any failure going forward,
so a future run that still breaks mid-journey leaves visual evidence instead
of only a stack trace.

After the third passing run, `npx oxlint` on the script flagged two
pre-existing style findings unrelated to the bugs above (`no-unused-vars` on
an awaited-but-unused `afterEvents` binding, and `unicorn/prefer-array-find`
on a `filter(...)[0]` pattern). Fixed both and reran the full journey once
more (the third attempt above) to confirm the cleanup didn't change behavior.

## Product observation, not a script bug (out of scope to fix here)

The Evidence tab renders one card *per run-record attempt entry*, not one
per step label: after the retry, `run.json.steps` has two entries both
labeled `recovery-step` (`attempts: 1, outcome: "failed"` and
`attempts: 2, outcome: "warn_bookkeeping"`), and
`RecipePaneContent`/`EvidenceView` maps over the array with `key={step.label}`
duplicate keys, rendering both cards simultaneously rather than one
consolidated per-step history. It does not fail this acceptance (the
assertions check text containment across the whole panel, which still holds),
but it is a real duplicate-render/duplicate-React-key product behavior worth
a separate look if the coordinator wants to file it.

## Cleanup

Verified after both passing runs: no `Drogon Mentu Preview` process left in
`ps aux`, and no leftover `/tmp/drogon-installed-mentu-*` profile directories
(the script's own `rmSync` cleanup, plus the `boundedCleanup` guard around
the shared e2e helper's daemon-kill step). Earlier failed debugging attempts
(before the fixes above) left a handful of orphaned short-lived `/tmp`
profiles with no attached process; those were removed by hand since they
were this session's own debugging residue, not user data.

## Explicitly not done

- No commit, stash, or reset.
- No change to product source, `tests/e2e/helpers/*`, or the repo's own
  `.mentu/recipes/`.
- No rebuild or reinstall of the preview app.
- Historical failed attempt directories under
  `.mentu/reports/session-mentu/package/` from earlier iterations (this
  session's and the prior worker's) were left in place as honest evidence of
  the debugging path, not deleted or relabeled.
