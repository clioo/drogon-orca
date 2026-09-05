# Session-Mentu readiness review

Review date: 2026-09-05. Reconciled after the parent run ended at 12:48:31 UTC.

- Deterministic: PASS — the latest mandatory deterministic phase passed all required cases.
- Live: PASS — the latest bounded Pi/Spark phase passed all required live cases on local macOS arm64.
- Approved local integration: PASS — implementation, mandatory acceptance and the recorded comparison audit completed with the explicitly authorized local Mentu build.
- Published/installed cross-platform release: NOT VERIFIED — this is a separate claim, not a prerequisite for the authorized local experiment.

Subsequent delivery checkpoint: a separately identified local preview was built,
signed, hash-verified and installed without replacing Orca. Its rendered launch
is BLOCKED in a macOS Keychain call; it is not ready-to-use acceptance. See
[the preview delivery record](mentu-local-preview-delivery.md). No underlying
phase manifest or original package failure was rewritten.

The initial review in commit `29abf96c0` correctly recorded its then-running
parent, but incorrectly treated upstream merging and intentionally excluded live
platform/stress tests as blockers for the approved local scope. The user explicitly
authorized compiling the PRs locally without waiting for their approval. This
reconciliation changes no test, frozen result, runtime pin, or acceptance gate;
it distinguishes the local result from release limitations and updates the now
completed parent state. The original review remains in Git history.

This review uses the approved scope in .mentu/plans/session-mentu-experience.md and the
official reading-run-records workflow. It reads the phase manifests, raw command logs,
screenshots, Mentu run/state/events records, preserved attempts, warnings, verification
errors, and quarantine metadata. No model call was rerun and no recipe was resumed.

## Authoritative evidence

The authoritative phase pair is the newest completed pair with the current source
fingerprint:

    .mentu/reports/session-mentu/deterministic/attempt-20260905123033656-eb7d0ad4-37f8-4398-8862-e772a8834a72/manifest.json
    .mentu/reports/session-mentu/live/attempt-20260905123150304-4f6b18f3-e95a-4658-9366-3c2d8319fa80/manifest.json

Both record source HEAD 8594ce2368d463258b6e5d78a485381a9c03ee70 and tree digest
8c461c3e141edb1123721833e86e3b76da14ae58caaab5debb4e4eedddfffc5b. The tested build
digest is 2d4f73fa63f672bb85d802fcb80227c4220997685f271fe4ab37d46aad28f3a0.
The pinned runtime is Mentu 0.4.0, Pi 0.84.1, Node v24.19.0, and locally composed
runtime revision b72a1203d46c1d930be1aead65388ddfbe9a8fc4. The binary and lock
identity are recorded in .mentu/mentu-runtime-lock.json and in the live manifest.

The read-only validators were run against stored evidence:

    .mentu/reports/session-mentu/verify-deterministic/attempt-20260905124126576-9c701dc3-e3bf-4c08-b3a9-8c44a9e3ea57/manifest.json
    .mentu/reports/session-mentu/verify-live/attempt-20260905124130487-08bf8652-48e8-431a-81c2-54fe7975ed2d/manifest.json

Both validator records are PASSED with no failures and the current source fingerprint.
Their output is generated evidence; underlying phase manifests, screenshots, and run
records were not edited.
The report-claim validator also passed at
.mentu/reports/session-mentu/verify-report/attempt-20260905124645400-79ff7e72-3ba7-494d-b3e4-57a65a37e72a/manifest.json.

## Acceptance criteria

### Deterministic tests

| Criterion                                                                                                                                       | Result | Evidence                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Approved plan, content-bound admission, pinned Mentu/Pi identity, and Pi isolation                                                              | PASS   | Cases runtime-lock-and-pi-isolation and approval-content-admission in the deterministic manifest; pi-isolation receipts under the same attempt                                                                                                   |
| Runner contracts: provider/credential isolation, budgets, unknown JSON, cycles, duplicate/concurrency recovery, runtime absence, and quarantine | PASS   | Cases unit-validators, budget-enforcement, provider-and-credentials-isolation, unknown-json-and-cycles, duplicate-and-concurrency-recovery, and runtime-absent-and-quarantine                                                                    |
| Remote disconnect and live/unverifiable/exited status vocabulary in deterministic simulation                                                    | PASS   | Case remote-disconnect-and-status-vocabulary; this is an offline simulation, not a live remote-host acceptance                                                                                                                                   |
| Right-panel and + menu Mentu surface, one shared session/run, and no duplicate engine                                                           | PASS   | Cases focused-ui-tests and panel-tab-shared-state; .mentu/reports/session-mentu/deterministic/attempt-20260905123033656-eb7d0ad4-37f8-4398-8862-e772a8834a72/e2e-result.json and that attempt's screenshots/recovery/recovered-panel-and-tab.png |
| Renderer reload, full app restart, session isolation, themes, keyboard, and narrow layout                                                       | PASS   | Cases renderer-reload-evidence, session-reload-restart-isolation, and theme-keyboard-narrow-layout; screenshots are under .mentu/reports/session-mentu/deterministic/attempt-20260905123033656-eb7d0ad4-37f8-4398-8862-e772a8834a72/screenshots/ |
| Controlled verification failure, evidence preservation, and explicit UI retry recovery                                                          | PASS   | Case verification-failure-and-ui-retry; before/after run, state, and events records are under .mentu/reports/session-mentu/deterministic/attempt-20260905123033656-eb7d0ad4-37f8-4398-8862-e772a8834a72/recovery/                                |
| Typecheck, changed-code quality, build, Electron build, and Playwright CDP journey                                                              | PASS   | Case typecheck-and-quality and desktop-build-and-electron-cdp; raw logs show 83/83 Node tests, 124/124 Vitest tests, zero new quality findings, and 2 Playwright tests passed                                                                    |
| Parent recipe closure and final acceptance bookkeeping                                                                                          | PASS   | .mentu/runs/run_20260904200537_7FFF4D25/run.json ended with outcome ok at 12:48:31 UTC; all ten latest step results have exit 0 and empty verification errors/warnings; no-changes bookkeeping warnings remain visible                           |

The raw deterministic Node output is retained at
.mentu/reports/session-mentu/deterministic/attempt-20260905123033656-eb7d0ad4-37f8-4398-8862-e772a8834a72/logs/command-29dd3fa6-e65a-417b-a7b0-701d265e31da.stdout.log.
Its summary is tests 83, pass 83, fail 0, skipped 0. The focused Vitest output is at
.mentu/reports/session-mentu/deterministic/attempt-20260905123033656-eb7d0ad4-37f8-4398-8862-e772a8834a72/logs/command-b807e3c1-de3b-4ff3-b8ac-d06dddf34658.stdout.log.
The Electron journey output is at
.mentu/reports/session-mentu/deterministic/attempt-20260905123033656-eb7d0ad4-37f8-4398-8862-e772a8834a72/logs/command-59659834-15ec-4405-8855-1494e8f48ef5.stdout.log.

### Live Pi/Spark results

| Criterion                                                                                             | Result              | Evidence                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spark health/catalog and exact required model qwen3.6-35b-a3b-nvfp4-fast                              | PASS                | Cases spark-health-and-exact-model and counted-chat-probe; catalog log command-240381bd-40fe-4619-abd9-3a96a7dc26b2.stdout.log                                                                                                                                                                                                      |
| Real Pi probe with the pinned Pi and Node versions                                                    | PASS                | Case real-pi-probe; command-21093d67-06e0-471f-a1de-767baffdd9c8.stdout.log and pi-launcher evidence                                                                                                                                                                                                                                |
| Counted loopback Spark transport and approved limits                                                  | PASS                | counted-inference-snapshot.json and inference-attempts.jsonl: 4 attempts, 4 forwarded, 0 unknown usage, 0 retries, 0 active at finish, exact model/provider, 3,039 reported tokens, and no fallback                                                                                                                                 |
| UI-launched Mentu to real Pi read-only tool call                                                      | PASS                | Case ui-launched-mentu-read-only-tool; run ID run_C7DF76F16FB8440E8759178A6F53CC51, call ID chatcmpl-tool-b6edec77e47d4f00, and .mentu/reports/session-mentu/live/attempt-20260905123150304-4f6b18f3-e95a-4658-9366-3c2d8319fa80/live-e2e/run_C7DF76F16FB8440E8759178A6F53CC51/run.json, state.json, and events.jsonl               |
| Deterministic artifact equality/hash and same run identity in panel/tab                               | PASS                | Case deterministic-artifact-verification; both live fixture/artifact files have SHA-256 c4a20278a72caf1e40e44643c0d22a7e86eb1c8bd2ae927eca20d1fd70ca2576                                                                                                                                                                            |
| Evidence survives reload and exposes warnings/quarantine honestly                                     | PASS                | Case panel-tab-run-identity; the three screenshots are under .mentu/reports/session-mentu/live/attempt-20260905123150304-4f6b18f3-e95a-4658-9366-3c2d8319fa80/screenshots/; nested run records show inspect-fixture warn_bookkeeping with “no changes”, materialize-artifact success, verification errors 0, and quarantine files 0 |
| Local Spark load stress, max-context, long-running recovery, and quality comparison in the smoke test | SKIPPED_LOCAL_SPARK | Deliberately excluded by the approved smoke policy; the separate difficult comparison completed with both solvers failing, as documented below                                                                                                                                                                                      |
| Live WSL, SSH, paired, or remote execution                                                            | NOT VERIFIED        | No live evidence exists; only local macOS arm64 is verified; unsupported execution routes fail closed rather than silently running locally                                                                                                                                                                                          |

The live raw Electron output is at
.mentu/reports/session-mentu/live/attempt-20260905123150304-4f6b18f3-e95a-4658-9366-3c2d8319fa80/logs/command-c484d0c7-1b96-414b-aac8-55ee4f7adf59.stdout.log.
It records 1 passed test. The live run's full stored records are under
.mentu/reports/session-mentu/live/attempt-20260905123150304-4f6b18f3-e95a-4658-9366-3c2d8319fa80/live-e2e/run_C7DF76F16FB8440E8759178A6F53CC51/.

## Verification, warnings, attempts, and quarantine audit

The latest evidence is not a clean-attempt fiction:

- The deterministic recovery first failed verification: expected good, actual bad,
  with one assertion error and one grep warning. The same run was then explicitly
  retried. The second attempt completed with local_complete true and no verification
  errors, but retained the warning no changes matched expected_changes and the
  warn_bookkeeping outcome. The first failure remains in before-run/state/events and
  the second result remains in after-run/state/events.
- The live inspect step likewise ended warn_bookkeeping because it made no workspace
  changes; its verification errors and warnings arrays are empty. The materialization
  step succeeded. No latest deterministic recovery or live run recorded quarantine
  files or invalid event lines.
- The deterministic command manifest marks Node output as truncated in the summary,
  so the complete raw stdout log was inspected. Build stderr contains the known
  dynamic/static SSH import, CSS optimization, and chunk-size warnings in
  command-09d0f4d3-2753-4cec-8e6c-6cce2684f3f7.stderr.log. Relay build has the
  MODULE_TYPELESS_PACKAGE_JSON warning in command-9592c561-b2bb-44c7-8d3b-3b9e58bdfe92.stderr.log.
  Playwright stderr contains non-fatal NO_COLOR environment warnings.
- The deterministic Pi isolation fixtures include an intentional provider-failure
  run. It exits nonzero, records the upstream 503 and unknown usage, performs no
  automatic retry, and is accepted as a passed failure-handling case. The normal
  Pi and Mentu-to-Pi fixtures have zero model inference and no quarantine.
- Earlier parent implementation attempts recorded drift warnings using the word
  quarantined, but .mentu/reports/session-mentu-boundary-adjustment.md and the
  parent run records confirm that no quarantine patch was created or restored; the
  changed files remained in the worktree. The parent run has no quarantine
  directory. This bookkeeping warning is retained rather than treated as clean.

Preserved earlier attempts were not rewritten or treated as current passes. They
include the initial deterministic quality failure (the changed-code quality
command exited 1) at
.mentu/reports/session-mentu/deterministic/attempt-20260905100551356-d408b445-4d99-41e2-9513-0bcc2bf79159/manifest.json;
the live UI read-challenge failure (the actual step output lacked the fixture
challenge) at
.mentu/reports/session-mentu/live/attempt-20260905111218788-ea31980b-b886-4449-930e-81e21c347f02/manifest.json;
the source-digest block (the live phase rejected an older deterministic source
tree) at
.mentu/reports/session-mentu/live/attempt-20260905114016627-dc6c7d83-e792-4918-8550-2bf85dfab0fe/manifest.json;
the stale Pi-prompt-attachment failure (Pi received “Reply with single word READY.”
instead of the recipe instruction) at
.mentu/reports/session-mentu/live/attempt-20260905114819122-005ff8ea-9b10-4f98-b03b-35b7e76b3537/manifest.json;
and the missing-live-approval block (DROGON_MENTU_LIVE_APPROVED was absent) at
.mentu/reports/session-mentu/live/attempt-20260905122300284-5fce350e-57db-400d-862d-bfe39e98737e/manifest.json.
The corresponding failed deterministic source verification is preserved at
.mentu/reports/session-mentu/verify-deterministic/attempt-20260905114017900-7619dc47-e81f-4aad-bf70-c3b08d4e7f6e/manifest.json.

The latest closing-report.md/json cites older phase attempts and is not the
authoritative pair for this review. The fresh phase manifests above, their raw
outputs, screenshots, and nested Mentu records are the basis for the PASS results.

## Upstream assessment and maintainer decisions

The earlier upstream assessment cleared local implementation; its downstream
acceptance-pending wording is superseded by the fresh evidence in this review:

    .mentu/reports/session-mentu-upstream.json
    .mentu/reports/session-mentu-upstream.md

The local runtime is a composed build: upstream base 1779c2ea955e5755b04be0427826a9abbe18aa44,
PR 8's equivalent incorporated in the official 0.4.0, and PRs 9, 10, and 11
locally composed at 430fcc3b81e5007adfdf4700c984ed6a3d4c25b2,
655d88924347cabc7bf3ec4881aabeb4cf6b5aa6, and
5d22cfe9010ef297fb52320c1ebf61fbd04b607 respectively. The app's UI and
authorized-execution revisions are eae79c310dd6af6bd16aa7387881db6fbcee6c0f and
2485042a20e69369bfa9a8bd13c71f1f6040b3b7; the latest acceptance source is
8594ce2368d463258b6e5d78a485381a9c03ee70.

The actual maintainer decisions were checked against the upstream PR records:

- PR 8 is closed with merged=false; the maintainer directly shipped the equivalent
  admission/idempotent-recovery work in v0.4.0. The local assessment records that
  decision; it is not evidence that PR 8 itself merged.
- The maintainer's PR 9 comments say the timeout fix shipped in v0.4.0, while the
  Pi adapter and token reporting remain open pending the core-adapter/scope decision
  and pinned real-Pi CI. PR 9 is still open.
- PR 10 (truthful quarantine reporting) and PR 11 (cooperative cancellation) are
  still open. The approval record says local composition and contribution were
  authorized but merging was not authorized.

Links checked: https://github.com/mentu-ai/mentu-recipes/pull/8,
https://github.com/mentu-ai/mentu-recipes/pull/9,
https://github.com/mentu-ai/mentu-recipes/pull/10, and
https://github.com/mentu-ai/mentu-recipes/pull/11.

The upstream/local integrated tests are useful implementation evidence, not product
acceptance: the assessment records 86 integrated tests with zero failures, and the
cancellation report records the current 90-test Swift/cancellation validation. Those
tests do not establish real Spark acceptance, and the upstream real-Pi CI/first-class
adapter decision and independent multi-reviewer consensus remain open. Therefore:

| Integration criterion                                                                | Result                                                                                                                  |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Locally composed runtime, lock identity, upstream fixture tests, and app integration | PASS                                                                                                                    |
| Completed parent recipe and final recorded-comparison audit                          | PASS                                                                                                                    |
| Upstream publication of all required revisions and real-Pi CI/core-adapter decision  | PENDING UPSTREAM; not required for the user-authorized local build                                                      |
| Independent multi-reviewer consensus                                                 | BLOCKED; no valid review coordination provenance was established, no workers were launched, and no consensus is claimed |
| Packaged/installed release                                                           | NOT VERIFIED; the 19 packaging/signing prerequisite tests do not establish a complete installed app                     |

An open PR or locally composed revision is not treated as a working upstream
capability.

## Residual platform and capability boundaries

- PASS: local macOS arm64, the pinned Mentu 0.4.0 binary, Pi 0.84.1, and the
  counted loopback-to-Spark path described by the live policy.
- NOT VERIFIED: WSL, SSH, paired-host routes, and any remote execution host. The
  deterministic remote-disconnect test proves status handling only; it does not
  prove execution on those hosts or contact-loss semantics end to end.
- NOT VERIFIED: a live folder-workspace run, mixed-version client/host wire compatibility,
  and packaged/installed release validation. The evidence includes deterministic
  fixtures and local worktree coverage, not those live deployments.
- OUT OF SCOPE: arbitrary tool-file freezing and a universal OS sandbox. The plan
  explicitly leaves those limits in place.
- KNOWN LIMITATION: the pre-existing split UTF-8 output decoding issue and the remaining upstream
  release/CI gates.
- No inference_budget subsystem was implemented or claimed; external Spark controls
  are test policy only. Reported per-invocation usage is evidence accounting, not a
  lifetime or billing budget feature.

## Maintainer walkthrough

1. Open Mentu from the right panel by selecting the Mentu activity entry, then
   choose the recipe/session. The panel is the compact view.
2. Use the + menu and choose Mentu to open the same flow in a native central tab.
   After execution, confirm that the panel and tab show the same run ID; they are
   two views of one session, not two engines.
3. In Plan/review, inspect the frozen plan digest, workspace/session scope,
   declared writes, runner identity, provider/model routing, and Check/Doctor
   results. Select Approve & run only after those inputs are acceptable.
4. In Evidence, read the run ID, overall outcome, each step and attempt, stdout and
   stderr, verification errors/warnings, and quarantine counts. Treat
   warn_bookkeeping and no changes as visible bookkeeping state, not as an
   unqualified clean success.
5. For a failed step, open View evidence, choose Review Resume/Retry, inspect the
   frozen retry-step inputs, and choose Approve & retry step. Confirm the same run
   ID, an incremented attempt count, the prior failure retained, and the new
   verification result before considering the recovery useful.

## Explicit non-claims and final determination

The difficult comparison used the same pinned local runtime and the earlier
application revision `0e3bd7764480a1a65b3be9dee5619b85fc565883`. Its immutable
results were audited against that exact source archive in the parent's final
step; no inference was repeated. The audit receipt is
.mentu/reports/spark-mentu-comparison/historical/attempt-1788612502676-01b08e56-795e-4aca-9585-37201d9ce9ea/verification.json.
Both solvers failed with 20/44 tests and no repair: 57,607 reported tokens with
Mentu and 71,942 with Pi alone. A valid experiment is not a successful solution
or evidence that Mentu improves model quality. Timing and traceability are
reconciled separately in [the comparison supplement](spark-mentu-comparison-metrics.md).

Bots' persistent chat, reactive event adapters, and the formal Commitment Protocol
are not newly implemented by this recipe. They are outside this acceptance claim.

The previous Spark probe and the image mockup are not readiness evidence. The
readiness decision uses the fresh manifests, actual command output, screenshots,
Mentu run/state/events records, and validator outputs listed above.

Final determination: the approved local session-native Mentu implementation and
its required acceptance are PASSED, and the parent recipe is complete. The
comparison is complete with FAILED solver outcomes. The separate preview is now
installed but its rendered acceptance is BLOCKED at Keychain. No claim is made
that all platforms are accepted, upstream PRs are merged, or
an independent multi-reviewer review has completed. Those delivery/release gaps
remain explicit; none is silently counted as a pass.
