# Real Pi launcher and isolation validation

2026-09-05. This is a deterministic infrastructure prerequisite, **not live
Spark acceptance or the paired model experiment**. All provider replies in
these fixtures are constructed locally. Zero model inference was performed.

## Confirmed and repaired

Three regressions were demonstrated failing before repair, then passing:

- Mentu's version probe runs before it creates a Pi profile. Only the exact
  `--version` invocation is now permitted without a generated private profile.
- The profile's canonical parent is bound when the coordinator creates the
  launcher, not recomputed from the child's changed `TMPDIR`. Agent invocations
  still reject missing, non-private or unexpected profile directories.
- Direct Pi now accepts the explicit output setting for its experimental arm;
  the comparison passes 8,192 instead of silently inheriting 2,048. Child
  environments also exclude ambient executable injection, proxy and unrelated
  harness context; only required runtime values and the transport key survive.

The official adapter is not replaced or mocked: the pinned Mentu executable
launches the installed Pi 0.84.1 through a transparent `execve` sandbox launcher.
Node is the bundled **24.19.0** runtime. Profile/settings stay private and the
user's real HOME/settings are not changed.

## Actual execution evidence

Seven permanent tests pass in `config/scripts/drogon-pi-isolation.test.mjs`.
Four additional recorded executions of that same implementation are retained
under `pi-isolation-validation/attempt-20260905-formal-launcher/`:

| Route | Fixture | HTTP requests | Actual Mentu outcome |
| --- | --- | ---: | --- |
| Pi directly | Real read/write/Bash tools and denied escapes | 5 | Not applicable |
| Pi directly | Provider responds 503 | 1 | Not applicable |
| Mentu → Pi | Same tool sequence | 5 | `ok`, run_AA351AB137374985AB095C1C56B6AA27 |
| Mentu → Pi | Same provider failure | 1 | `failed`, run_081D22885C1A4042BCDFFDEC9A088F5B |

The two expected provider failures are successful **negative tests**, not
successful agent runs. No automatic retry follows either 503. Missing provider
usage remains unknown; synthetic usage on the successful fixtures is not Spark
token consumption.

The successful Mentu run's step retains `warn_bookkeeping` because this fixture
is a disposable folder without Git. Its run outcome is `ok`, but this is not a
warning-free Git commit journey. The warning is preserved in the original record.

Receipts include real Pi output, provider requests containing actual tool
results, invocation identity, counted admission/finalization journals, and
Mentu's original run/state/event files. The read proof is a random file value,
not disclosed in the prompt. The allowed write produces its actual artifact.
Direct and symlink access to reserved files, outside writes and direct Spark
network access from a Bash tool are denied. Ambient AGENTS.md is not sent.

The fixtures validate their real recipes using the official `check` and strict
`doctor` before running, then submit the content-bound plan digest. The
acceptance harness now executes this prerequisite and retains its records;
finding keywords in an ignored prototype file no longer passes isolation.
The fixed contract hash identifies source, not proof of execution by itself.
The final combined permanent harness suites passed **53/53**. All three
changed-code quality scans had zero new findings; the updated preparation
recipe passes check and strict doctor (100, no findings).

## Still pending

Full rendered deterministic acceptance, a UI-launched tool-using run against
the real Spark model, and the preregistered difficult paired experiment remain
pending. Cancellation has separate earlier real-process evidence; these tests
do not claim to re-prove every cancellation scenario.
