import path from 'node:path'
import { REPO_ROOT } from '../drogon-mentu-session/paths.mjs'

export const COMPARISON_POLICY = Object.freeze({
  schemaVersion: 1,
  maxRequestsPerArm: 128,
  maxConcurrent: 1,
  maxRetries: 0,
  maxOutputTokens: 8192,
  maxRequestInputBytes: 96 * 1024,
  maxCumulativeInputBytes: 12 * 1024 * 1024,
  maxDurationMs: 90 * 60 * 1000,
  maxTotalRequests: 257,
  model: 'qwen3.6-35b-a3b-nvfp4-fast',
  provider: 'spark'
})

// Corrective instrumentation for the truncated v1 pilot (see results.md): the
// same Qwen model gets its explicit generation control, matching the catalog
// context observed by the generation preflight, instead of writePiProfile's
// hardwired reasoning:false/32k-context defaults. These are the chosen
// experiment's own frozen literals, independent of whatever the generation
// preflight module's constants happen to be today or later: this policy must
// not drift if that module's defaults change for an unrelated purpose.
export const COMPARISON_GENERATION_PROFILE_V2 = Object.freeze({
  model: 'qwen3.6-35b-a3b-nvfp4-fast',
  contextWindow: 131_072,
  maxOutputTokens: 32_768,
  reasoning: true,
  thinkingFormat: 'qwen-chat-template',
  thinkingCli: 'off'
})

// Same pinned local environment as the completed v1 pilot (results.md):
// Pi 0.84.1, Mentu runtime 0.4.0 at the locked revision, identified by the
// exact sha256 of the pinned mentu-recipes executable. v2 changes only the
// generation profile, not the environment, so this identity must match
// exactly at execution and in the report, not merely be non-empty.
export const COMPARISON_PINNED_RUNTIME_V2 = Object.freeze({
  pi: '0.84.1',
  mentu: '0.4.0',
  runtimeRevision: 'b72a1203d46c1d930be1aead65388ddfbe9a8fc4',
  runtimeSha256: '124ef7391cf060051f45307c88bb10509f5fd9e7d7a10e66516b3bdaf14aa504'
})

export const COMPARISON_POLICY_V2 = Object.freeze({
  schemaVersion: 2,
  maxRequestsPerArm: 128,
  maxConcurrent: 1,
  maxRetries: 0,
  maxOutputTokens: COMPARISON_GENERATION_PROFILE_V2.maxOutputTokens,
  maxRequestInputBytes: 96 * 1024,
  maxCumulativeInputBytes: 12 * 1024 * 1024,
  maxDurationMs: 90 * 60 * 1000,
  maxTotalRequests: 257,
  model: COMPARISON_GENERATION_PROFILE_V2.model,
  provider: 'spark',
  generationProfile: COMPARISON_GENERATION_PROFILE_V2,
  pinnedRuntime: COMPARISON_PINNED_RUNTIME_V2
})

export const COMPARISON_POLICIES = Object.freeze({
  1: COMPARISON_POLICY,
  2: COMPARISON_POLICY_V2
})

export const COMPARISON_PHASES = Object.freeze(['prepare', 'baseline', 'mentu', 'report', 'verify'])

function assertSharedComparisonControls(policy) {
  if (policy.maxRequestsPerArm !== 128 || policy.maxTotalRequests !== 257) {
    throw new Error('Comparison smoke budget was changed.')
  }
  if (policy.maxConcurrent !== 1 || policy.maxRetries !== 0) {
    throw new Error('Comparison requires one worker and zero retries.')
  }
  if (
    policy.maxRequestInputBytes !== 96 * 1024 ||
    policy.maxCumulativeInputBytes !== 12 * 1024 * 1024 ||
    policy.maxDurationMs !== 90 * 60 * 1000
  ) {
    throw new Error('Comparison budget does not match the declared policy.')
  }
  if (policy.provider !== 'spark') {
    throw new Error('Comparison route is not pinned to the approved Spark provider.')
  }
}

export function assertComparisonPolicy(policy = COMPARISON_POLICY) {
  if (policy?.schemaVersion === 1) {
    if (policy.maxOutputTokens !== 8192 || policy.model !== COMPARISON_POLICY.model) {
      throw new Error('Comparison route is not pinned to the approved Spark model.')
    }
    assertSharedComparisonControls(policy)
    return policy
  }
  if (policy?.schemaVersion === 2) {
    const profile = policy.generationProfile
    if (
      !profile ||
      profile.model !== COMPARISON_GENERATION_PROFILE_V2.model ||
      profile.contextWindow !== COMPARISON_GENERATION_PROFILE_V2.contextWindow ||
      profile.maxOutputTokens !== COMPARISON_GENERATION_PROFILE_V2.maxOutputTokens ||
      profile.reasoning !== true ||
      profile.thinkingFormat !== 'qwen-chat-template' ||
      profile.thinkingCli !== 'off'
    ) {
      throw new Error(
        'Comparison v2 generation profile is missing or does not match the frozen Qwen settings.'
      )
    }
    if (policy.model !== profile.model || policy.maxOutputTokens !== profile.maxOutputTokens) {
      throw new Error('Comparison v2 policy is not pinned to its own generation profile.')
    }
    const pinned = policy.pinnedRuntime
    if (
      !pinned ||
      pinned.pi !== COMPARISON_PINNED_RUNTIME_V2.pi ||
      pinned.mentu !== COMPARISON_PINNED_RUNTIME_V2.mentu ||
      pinned.runtimeRevision !== COMPARISON_PINNED_RUNTIME_V2.runtimeRevision ||
      pinned.runtimeSha256 !== COMPARISON_PINNED_RUNTIME_V2.runtimeSha256
    ) {
      throw new Error('Comparison v2 pinned runtime identity was altered.')
    }
    assertSharedComparisonControls(policy)
    return policy
  }
  throw new Error('Unknown comparison policy schema version.')
}

// Enforced before startComparisonProxy/openArm/network touch anything (see
// runComparison in drogon-spark-mentu-comparison.mjs): a v2 policy pins an
// exact local Pi/Mentu/runtime identity, and a mismatch here must abort
// before any transport starts, not only be caught retrospectively by
// verifyComparison after the run already happened.
export function assertPinnedRuntimeIdentity(policy, exactVersions) {
  if (policy?.schemaVersion !== 2) {
    return
  }
  const pinned = policy.pinnedRuntime
  if (
    !pinned ||
    exactVersions?.pi !== pinned.pi ||
    exactVersions?.mentu !== pinned.mentu ||
    exactVersions?.runtimeRevision !== pinned.runtimeRevision ||
    exactVersions?.runtimeSha256 !== pinned.runtimeSha256
  ) {
    throw new Error(
      'Comparison runtime identity does not match the pinned v2 environment; refusing to start transport.'
    )
  }
}

export function comparisonReportRoot(policy = COMPARISON_POLICY, root = REPO_ROOT) {
  const version = Number(policy?.schemaVersion) || 1
  const suffix = version > 1 ? `-v${version}` : ''
  return path.join(root, '.mentu', 'reports', `spark-mentu-comparison${suffix}`)
}
