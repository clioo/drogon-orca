# Session Mentu implementation boundary correction

The supervisor intentionally stopped attempt 1 of `implement-session-surface`
in `run_20260904200537_7FFF4D25` after observing actual writes beyond that
step's declared paths. The owned Codex process group was terminated; the runner
recorded exit 15, incomplete work and a failed step. All owned processes exited.
This was not a timeout, completed implementation, test result or Spark failure.

The necessary design is client-local UI persistence. It keeps Mentu selection
and drafts separated by execution host, workspace and session, and excludes
them from paired-client synchronization. The original boundary declared
workspace-session files but omitted the existing client UI persistence seams.
Moving drafts into host-owned session data would be the wrong workaround.

Under the user's recorded approval to complete this integration without
repeated approvals, both `expected_changes` and `verify.git_clean_outside` now
include the exact UI read/update/writer, shared UI types/defaults, pairing-local
filters, web merge normalization, related tests and sidebar union type. No
blanket source-directory allowance, weaker acceptance gate, model call, budget
increase or new upstream behavior is introduced.

The changes from the interrupted attempt remain in the worktree. They are an
unverified checkpoint to continue, not a completed surface. No user changes
were discarded or restored over. The runner's drift warning used the word
"quarantined", but no quarantine artifact exists for this failed attempt and
the files remain present; do not claim that a patch was restored.

## Checks before resumption

- The changed recipe passes pinned `check` and `doctor --strict`, score 100,
  no findings. Its write and verification path lists are identical.
- Dependencies were installed with Node 24.19.0 and the repository-pinned
  pnpm 12.0.0 using `install --frozen-lockfile`. The supply-chain policy check
  passed; native dependency preparation completed. No manifest or lock changed.
- Four focused suites passed: pairing-local fields, client UI pairing-local
  RPC, persisted UI write baseline and web UI preload. Result: 90 tests passed,
  zero failures. This is not the complete surface acceptance suite.
- The integrated Mentu `PiCLIFixtureTests` suite also passed under Node 24.19.0:
  six tests, zero failures, including real Pi tool invocation, explicit skills,
  failure/no-retry, shared child budgets and admitted child recovery. It used
  deterministic local HTTP fixtures and consumed no Spark inference.

The recipe will run with this Node 24 / pnpm 12 project toolchain and the same
pinned Mentu binary. The earlier full 76-test upstream run used Node 26; both
facts are recorded, not conflated. Runtime/profile identity for actual product
execution still belongs to the admission implementation.

Preserve the partial implementation in a clearly named checkpoint and confirm
the worktree is clean before resumption. The completed assessment stays
completed; only unfinished steps resume. The controller, sidebar, native tab
and rendered acceptance remain unfinished. In particular, opening a recipe
tab must retain its originating session rather than replacing the scope key
with the recipe tab's own entity ID; cover that handoff in the surface tests.
