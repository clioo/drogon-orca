## Why this belongs in the runner

Pi is a coding agent with a tool loop, not just a Chat Completions endpoint. A desktop client cannot claim that a recipe used Pi when it only sent an HTTP prompt, and counting one CLI launch as one model request misses every subsequent tool-loop request.

The existing runner has no Pi adapter and no shared request-level budget across steps, child recipes and recovery. A shell wrapper can launch Pi but leaves capability reporting, provider completion, usage evidence and recovery accounting outside the runner contract. Each downstream client would otherwise implement an incompatible version.

This change adds an opt-in real Pi adapter and the minimum shared budget needed to make that route observable. It does not change default backend selection, implement a cloud service, or add the formal Mentu Commitment Protocol.

## Contract

- A named provider with `api: "pi"` supplies an explicit base URL, exact model ID and provider-specific env/vault credential. Pi is never auto-detected.
- A private Pi profile disables automatic retry, compaction, global provider credentials, context/extension discovery and update checks. Explicitly configured skills and built-in tool allow/deny lists remain available. The real upstream key is not inherited by the Pi child.
- An authenticated loopback transport reserves each actual HTTP attempt before forwarding it to the configured Chat Completions route. It rejects another model, multiple completions, redirects, non-streaming requests and invalid output caps. No fallback provider or model exists.
- Required `inference_budget` fields cover requests, concurrency, input bytes per request/total, output tokens per request and duration. Child recipes share the root context; resume retains the original counters and deadline. Changed policy, missing/inconsistent evidence and unresolved ownership fail closed.
- `max_tokens` and `max_completion_tokens` are mapped explicitly. The unrelated Responses API field is not forwarded. Actual provider usage is recorded when available; absent usage stays unknown.
- Pi's final structured assistant completion must be successful. A zero CLI exit or an `agent_end` after an error/truncation is not accepted as completion.
- Transport/provider errors stop the budget. Budgeted runs reject other unmetered LLM adapters, nonzero runner retries and cloud evaluation.
- Embedded Node sources preserve the existing single-binary distribution, with no resource bundle or npm dependency added to the Swift package. Node is already a requirement of Pi.

## Reproductions and evidence

Baseline: 42 tests at `0e9f3d6c04597babb9c4543f92eeee4228662f27`.

Local validation: **56 tests passed, 0 failures** (14 added). `swift run
mentu-recipes scan .`, `./scripts/release-validate.sh --source`, and
`git diff --check` also passed. No upstream CI result is claimed here.

The new tests include real installed Pi 0.84.1 invoking `read` and `write` against deterministic loopback OpenAI-compatible responses, plus an explicitly loaded skill. They verify the resulting tool artifacts and the actual forwarded bodies, not an echo script standing in for Pi. A provider failure produces exactly one upstream request and no automatic retry.

Additional deterministic cases cover persistent counters across child recipes and resume, refusing changed/deleted evidence, concurrent Node processes, input and output limits, original deadlines, credential isolation, exact token-field mapping, redirects, truncated streams, and errors hidden behind zero CLI exits.

The timeout test exposed an existing task-group bug: cancelling a child awaiting an uncancellable process-exit task still waited for process exit. The process runner now races a bounded timer with a once-only continuation. A real ten-second sleep returns timeout in approximately one second. The fixture cleanup uses asynchronous termination observation, avoiding blocking Foundation run-loop waits on Swift cooperative threads.

All fixture tests are deterministic and make **no model inference calls**. Local validation uses Swift 6.3.3, Pi 0.84.1 and Node 26.0.0 on macOS arm64. Environments without Pi skip the real-CLI fixture suite; transport tests require Node. The docs include pinned reproduction commands.

The existing CI workflow is intentionally unchanged in this submission. The available GitHub OAuth credential cannot modify workflow files, so a proposed dedicated Pi job was removed before publishing. A maintainer can provision the documented pinned runtime in CI separately. A CI run without Pi is not evidence of real-CLI acceptance; all five real-Pi cases passed locally.

## Compatibility and limitations

- New recipe/run/options fields are optional; existing unbudgeted workflows keep their behavior. Pi requires explicit configuration and a budget.
- One budget currently binds one endpoint/model/token-field combination. Multi-model workflows need separately declared budgets/runs.
- A reservation is charged even if connection failure makes delivery uncertain. It proves an attempted request, not remote acceptance. Byte counts are not token counts.
- This is managed-transport enforcement, **not an OS sandbox**. Authorized shell hooks, tools or skills retain their normal filesystem/network permissions and can bypass the transport if allowed to issue independent calls. Callers running untrusted work need an external sandbox. The ledger is not tamper-proof against its OS owner.
- Skills, executable versions and arbitrary tool-readable files are not frozen by this adapter. A client promising immutable execution must snapshot/pin those inputs separately.
- An interrupted run whose budget evidence never initialized cannot receive fresh counters on resume; use a new explicit run. Unverifiable locks/reservations have no automatic takeover.
- The adapter requests an output cap, but cannot guarantee a remote server's physical resource consumption. Provider usage exceeding the requested cap fails the attempt.
- Local fixture success is not proof of downstream desktop acceptance or model quality. Real endpoint acceptance and a matched experiment remain downstream work.

This PR is independent of the admission/recovery PR (#8); downstream integration must preserve both frozen execution inputs and the shared budget context when composing them. See `docs/pi-backend.md` for configuration, artifacts and failure semantics.
