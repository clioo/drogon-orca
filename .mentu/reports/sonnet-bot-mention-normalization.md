# Bot Reactive Mention Normalization Fix

## Bug

`normalizeHandle` in `src/main/bots/bot-reactive-dispatch-validation.ts` stripped
leading `@` before trimming whitespace. Since the strip regex is anchored to the
start of the string, a padded value like `' @@ '` never had its `@` removed
(the string starts with a space, not `@`), so it survived as `'@@'` — non-empty —
and incorrectly passed `isMeaningfulMentionHandle`. Similarly `' @tyrion '`
normalized to `'@tyrion'` (never had the leading `@` stripped) and no longer
matched a configured handle of `'tyrion'`.

## Fix

Reordered `normalizeHandle` to trim first, then strip the leading `@`, then
lowercase: `value.trim().replace(/^@+/, '').toLowerCase()`. This correctly
collapses all `@`/whitespace-only forms (`'@'`, `' @@ '`, `'  '`) to an empty
string (rejected by `isMeaningfulMentionHandle`, so no match-all is enabled),
while padded valid handles (`' @tyrion '`, `' Tyrion '`) normalize to their
bare lowercase form and match case-insensitively as intended.

## Tests added (`src/main/bots/bot-reactive-dispatch.test.ts`)

- `it.each` case: configured `mentionHandles: [' @@ ']` is rejected as
  `invalid_config`, asserting via a spy that `repository.admit` is never
  called (no receipt admission) in addition to the existing gateway-not-called
  assertion (now applied to every case in the table, not just this one).
- New test: a padded, differently-cased event mention (`' @Tyrion '`) matches
  a padded configured handle (`' tyrion '`) and results in `kind: 'dispatched'`.

## Commands run

- `mise exec node@22.23.1 -- corepack pnpm vitest run src/shared/drogon-bot-prompt.test.ts src/main/bots/bot-reactive-dispatch.test.ts` — 2 files, 32 tests passed.
- `mise exec node@22.23.1 -- corepack pnpm run tc:node` — clean, no errors.
- `mise exec node@22.23.1 -- corepack pnpm exec oxlint src/main/bots/bot-reactive-dispatch-validation.ts src/main/bots/bot-reactive-dispatch.test.ts` — no output, no findings.
- `mise exec node@22.23.1 -- corepack pnpm exec oxfmt --check src/main/bots/bot-reactive-dispatch-validation.ts src/main/bots/bot-reactive-dispatch.test.ts` — "All matched files use the correct format."

## Scope note

This is still an unwired foundation fix (validation/dispatch service logic
only); no reactive Bots feature was activated.

## Files changed

- `src/main/bots/bot-reactive-dispatch-validation.ts`
- `src/main/bots/bot-reactive-dispatch.test.ts`
- `.mentu/reports/sonnet-bot-mention-normalization.md` (new)
