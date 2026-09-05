import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { REPO_ROOT, RUNTIME_LOCK_PATH, requireExistingPath } from './paths.mjs'
import { sha256File } from './evidence.mjs'

export async function readRuntimeLock(lockPath = RUNTIME_LOCK_PATH) {
  const lock = JSON.parse(await readFile(lockPath, 'utf8'))
  if (
    lock.schema_version !== 1 ||
    typeof lock.revision !== 'string' ||
    typeof lock.executable !== 'string' ||
    typeof lock.sha256 !== 'string' ||
    lock.version !== '0.4.0' ||
    lock.pi_version_tested !== '0.84.1' ||
    !/no inference_budget subsystem or embedded gateway/i.test(lock.pi_scope ?? '')
  ) {
    throw new Error('The Mentu runtime lock is missing the approved native Pi scope.')
  }
  return lock
}

export async function resolveApprovedRuntime({ root = REPO_ROOT, lockPath = RUNTIME_LOCK_PATH } = {}) {
  const lock = await readRuntimeLock(lockPath)
  const executable = path.resolve(root, lock.executable)
  const expectedRoot = path.resolve(root, '.mentu', 'runtime', lock.revision, 'bin')
  if (path.dirname(executable) !== expectedRoot || path.basename(executable) !== 'mentu-recipes') {
    throw new Error('The acceptance harness refuses a runtime outside the application-owned lock path.')
  }
  requireExistingPath(executable, 'pinned Mentu executable')
  const actualHash = await sha256File(executable)
  if (actualHash !== lock.sha256) {
    throw new Error(`Pinned Mentu executable hash mismatch: expected ${lock.sha256}, got ${actualHash}`)
  }
  const assessmentPath = path.resolve(root, '.mentu', 'reports', 'session-mentu-upstream.json')
  const assessment = JSON.parse(await readFile(assessmentPath, 'utf8'))
  if (
    assessment.schema_version !== 1 ||
    assessment.status !== 'clear' ||
    assessment.runtime_identity?.integrated_revision !== lock.revision ||
    assessment.verification?.integrated_revision_matches_lock !== true ||
    assessment.verification?.binary_sha256_matches_lock !== true ||
    !assessment.source_refs?.includes('.mentu/reports/upstream-integrated-validation.md')
  ) {
    throw new Error('The integrated upstream assessment does not validate the locked runtime.')
  }
  const cancellationReport = path.resolve(root, '.mentu', 'reports', 'upstream-cancellation-validation.md')
  const report = await readFile(cancellationReport, 'utf8')
  if (!report.includes(lock.revision) || !/detached tool (?:was )?absent/i.test(report)) {
    throw new Error('The approved cancellation validation is not for the locked runtime.')
  }
  return {
    revision: lock.revision,
    version: lock.version,
    executable,
    sha256: actualHash,
    piVersionTested: lock.pi_version_tested,
    nodeVersionTested: lock.node_version_tested,
    cancellationReport,
    scope: lock.pi_scope
  }
}

export async function assertFreshBuildOutputs(root = REPO_ROOT) {
  const required = [path.join(root, 'out', 'main', 'index.js'), path.join(root, 'out', 'renderer')]
  for (const candidate of required) {
    const entry = await stat(candidate).catch(() => null)
    if (!entry) {
      throw new Error(`Fresh Electron build output is missing: ${candidate}`)
    }
  }
  return required
}
