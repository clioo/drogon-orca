# Follow-up coordination — 2026-09-05

Status: default implementation delegation switched to Orca + Claude Code Sonnet 5
after a successful scoped test. Pi + DGX Spark orchestration also remains verified
and is retained for the local-model experiments. Product work remains incomplete.

Historical: three `gpt-5.3-codex-spark` workers were launched with bounded tasks.
All three were stopped at the user's request to conserve cloud usage. Their
partial files remain uncommitted and require review; none remains active:

| Worker   | Scope                                                      | Acceptance boundary                                                                      |
| -------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Plato    | Installed-package deterministic Mentu journey and evidence | Actual production UI, no injected store; shell recipe, same-run recovery                 |
| Raman    | Generation preflight and tests                             | Real Pi configuration and counted Spark read/write proof; no inference until coordinated |
| Lagrange | Reactive dispatch foundation and tests                     | Durable admission before delegation; ambiguous failures do not redispatch                |

No current worker may launch Electron without a separately scoped task. No worker may merge upstream,
activate real event listeners, publish reviews, change global configuration or
run competing model workloads. The coordinator owns cross-cutting integration,
new comparison registration and final claim verification.

## Verified Pi worker path (previous default)

- Orca Run: `run_5b0cdbc7b528`, dedicated coordinator in the existing Drogon checkout.
- Pi 0.84.1, model `qwen3.6-35b-a3b-nvfp4-fast`, DGX Spark at `100.85.64.21:9292`.
- Isolated Pi profile, explicit Orca status/titlebar extensions, counted local transport.
- Real read/write/read-back proof: task `task_d3cc8ee23292`, successful dispatch
  `ctx_76d2b1c0ccc4`; Orca accepted `worker_done` and marked it completed.
- First dispatch `ctx_94dcf3231fc9` failed: extension isolation also disabled Orca
  status reporting. The file operation succeeded, but its lifecycle reports were
  rejected. This failure is preserved, not counted as successful orchestration.
- Two bounded source reviews completed parallel supervision: reactive foundation
  (`task_8cdb3f561d5b`) and generation preflight (`task_0f32f71ebb37`).
- Worker inference uses Spark. This Codex coordinator still consumes account usage.
- Transport safety ceilings are operational limits, not product `inference_budget`.
- Final accounting: 34 Spark requests, 958,756 reported tokens, zero unknown usage.
  All workers and the transport stopped. Review delivery is verified, but several
  review claims were rejected after checking source. See
  `local-workers/orca-pi-20260905-1600/coordinator-verification.md`.

The full scope and dependency graph are in
`../plans/drogon-followup-swarm.md`. Prior development acceptance remains
historical evidence, not proof of later source changes or new Bot capabilities.

## Current default: Claude Code Sonnet 5

- Run `run_e41c5ec94083`, Task `task_96085142b4c0`, Dispatch `ctx_3ae275d95416`.
- Claude Code 2.1.261, explicit model `claude-sonnet-5`, low effort for this smoke test.
- Passed: real Read → Write → Read tools, independent nonce/sum/harness check,
  accepted `worker_done`, dispatch completed and worker succeeded.
- Release requested. Orca retained the terminal as `user_takeover`; it was not
  closed or reused by the coordinator. No further work was injected into it.
- Only the smoke-test artifact was delegated this turn, not the remaining product.
- See `local-workers/sonnet5-20260905/verification.md` and
  `../plans/claude-sonnet-delegation.md` for evidence and the active coordination policy.
