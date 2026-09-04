# Upstream Pi implementation

Status: implemented and tested locally; PR open, not merged. Combined local
integration with admission/recovery is being verified separately.

- PR: https://github.com/mentu-ai/mentu-recipes/pull/9
- Branch: `clioo:codex/pi-budget-adapter`
- Revision: `d14894c03adf6e65f01ba958b1b62eec8ff00a2d`
- Base: `0e9f3d6c04597babb9c4543f92eeee4228662f27`
- Local suite: 56 tests passed, zero failures, September 4, 2026.
- Five cases invoke real Pi 0.84.1 against a deterministic local HTTP fixture;
  actual read/write tools, explicit skills, failure/no-retry, child/resume budget.
- Nine other cases cover transport, evidence, parser and timeout behavior.
- Source release scan, source shipping gate and whitespace checks passed.
- Swift 6.3.3, Node 26.0.0, macOS arm64; no model inference in these tests.

The GitHub credential rejected workflow-file changes. The proposed dedicated
Pi CI job was removed before publication, leaving the upstream workflow
unchanged. The PR documents reproducible pinned runtime commands and does not
claim that a CI run without Pi proves real-agent integration.

The new budget is shared over requests, steps, child recipes and recovery. It
is not an OS sandbox or a guarantee about untrusted shell commands. Its explicit
scope and failure semantics are included in the English PR and public docs.
