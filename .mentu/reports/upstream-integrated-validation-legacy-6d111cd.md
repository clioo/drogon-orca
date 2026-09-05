# Combined Mentu revision for Drogon

Status: upstream capabilities implemented, composed and verified locally.
This is not downstream UI acceptance and is not an upstream merge/release.

- Source: https://github.com/clioo/mentu-recipes
- Revision: `6d111cd0e31daf98717cb490cd1ead971f0bdb54`
- Base: `0e9f3d6c04597babb9c4543f92eeee4228662f27`
- PR #8: `a42510fd3ceb82a6ea68d9f020a2be8749f61366`
- PR #9: `d14894c03adf6e65f01ba958b1b62eec8ff00a2d`
- Both PRs open, not merged; no GitHub check results reported at inspection.
- Full combined suite: **76 tests passed, zero failures** on September 4, 2026.
- `swift run mentu-recipes scan .`: passed.
- `./scripts/release-validate.sh --source`: passed.
- `swift build -c release`: passed; reports `mentu-recipes 0.3.2`.
- Release binary SHA-256: `61bd355fcf1b4fa924c35d1909c7038f88791f187cb343f8cd9ace75211f2d29`.
- Platform: macOS arm64, Swift 6.3.3, Pi 0.84.1, Node 26.0.0.

Composition retains the captured input tree and parent identity when the
runner creates a budgeted execution context. Supplied budget context is bound
into the plan digest. Two extra integration tests prove that a budget does not
restore mutable-prompt rereads, and that admitted real-Pi child recipes retain
child IDs and the same budget across duplicate start and explicit recovery.

Six real-Pi cases use a deterministic local HTTP fixture, not a model or a Pi
replacement. No Spark or paid inference was performed by this suite. The
catalog-only Spark check confirmed the exact expected model remains available
with a reported context window of 131072; that is not a chat or UI acceptance test.

## Downstream obligations

Drogon must select this pinned binary explicitly, check its identity, bind the
review to the workspace/session and chosen profile, and exclusively use admitted
run/recovery entrypoints. Snapshot or pin explicitly loaded skills and executable
versions when promising immutable profile inputs. The runner does not freeze
arbitrary tool-readable files or provide an OS sandbox.

Only local macOS execution is implemented by this runtime. Unsupported remote,
WSL and paired-host routes remain unavailable/unverifiable in Drogon, never a
silent local fallback. Runner evidence is not Commitment Protocol data.

Remaining product work: session inspector/tab state, host-side approval and
runtime identity checks, deterministic UI recovery, real Spark/Pi acceptance,
and the matched difficult comparison with the newly approved generous limits.
