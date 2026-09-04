# Drogon implementation recipes

Status: **approved; execution in progress**.

That status applies to the original Dev Day graph only. The new
[`drogon-70-session-mentu-experience`](drogon-70-session-mentu-experience.json)
is a **separate draft awaiting explicit approval; not executed**. Read its
[session-Mentu plan](../plans/session-mentu-experience.md) before approval.
It adds the session sidebar and existing `+` entry over one state, authorization,
deterministic recovery tests and a bounded real Pi/Spark acceptance journey.
It does not implement Bots' chat or event-detection subsystem and is not a child
of either approved root graph.
Its upstream assessment must discuss missing reusable Mentu capabilities with
the maintainer before proposing an approved PR; a local workaround is not the
default and unresolved upstream decisions stop dependent execution.

After session acceptance, its final step invokes
[`drogon-80-spark-mentu-comparison`](drogon-80-spark-mentu-comparison.json):
a difficult matched task with real Pi, with and without Mentu, all experiment
inference on Spark. See the [comparison design](../plans/spark-mentu-comparison.md).
This later user-requested bounded benchmark is the only exception to the
earlier benchmark prohibition; it does not permit load, stress or token abuse.
The design and recipes are not experimental results; neither arm has run yet.

These recipes target `mentu-recipes 0.3.0` and use the installed `codex` backend. They encode the product work as vertical slices while preserving Orca's existing UI and architecture. The root recipe is a serial compound DAG so independent-looking branches cannot race over commits in one shared checkout.

```mermaid
flowchart TD
  A[00 · Upstream baseline] --> B[10 · Drogon shell]
  B --> C[20 · Mentu vertical slice]
  B --> D[30 · Quick Sessions]
  B --> F[50 · Meetings bridge]
  B --> E[40 · Bots & Responsibilities]
  C --> E
  C --> G[90 · Integration & demo evidence]
  D --> G
  E --> G
  F --> G
```

The post-implementation local-model validation is intentionally a separate,
maintainer-approved gate. It does not expand the approved implementation graph:

```mermaid
flowchart TD
  C[20 · Mentu vertical slice] --> H[60 · Local Spark gate]
  E[40 · Bots & Responsibilities] --> H
  H --> I[Bounded Bot + Recipe smoke checks]
```

## Recipe catalog

| Node | Recipe                            | Purpose                                                                           | Primary write boundary                               |
| ---- | --------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 00   | `drogon-00-upstream-baseline`     | Map the exact Orca extension seams and lock the thin-fork boundary.               | `.mentu/reports/`                                    |
| 10   | `drogon-10-shell`                 | Rename and establish local-only navigation without redesigning Orca.              | Branding, app shell, navigation, focused tests       |
| 20   | `drogon-20-mentu-vertical-slice`  | Detect Mentu, open Recipe from `+`, graph/edit/run, and project evidence/metrics. | Mentu adapters, shared contracts, native Recipe pane |
| 30   | `drogon-30-quick-sessions`        | Add the secondary Quick Session path using existing launch machinery.             | Session contracts and existing new-workspace UI      |
| 40   | `drogon-40-bots-responsibilities` | Add persistent Bots and reuse Orca scheduling for responsibilities.               | Bot contracts, Bot UI, automation ownership bridge   |
| 50   | `drogon-50-meetings-bridge`       | Mount Write That Down transcript folders as optional workspace-like meetings.     | Meeting detector/bridge contracts and Meetings UI    |
| 60   | `drogon-60-local-model-feature-validation` | Gate Pi on the DGX Spark, then run bounded Bot/Recipe validation. | Local-model gate report and focused test evidence |
| 70   | `drogon-70-session-mentu-experience` | Draft: session Mentu, approval, real acceptance, then the matched comparison. | Session Mentu surfaces/runtime and acceptance harness |
| 80   | `drogon-80-spark-mentu-comparison` | Draft: difficult matched Pi/Spark task with and without Mentu, after acceptance. | Comparative evidence only; no product source edits |
| 90   | `drogon-90-integration-demo`      | Harden integration, recovery, evidence, metrics, and demo tests.                  | Cross-feature fixes, E2E tests, readiness report     |

## Approval and execution

Review and validate any leaf independently. The complete approved graph is launched with:

```sh
mentu-recipes run drogon-dev-day
```

Do not run that command until the maintainer explicitly approves this graph. Formal Mentu Commitment Protocol records are out of scope unless a later recipe integrates the real protocol ledger; local run records must remain labeled as run evidence.

The local-model validation recipe has an additional hard boundary: it may use
the DGX Spark only for small functional smoke tests. It must skip and record
`SKIPPED_LOCAL_SPARK` for token-abuse or token-exhaustion, maximum-context,
concurrency, retry-storm, benchmark, load, and stress scenarios. Do not run the
local-model recipe until the maintainer approves it and the chat gate is green.

The initial approved run was interrupted by write-boundary checks after producing audited commits. Its failed run records remain untouched as truthful evidence. Continue from those commits with:

```sh
mentu-recipes run drogon-dev-day-resume
```

The continuation graph replaces completed implementation nodes—including the audited native Recipe pane and Bots—with deterministic checkpoints, then resumes integration work. The original `drogon-dev-day` recipe remains the clean-start graph.
