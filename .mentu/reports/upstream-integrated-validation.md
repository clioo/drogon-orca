# Combined Mentu revision for Drogon

Status: upstream capabilities composed and verified locally; downstream acceptance pending.

- Source: https://github.com/clioo/mentu-recipes/tree/35656eb84639711fbfbfa739661c3cab63e1cb91
- Revision: `35656eb84639711fbfbfa739661c3cab63e1cb91`
- Official base: `1779c2ea955e5755b04be0427826a9abbe18aa44` (0.4.0).
- PR #8 was incorporated directly by the maintainer as `1b6b286`, with attribution; the PR is closed, not recorded as a GitHub merge.
- Maintainer follow-ups `c017cb1` and timeout fix `fe6ee69` are retained.
- PR #9: `c2712db839014edb6860e0f6fb72c9a98a723bb9`, narrowed to direct Pi CLI and reported token usage.
- PR #10: truthful quarantine warning, cherry-picked from `655d88924347cabc7bf3ec4881aabeb4cf6b5aa6`.
- PRs #9 and #10 remain open. Local integration is authorized, not upstream acceptance.
- Full combined suite: **82 tests, zero failures**, including **eight real Pi CLI fixture tests**.
- Evidence: [complete test output](upstream-v040-tests.txt).
- Source scan, source release validation, diff check and release build passed.
- Version: `mentu-recipes 0.4.0`; SHA-256: `68e367bc1e4ef611661da4b31f7c458c9d67ccf2c26e93aade220d374540cbb8`.
- Platform: macOS arm64, Swift 6.3.3, Pi 0.84.1, Node 24.19.0.
- Both session recipes pass check and strict doctor with the new binary.

## Latest approved scope

The user withdrew the upstream `inference_budget` requirement. This revision
contains no budget subsystem, reservation ledger or embedded Node gateway.
Pi invokes the installed agent CLI through the existing process runner, using
a private profile, explicit model/provider/tools/skills and selected credential
reference. It does not rewrite global Pi configuration or inherit unrelated
provider credentials. The selected key is still available to Pi and its tools;
this is not an OS sandbox.

Usage comes from Pi assistant completion events, summed once per invocation.
Missing, invalid or Pi's absent-usage zero initialization remains unknown.
Existing run fields are not a lifetime counter across retries or child records.
The experiment must capture each attempt independently for both arms and avoid
double counting parent/child summaries. These are reported usage counters, not
independently verified provider billing.

The eight real Pi tests use deterministic local HTTP fixtures: read, write,
explicit skill, provider failure without automatic retry, cache accounting,
missing usage, alternate output-token field and persisted admitted-run usage.
They do not use Spark or paid inference. PR #9's green CI does not yet establish
real-Pi CI coverage; provisioning that job remains the maintainer's merge gate.

## Downstream obligations

Select the verified pin explicitly; never trust an arbitrary workspace executable.
Bind admission to workspace/session, runner/Pi identity, profile and explicit
skill snapshots. Use admitted start/resume/retry and retain real run/child IDs.
The upstream digest excludes named session-scoped environment variables and
reports them as unbound; it still binds other environment inputs, including PATH.
It does not freeze arbitrary tool-readable files or establish formal Commitment
Protocol consent. Unknown ownership stays closed with a recoverable marker path,
not a force option.

Drogon owns host routing, UI and profile binding. Unsupported remote/WSL/paired
execution stays unavailable or unverifiable, never a silent local substitute.
Matched Spark-only test controls live in the external acceptance harness, not
the product runner. Their proof and all real model/UI acceptance remain pending.

Historical validation of the superseded budget-bearing revision is preserved in
[the legacy report](upstream-integrated-validation-legacy-6d111cd.md); it is not
evidence for this new revision.
