# Drogon implementation recipes

Status: **approved; execution in progress**.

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

## Recipe catalog

| Node | Recipe                            | Purpose                                                                           | Primary write boundary                               |
| ---- | --------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 00   | `drogon-00-upstream-baseline`     | Map the exact Orca extension seams and lock the thin-fork boundary.               | `.mentu/reports/`                                    |
| 10   | `drogon-10-shell`                 | Rename and establish local-only navigation without redesigning Orca.              | Branding, app shell, navigation, focused tests       |
| 20   | `drogon-20-mentu-vertical-slice`  | Detect Mentu, open Recipe from `+`, graph/edit/run, and project evidence/metrics. | Mentu adapters, shared contracts, native Recipe pane |
| 30   | `drogon-30-quick-sessions`        | Add the secondary Quick Session path using existing launch machinery.             | Session contracts and existing new-workspace UI      |
| 40   | `drogon-40-bots-responsibilities` | Add persistent Bots and reuse Orca scheduling for responsibilities.               | Bot contracts, Bot UI, automation ownership bridge   |
| 50   | `drogon-50-meetings-bridge`       | Mount Write That Down transcript folders as optional workspace-like meetings.     | Meeting detector/bridge contracts and Meetings UI    |
| 90   | `drogon-90-integration-demo`      | Harden integration, recovery, evidence, metrics, and demo tests.                  | Cross-feature fixes, E2E tests, readiness report     |

## Approval and execution

Review and validate any leaf independently. The complete approved graph is launched with:

```sh
mentu-recipes run drogon-dev-day
```

Do not run that command until the maintainer explicitly approves this graph. Formal Mentu Commitment Protocol records are out of scope unless a later recipe integrates the real protocol ledger; local run records must remain labeled as run evidence.

The initial approved run was interrupted by write-boundary checks after producing audited commits. Its failed run records remain untouched as truthful evidence. Continue from those commits with:

```sh
mentu-recipes run drogon-dev-day-resume
```

The continuation graph replaces completed implementation nodes—including the audited native Recipe pane and Bots—with deterministic checkpoints, then resumes integration work. The original `drogon-dev-day` recipe remains the clean-start graph.
