# Cooperative cancellation prerequisite — verified, not UI acceptance

Verified by the coordinating task on 2026-09-05. No model inference was used.

## Revalidation after Pi prompt transport correction

The newer locally composed revision `b72a1203d46c1d930be1aead65388ddfbe9a8fc4`
passed all 90 Swift tests and the actual Drogon → Mentu → Pi cancellation probe.
Its release SHA256 is
`124ef7391cf060051f45307c88bb10509f5fd9e7d7a10e66516b3bdaf14aa504`.
The barrier returned exit 143 in 2,037 ms; the detached tool was absent and no
cleanup signal was sent. The failed run retained exit 130 and incomplete state.
See [the prompt transport report](upstream-pi-prompt-validation.md) and
`upstream-pi-prompt/green-product-barrier.json`. The sections below remain the
historical evidence for the preceding revision, not newly executed claims.

## Source and executable

- Upstream change: [PR #11](https://github.com/mentu-ai/mentu-recipes/pull/11),
  based on official main `1779c2ea955e5755b04be0427826a9abbe18aa44`.
- Upstream branch tip: `5d22cfe` (graceful cancellation and debug/release tests).
- Locally composed with PRs #9 and #10:
  `8b0f3fedfea72bd553916b64e259c0be574c44c9`, version 0.4.0.
- Release binary SHA256:
  `cad5b2df029dd9f8dc0e43e04bba2812cb54798bc0ec5d62ea1c789972dc7687`.
- macOS arm64, Swift 6.3.3, Pi 0.84.1, Node 24.19.0.

No upstream PR was merged and the global Mentu installation was not replaced.

## Verified commands and results

The standalone upstream branch passed `swift build && swift test`: 67 tests,
zero failures. `swift build -c release` and
`swift test -c release --filter ProcessCancellationTests` passed all four cases
against the release executable. The source release gate and diff check passed.

The final composed branch passed `swift build && swift test`: 86 tests, zero
failures, including all eight real Pi fixture cases, with no skips. Its release
build passed without the intermediate weak-reference lifetime warning; the
entrypoint now explicitly retains signal ownership across the awaited task.

The added regression tests prove pre-launch cancellation, graceful child
shutdown, bounded escalation, actual CLI SIGINT and SIGTERM during an admitted
recipe, retained failed attempt output, no automatic retry or dependent work,
and explicit admitted resume preserving the first attempt.

## Real Drogon → Mentu → Pi → detached tool regression

The ignored prototype imports Drogon's actual `runProcess` with
`terminationBarrier: true`, invokes the hash-checked **release** Mentu binary,
and uses real Pi with a deterministic loopback SSE provider. One simulated
provider response requests a harmless Bash tool that records a unique marker
and its PID. The test then aborts the Mentu operation and inspects real process
ownership and run records. It is not a fake Pi executable or model-quality test.

Before the fix, Mentu, Pi, and the tool had separate process groups. The Mentu
group exited but the tool survived; the fixture positively identified and
cleaned up only that owned process. Three red reports are retained below.

After the fix, the product barrier returned exit **143**, with no terminating
signal, in **2,040 ms**. The detached tool was absent and no fixture cleanup
signal was sent. The run finished as `failed`; its only attempt had exit **130**,
`local_complete: false`, and retained the simulated provider's reported usage.
Those fixture usage values are not Spark token consumption.

Evidence copies:

- `upstream-cancellation/red-direct.json`
- `upstream-cancellation/red-product-barrier.json`
- `upstream-cancellation/red-process-groups.json`
- `upstream-cancellation/green-product-barrier.json`
- `upstream-cancellation/green-installed-barrier.json` — repeat using the frozen
  application-owned path, 2,022 ms, no cleanup signal.
- `upstream-cancellation/green-installed-pi.json` — normal real Pi/tool loop,
  seven simulated requests, verified artifact, protected reads/writes/network
  denied. Usage is the fixture's known 70 input / 56 output tokens.
- `upstream-cancellation/green-installed-shell.json` — deterministic Mentu
  without Pi, verified artifact, no Pi invocation and zero provider requests.
- `upstream-cancellation/green-pi-alone-cancel.json` — Pi alone stops its tool
  in 5 ms, no cleanup signal.

## Remaining acceptance boundary

This proves cooperative subprocess cancellation, not a universal process
sandbox. Arbitrarily detached daemons and SIGKILL of the supervisor do not get
a graceful cleanup guarantee. Unsupported execution hosts remain unavailable
or unverifiable. Full Electron UI, explicit UI recovery, Spark acceptance, and
the matched Pi+Mentu versus Pi-alone experiment still require the final harness.

No `inference_budget` subsystem was restored. Token measurement remains in
the existing reported fields; matched experiment controls are external tests.
