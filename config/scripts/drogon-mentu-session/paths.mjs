import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url))

export const REPO_ROOT = path.resolve(moduleDirectory, '..', '..', '..')
export const SESSION_REPORT_ROOT = path.join(REPO_ROOT, '.mentu', 'reports', 'session-mentu')
export const COMPARISON_REPORT_ROOT = path.join(
  REPO_ROOT,
  '.mentu',
  'reports',
  'spark-mentu-comparison'
)
export const RUNTIME_LOCK_PATH = path.join(REPO_ROOT, '.mentu', 'mentu-runtime-lock.json')

export function pathInside(root, candidate) {
  const resolvedRoot = path.resolve(root)
  const resolvedCandidate = path.resolve(candidate)
  return resolvedCandidate === resolvedRoot || resolvedCandidate.startsWith(`${resolvedRoot}${path.sep}`)
}

export function assertPathInside(root, candidate, label = 'path') {
  if (!pathInside(root, candidate)) {
    throw new Error(`${label} escapes the declared boundary: ${candidate}`)
  }
  return path.resolve(candidate)
}

export function assertReportPath(candidate, label = 'evidence path') {
  return assertPathInside(SESSION_REPORT_ROOT, candidate, label)
}

export function assertComparisonReportPath(candidate, label = 'comparison evidence path') {
  return assertPathInside(COMPARISON_REPORT_ROOT, candidate, label)
}

export function requireExistingPath(candidate, label = 'path') {
  if (!existsSync(candidate)) {
    throw new Error(`${label} does not exist: ${candidate}`)
  }
  return candidate
}
