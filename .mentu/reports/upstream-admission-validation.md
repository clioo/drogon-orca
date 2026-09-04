# Upstream admission implementation

Status: implemented and tested locally; PR open, not merged and not yet integrated into Drogon.

- PR: https://github.com/mentu-ai/mentu-recipes/pull/8
- Branch: `clioo:codex/admitted-execution`
- Revision: `a42510fd3ceb82a6ea68d9f020a2be8749f61366`
- Base: `0e9f3d6c04597babb9c4543f92eeee4228662f27`
- Baseline: 42 tests passed.
- Revised suite: 60 tests passed, zero failures, September 4, 2026.
- Source release scan, source shipping gate, and whitespace checks passed.
- Swift 6.3.3, macOS arm64. No inference requests were made by these tests.

The 18 new tests include actual concurrent CLI processes, stale approvals,
captured prompts surviving later mutation, request-key conflicts, independent
workspace locks, symlink aliases, failed-child identity preservation,
fingerprinted recovery, cumulative attempt files, dependent invalidation,
unknown ownership and missing child evidence, malformed options, recursive
recipes, and oversized prompts.

Approval/admission and recovery were grouped into one coherent PR because
recovery must obey the same admission contract. Pi and request-level budgets
remain a separate implementation. The PR body and documentation are in English,
with explicit limitations and compatibility notes.

GitHub reported the PR open with no check results at the first inspection.
Local test success is not represented as GitHub CI success or downstream UI
acceptance. The five-gap resolution gate remains uncleared until the required
revisions are integrated and all acceptance evidence exists.
