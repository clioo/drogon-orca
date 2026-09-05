# v2 effective-profile verification (Sonnet, developer, offline)

Date: 2026-09-05. Scope: offline correctness follow-up only. No real Spark/cloud
inference, no external registry installs of the artifacts under test, no build,
no Electron launch, no commits/reset/stash. `v1` evidence is untouched; `v2` was
not executed. This session personally read the source and ran only the pinned
local `mentu-recipes` binary (`.mentu/runtime/b72a1203d46c1d930be1aead65388ddfbe9a8fc4/bin/mentu-recipes`,
sha256 `124ef7391cf060051f45307c88bb10509f5fd9e7d7a10e66516b3bdaf14aa504`) against
throwaway local recipes with no network endpoints reachable.

## Question

Main's critical finding: `writeComparisonGenerationProfile` writes
`config.profileDirectory/{models.json,settings.json,auth.json}` for the Qwen
v2 generation profile (context 131072, max 32768, `reasoning: true`,
`thinkingFormat: 'qwen-chat-template'`, `thinkingCli: 'off'`), but the Mentu
arm's recipe (`providerRecipe` in `arm-execution.mjs`) declares
`providers.spark` with only `api`/`base_url`/`api_key_env`/`model` — no
generation-profile fields at all. Does the native Mentu runtime's Pi
invocation (the "mentu" arm, run through `mentu-recipes run`) actually read
the pre-written profile, or does it mint its own?

## Evidence (no new inference required — already-recorded v1 run + pinned-binary capability introspection)

### 1. The completed v1 run already proves the profile is not the one used

`.mentu/reports/spark-mentu-comparison/run/attempt-1788609300370-c2a93df2-a1ab-4b18-aec8-3a82820b8542/`:

- `mentu/launch.json` records the profile directory this harness prepared and
  wrote generation config into:
  `profileDirectory: "/var/folders/.../mentu-pi-67a1a98d-57a2-4dea-9147-6a580ab022cb"`.
- `mentu/pi-invocations.jsonl` records what the launcher actually observed at
  exec time for the real agent invocation:
  `{"kind":"agent","profile":"mentu-pi-50023276-5DD7-4DAE-A4BE-1A5D10072079", ...}`.

These are two different UUIDs (and even a different case convention — ours is
lower-case per `crypto.randomUUID()`, the observed one is mixed-case). The
native Mentu runtime, when it spawns the `pi` launcher for its own step, does
**not** reuse the `PI_CODING_AGENT_DIR`/`HOME` this harness set for that
profile; it constructs and hands the launcher a different, freshly-minted
profile directory of its own. Whatever `models.json`/`settings.json` this
harness pre-writes into `config.profileDirectory` is therefore never read by
the Mentu arm's actual Pi child process. (`writePiProfile`'s byte-identical
unit test only proves the writer is deterministic, not that its output is
consumed — this was Main's exact concern, and it is now confirmed against a
real completed run, not merely asserted.)

### 2. The pinned binary's own capability manifest says the `pi` adapter has no admitted reasoning/thinking control

```
$ .mentu/runtime/.../bin/mentu-recipes adapters --json
```
for `name: "pi"`:
```
"supports_reasoning": false,
"supports_thinking": false,
"supports_max_output_tokens": true,
...
```
No other adapter (`shell`, `openai`, `openai-chat`, `deepseek`, `ollama`,
`claude`, `codex`) reports different pi-specific thinking controls; only
`openai`/`ollama` report `supports_reasoning: true`, and none report
`supports_thinking: true`. This is the pinned binary declaring its own
capability contract, offline, deterministically — not a guess from reading
someone else's docs.

### 3. The pinned binary itself contains the rejection message

`strings` on the pinned executable contains the literal string:

```
The Pi adapter does not support reasoning/thinking overrides
```

and contains **no** occurrence of `enable_thinking`, `preserve_thinking`, or
`qwen-chat-template` anywhere in the binary. The v2 generation profile's
Qwen-specific chat-template controls have no counterpart in the native `pi`
adapter at all — they are not merely unwired, they are a concept the adapter
does not know about.

### 4. `check`/`doctor --strict` are not proof that a provider field takes effect

To rule out "maybe the schema silently accepts these fields and forwards them
to Pi," a throwaway local recipe (own temp directory, `.mentu/recipes/probe.json`,
no repo files touched) was built with extra unapproved provider fields
(`context_window`, `reasoning`, `thinking`, `max_tokens`) on `providers.spark`:

```
$ mentu-recipes check .mentu/recipes/probe.json    → ✓ probe · 1 step(s)
$ mentu-recipes doctor .mentu/recipes/probe.json --strict → Score: 100, No findings
```

The schema accepts and scores 100 on fields the adapter capability manifest
says it doesn't support. `check`/`doctor` validate recipe *shape*, not
*effective behavior* — matching Main's caution not to treat the byte-identical
writer test as proof of parity.

## Conclusion

The Mentu arm's generation control is **not equivalent** to the baseline
arm's for v2's stated purpose (comparing under explicit Qwen
reasoning/thinking control): the baseline arm gets exact CLI control
(`runComparisonBaseline` passes `--thinking off` directly to a Pi process this
harness owns end-to-end), but the Mentu arm's native Pi child (a) runs under a
profile directory the native runtime mints for itself rather than the one
this harness populates, and (b) even where the profile is read, the admitted
`pi` adapter has no reasoning/thinking capability at all, pinned-binary
capability manifest and literal rejection string both confirm it.

There is no legitimate provider-config field to reuse here — the capability
manifest is authoritative and it says `pi` adapter reasoning/thinking support
is `false`. Silently rewriting the native runtime's private per-step profile
directory (e.g., trying to guess and pre-seed the UUID it will mint, or
monkey-patching `HOME` after the fact) would be bypassing admission, which is
explicitly out of scope; this report does not attempt it and no such change
was made.

## Recommendation (upstream gap, minimal)

Treat "the Mentu arm receives the same explicit Qwen generation control as
the baseline arm" as **not achievable** with the pinned `mentu-recipes`
0.4.0 / Pi 0.84.1 combination at revision `b72a1203d46c1d930be1aead65388ddfbe9a8fc4`.
The gap is upstream in the native `pi` adapter (no reasoning/thinking
capability, and independent per-invocation profile minting), not something
this harness's writer or recipe can fix without bypassing admission. Do not
change the runtime pin as a workaround from this offline session — that is a
larger decision than a correctness follow-up. `COMPARISON_POLICY_V2` and
`writeComparisonGenerationProfile` remain useful and now-fully-validated
(`reasoning`/`thinkingCli` are checked, not just `contextWindow`/`maxOutputTokens`)
for the **baseline** arm, where this harness owns the Pi process directly; the
report Main eventually publishes for v2 must not claim the Mentu arm ran
under equivalent generation control until this gap is closed upstream or a
different, admitted mechanism is found.

## Code changes made in this pass (scope: `config/scripts/drogon-spark-mentu-comparison*` only)

- `drogon-spark-mentu-comparison/policy.mjs`: added `assertPinnedRuntimeIdentity(policy, exactVersions)`,
  a no-op for v1, and for v2 throws if the resolved runtime/Pi identity does
  not exactly match `COMPARISON_PINNED_RUNTIME_V2` before any transport starts.
- `drogon-spark-mentu-comparison.mjs`: `runComparison` now calls
  `assertPinnedRuntimeIdentity(policy, attempt.manifest.exactVersions)`
  immediately after resolving runtime/Pi identity and **before**
  `startComparisonProxy`/`openArm` — previously this identity was only
  checked retrospectively in `verifyComparison`, after a run (and its
  network/transport activity) had already happened.
- `drogon-spark-mentu-comparison/generation-profile.mjs`: `writeComparisonGenerationProfile`
  now also validates `profile.reasoning` and `profile.thinkingCli` against the
  frozen `COMPARISON_GENERATION_PROFILE_V2` (previously only `model`,
  `contextWindow`, `maxOutputTokens`, `thinkingFormat` were checked).
- Tests added to `drogon-spark-mentu-comparison-v2.test.mjs` (21 → the file
  now has more cases; full suite across both v1/v2 test files: 25/25 green,
  `node --test`, no network): writer rejects `reasoning: false` and a
  tampered `thinkingCli`; `assertPinnedRuntimeIdentity` no-ops for v1 and
  rejects missing/wrong pi version, sha256 mismatch for v2; static assertion
  that `runComparison`'s identity gate call site precedes its
  `startComparisonProxy` call site in source order.
- No recipe files were edited. `drogon-81-spark-mentu-comparison-v2.json`
  re-checked with the pinned binary as a regression guard only (unchanged):
  `check` → OK, `doctor --strict` → score 100.
- `assertAcceptanceEvidence` was not touched or weakened.

## Disclosed non-network caveat

`oxlint` and `tsc` were run from `node_modules/.bin` (already installed,
no network). One exploratory `npx pnpm -v` was run early to locate a pinned
package manager; `npx` printed `npm warn ... pnpm@12.3.4 ... will be
installed` before resolving to `12.0.0` (the repo's pinned `packageManager`).
This may have made an npm registry lookup attempt; no package was actually
installed or used afterward — all verification in this pass used
`node --test` directly and the already-present `node_modules/.bin/{tsc,oxlint}`
and the pinned `mentu-recipes` binary. Flagging this rather than claiming a
clean no-network session, per instruction.

## Not done / left to Main

- Whether to pursue an upstream fix/report to the Pi/Mentu maintainers for
  the missing reasoning/thinking adapter capability, or to redesign v2's
  comparison so both arms get an achievable, equivalent generation control
  (e.g., restrict v2's claim to the baseline arm only, or find another
  admitted lever) is a scope decision for Main, not this offline pass.
- No real Spark/cloud v2 execution was performed; `v2` recipe/run status is
  unchanged (not executed).
