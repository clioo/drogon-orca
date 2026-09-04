# Drogon Dev Day demo readiness

## Verdict

**Ready for the local macOS Dev Day journey on branch `drogon-dev-day-2026`.**

The implementation remains a thin Orca fork: Drogon uses Orca's existing
window shell, workspace model, unified tabs, terminal launch path, and
automation scheduler. Mentu JSON remains the workflow source of truth, and
Write That Down remains an optional, separately owned transcript companion.

Validation was completed on 2026-09-04 with `mentu-recipes 0.3.0`.

## Commands and outcomes

| Validation | Outcome |
| --- | --- |
| `pnpm tc` | Passed. All TypeScript projects completed without errors. |
| `pnpm run check:code-quality:changed` | Passed. Zero new native, type-aware, or React Doctor findings across the branch changes. |
| Focused Quick Session/runtime tests | Passed: 4 files, 24 tests. |
| Focused historical wire tests | Passed: 6 files, 48 tests. |
| `pnpm test` | Passed: 7,759 files and 71,775 tests; 47 files and 290 tests skipped by their existing platform/version conditions. |
| Electron build plus `tests/e2e/drogon-mentu-journey.spec.ts` | Passed: 1 end-to-end journey in the `electron-headless` project, using a fresh build. |

The first full-suite attempt exposed that the local checkout was shallow and
lacked historical Orca release objects used by the cross-version harness. The
upstream history and tags were fetched, the three release archives were
materialized once, the isolated historical block passed, and the complete
suite then passed. This was an environment prerequisite rather than a Drogon
product-code failure.

The Electron build emitted existing bundle-size/dynamic-import warnings and a
non-blocking warning that it could not install the optional `orca-dev` symlink
under `/usr/local/bin`. The application build and journey both completed.

## Journey exercised

The isolated Electron journey proves the following user-visible path:

1. Start in Drogon's Orca-derived shell and create a normal workspace.
2. Open a native Recipe tab, discover a Mentu JSON recipe, edit a supported
   node field while preserving unknown fields, and run it with the real
   `mentu-recipes` CLI.
3. Inspect run evidence and duration metrics projected from the resulting
   `.mentu/runs` record.
4. Create and persist a Bot identity, launch a rotating harness session, add a
   proactive scheduled responsibility, run it through Orca Automations, and
   inspect linked run history.
5. See the truthful unavailable Meetings state, then detect a separate Write
   That Down fixture, browse its transcript, and open that transcript through
   the existing folder-workspace/tab flow.
6. Start the secondary Quick Session path from the existing workspace
   composer.

The test uses a disposable repository, isolated home directory, deterministic
recipe fixture, and fake `codex`/`claude` executables. It does not invoke a
developer's installed agents, execute repository recipes as exploratory work,
or leave sample artifacts in this checkout.

## Evidence classification

| Evidence shown by Drogon | Actual source | Commitment Protocol data? |
| --- | --- | --- |
| Recipe status, step output, timing, and files | Real local Mentu run records under `.mentu/runs/<run-id>` | No. These are run records, not commitments or a ledger. |
| Bot responsibility status and run ID | Orca Automation persistence, linked to the owning Bot responsibility | No. This is scheduler/run evidence. |
| Meeting title and transcript contents | Read-only files owned by Write That Down's configured transcript root | No. The E2E transcript is a synthetic fixture. |
| Type, unit, compatibility, build, and journey results | Local command/test output from this checkout | No. This is implementation validation. |

Drogon does not label any of these sources as trusted, committed, or
hash-chained protocol evidence.

## Known gaps and deliberate boundaries

- Reactive Bot responsibilities are modeled, but no external event adapter is
  wired yet. Scheduled proactive responsibilities are the implemented path.
- A Bot can reference a recipe, but automatic scheduled Mentu invocation and
  capture of the resulting Mentu run ID still need a dedicated adapter.
- Harness model discovery is not deterministic across installed agents, so the
  initial Bot UI truthfully uses each harness's default model rather than
  promising a model override it cannot verify.
- Bots are desktop-only in this version; the web renderer shows them as
  unavailable, and remote Bot scheduling is not exposed.
- Meetings is a read-only bridge. Capture, transcription, model downloads, and
  transcript writing remain owned by the separate Write That Down application.
- Stitch is a design aid, not a runtime dependency. Its user-level MCP entry is
  configured, but the current Codex process exposes no Stitch tools; restart or
  open a new task before subsequent visual explorations.
- Validation covers local macOS and headless Electron. Windows, Linux, and
  remote-host product journeys were not run and are not claimed.

## Demo operator notes

- Keep `mentu-recipes 0.3.0` available on `PATH`.
- For Meetings, install Write That Down or explicitly set `WTD_OUTPUT_DIR` to
  its transcript root; otherwise Drogon intentionally presents the unavailable
  state.
- Use the native Drogon surfaces for the demo. `.mentu/runs` remains the
  authoritative place to inspect what a recipe actually did.
