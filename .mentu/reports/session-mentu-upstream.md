# Session Mentu upstream assessment

Status: **clear for downstream implementation**, following the recorded approval.

The five upstream gaps below were resolved in the isolated installed revision
`6d111cd0e31daf98717cb490cd1ead971f0bdb54`, composing PRs #8 and #9 without merging
upstream. See [integrated validation](upstream-integrated-validation.md),
[actual test output](upstream-integrated-tests.txt), and the runtime lock file.
All 76 combined tests passed, including real Pi against deterministic providers.
The installed binary hash matches the lock. No live model acceptance is claimed.

Drogon's UI, application-side profile/runtime binding and final acceptance
remain implementation work. The runner is local macOS only, does not freeze
arbitrary tool-readable files, and is not an OS sandbox. The user also expanded
Spark budgets; the current limits are in the approved plans and approval record.

## Original assessment, retained as historical rationale

The remainder records the initial 0.3.0 assessment before the approval and PRs.
Its statements about pending decisions or absent implementations are historical,
not the current execution status. The structured report includes each resolution.

This is an upstream capability assessment for the session experience. It is not a
Commitment Protocol record, cryptographic proof of consent, or an implementation
plan approved for execution.

## Decision summary

The installed Mentu runner provides enough reusable workflow machinery for a thin
Drogon host adapter: recipe discovery and validation, declared write boundaries,
verification, backend capability reporting, run/state/event evidence, and
resume/per-step retry entry points. Existing Drogon code already has the
corresponding IPC, typed evidence projection, shell/WSL ownership boundary, and
recipe-pane surfaces.

The current contract is not sufficient for the agreed session acceptance criteria.
Five gaps are genuine upstream workflow-semantics gaps rather than UI composition
gaps:

1. approval must bind to the effective recipe content and execution target;
2. duplicate requests must be serialized and idempotent at the execution host;
3. resume/retry must preserve reviewed inputs and structured parent/child attempt
   identity;
4. Mentu needs an explicit, structured Pi adapter;
5. observable request, concurrency, token, input-size, and elapsed-time limits
   must be enforced by the runner and its adapters.

The smallest responsible next step is to discuss these upstream proposals with the
maintainer. No upstream repository was written, forked, or used to install a
runtime, and no shell workaround or parallel Drogon runner was introduced.

## Scope, versions, and method

- Read the repository instructions in AGENTS.md and the session plan in
  .mentu/plans/session-mentu-experience.md.
- Read the installed official writing-recipes, reading-run-records, and
  mentu-navigator skills before using their workflows.
- Navigator status reported version 1.1.1 in read-only repository mode. Its doctor
  reported only a missing user-level convenience link; the installed command and
  skill source are available, so no setup was run.
- Installed runner: mentu-recipes 0.3.0, with adapters shell, openai, openai-chat,
  deepseek, ollama, claude, and codex. pi is not an installed Mentu adapter.
- Installed Pi CLI: 0.84.1. Its JSONL print mode and read-only tool allowlist were
  inspected, including the configured acceptance model without reading or
  recording private credentials.
- Existing local work was inspected before proposing anything, including the Mentu
  IPC/runtime/evidence code, the recipe pane/controller/run controls, the existing
  Pi harness, prior upstream reports, and the active Mentu assessment run record.
  The preflight step passed; this report is the assessment step's decision artifact.
- Official Mentu source was inspected read-only at upstream commit
  0e9f3d6c04597babb9c4543f92eeee4228662f27 (current main at assessment time), plus
  the official v0.3.2 tag and open upstream work. Existing upstream work covers
  onboarding/consent disclosure, not the five execution contracts below.

## Host/runner boundary

Drogon should own session identity, shell/tab/panel composition, review and
presentation, provider selection UI, host routing, and projection of runner
evidence. Mentu should own reusable execution semantics: resolution, admission,
leases, adapter capability checks, budgets, verification, and recovery records.

The adapter boundary must remain thin: invoke the real runner with argv, pass the
selected host/workspace explicitly, consume structured records, and preserve the
runner's live / unverifiable / exited host-observation vocabulary. A new Drogon
scheduler, ledger, shell proxy, or private workflow format would duplicate Mentu
rather than extend it.

The separate Mentu Commitment Protocol is intentionally not a gap here. The
official recipe runner documents that it does not implement an append-only
hash-chained ledger, hash-gated recipe commitment, trust scoring, or per-step
worktree isolation. The session contract requires content-bound admission and
observable execution guarantees, but does not authorize turning the recipe runner
into that separate protocol.

## Capability review

### Reusable and sufficient for the host adapter

- Recipe schema, DAG scheduling, and validation — reuse. Upstream has recipe and
  step models, dependencies, child recipes, check, and strict doctor. Both
  existing Drogon recipes pass check and strict doctor.
- Declared writes, verification, and quarantine — reuse with explicit UI
  semantics. expected_changes, verify.commands, file_absent, and
  git_clean_outside provide hard verification; unrelated changes can be
  quarantined. Upstream intentionally treats grep_present and grep_absent as
  bookkeeping warnings, which matches the session requirement to distinguish
  verification from human review rather than treating every warning as a hard
  failure. Concurrent writers with overlapping expected changes remain a known
  upstream limitation; the session route should use serial writers.
- Structured run evidence — reuse. The runner emits run.json, state.json,
  append-only JSONL events, baseline data, stdout/stderr, verification outcomes,
  warnings, and quarantine references. Drogon's src/shared/mentu-run-contract.ts
  and src/main/mentu/mentu-run-evidence.ts already parse and project those records
  while retaining unknown fields and bounding reads. Recovery and limit metadata
  still need the upstream additions proposed below.
- Deterministic checks and reports — reuse. check, doctor --strict, and JSON
  adapter capability output are already available and are appropriate for
  preflight and capability display. They do not constitute execution admission.
- Execution-host routing — keep in Drogon. Existing
  mentu-cli-operations.ts routes native/WSL execution through the shared process
  boundary and rejects unsupported SSH/paired-local execution. This is a thin
  host concern, not a reason to add a second runner to Drogon.
- UI composition — keep in Drogon. The existing recipe pane, run/evidence views,
  controller, IPC, and session shell are the right place to compose the session
  experience. The local operationRunning flag is not a substitute for runner-level
  admission or serialization.

### Partial capabilities that are covered by the pending gaps

- Resume/retry: upstream has usable commands and state-based skipping, but the
  persisted state lacks reviewed-content fingerprints, stable attempt identity,
  and structured child-run linkage.
- Provider capability reporting: the capability model reports structured
  completion and token usage for several backends, but it has no Pi adapter and
  its advertised output-token support must be made truthful for every selected
  adapter before a bounded route can rely on it.
- Observable limits: step timeouts and captured-output byte limits exist, but they
  are not the agreed global inference-request, input-byte, output-token,
  concurrency, retry, and total-elapsed-time contract.

## Pending upstream gaps and decisions

### MNTU-SESSION-001 — content-bound execution admission

**Requirement.** “Approve and execute” must bind approval to the effective target and
to all content that can change behavior: root and resolved child recipes,
prompt/prompt-file contents, substitutions and variables, selected backend,
provider/model, tools/permissions, verification, and requested limits. The runner
must re-resolve and reject a changed plan before starting work. A UI-only digest is
not enough because direct runner entry points and TOCTOU changes must be covered.

**Evidence.** The existing Drogon runMentuRecipe path validates and invokes the
runner but has no admission token or content digest; renderer run controls expose
direct run, resume, and retry-step calls with only a local in-flight flag. Upstream
RecipeDefinition and RunOptions contain no approval/digest contract, and upstream
RecipeRunner.run creates a run immediately from the current recipe. The official
README explicitly says hash-gated recipe commitment is not implemented.

**Target repository.** [mentu-ai/mentu-recipes](https://github.com/mentu-ai/mentu-recipes)

**Smallest proposal.** Add an opt-in admitted-plan contract: a deterministic
resolved-plan artifact/digest covering the effective recipe tree and execution
inputs, plus a runner entry point that accepts that plan/digest. Immediately before
creating the run, the runner resolves the same inputs, verifies the digest and
target scope, and fails closed on mismatch. Persist the digest, admission scope,
and resolved backend/model in run.json, state.json, and lifecycle events. Keep this
distinct from the separate Commitment Protocol. Existing legacy run calls may
remain for compatibility, but the Drogon session route must use admitted mode.

**Decision needed.** Approve the upstream admitted-run contract and decide whether
legacy callers remain unrestricted, or whether a future release should require
admission globally; also confirm the exact digest inputs and target identity.

**Alternatives.** A Drogon-only hash check cannot protect direct runner entry or
TOCTOU. A full Commitment Protocol integration is substantially larger and out of
scope. A shell preflight gate is not an acceptable substitute without an explicit
temporary-approach approval.

**Compatibility.** Additive plan/digest fields and an opt-in command/API preserve
existing recipes and old records. Admitted mode must fail closed; no new remote
wire opcode is required. The execution host, not the UI machine, verifies target
identity.

**Tests.** Upstream fixtures should prove unchanged root/child/prompt/variables,
provider/model, tools, verification, and limits are accepted; each mutation is
rejected before process start; the persisted digest is stable and recorded; legacy
run behavior is unchanged. Drogon tests should prove stale review invalidation and
that every execution surface uses admitted mode.

### MNTU-SESSION-002 — execution idempotence and host serialization

**Requirement.** Double-clicks, panel/tab surfaces, reconnects, and repeated IPC
requests must not start duplicate work. Intentional new approvals must remain able
to start distinct runs. Start, resume, and per-step retry must be serialized by the
execution host, including remote execution, rather than by a renderer boolean.

**Evidence.** Upstream RecipeRunner.run always creates a fresh timestamp/UUID run
directory. RunStateStore is an actor around one state file, not a cross-process
lease, and event writes do not establish a host-wide execution lock. Drogon's
operationRunning state is local to one React controller, so another surface or
process can bypass it. There is no execution key, idempotency key, or structured
busy result.

**Target repository.** [mentu-ai/mentu-recipes](https://github.com/mentu-ai/mentu-recipes)

**Smallest proposal.** Add an optional request/execution key and a host-local
atomic lease keyed by execution host, workspace/session scope, and admitted plan.
Start/resume/retry acquires the lease before creating or mutating a run. A repeat
with the same key returns or attaches to the existing run ID; a different active
key receives a structured busy result. Record lease owner/key and acquisition
events, release on terminal finalization, and treat an unreachable remote owner as
unverifiable rather than evidence of death. Keep internal DAG wave scheduling
unchanged; the lease protects run ownership, not every step.

**Decision needed.** Approve the upstream lease/idempotency contract and choose the
scope key, duplicate response shape, stale-lease recovery policy, and whether an
intentional rerun must always carry a new admission key.

**Alternatives.** UI debouncing or an in-memory Drogon mutex fails across surfaces,
process restarts, and remote hosts. A universal workspace lock over-blocks
unrelated work. A new Drogon scheduler duplicates the runner.

**Compatibility.** Optional keys preserve existing CLI callers. Lock state must be
owned by native/WSL/SSH execution hosts and work for folder workspaces as well as
git worktrees. Old records remain readable; old clients need no new wire field.

**Tests.** Run concurrent identical requests from two processes and two Drogon
surfaces; assert one run ID and one process. Assert a distinct approved key is
accepted after completion, a different active key gets structured busy, recovery is
serialized, crash/unreachable cases remain unverifiable, and WSL/SSH ownership
is host-local.

### MNTU-SESSION-003 — recovery fingerprints, attempts, and child-run identity

**Requirement.** Resume/retry must operate on the reviewed execution inputs, retain
one understandable run identity, and make nested child recovery deterministic.
Changed recipe, prompt, child content, variables, provider/model, permissions, or
limits must require renewed admission rather than silently changing a recovery.
Each retry/child invocation needs structured identity so the UI can distinguish
attempts, warnings, and side effects.

**Evidence.** Upstream resume loads the recipe from state.recipeRef, but state does
not persist a plan/input fingerprint. Resume options can change backend, model, or
variables. runChildRecipe invokes a new child runner on parent recovery and records
the child ID only in a text file; the parent structured state has no child-run
reference. Step records accumulate attempts without a durable attempt ID or an
explicit recovery input contract.

**Target repository.** [mentu-ai/mentu-recipes](https://github.com/mentu-ai/mentu-recipes)

**Smallest proposal.** Extend run/state records with the admitted plan digest,
resolved-input fingerprint, stable step-attempt IDs, and structured child-run
references. Resume/retry must compare the persisted fingerprint before doing work;
on mismatch it returns a structured re-admission-required result. Preserve the same
run ID for valid recovery, identify the explicit retry target, and make child
resume/retry follow the recorded child state instead of silently creating an
unlinked child run. Keep old records readable through optional fields.

**Decision needed.** Approve the additive fingerprint/attempt model and choose the
policy for changed inputs (always refuse pending new admission, or explicitly start
a new admitted run), plus the desired parent/child retry presentation.

**Alternatives.** Reimplementing fingerprint checks in Drogon duplicates runner
semantics and cannot protect direct runner callers. Treating state as enough
violates the changed-input/child requirement. Always starting a new run for retry
loses the agreed same-run recovery semantics and structured history.

**Compatibility.** Optional fields preserve old run records and existing read APIs.
New recovery requests fail closed when required fingerprints are absent or changed;
legacy non-admitted runs can remain readable but must not be presented as approved
session executions.

**Tests.** Resume an unchanged run and assert completed/warning steps are skipped;
mutate each root/child/prompt/provider/model/variable/permission/limit input and
assert re-admission is required before process start; retry exactly one target;
assert stable attempt and child IDs, parent linkage, old-record parsing, and
concurrent recovery.

### MNTU-SESSION-004 — first-class Pi adapter

**Requirement.** The real acceptance route must invoke Pi through Mentu with the
exact selected provider/model and a read-only fixture tool allowlist, while
producing structured completion, error, and usage evidence. A shell command that
happens to call Pi is not a reusable adapter and must not bypass runner semantics.

**Evidence.** Installed mentu-recipes adapters --json has no pi entry and
adapters --explain pi reports the backend unavailable. Upstream AdapterRegistry
contains shell, HTTP providers, Ollama, Claude, and Codex, but no Pi adapter. The
installed Pi CLI supports --mode json, --print, --no-session, explicit
--provider/--model, and tool allowlists; its JSONL stream provides session, agent,
turn, message, tool, and completion events. Pi's CLI does not expose a direct
max-output-token flag, so bounded acceptance also depends on the limits proposal.

**Target repository.** [mentu-ai/mentu-recipes](https://github.com/mentu-ai/mentu-recipes)

**Smallest proposal.** Add an explicitly selected pi agent-CLI adapter. Detect the
executable and version without installing it; pass provider, exact model, JSONL
print mode, no-session mode, thinking, and allow/deny tools through argv; parse Pi
JSONL into the existing AdapterResult and structured events; surface
provider-reported usage when available; and fail closed when a requested
capability cannot be observed. Do not auto-select Pi and do not write Pi config or
credentials. The initial adapter can limit itself to the read-only tool contract
needed by the session acceptance fixture.

**Decision needed.** Approve the upstream Pi adapter scope, the supported Pi
version/protocol range, and whether the first version is read-only-tools-only or
must cover the full Pi tool surface. Confirm that exact provider/model selection is
mandatory and no auto-detection is wanted.

**Alternatives.** A shell adapter loses structured capability/completion semantics.
Calling the OpenAI-compatible endpoint directly is not Pi integration. A Drogon-only
Pi adapter would create a second runner integration and would not be available to
other Mentu hosts.

**Compatibility.** This is an additive backend; existing adapters and recipes are
unchanged. Pi remains opt-in and unavailable is reported explicitly. The adapter
must tolerate documented JSONL event additions, reject malformed/incomplete
completion evidence, and preserve execution-host ownership.

**Tests.** Use recorded Pi JSONL fixtures for success, tool calls, usage, model
mismatch, malformed lines, abort/error, and missing completion. Assert exact argv,
provider/model, read-only allowlist, no-session behavior, version gating, and no
network/config installation side effects. Run one real Pi-backed fixture only after
the upstream adapter and limit contract are approved and integrated.

### MNTU-SESSION-005 — enforceable observable execution limits

**Requirement.** The session acceptance route must enforce, on the real execution
path, at most six inference requests total, one concurrent request, zero automatic
retries, at most 256 output tokens per request, at most 32 KiB input per request,
and at most ten minutes total elapsed time. It must count child recipes and retry
attempts, fail closed when a selected adapter cannot enforce or observe a requested
limit, never silently fall back to cloud, and record actual usage rather than
claiming a prompt-level cap.

**Evidence.** Upstream RunOptions exposes maxParallel but no global request, input,
output-token, retry, or elapsed budget. maxRetries is step-local and can increase
total requests. ProcessRunner.maxOutputBytes bounds captured bytes, not provider
generation tokens. HTTP Responses maps max_output_tokens, while the
OpenAI-compatible chat request path does not include that field despite the
capability claim; CLI adapters do not expose a token cap. There is no input-size
check or shared child/retry budget. Pi has no direct CLI output-token flag.

**Target repository.** [mentu-ai/mentu-recipes](https://github.com/mentu-ai/mentu-recipes)

**Smallest proposal.** Add an optional shared run_limits/execution-budget contract
to runner options and records: maximum inference requests, concurrency, input
bytes, output tokens, automatic retries, and elapsed seconds. Reserve a request
before adapter invocation, share the budget with child recipes and recovery
attempts, and emit structured limit-check/blocked events and counters. Require
adapter capability proof for every requested hard limit; reject the run before
process start if a selected adapter cannot enforce it. Pass a real
max_output_tokens field in every supported HTTP request path, keep captured-byte
limits separate, and report only provider-reported token usage. No prompt
instruction or post-hoc truncation is an enforcement mechanism.

**Decision needed.** Approve the generic bounded-execution contract and define the
counting semantics: UTF-8 input scope, whether system/tool context counts, what
constitutes an inference request, whether elapsed time includes queueing and
verification, and how a requested cap behaves on adapters that cannot enforce it.
If a temporary non-upstream bridge is desired, it requires separate explicit
approval and must document that it is not the product guarantee.

**Alternatives.** A test wrapper around Pi is outside the product runner. A prompt
request, captured-output byte limit, or post-hoc usage report is not enforceable.
Allowing unbounded execution and merely displaying warnings violates the agreed
contract. A new Drogon scheduler is a parallel runner.

**Compatibility.** Limits are optional for legacy runs; when requested, unsupported
capabilities fail closed. Existing run records remain readable with optional
budget/counter fields. The budget is owned by the execution host and must behave
consistently for native, WSL, SSH, folder workspaces, and mixed client/host
versions.

**Tests.** Upstream tests should exercise six-request exhaustion across DAG/child
steps and retries, one-concurrent scheduling, zero automatic retries, exact
input/output boundary values, total timeout, unsupported-adapter refusal before
start, provider usage accounting, and no cloud fallback. Add an OpenAI-chat
request assertion for max_output_tokens. Drogon tests should assert the UI cannot
launch an unobservable route and that displayed counters come from runner evidence.

## Existing upstream work and duplicate check

The official Mentu repository was inspected read-only at the pinned main revision,
its v0.3.2 tag, and the visible branches/PRs. The onboarding/consent work,
including open PR #7, “Consent before the commit, and conflicting installs named,”
concerns setup disclosure and installation conflicts; it does not implement
content-bound execution admission, run leases, recovery fingerprints, Pi, or global
limits. No existing upstream implementation was found for the five proposals above.

The local Drogon implementation was also inspected first. It already contains the
Mentu CLI process boundary, capability probe, recipe files/save flow, typed run
contracts, run-evidence parser, IPC methods, recipe pane, and Pi harness. Those are
reused or kept at the host boundary; none should be duplicated as a new scheduler,
ledger, or shell proxy.

## Maintainer gate

This report must remain pending until the maintainer decides whether to pursue the
five smallest upstream proposals, and if so, their exact contracts. No upstream
write, fork, PR, or runtime installation is authorized by this assessment alone.
After explicit approval, upstream work must be prepared separately with the target
repository's instructions and tests; the session assessment should resume only
after the dependency is integrated and verified, or after a documented temporary
alternative is explicitly approved.

The required completion keyword is intentionally withheld because unresolved gaps
remain.

## Source references

- Local plan: .mentu/plans/session-mentu-experience.md
- Local instructions: AGENTS.md
- Installed runtime: /opt/homebrew/bin/mentu-recipes, mentu-recipes 0.3.0
- Installed navigator: /Users/carlos/.local/bin/mentu-nav, version 1.1.1
- Local runtime and evidence: src/main/mentu/mentu-cli-operations.ts,
  src/main/mentu/mentu-capability.ts, src/main/mentu/mentu-run-evidence.ts,
  src/shared/mentu-run-contract.ts
- Local UI: src/renderer/src/components/mentu/recipe-pane-run-controls.tsx,
  src/renderer/src/components/mentu/use-recipe-pane-controller.ts,
  src/renderer/src/components/mentu/RecipePaneContent.tsx
- Official Mentu revision:
  [mentu-recipes at 0e9f3d6](https://github.com/mentu-ai/mentu-recipes/tree/0e9f3d6c04597babb9c4543f92eeee4228662f27)
- Official Mentu sources:
  [RecipeModels.swift](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/Sources/MentuRecipesCore/RecipeModels.swift),
  [Adapters.swift](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/Sources/MentuRecipesCore/Adapters.swift),
  [RecipeRunner.swift](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/Sources/MentuRecipesCore/RecipeRunner.swift),
  [RunStateStore.swift](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/Sources/MentuRecipesCore/RunStateStore.swift),
  [RunEvents.swift](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/Sources/MentuRecipesCore/RunEvents.swift),
  [Verification.swift](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/Sources/MentuRecipesCore/Verification.swift)
- Official Mentu overview/docs:
  [README](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/README.md),
  [recipe schema](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/docs/recipe-schema.md),
  [run records](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/docs/run-records.md),
  [verification](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/docs/verification.md),
  [providers](https://github.com/mentu-ai/mentu-recipes/blob/0e9f3d6c04597babb9c4543f92eeee4228662f27/docs/providers.md)
- Official Pi JSONL mode:
  [JSON mode documentation](https://raw.githubusercontent.com/badlogic/pi-mono/main/packages/coding-agent/docs/json.md),
  [RPC mode documentation](https://raw.githubusercontent.com/badlogic/pi-mono/main/packages/coding-agent/docs/rpc.md)
- Separate official protocol, intentionally not substituted for the runner:
  [Mentu Protocol](https://github.com/mentu-ai/protocol)
