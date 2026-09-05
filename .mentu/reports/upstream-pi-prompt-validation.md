# Pi task transport correction

Status: locally built and regression-tested; refreshed Spark acceptance pending.
Date: 2026-09-05. This report is not a successful model-comparison result.

## Downstream pin discrepancy found during evidence review

The subsequent live attempt
`session-mentu/live/attempt-20260905113119512-3ad162ad-2a04-462f-87da-d3379a687598`
passed the then-existing checks, but is **not acceptance of the new runtime**.
Its raw request still contained the temporary attachment. The test preparation
used `b72a120`, while Drogon's separately hardcoded application pin still chose
`8b0f3fe`. The tool trace and screenshots remain unchanged as historical evidence.
This attempt reported five Spark requests and 4,790 tokens.

Drogon now imports its trusted runtime lock at build time, sharing the identity
used by packaging rather than copying revision/hash literals. Real-CLI tests
derive their executable from that identity. The UI acceptance and comparison
check the reviewed executable path and SHA256 before approving execution; live
acceptance also checks that Pi received the original instruction literally.
This does not read an untrusted workspace lock at runtime.

The new UI identity assertion rejected the stale Electron build with **zero
HTTP requests and zero inference**, recorded at
`.mentu/cache/live-fixture-check/live-fixture/attempt-20260905113608246-a900f883-5c95-4dc4-8e14-bbe94969cc45`.
Fresh build and end-to-end revalidation are required before comparison.

## Observed failure and scope

The real Spark acceptance at
`session-mentu/live/attempt-20260905111218788-ea31980b-b886-4449-930e-81e21c347f02`
failed its independent read-challenge check. The run
`run_2E3ED160927347D68D99F95356EEEF5F` was marked `ok` by the runner, but its
`inspect-fixture.stdout` reported a nonexistent file in the private Pi profile
and printed the completion keyword without the required contents.

The actual provider messages show the correct workspace in Pi's system prompt,
but the recipe instruction arrived inside `<file name=".../mentu-pi-.../prompt.txt">`.
The model used that attachment directory for several reads. A later relative
read did return the challenge; the model nevertheless returned to the wrong
absolute path and finally reported failure. This is not a working-directory
execution bug. Attachment wrapping is a confirmed transport mismatch and a
plausible contributor to the model's confusion, not proof of its internal cause.

Nine actual Spark requests reported 12,789 tokens (11,646 input, 1,143 output),
with no automatic retry or unknown usage. The failed attempt is preserved.
Neither the challenge check nor the matched experiment's controls were relaxed.

## Minimal upstream correction

- PR #9 branch commit: `430fcc3b81e5007adfdf4700c984ed6a3d4c25b2`.
- Locally composed with the existing cancellation and quarantine changes:
  `b72a1203d46c1d930be1aead65388ddfbe9a8fc4`.
- Release executable SHA256:
  `124ef7391cf060051f45307c88bb10509f5fd9e7d7a10e66516b3bdaf14aa504`.

Pi receives the private prompt file as standard input rather than as an `@file`
argument. Pi 0.84.1's installed `cli/initial-message.js` includes stdin literally;
`cli/file-processor.js` adds the attachment wrapper to `@file` arguments.
The existing process runner accepts an optional input file, with EOF by default.
The file descriptor closes after execution, including launch failure and
cancellation. No shell interpolation, command-line prompt exposure, pipe writer,
new provider, product budget, global install, or upstream merge is introduced.

## Verification

The new real-Pi test failed before the change because the HTTP provider received
the attachment wrapper. It passes after the change and checks the exact original
instruction, including leading `--`, `@`, quotes, dollar signs, and Unicode.
Three process tests cover large UTF-8 input bytes received by the child, empty
input/default EOF, and missing input failing before child launch.

- Upstream Pi branch: 83 Swift tests passed, including nine real Pi fixtures.
- Combined branch: 90 Swift tests passed, including cancellation and recovery.
- Combined release build, source release scan, and diff checks passed.
- Pi 0.84.1, Node 24.19.0, macOS arm64; fixture tests used zero model inference.
- Actual Drogon process barrier with the new release binary passed: exit 143,
  2,037 ms, detached tool absent, no cleanup signal. Run
  `run_5FA142F72BCA46149C57F6C1E2A3E519` retained exit 130 and incomplete state.
  Raw evidence: `upstream-pi-prompt/green-product-barrier.json`.

An initial large-input test echoed UTF-8 through the existing output reader and
exposed its pre-existing split-character decoding problem. The input test now
compares the child's received file bytes directly so it tests stdin independently.
The output-decoding issue is not fixed by this change and needs a separately
scoped regression; no claim of arbitrary UTF-8 output integrity is made here.

No independent consensus review has completed for this follow-up. A running
user Orca runtime was inspected read-only; no reviewers were launched into the
user's app. The full downstream acceptance and comparison must use the new pin,
not reuse the older successful Spark run.
