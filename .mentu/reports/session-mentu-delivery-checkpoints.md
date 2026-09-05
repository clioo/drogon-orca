# Delivery checkpoint reconciliation

2026-09-05. This records workflow corrections, not final acceptance or installation.

Closure update: the parent finished at 12:48:31 UTC with outcome `ok`; all ten
latest steps passed their verification. Current local acceptance and historical
experiment results are reconciled in `session-mentu-readiness.md` and
`spark-mentu-comparison-metrics.md`. The pending-state wording below is historical.
No installed application or independent consensus review is claimed.

- The parent run `run_20260904200537_7FFF4D25` was resumed through the pinned
  native runner, without editing its state. The harness implementation already
  existed. Its authoring step now verifies those real files, the runtime lock and
  the complete Node harness suite; its existing verification contracts remain.
  Attempt 3 passed verification and recorded `warn_bookkeeping: no changes`.
- The next deterministic step passed at `c539fe2d4`, including the real Electron
  failure/retry journey `run_D42451424E784F3E980391F61201F1AB`. The following live
  phase correctly stopped before inference because that invocation did not carry
  the explicit approval environment. The maintainer's approval itself remains
  valid; supply it on the next invocation. New harness changes still require fresh
  deterministic and live acceptance.
- Generated evidence directories are ignored by Git so automatic step commits
  and formatting cannot rewrite their bytes. Reports elsewhere remain tracked.
  A final evidence-report commit may follow a tested revision only when the tested
  commit is an ancestor and every changed path is a `.mentu/reports/` Markdown or
  JSON report. Source and build fingerprints remain mandatory and exact.
- The recipe's tracked readiness report takes precedence over an older manual
  closing summary. A failed report must not fall back to an earlier success.
- The requested matched experiment already completed at
  `0e3bd7764480a1a65b3be9dee5619b85fc565883`. Both solvers failed the task:
  20/44 checks each, no repair, and 129,549 reported tokens in total. The final
  parent step now audits this recorded experiment using that exact Git archive,
  its source fingerprint, frozen pre-registration, artifacts and final fixture
  hashes. It performs no inference and does not claim the current build was used
  in that historical experiment. The standalone recipe 80 remains available for
  an explicitly defined new experiment; this delivery does not rerun it to obtain
  a preferred winner.

The independent audit receipt at
`.mentu/reports/spark-mentu-comparison/historical/attempt-1788611272187-89e7d556-137e-428f-a84a-b25ea640bc0c/verification.json`
passed with zero new inference requests. Current application acceptance,
evidence review and packaging are separate remaining checkpoints.
