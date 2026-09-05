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

- A full Drogon branding review is still outstanding. The translation catalogs
  are projected through the Drogon brand adapter, but inherited user-facing
  literals still bypass it in crash reporting, browser/runtime recovery,
  onboarding, mobile, updates, automations, account surfaces, and some native
  or web fallbacks. The review must cover rendered English and non-English
  surfaces, menus, tray copy, notifications, app metadata, links, and the
  crash overlay. Compatibility identifiers such as `orca://`, `ORCA_*`,
  persisted keys, legacy CLI names, and upstream code symbols should be
  classified separately rather than renamed blindly.
- The recoverable renderer error shown by the local Drogon run needs a separate
  root-cause investigation. The visible report currently proves that the
  boundary caught a React render failure, but does not identify which surface
  failed or whether the trigger is limited to development/HMR state. Do not
  treat the local run as branding-complete until that path is reproduced and
  its recovery behavior is recorded.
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

## Local-model validation gate

The Pi provider is configured globally at `/Users/carlos/.pi/agent/models.json`:

- Provider: `dgx-spark`
- Base URL: the configured Tailscale Spark endpoint
- Exact configured model: `qwen3.6-35b-a3b-nvfp4-fast`
- Pi model catalog and auth readiness: passed
- Spark `/health` and `/v1/models`: passed (HTTP 200)
- Spark `/v1/chat/completions`: **blocked**; the brief probe returned HTTP 500 and
  subsequent bounded probes timed out without a response

Pi's global default remains unchanged until one brief chat probe succeeds. Do
not repeatedly retry the endpoint while it is blocked; the local-model gate is
not green and no live Bot or Mentu model-backed result should be called
verified yet.

The safety boundary for the pending feature validation is explicit: the DGX
Spark may receive only bounded functional smoke tests for Drogon Bots and
Mentu Recipes. Token-abuse or token-exhaustion tests, maximum-context tests,
concurrency, retry storms, benchmarks, load tests, and stress tests must be
recorded as `SKIPPED_LOCAL_SPARK` and must not be sent to the Spark. Contract,
type, and UI tests can continue locally, but are separate from live-model
evidence.

Once the chat gate is healthy, the pending validation order is: Mentu Recipe
discovery/edit/run/evidence, Bot creation/persistence/launch/responsibility,
then the cross-feature link between a Bot responsibility and a Mentu run. The
existing Drogon UI and shell remain the execution surface; Pi is the local
model provider, not a second UI or product shell.

## Demo operator notes

- Keep `mentu-recipes 0.3.0` available on `PATH`.
- For Meetings, install Write That Down or explicitly set `WTD_OUTPUT_DIR` to
  its transcript root; otherwise Drogon intentionally presents the unavailable
  state.
- Use the native Drogon surfaces for the demo. `.mentu/runs` remains the
  authoritative place to inspect what a recipe actually did.
