# Drogon delegation: Claude Code Sonnet 5

Approved by the user on 2026-09-05 after a quick worker acceptance test.
This is the coordinator's working policy, not a new runtime configuration API.

- Delegate product implementation, fixes and scoped reviews through the official
  Orca orchestration skill using `--agent claude --model claude-sonnet-5`.
- Do not use an unpinned `sonnet` alias, another Claude model, native Codex workers
  or Pi for implementation without a new user decision. If unavailable, report it;
  do not silently fall back.
- Start with up to two workers, disjoint write scopes, in this existing checkout.
  The coordinator owns dispatching, conflict handling and independent verification;
  workers perform the implementation. Preserve all existing uncommitted changes.
- Low effort was sufficient for the smoke test; choose effort proportionately for
  real tasks and record it in the launch receipt. Avoid unnecessary context copying.
- Use official Mentu skills for recipe work and run-record inspection. Keep recipe
  checks, strict doctor, actual tests and rendered acceptance as completion gates.
- Keep product live tests and the matched Pi+Mentu/Pi-alone experiment on the DGX
  Spark, with actual usage measurement and no product `inference_budget`. Claude
  may implement the harness but must not replace local models inside the experiment.
- Do not merge upstream, activate real listeners or post external reviews merely
  because a worker was delegated. Existing task scope and permission boundaries apply.
- Process lifecycle deliveries fully; verify files and test results; release settled
  workers. Never close/reuse a terminal Orca retains for user takeover.

Normal launch composition after creating a scoped Task and binding a dedicated Run:

```sh
orca orchestration worker-start --run <run-id> --from <dedicated-coordinator> \
  --task <task-id> --worktree path:/Users/carlos/Documents/Drogon-mentu-session \
  --agent claude --model claude-sonnet-5 --effort high --timeout-ms 45000 --json
```

This changes delegation for this project, not the user's global Claude, Pi or Codex
settings. Claude workers use the user's configured Claude access; main Codex
coordination still consumes Codex usage. No automatic cloud spending fallback.
