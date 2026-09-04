# Session Mentu upstream assessment

Status: **clear**

The upstream dependency assessment is clear for the session implementation. The
five previously identified workflow-semantics gaps are implemented in the
installed, isolated revision
6d111cd0e31daf98717cb490cd1ead971f0bdb54, which composes the reviewed PRs #8
and #9. The revision is not merged upstream. Its pinned binary is Mentu
Recipes 0.3.2 and its SHA-256 matches the runtime lock.

This does not claim Drogon product UI acceptance, live Spark/model acceptance,
or upstream release acceptance. Those remain downstream work. The assessment
also does not claim formal Mentu Commitment Protocol consent or proof.

## Runtime and source identity

| Item | Verified value |
| --- | --- |
| Installed version | mentu-recipes 0.3.2 |
| Installed revision | 6d111cd0e31daf98717cb490cd1ead971f0bdb54 |
| Upstream base | 0e9f3d6c04597babb9c4543f92eeee4228662f27 |
| Composed revisions | PR #8 a42510fd3ceb82a6ea68d9f020a2be8749f61366; PR #9 d14894c03adf6e65f01ba958b1b62eec8ff00a2d |
| Platform | darwin-arm64 |
| Binary SHA-256 | 61bd355fcf1b4fa924c35d1909c7038f88791f187cb343f8cd9ace75211f2d29 |
| Pi tested | 0.84.1 |
| Node tested | 26.0.0 |

The executable is selected explicitly by
.mentu/mentu-runtime-lock.json. The global /opt/homebrew/bin/mentu-recipes
installation reports 0.3.0 and is not evidence for this assessment.

Focused checks against the pinned binary passed:

- The binary hash and version match the lock.
- adapters --json lists shell, openai, openai-chat, deepseek, ollama, claude,
  codex, and pi. adapters --explain pi reports agent-cli execution, Pi JSONL
  transport, structured completion, token usage reporting, and local/network
  capability.
- check and doctor --strict pass for both session recipes.
- The comparison recipe plans successfully with a deterministic digest.
- A malformed execution option is rejected before a run is created.
- The integrated upstream suite contains 76 passing tests and zero failures.

The integrated tests use deterministic local HTTP fixtures for Pi. They do not
constitute live Spark or model acceptance.

## Evidence and existing ownership

The official source was reviewed read-only at the upstream base, the v0.3.2
release source, and the integrated local checkout. The integrated checkout was
also checked clean at the pinned revision. No external repository was modified,
forked, pushed, or installed from during this assessment.

Mentu owns reusable workflow semantics: resolved-plan capture, admitted
execution, host-local serialization, provider adapters, budgets, verification,
and recovery records. Drogon owns session identity, profile and runtime
binding, host routing, IPC, UI composition, and presentation of structured
evidence. A thin Drogon adapter should invoke the pinned executable with the
approved plan digest and request key and project its records; it should not
reimplement a scheduler, lease, budget ledger, Pi transport, or recovery
engine.

The existing Drogon path is not yet the final admitted integration: its current
run operation still needs to select the pinned executable, bind the approved
workspace/session/profile inputs, and pass the admitted plan digest and request
key. Existing UI operation-running state is useful presentation state but is
not an execution guarantee.

## Reviewed capabilities

### Recipe resolution, validation, and declared writes

Reuse the existing recipe model, DAG scheduling, check, strict doctor,
expected-change verification, and quarantine evidence. The two session recipes
pass the focused checks. These are preflight and verification capabilities, not
approval by themselves.

### Content-bound admission

Resolved-plan capture includes the effective root and child recipe sources,
prompt/rendered inputs, workspace, environment and variable inputs, backend and
model, schedule, and supplied budget/policy inputs. The runner validates the
digest before creating work and persists admission.json and plan.json. This is
the required narrower runner contract; it is not the separate hash-chained
Commitment Protocol.

### Single-execution ownership

Admitted execution uses the execution-host workspace admission area and an
atomic flock lease. Durable request receipts make a repeated identical intent
return the existing run when known. Active unknown ownership fails closed;
unreachable remote ownership remains unverifiable. Only the local macOS path was
available for this assessment.

### Structured results and recovery

The runner retains run.json, state.json, JSONL lifecycle events, stdout/stderr,
verification outcomes, warnings, and quarantine references. The integrated
recovery path also retains the admitted plan, child run IDs, cumulative
attempts, per-attempt files, and the original budget. Recovery reuses recorded
child identity and rejects changed admitted inputs. Drogon must preserve unknown
fields and the live/unverifiable/exited host vocabulary.

### Pi integration

Pi is now an explicit opt-in Mentu adapter. It uses a private runtime profile,
exact provider and model, JSONL print mode, no-session operation, explicit
thinking/tool policy, and structured completion parsing. The adapter and gateway
reserve and account requests before forwarding them and report provider usage
when available. Pi is not auto-selected and no credentials or global Pi
configuration are installed.

### Observable limits

The integrated Pi budget persists request reservations and usage, checks
concurrency, input bytes, output tokens, request count, and deadline, and shares
the budget across child recipes and recovery. The chat transport maps the
approved output cap to max_tokens or max_completion_tokens. Unsupported or
unobservable bounded routes are rejected; there is no paid fallback or hidden
retry. This is an observable transport budget, not an OS sandbox.

### Drogon-owned host and UI concerns

The existing host route correctly keeps execution ownership with native/WSL/SSH
hosts and refuses unsupported SSH/paired routes rather than guessing process
death. The existing recipe pane, controller, IPC, and evidence projection are
the right UI composition points. UI acceptance, deterministic visual recovery,
and final session interaction acceptance remain pending.

## Resolved upstream gaps

### MNTU-SESSION-001: content-bound execution admission

Requirement: approval must bind the effective target and all behavior-changing
resolved inputs, and the execution host must revalidate them immediately before
work starts.

Smallest upstream proposal: add an opt-in admitted-plan digest and request
contract, recapture the same effective plan before run creation, fail closed on
mismatch, and persist the admission artifacts. Keep legacy calls compatible and
keep this narrower than the Commitment Protocol.

Resolution: integrated admitted execution captures and hashes the effective
plan, validates the supplied 64-character digest, records durable admission and
plan artifacts, and refuses a changed plan before process start. The recorded
approval authorized this upstream work. Drogon still must use admitted mode and
pin its executable/profile/skill inputs.

Evidence: AdmissionTests cover unchanged and changed inputs; the integrated
validation report records the content-binding contract and the 76-test suite.

### MNTU-SESSION-002: single execution and host serialization

Requirement: repeated UI/IPC requests must not duplicate work, while a new
approved intent must be able to run independently.

Smallest upstream proposal: add an optional request key and an execution-host
lease. Same-key repeats return or attach to the existing run, a different active
key gets a structured busy result, and unknown ownership fails closed.

Resolution: WorkspaceAdmissionLease uses a canonical local workspace admission
area, an atomic flock, durable request hashing, and active-run receipts. The
lease is acquired before work and released only on known terminal finalization.
This is deliberately host-local; it is not a distributed lock.

Evidence: AdmissionTests cover duplicate intent, busy/unknown ownership,
terminal release, and recovery; the integrated validation report records the
macOS host boundary.

### MNTU-SESSION-003: recovery, attempts, and child identity

Requirement: resume and retry must preserve reviewed inputs, retain a clear run
identity, and make child recovery deterministic with structured attempt identity.

Smallest upstream proposal: persist the admitted plan/input identity, stable
attempt identity, and structured child references; compare them before recovery
and require new admission for changed inputs.

Resolution: admitted recovery rechecks the original plan, preserves the parent
run and child IDs, accumulates attempts, writes per-attempt output, and reuses
the original budget. Child admission is reserved in parent state before launch,
and recovery follows the recorded child identity.

Evidence: the integrated Pi fixture tests cover duplicate start/recovery and
child identity/budget retention; the integrated validation report records the
recovery contract and local test result.

### MNTU-SESSION-004: explicit Pi adapter

Requirement: the acceptance route must invoke Pi through Mentu with exact
provider/model and structured completion, error, and usage evidence; a shell
proxy is insufficient.

Smallest upstream proposal: add an opt-in Pi agent-CLI adapter with version
gating, exact provider/model argv, JSONL parsing, explicit tool policy, private
runtime configuration, and fail-closed completion evidence.

Resolution: the integrated adapter supports Pi 0.84.1+, exact provider/model,
private profile and gateway transport, native tool allow/deny policy, explicit
skills, no-session JSONL execution, and structured usage/completion. It is not
auto-detected.

Evidence: Pi transport, Pi CLI fixture, and admission suites pass. Real Pi
fixture runs use deterministic local HTTP providers only; no live Spark or UI
acceptance is claimed.

### MNTU-SESSION-005: enforceable observable limits

Requirement: the approved session route must enforce 16 requests total, one
concurrent request, zero automatic retries, 2048 output tokens/request, 64 KiB
input/request, 1 MiB total input, and 20 minutes total elapsed. Each comparison
arm separately permits 128 requests, 8192 output tokens/request, 96 KiB
input/request, 12 MiB total input, and 90 minutes. Unsupported routes must fail
closed with no paid fallback.

Smallest upstream proposal: add a shared execution budget that reserves every
actual request before adapter invocation, spans children and recovery, enforces
request/concurrency/input/output/deadline limits, exposes counters and limit
events, and requires capability proof from the selected adapter.

Resolution: PiBudgetRuntime persists budget identity, reservations, usage, and
errors under a lock; the Pi gateway enforces request count, concurrency,
serialized input bytes, output-token cap, and deadline before forwarding. The
chat transport uses max_tokens or max_completion_tokens. The approved larger
budgets are configuration for downstream acceptance, not evidence that a live
Spark run has already occurred.

Evidence: Pi transport and fixture tests cover reservation, limits, usage,
failure, child sharing, and recovery. The integrated validation and approval
reports record the exact acceptance budgets and their no-fallback conditions.

## Downstream acceptance boundary

The upstream dependency is clear, but the session experience is not declared
complete. Drogon must still:

- select and verify the pinned executable and version;
- bind approval to the intended workspace, session, profile, skill snapshot, and
  admitted plan/request identity;
- route start, resume, and retry through admitted execution;
- preserve host live/unverifiable/exited results and structured counters;
- perform real Spark/Pi acceptance under the approved session and comparison
  budgets; and
- complete the session inspector, tab state, UI recovery, and product acceptance.

The current local runtime does not prove remote/WSL/paired execution and does
not freeze arbitrary files read by tools or provide an OS sandbox. Those limits
must remain visible in the host adapter and acceptance record.

DROGON_MENTU_UPSTREAM_ASSESSMENT_COMPLETE
