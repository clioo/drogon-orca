# Mentu retry evidence presentation: graph/attempt-selection fix + Evidence/Metrics grouping

2026-09-05. Task `task_0eee431ab951`. Scope: UI implementation only, no
inference/network, no Electron launch, no build/install, no recipe execution,
no upstream writes.

## Real evidence that motivated the fix

Installed run `run_0074CD2A27C342F7B3C3E9F0D1910E89`, copied under
`.mentu/reports/session-mentu/package/attempt-20260905172515075-80587453-d65a-4163-9848-89b54d893891/artifacts/after-run-run.json`,
records two `recovery-step` entries in `steps[]`, in array order:

- `attempts: 1`, `outcome: "failed"`, verification has one command error
  (`'bad' !== 'good'`).
- `attempts: 2`, `outcome: "warn_bookkeeping"`, verification has zero
  errors/warnings — the retry succeeded.

`attempts` on each record is the cumulative lifetime-attempts count as of
that record (`src/shared/mentu-run-contract.ts:142-144`), not a per-attempt
index; array order is chronological. `src/main/mentu/mentu-run-evidence.ts:204-209`
builds `outputs[step.label]` by iterating `run.steps` and overwriting on
every record with that label, so only the file paths from the *last* record
(the newest attempt) survive under the current wire contract — older
attempts' stdout/stderr are not separately retrievable.

## Bugs found by reading the actual source and this record

1. `recipe-graph.ts` `nodeRunRecord` used `steps.find(...)`, which returns
   the *first* matching record — attempt 1 (`failed`) — even after a later
   attempt (attempt 2, `warn_bookkeeping`) succeeded. The dependency-graph
   node badge showed stale, contradicted-by-later-evidence status.
2. `recipe-pane-views.tsx` `EvidenceView` and `MetricsView` both iterated
   `evidence.run.value.steps` flatly and keyed rows by `step.label`. With two
   records sharing the label `recovery-step`, React saw duplicate keys
   (console key warnings) and rendered two disconnected, unlabeled cards
   with no indication that one attempt superseded the other — prior failure
   context was visible but not distinguished from the current state, and
   both cards claimed output availability based on the same overwritten
   `outputs[label]` entry regardless of which attempt actually produced it.

## Fix

`recipe-graph.ts` (`src/renderer/src/components/mentu/recipe-graph.ts`):
- Added `stepAttemptRecords(evidence, label)`: filters records by label,
  sorted oldest→newest by the record's own `attempts` count (index as
  tiebreaker).
- Added `groupStepAttempts(steps)`: groups a run's flat step-record array by
  label, preserving first-seen label order, attempts oldest→newest per
  group.
- Rewrote `nodeRunRecord` to return `stepAttemptRecords(...).at(-1)` — the
  newest recorded attempt — instead of the first match. This is the one
  tested record-selection helper reused by `GraphView` (via `nodeRunRecord`)
  and by `EvidenceView`/`MetricsView` (via `groupStepAttempts`, built on the
  same `sortAttemptRecords` ordering).

`recipe-pane-views.tsx`:
- `EvidenceView` now renders one current-summary card per step label (the
  newest attempt: status, verification, changed-path count, output
  availability), keyed `step:${label}`. When prior attempts exist, a native
  `<details>`/`<summary>` disclosure (matching the existing
  `RecipeVerification` pattern) lists each older attempt — "Attempt N of
  M", its outcome, and its own `RecipeVerification` (so verification error
  objects/strings are never dropped) — each keyed
  `step:${label}:attempt:${attempts}:${index}` for stable uniqueness. Older
  attempts always show `stdout unavailable · stderr unavailable
  (superseded by attempt M)`, never "captured", since the current output
  contract cannot attribute the overwritten `outputs[label]` file to a
  specific historical attempt.
- `MetricsView` now groups by label the same way: one card per step label
  with a `{N} lifetime attempts` header, and one uniquely-keyed row per
  recorded attempt showing that attempt's own outcome/duration/tokens plus
  an `Attempt N of M` badge (shown only when there is more than one
  attempt, so a single-attempt step isn't given a confusing "1 of 1"
  badge). The recipe-level totals (`metricTotal`, summed `duration_seconds`)
  are unchanged — they already iterate every raw step record once, so
  retries were never double-counted or dropped; only the per-row
  presentation was ambiguous before.
- No shell/layout/color changes: same tokens, same `border-border
  bg-card` card treatment, same `@container` responsive breakpoints, no new
  cards-within-cards beyond the disclosure list already used by
  `RecipeVerification`.

## Tests (new: `recipe-retry-evidence.test.tsx`, 14 tests; existing suite unchanged and still green)

- `stepAttemptRecords`/`nodeRunRecord` order oldest→newest and select the
  newest attempt, not the first failed one.
- `groupStepAttempts` handles 3+ attempts (ordered), and a single-attempt
  step (its own one-record group).
- Legacy/missing `invocation_count` metadata tolerated (field is optional;
  `attempts` itself is required by `parseMentuRunRecord`, so no fallback
  needed there).
- `GraphView` shows the newest attempt's status (`warn bookkeeping`), not
  `failed`.
- `EvidenceView`: single failure has no disclosure; successful retry keeps
  the failed history in a `1 prior attempt` disclosure with the original
  verification error string intact; 3+ attempts keeps every prior attempt;
  the current summary can say output "captured" but every prior attempt is
  always "unavailable" (never falsely credited); no duplicate-key React
  warnings.
- `MetricsView`: totals (`Duration`, token sums with `+ N unknown`) are
  unchanged by retries and match summing every recorded attempt once each;
  per-attempt rows show `Attempt N of M` without conflating it with the
  `{M} lifetime attempts` group total; no duplicate-key React warnings.

Verified: `pnpm run typecheck:web` (clean), `oxlint` on the three changed
files (clean), `pnpm test src/renderer/src/components/mentu/` — 5 files, 35
tests, all passed (21 pre-existing + 14 new).

## Changed files

- `src/renderer/src/components/mentu/recipe-graph.ts`
- `src/renderer/src/components/mentu/recipe-pane-views.tsx`
- `src/renderer/src/components/mentu/recipe-retry-evidence.test.tsx` (new)
- `.mentu/reports/sonnet-mentu-retry-evidence-ui.md` (this report)

## Pending

Rendered Electron final QA (real app screenshot/interaction proof) is
explicitly out of scope for this dispatch and deferred to the
coordinator-controlled final-build acceptance gate. No screenshot claim is
made here — only `happy-dom`/Vitest render-state proof above. If the
overwrite-on-write `outputs[step.label]` contract in
`src/main/mentu/mentu-run-evidence.ts` is ever changed to retain per-attempt
stdout/stderr, that is a shared/wire contract change out of scope here; the
minimum additive change would be keying `outputs` by
`${step.label}:${step.attempts}` (or an array) instead of overwriting by
label, which the renderer could then consume without further contract
changes to `MentuRunEvidence`.
