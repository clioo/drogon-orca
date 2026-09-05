import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  buildCleanupReceipt,
  checkPidAlive,
  decideCleanupOutcome,
  readOwnedDaemonPidFiles
} from './installed-mentu-cleanup-receipt.mjs'

function killThatSucceeds() {
  return undefined
}
function killThatThrows(code) {
  return () => {
    const error = new Error(code)
    error.code = code
    throw error
  }
}

test('checkPidAlive returns false for a nonexistent pid (ESRCH)', () => {
  assert.equal(checkPidAlive(123, killThatThrows('ESRCH')), false)
})

test('checkPidAlive returns true for a live pid it cannot signal (EPERM)', () => {
  assert.equal(checkPidAlive(123, killThatThrows('EPERM')), true)
})

test('checkPidAlive returns true when the signal probe itself succeeds', () => {
  assert.equal(checkPidAlive(123, killThatSucceeds), true)
})

test('checkPidAlive returns null (unverifiable) for an unexpected error', () => {
  assert.equal(checkPidAlive(123, killThatThrows('EACCES')), null)
})

test('checkPidAlive treats a missing pid as not owning anything to check', () => {
  assert.equal(checkPidAlive(null, killThatThrows('ESRCH')), false)
})

test('decideCleanupOutcome: clean exit with no failures is safe to delete', () => {
  const outcome = decideCleanupOutcome({
    ownedPidAlive: false,
    daemonPidsAlive: [false, false],
    hadCleanupFailures: false
  })
  assert.deepEqual(outcome, { verdict: 'exited', safeToDeleteProfile: true, ok: true })
})

test('decideCleanupOutcome: intentional cleanup failure blocks deletion even if pids look dead', () => {
  const outcome = decideCleanupOutcome({
    ownedPidAlive: false,
    daemonPidsAlive: [false],
    hadCleanupFailures: true
  })
  assert.equal(outcome.ok, false)
  assert.equal(outcome.safeToDeleteProfile, false)
  assert.equal(outcome.verdict, 'exited')
})

test('decideCleanupOutcome: a still-live pid is reported as live, never deleted underneath it', () => {
  const outcome = decideCleanupOutcome({
    ownedPidAlive: true,
    daemonPidsAlive: [false],
    hadCleanupFailures: false
  })
  assert.deepEqual(outcome, { verdict: 'live', safeToDeleteProfile: false, ok: false })
})

test('decideCleanupOutcome: an unverifiable pid check preserves the profile rather than guessing', () => {
  const outcome = decideCleanupOutcome({
    ownedPidAlive: null,
    daemonPidsAlive: [false],
    hadCleanupFailures: false
  })
  assert.deepEqual(outcome, { verdict: 'unverifiable', safeToDeleteProfile: false, ok: false })
})

test('decideCleanupOutcome: unverifiable outranks live/failure signals (never a synonym mixup)', () => {
  const outcome = decideCleanupOutcome({
    ownedPidAlive: true,
    daemonPidsAlive: [null],
    hadCleanupFailures: true
  })
  assert.equal(outcome.verdict, 'unverifiable')
})

test('readOwnedDaemonPidFiles reads both JSON-object and plain-number pid files', () => {
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'installed-mentu-daemon-'))
  const daemonDir = path.join(userDataDir, 'daemon')
  mkdirSync(daemonDir, { recursive: true })
  writeFileSync(path.join(daemonDir, 'a.pid'), JSON.stringify({ pid: 111 }))
  writeFileSync(path.join(daemonDir, 'b.pid'), '222')
  writeFileSync(path.join(daemonDir, 'not-a-pid.txt'), 'ignored')
  const pids = readOwnedDaemonPidFiles(userDataDir).sort()
  assert.deepEqual(pids, [111, 222])
})

test('readOwnedDaemonPidFiles returns empty when no daemon directory exists', () => {
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'installed-mentu-no-daemon-'))
  assert.deepEqual(readOwnedDaemonPidFiles(userDataDir), [])
})

test('buildCleanupReceipt captures exact owned pid/profile disposition and does not alias inputs', () => {
  const daemonPids = [1, 2]
  const cleanupFailures = ['daemon kill timed out']
  const receipt = buildCleanupReceipt({
    ownedPid: 42,
    daemonPids,
    verdict: 'exited',
    safeToDeleteProfile: true,
    profileDir: '/tmp/profile',
    profileDisposition: 'deleted',
    cleanupFailures
  })
  assert.equal(receipt.ownedPid, 42)
  assert.deepEqual(receipt.daemonPids, [1, 2])
  assert.equal(receipt.profileDisposition, 'deleted')
  assert.deepEqual(receipt.cleanupFailures, cleanupFailures)
  assert.notEqual(receipt.daemonPids, daemonPids)
  assert.ok(receipt.recordedAt)
})
