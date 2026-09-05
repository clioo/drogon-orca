import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

// Independent of tests/e2e/helpers/electron-process-shutdown.ts (not owned by
// this envelope): reads the same daemon/*.pid files this script's own
// disposable profile produced, so the receipt can be verified without
// trusting the shared cleanup helper's internal bookkeeping.
export function readOwnedDaemonPidFiles(userDataDir) {
  const daemonDir = path.join(userDataDir, 'daemon')
  if (!existsSync(daemonDir)) {
    return []
  }
  const pids = []
  for (const entry of readdirSync(daemonDir)) {
    if (!entry.endsWith('.pid')) {
      continue
    }
    const raw = readFileSync(path.join(daemonDir, entry), 'utf8').trim()
    try {
      const parsed = JSON.parse(raw)
      if (typeof parsed.pid === 'number' && Number.isInteger(parsed.pid)) {
        pids.push(parsed.pid)
        continue
      }
    } catch {
      /* fall through to plain-number parsing */
    }
    const plain = Number(raw)
    if (Number.isInteger(plain)) {
      pids.push(plain)
    }
  }
  return pids
}

// Checks whether a PID this script owned is still alive, without assuming
// permission or process-table access always succeeds. `null` means the
// liveness of this PID could not be determined at all (distinct from
// confirmed-alive or confirmed-exited), which the caller must treat as
// unverifiable rather than as a pass.
export function checkPidAlive(pid, killFn = process.kill) {
  if (!pid) {
    return false
  }
  try {
    killFn(pid, 0)
    return true
  } catch (error) {
    if (error && error.code === 'ESRCH') {
      return false
    }
    if (error && error.code === 'EPERM') {
      // The process exists but this script cannot signal it: still alive.
      return true
    }
    return null
  }
}

// Verdict vocabulary matches docs/reference/ssh-execution-boundary.md:
// `exited` (confirmed dead), `live` (confirmed still running), or
// `unverifiable` (could not be determined) — never a synonym, and loss of
// contact/inspection ability is never treated as evidence of death.
export function decideCleanupOutcome({ ownedPidAlive, daemonPidsAlive, hadCleanupFailures }) {
  const allChecks = [ownedPidAlive, ...daemonPidsAlive]
  if (allChecks.some((alive) => alive === null)) {
    return { verdict: 'unverifiable', safeToDeleteProfile: false, ok: false }
  }
  if (allChecks.some((alive) => alive === true)) {
    return { verdict: 'live', safeToDeleteProfile: false, ok: false }
  }
  if (hadCleanupFailures) {
    return { verdict: 'exited', safeToDeleteProfile: false, ok: false }
  }
  return { verdict: 'exited', safeToDeleteProfile: true, ok: true }
}

export function buildCleanupReceipt({
  ownedPid,
  daemonPids,
  verdict,
  safeToDeleteProfile,
  profileDir,
  profileDisposition,
  cleanupFailures
}) {
  return {
    recordedAt: new Date().toISOString(),
    ownedPid: ownedPid ?? null,
    daemonPids: [...daemonPids],
    verdict,
    safeToDeleteProfile,
    profileDir,
    profileDisposition,
    cleanupFailures: [...cleanupFailures]
  }
}
