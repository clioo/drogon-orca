import assert from 'node:assert/strict'
import test from 'node:test'

import {
  EXPECTED_APP_NAME,
  EXPECTED_APP_VERSION,
  EXPECTED_RUNTIME_REVISION,
  EXPECTED_RUNTIME_SHA256,
  PACKAGE_RECEIPT_SCHEMA_VERSION,
  resolveExpectedInstalledBuild,
  validatePackageReceipt,
  verifyFingerprintUnchanged,
  verifyIdentityUnchanged,
  verifyInstalledFingerprint
} from './installed-mentu-build-fingerprint.mjs'

const validReceipt = {
  schemaVersion: PACKAGE_RECEIPT_SCHEMA_VERSION,
  appName: 'Drogon Mentu Preview',
  appVersion: '1.4.197-mentu-preview.deadbeefcafe',
  appPath:
    '/Users/carlos/Documents/Drogon-mentu-session/dist/mentu-preview-deadbeefcafe/mac-arm64/Drogon Mentu Preview.app',
  resourcesPath:
    '/Users/carlos/Documents/Drogon-mentu-session/dist/mentu-preview-deadbeefcafe/mac-arm64/Drogon Mentu Preview.app/Contents/Resources',
  runtimeRevision: 'b'.repeat(40),
  runtimeSha256: 'c'.repeat(64)
}

const validMeasured = {
  appVersion: EXPECTED_APP_VERSION,
  runtimeRevision: EXPECTED_RUNTIME_REVISION,
  runtimeSha256: EXPECTED_RUNTIME_SHA256
}

const HASH_A = 'a'.repeat(64)
const HASH_B = 'b'.repeat(64)
const HASH_C = 'c'.repeat(64)
const HASH_TAMPERED = 'd'.repeat(64)

test('verifyInstalledFingerprint accepts the pinned installed build with no mismatches', () => {
  assert.deepEqual(verifyInstalledFingerprint(validMeasured), [])
})

test('verifyInstalledFingerprint reports a wrong version distinctly from a wrong hash', () => {
  const wrongVersion = verifyInstalledFingerprint({
    ...validMeasured,
    appVersion: '0.0.1'
  })
  assert.equal(wrongVersion.length, 1)
  assert.match(wrongVersion[0], /app version mismatch/)

  const wrongHash = verifyInstalledFingerprint({
    ...validMeasured,
    runtimeSha256: 'deadbeef'
  })
  assert.equal(wrongHash.length, 1)
  assert.match(wrongHash[0], /runtime SHA256 mismatch/)
})

test('verifyInstalledFingerprint reports a wrong runtime revision', () => {
  const wrongRevision = verifyInstalledFingerprint({
    ...validMeasured,
    runtimeRevision: 'stale'
  })
  assert.equal(wrongRevision.length, 1)
  assert.match(wrongRevision[0], /runtime revision mismatch/)
})

test('verifyInstalledFingerprint accumulates every mismatch, not just the first', () => {
  const mismatches = verifyInstalledFingerprint({
    appVersion: 'wrong',
    runtimeRevision: 'wrong',
    runtimeSha256: 'wrong'
  })
  assert.equal(mismatches.length, 3)
})

test('verifyFingerprintUnchanged passes when before/after measurements match', () => {
  const snapshot = {
    runtimeSha256: HASH_A,
    appAsarSha256: HASH_B,
    executableSha256: HASH_C
  }
  assert.deepEqual(verifyFingerprintUnchanged(snapshot, { ...snapshot }), [])
})

test('verifyFingerprintUnchanged flags a binary that changed mid-test', () => {
  const before = {
    runtimeSha256: HASH_A,
    appAsarSha256: HASH_B,
    executableSha256: HASH_C
  }
  const after = { ...before, appAsarSha256: HASH_TAMPERED }
  const mismatches = verifyFingerprintUnchanged(before, after)
  assert.equal(mismatches.length, 1)
  assert.match(mismatches[0], /appAsarSha256 changed during the test run/)
})

test('verifyFingerprintUnchanged rejects missing/malformed fields instead of treating two undefined values as unchanged', () => {
  const missingBoth = verifyFingerprintUnchanged({}, {})
  assert.equal(missingBoth.length, 3)
  assert.ok(missingBoth.every((entry) => /was not measured before the test run/.test(entry)))

  const missingAfter = verifyFingerprintUnchanged(
    { runtimeSha256: HASH_A, appAsarSha256: HASH_B, executableSha256: HASH_C },
    { runtimeSha256: HASH_A, appAsarSha256: '', executableSha256: HASH_C }
  )
  assert.equal(missingAfter.length, 1)
  assert.match(missingAfter[0], /appAsarSha256 was not measured after the test run/)
})

test('verifyFingerprintUnchanged rejects two equal but malformed hash values, not just missing ones', () => {
  const mismatches = verifyFingerprintUnchanged(
    { runtimeSha256: HASH_A, appAsarSha256: 'nope', executableSha256: HASH_C },
    { runtimeSha256: HASH_A, appAsarSha256: 'nope', executableSha256: HASH_C }
  )
  assert.equal(mismatches.length, 1)
  assert.match(mismatches[0], /appAsarSha256 was not measured before the test run/)
})

test('verifyIdentityUnchanged accepts identical measured identity', () => {
  const identity = {
    name: 'Drogon Mentu Preview',
    version: '1.0.0',
    userData: '/a',
    resources: '/b'
  }
  assert.deepEqual(verifyIdentityUnchanged(identity, { ...identity }), [])
})

test('verifyIdentityUnchanged flags a changed identity/path between before and after', () => {
  const before = {
    name: 'Drogon Mentu Preview',
    version: '1.0.0',
    userData: '/a',
    resources: '/b'
  }
  const after = { ...before, userData: '/different' }
  const mismatches = verifyIdentityUnchanged(before, after)
  assert.equal(mismatches.length, 1)
  assert.match(mismatches[0], /userData changed during the test run/)
})

test('verifyIdentityUnchanged rejects missing/malformed identity fields instead of treating two undefined values as unchanged', () => {
  const mismatches = verifyIdentityUnchanged({}, {})
  assert.equal(mismatches.length, 4)
  assert.ok(mismatches.every((entry) => /was not measured before the test run/.test(entry)))
})

test('validatePackageReceipt accepts a well-formed coordinator receipt', () => {
  assert.deepEqual(validatePackageReceipt(validReceipt), [])
})

test('validatePackageReceipt rejects a wrong schema version and malformed hashes distinctly', () => {
  const wrongSchema = validatePackageReceipt({
    ...validReceipt,
    schemaVersion: 2
  })
  assert.ok(wrongSchema.some((entry) => /unsupported package receipt schemaVersion/.test(entry)))

  const badRuntimeSha = validatePackageReceipt({
    ...validReceipt,
    runtimeSha256: 'nope'
  })
  assert.ok(badRuntimeSha.some((entry) => /runtimeSha256 is not a 64-hex sha256/.test(entry)))

  const badRevision = validatePackageReceipt({
    ...validReceipt,
    runtimeRevision: 'nope'
  })
  assert.ok(badRevision.some((entry) => /runtimeRevision is not a 40-hex sha/.test(entry)))
})

test('validatePackageReceipt rejects a non-object and reports missing identity fields', () => {
  assert.deepEqual(validatePackageReceipt(null), ['package receipt is not an object'])
  const missingFields = validatePackageReceipt({
    schemaVersion: PACKAGE_RECEIPT_SCHEMA_VERSION
  })
  assert.ok(missingFields.some((entry) => /missing appName/.test(entry)))
  assert.ok(missingFields.some((entry) => /missing appVersion/.test(entry)))
  assert.ok(missingFields.some((entry) => /missing appPath/.test(entry)))
  assert.ok(missingFields.some((entry) => /missing resourcesPath/.test(entry)))
})

test('resolveExpectedInstalledBuild defaults to the legacy pinned constants when no receipt is given', () => {
  const expected = resolveExpectedInstalledBuild(undefined)
  assert.equal(expected.source, 'legacy-default')
  assert.equal(expected.appName, EXPECTED_APP_NAME)
  assert.equal(expected.appVersion, EXPECTED_APP_VERSION)
  assert.equal(expected.runtimeRevision, EXPECTED_RUNTIME_REVISION)
  assert.equal(expected.runtimeSha256, EXPECTED_RUNTIME_SHA256)
  assert.equal(expected.appPath, null)
})

test('resolveExpectedInstalledBuild adopts an explicit valid coordinator receipt instead of the legacy default', () => {
  const expected = resolveExpectedInstalledBuild(validReceipt)
  assert.equal(expected.source, 'coordinator-receipt')
  assert.equal(expected.appVersion, validReceipt.appVersion)
  assert.equal(expected.runtimeRevision, validReceipt.runtimeRevision)
  assert.equal(expected.runtimeSha256, validReceipt.runtimeSha256)
  assert.equal(expected.appPath, validReceipt.appPath)
})

test('resolveExpectedInstalledBuild never silently adopts a malformed receipt as if it were measured identity', () => {
  assert.throws(
    () => resolveExpectedInstalledBuild({ ...validReceipt, runtimeSha256: 'nope' }),
    /Invalid coordinator-selected package receipt/
  )
})
