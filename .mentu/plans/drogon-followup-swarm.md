# Drogon follow-up: installed acceptance, comparison and responsible Bots

Approved by the maintainer on 2026-09-05: finish installed acceptance, correct
and repeat the Spark comparison, implement reactive Bots, then proactivity.
Implementation delegation now uses Orca Run/Task/Dispatch with Claude Code workers
explicitly pinned to `claude-sonnet-5`, following the user's successful quick-test
and switch request on 2026-09-05. Delegate implementation, fixes and scoped reviews
to those workers; the coordinator assigns work and independently verifies evidence.
Pi + DGX Spark remains the required product-test and matched-comparison inference
path, not the default implementation workforce. Native Codex Spark workers remain
stopped; the superseded Codex-local experiment is not the worker path.
The coordinator reviews source and actual evidence before accepting worker claims.

## Work graph and ownership

1. Installed-package acceptance and generation preflight may proceed in parallel
   with the deterministic reactive dispatch foundation. Each worker owns separate
   files. Only the package worker launches Electron during this stage.
2. Review and test each patch. The preflight must prove a real Pi read/write/final
   completion using the exact Spark model before the second comparison starts.
3. Freeze a new comparison protocol and fresh identical fixtures, then execute
   both arms serially. Preserve the original 20/44 failure result unchanged.
4. Integrate durable reactive admission with existing Bot persistence, delegated
   sessions, and a minimal configuration/test/detail UI. A library tested with
   injected dependencies is a foundation, not an activated feature.
5. Add responsibility authoring through an official-style skill using tested
   connectors/templates, then proactivity through the existing scheduler.
6. Validate real delegation and follow-up in Spark and rendered Electron UI.
   Rebuild/install only after integrated acceptance; boot is not full acceptance.

## Invariants

- No product `inference_budget`. Record actual reported token use; unknown is
  unknown. Any equal experiment controls are external, disclosed and frozen.
- Do not confuse Pi's thinking option with the server's effective generation
  behavior. Inspect supported configuration and actual request/finish evidence.
- Do not modify global Pi/model profiles, weaken tests, expose hidden evaluator
  files to solvers, inject solutions, or rerun until a desired winner appears.
- Reactive observation/filtering needs no model. Dispatch only accepted events;
  persist receipt before delegation. Ambiguous failures cannot justify duplicates.
- A Bot owns identity and responsibility; sessions execute work. Delegating does
  not close responsibility. Read results and evidence before claiming success.
- A cron schedules deterministically. Proactivity is the subsequent judgment.
- Fixtures may simulate mentions/services but must be labelled as such. No live
  listeners, external comments, reviews or service mutations during acceptance.
- Remote contact loss is `unverifiable`, not `exited`. No silent local fallback.
- Preserve original failures, source/runtime identity and run attempts. The
  completed recipe 70 is not resumed or rewritten to claim this new scope.

## New evidence, not yet overall completion

The installed preview boot passed after the maintainer handled the OS handoff:
`/private/tmp/drogon-preview-qa-A2KnWJ/result.json`. It verifies the packaged
identity, pinned runtime, rendered body and cleanup with zero inference. The
corresponding screenshot shows onboarding. The prior Keychain hang remains a
historical failed attempt, not the current boot result. A complete installed
Mentu approval/execution/recovery journey is still required.
