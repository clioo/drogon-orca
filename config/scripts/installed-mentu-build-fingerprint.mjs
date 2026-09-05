// Pinned identity of the installed preview build this acceptance envelope
// targets. Any drift here means the acceptance run is exercising a different
// build than the one the coordinator approved, so it must fail loudly rather
// than silently reporting whatever happens to be installed.
export const EXPECTED_APP_NAME = 'Drogon'
export const EXPECTED_APP_VERSION = '1.4.197-mentu-preview.722e4d7aee4d'
export const EXPECTED_RUNTIME_REVISION = 'b72a1203d46c1d930be1aead65388ddfbe9a8fc4'
export const EXPECTED_RUNTIME_SHA256 =
  '124ef7391cf060051f45307c88bb10509f5fd9e7d7a10e66516b3bdaf14aa504'

const SHA256_HEX = /^[0-9a-f]{64}$/
const RUNTIME_REVISION_HEX = /^[0-9a-f]{40}$/

// Shape a coordinator-approved package receipt (produced by
// drogon-preview-package.mjs) must satisfy before its identity can override
// the legacy pinned constants below. Never trust a receipt for what it merely
// claims about itself — callers still measure the actual installed bytes and
// compare them against these fields via verifyInstalledFingerprint.
export const PACKAGE_RECEIPT_SCHEMA_VERSION = 1

export function validatePackageReceipt(receipt) {
  const problems = []
  if (!receipt || typeof receipt !== 'object') {
    return ['package receipt is not an object']
  }
  if (receipt.schemaVersion !== PACKAGE_RECEIPT_SCHEMA_VERSION) {
    problems.push(`unsupported package receipt schemaVersion: ${receipt.schemaVersion}`)
  }
  if (typeof receipt.appName !== 'string' || receipt.appName.length === 0) {
    problems.push('package receipt missing appName')
  }
  if (typeof receipt.appVersion !== 'string' || receipt.appVersion.length === 0) {
    problems.push('package receipt missing appVersion')
  }
  if (typeof receipt.appPath !== 'string' || receipt.appPath.length === 0) {
    problems.push('package receipt missing appPath')
  }
  if (typeof receipt.resourcesPath !== 'string' || receipt.resourcesPath.length === 0) {
    problems.push('package receipt missing resourcesPath')
  }
  if (!RUNTIME_REVISION_HEX.test(receipt.runtimeRevision)) {
    problems.push(`package receipt runtimeRevision is not a 40-hex sha: ${receipt.runtimeRevision}`)
  }
  if (!SHA256_HEX.test(receipt.runtimeSha256)) {
    problems.push(`package receipt runtimeSha256 is not a 64-hex sha256: ${receipt.runtimeSha256}`)
  }
  return problems
}

// Why an explicit optional receipt rather than auto-trusting whatever is
// installed: the coordinator must name, in advance, which immutable package
// this acceptance run is expected to exercise. Absent a receipt, the legacy
// pinned constants remain the default target (the historically approved
// build), never a silent fallback to "whatever is on disk right now".
export function resolveExpectedInstalledBuild(receipt) {
  if (receipt === undefined || receipt === null) {
    return {
      appName: EXPECTED_APP_NAME,
      appVersion: EXPECTED_APP_VERSION,
      runtimeRevision: EXPECTED_RUNTIME_REVISION,
      runtimeSha256: EXPECTED_RUNTIME_SHA256,
      appPath: null,
      resourcesPath: null,
      source: 'legacy-default'
    }
  }
  const problems = validatePackageReceipt(receipt)
  if (problems.length > 0) {
    throw new Error(`Invalid coordinator-selected package receipt: ${problems.join('; ')}`)
  }
  return {
    appName: receipt.appName,
    appVersion: receipt.appVersion,
    runtimeRevision: receipt.runtimeRevision,
    runtimeSha256: receipt.runtimeSha256,
    appPath: receipt.appPath,
    resourcesPath: receipt.resourcesPath,
    source: 'coordinator-receipt'
  }
}

// Compares the actually-measured installed-build identity against the pinned
// expectation. Never trusts constants alone: callers must pass hashes/version
// measured directly from the binaries under test, both before and after the
// UI journey, so this also doubles as a tamper/mutation check.
export function verifyInstalledFingerprint({
  appVersion,
  runtimeRevision,
  runtimeSha256,
  expectedAppVersion = EXPECTED_APP_VERSION,
  expectedRuntimeRevision = EXPECTED_RUNTIME_REVISION,
  expectedRuntimeSha256 = EXPECTED_RUNTIME_SHA256
}) {
  const mismatches = []
  if (appVersion !== expectedAppVersion) {
    mismatches.push(`app version mismatch: expected ${expectedAppVersion}, got ${appVersion}`)
  }
  if (runtimeRevision !== expectedRuntimeRevision) {
    mismatches.push(
      `runtime revision mismatch: expected ${expectedRuntimeRevision}, got ${runtimeRevision}`
    )
  }
  if (runtimeSha256 !== expectedRuntimeSha256) {
    mismatches.push(
      `runtime SHA256 mismatch: expected ${expectedRuntimeSha256}, got ${runtimeSha256}`
    )
  }
  return mismatches
}

// Two undefined/empty values are strictly equal to each other, which would let
// a field nobody actually measured silently "prove" nothing changed — and two
// equal but malformed values (e.g. 'nope' === 'nope') would do the same for a
// shaped field. Require both sides to be real measured strings of the
// expected shape before comparing them.
function requireMeasuredMatch(before, after, key, mismatches, { shape } = {}) {
  const malformed = (value) => shape && !shape.test(value)
  if (typeof before !== 'string' || before.length === 0 || malformed(before)) {
    mismatches.push(`${key} was not measured before the test run: ${JSON.stringify(before)}`)
    return
  }
  if (typeof after !== 'string' || after.length === 0 || malformed(after)) {
    mismatches.push(`${key} was not measured after the test run: ${JSON.stringify(after)}`)
    return
  }
  if (before !== after) {
    mismatches.push(`${key} changed during the test run: before ${before}, after ${after}`)
  }
}

// A fingerprint captured before the UI journey must equal the one captured
// after it: the acceptance run is only proof for a binary that did not
// change out from under the test.
export function verifyFingerprintUnchanged(before, after) {
  const mismatches = []
  for (const key of ['runtimeSha256', 'appAsarSha256', 'executableSha256']) {
    requireMeasuredMatch(before?.[key], after?.[key], key, mismatches, {
      shape: SHA256_HEX
    })
  }
  return mismatches
}

// Same non-obvious guarantee as verifyFingerprintUnchanged, but for the
// running app's own identity (name/version/userData/resources) instead of
// on-disk binary hashes — both must be actually observed, not merely equal
// because neither side measured them.
export function verifyIdentityUnchanged(before, after) {
  const mismatches = []
  for (const key of ['name', 'version', 'userData', 'resources']) {
    requireMeasuredMatch(before?.[key], after?.[key], key, mismatches)
  }
  return mismatches
}
