# Runtime and scope checkpoint before authorized execution

Recorded after the session-surface commit and before resuming step four.
This checkpoint is not product acceptance or a replacement for runner records.

## Execution evidence

- Run: `run_20260904200537_7FFF4D25`.
- Step `implement-session-surface`, attempt two: success, exit 0, verification
  errors/warnings empty, no unexpected paths or quarantine. Commit:
  `eae79c310dd6af6bd16aa7387881db6fbcee6c0f`.
- Step `implement-authorized-execution`, attempt one: deliberately interrupted
  at the beginning for this scope/runtime migration; exit 15, no source changes.
- Previous runner and owned children were confirmed exited before this edit.
- Keep the run/state/events unchanged; resume the same run, skipping success.

## Current runtime and user decision

The user withdrew upstream `inference_budget` support. The product needs the
real Pi adapter and reported token usage only. The external Spark experiment
retains its equal generous controls; it must not restore a budget subsystem in
Mentu or add a product budget UI.

Current revision: `35656eb84639711fbfbfa739661c3cab63e1cb91`, official 0.4.0
base `1779c2ea955e5755b04be0427826a9abbe18aa44`, plus narrowed PR #9 and
truthful-warning PR #10. PR #8 was incorporated directly upstream, including
the maintainer's subsequent environment and interruption follow-ups. No PR was
merged by this task. The combined branch is published in the approved fork.

The isolated binary version and SHA-256 match `.mentu/mentu-runtime-lock.json`.
The lock selects it explicitly; the old runtime remains preserved and the
global installation is untouched. Validation: 82 Swift tests, zero failures;
eight real Pi fixture tests with Node 24.19.0 / Pi 0.84.1. Those fixtures do not
invoke a model. Raw output is `upstream-v040-tests.txt`. Source scan, source
release validation and release build passed. Both recipes pass `check` and
`doctor --strict` at 100 with no findings. The structured upstream gate passes.

## Small build prerequisite

Before the new feature, `BotResponsibilityCard.tsx` combined `??` and `||`
without parentheses, rejected by TypeScript TS5076. This checkpoint adds the
required grouping without redesigning Bots; formatting uses the repository's
oxfmt. Three regression cases cover title, instructions and empty fallback.

- `pnpm tc:web`: passed after the syntax fix.
- Targeted description tests: 3 passed, 5 other cases excluded by the explicit
  test-name filter. This is not an all-tests pass.
- `oxlint` on the two changed Bot files: exit 0.
- Full `BotsPage.test.tsx`: 6 passed, 2 failed. The existing assertions expect
  a disabled `Harness default` model value and the old `Display name` label;
  current UI differs. These are recorded debt, not acceptance successes.
- The attempted `prettier` command was unavailable; the project uses oxfmt,
  which completed. No dependency was installed for formatting.

The actual backend-admission and acceptance work must still run. The remaining
Bot test debt is outside the step-four write boundary; report a necessary scope
adjustment rather than silently modifying unrelated UI. The original user
checkout and its preserved snapshot remain untouched by this checkpoint.
