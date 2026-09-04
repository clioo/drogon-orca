## Why this belongs in the runner

Desktop clients can expose the same recipe through a sidebar, a tab, and a recovery action. Disabling a button only coordinates one renderer. It cannot bind approval to the inputs the runner later reads, prevent a second process from starting the same work, or preserve child execution identity after recovery.

The current implementation loads prompt files when a step executes, creates a fresh run for each start, reloads recipes on resume, and starts child recipes as new runs. These are reasonable legacy semantics, but insufficient for a client promising reviewed execution and safe retries. Implementing those guarantees independently in each client would duplicate the runner's resolution and recovery logic.

## Proposed contract

This adds an **opt-in local admission mode** without changing the recipe format or introducing a new scheduler or commitment ledger:

- `plan` resolves the recipe tree and returns a versioned digest plus effective step backend/model summaries. Raw prompts and environment values are not serialized into the review artifact.
- `run`, `resume`, and `retry-step` accept `--plan-digest` and `--request-key` together. Changed inputs fail before hooks or state mutation. Execution uses the captured inputs that passed the check, not a later reread.
- A canonical-workspace advisory lock excludes concurrent admitted operations, independently of the request key. Durable receipts deduplicate the same operation across processes and restarts; a key reused for a different plan or operation is rejected.
- Recovery checks the original fingerprint before changing state. An admitted run cannot fall back to legacy recovery. Existing legacy runs remain recoverable using the legacy path.
- Child IDs are reserved in parent state before launch. Recovery follows the same child run and skips completed child work. Attempt counts and per-attempt output survive recovery.
- Retrying an ordinary step invalidates dependent evidence without rerunning unrelated completed branches. A completed child recipe requires a new root-run intent to execute again.
- Unknown/interrupted ownership is fail-closed. Losing the parent process or acquiring an available file lock does not prove its tools have stopped. No stale-lock takeover or force flag is added.

Admission and recovery are intentionally reviewed together: allowing a legacy resume to bypass admission, or changing inputs after approval, would undermine the start guarantee.

## Reproductions and validation

Baseline: 42 existing tests passed at `0e9f3d6c04597babb9c4543f92eeee4228662f27`.

With this change: **60 tests passed, 0 failures** on Swift 6.3.3, macOS arm64. The 18 new tests include:

1. A prompt changes after review: neither the hook nor the run starts.
2. A before-run hook edits a prompt after admission: the originally captured prompt executes.
3. Two real CLI processes submit the same intent while active: one run and one side effect; a different intent gets a busy response.
4. Symlink aliases share the workspace lock; unrelated workspaces remain independent.
5. A failed child resumes with the same child ID and does not repeat its completed first step.
6. Changed recovery inputs leave state unchanged; a legacy recovery request cannot bypass admission.
7. Attempt output is preserved and explicit retry invalidates only dependent evidence.
8. Missing child evidence and an orphaned active marker prevent automatic replacement.
9. Missing/duplicate/misspelled admission options cannot silently start legacy work.
10. Recursive/duplicate recipe nodes, oversized prompts, implicit backend/model selection, and unstable equal-length variable ordering are covered.

Validation run:

```text
swift test                                 PASS (60 tests)
swift run mentu-recipes scan .              PASS
./scripts/release-validate.sh --source       PASS
git diff --check                           PASS
```

All new tests use deterministic local fixtures. They make no model requests and require no provider credentials. No local run logs, credentials, or private workspace paths are committed.

## Compatibility and deliberate limitations

- No required recipe fields or new package dependencies. State/step fields are additive and optional. Normal legacy workflows retain their runner semantics.
- Unknown, duplicate, or incomplete execution flags now fail instead of being ignored. Unsafe/duplicate child labels are rejected before output-path construction; path-based children should supply an explicit safe label.
- The lock coordinates admitted local macOS runner operations only. It is not a distributed/SSH lease, network-filesystem guarantee, or protection against other editors and legacy commands.
- The digest binds declarative runner inputs, not arbitrary tool-read files, external executable versions, user CLI profiles, or remote responses. Clients requiring a pinned tool profile must review and pin it separately.
- Environment changes invalidate the review, except the shell bookkeeping variables `_` and `SHLVL`. Review artifacts contain paths/model names and should remain local even though prompts and environment values are omitted.
- Interrupted/unverifiable executions need investigation. This PR deliberately does not provide an automatic takeover mechanism.
- A repeated active CLI request currently returns the existing nonterminal record with nonzero exit status; consumers must read its state rather than interpret process exit as completed work.
- Pi integration, request-level inference budgets, and downstream desktop acceptance are separate work. This PR does not claim to deliver them.

The full operational contract and limitations are documented in `docs/admitted-execution.md`.
