# Operating local Drogon workers

Use the official `orca-cli` and `orchestration` skills first. Coordinate with real
Run → Task → Dispatch state, never native Codex subagents for this workflow.

1. Run `node config/scripts/drogon-orca-pi-transport.mjs <fresh-report-directory>`
   from this checkout. Its parent directory must exist. The transport refuses to
   overwrite an attempt and prints a manifest. Keep it alive while workers run.
2. Use the manifest's `piEnvironment` and `piArguments` with the installed Pi
   executable in an Orca-created terminal in this exact existing checkout.
   The profile is private and separate from global Pi settings. Do not publish it.
   The required Orca extensions live in the local installed Pi extension directory;
   do not omit them when isolating extension discovery. Normal project context and
   skills remain enabled in the reusable arguments; the initial bounded smoke and
   review tasks disabled discovery and explicitly read their relevant instructions.
3. Create/bind a dedicated coordinator terminal and Run, then create Tasks with
   explicit `--run` and `--from`. Never rely on an unrelated foreground terminal.
   Use the returned worker terminal handle with `worker-start --terminal`, including
   the exact existing worktree selector, Run and coordinator. Verify input accepted.
4. At most two workers share this transport. Keep write ownership disjoint. Use
   `check --wait` with bounded waits, process every message, and acknowledge Delivery
   only after deciding worker reuse or release. Confirm actual files/tests yourself.
5. Release settled workers. Operator-created terminals are retained by Orca as
   external resources: close only the exact terminals this task created after
   verifying settlement and no subsequent user work. Never substitute terminal
   closure for an unknown/pending release or an active worker.
6. Stop the transport gracefully after workers settle; it writes final `result.json`.
   Read actual token totals and unknown usage, not estimates or worker assertions.

The transport forwards to the pinned DGX Spark endpoint, with no provider fallback.
It is not a filesystem/network security sandbox for worker tools. Use scoped tasks
and existing execution boundaries; do not grant external actions via event text.
The current configuration is for the local Mac coordinator/worker tools with Spark
inference over Tailscale, not remote execution of the repository on the DGX machine.

The 90-minute/two-concurrent-request safety limits are operational safeguards, not
product `inference_budget`. No cloud workers were launched in the verified Run;
the main Codex coordinator still consumes account usage. For the matched experiment,
use a separately frozen protocol and run both arms serially.
