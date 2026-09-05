import { readFileSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

// Why mirrored (not imported): config/scripts/local-preview-build-marker.cjs is required by
// electron-builder outside the TS build. Keep the filename and shape in sync with that file.
export const LOCAL_PREVIEW_MARKER_FILENAME = 'orca-local-preview.json'

/**
 * The marker domain, explicit rather than a bare boolean:
 * - `absent`: no marker file exists (ENOENT). The ordinary, ship-a-real-release case.
 * - `preview`: a marker exists and validates against the current contract.
 * - `unusable`: a marker exists but could not be read or validated (permission error, malformed
 *   JSON, or a value that doesn't match the contract). This is NOT the ordinary case — a marker
 *   that exists at all means packaging intended this build to be a non-updating preview, so a
 *   read/parse failure must fail closed (block updates), never fail open to an ordinary release.
 */
export type LocalPreviewMarkerState = 'absent' | 'preview' | 'unusable'

// Why: `undefined` means "not resolved yet"; every other value is stable for this process. One
// cache for the one question this module answers — no parallel cache for a second read path.
let cachedMarkerState: LocalPreviewMarkerState | undefined

function isValidLocalPreviewMarker(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const marker = value as { isLocalPreview?: unknown; formatVersion?: unknown }
  return marker.isLocalPreview === true && typeof marker.formatVersion === 'number'
}

function readLocalPreviewMarkerState(): LocalPreviewMarkerState {
  if (!app.isPackaged) {
    return 'absent'
  }
  const resourcesPath = process.resourcesPath
  if (typeof resourcesPath !== 'string' || resourcesPath.length === 0) {
    // Why 'absent' here (unlike a marker file that exists but fails to read/parse below): a real
    // packaged Electron app always has a resourcesPath, so this is an environment that cannot be
    // packaged at all (a plain Node/test process), not a broken marker on a genuine package.
    return 'absent'
  }
  let raw: string
  try {
    raw = readFileSync(path.join(resourcesPath, LOCAL_PREVIEW_MARKER_FILENAME), 'utf8')
  } catch (error) {
    // Why only ENOENT means absent: any other read failure (EACCES, EISDIR, ...) means a marker
    // is present but this process cannot prove what it says, which must not read as ordinary.
    return (error as NodeJS.ErrnoException)?.code === 'ENOENT' ? 'absent' : 'unusable'
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return 'unusable'
  }
  return isValidLocalPreviewMarker(parsed) ? 'preview' : 'unusable'
}

/** The resolved marker state for this process, read and validated at most once. */
export function getLocalPreviewMarkerState(): LocalPreviewMarkerState {
  if (cachedMarkerState === undefined) {
    cachedMarkerState = readLocalPreviewMarkerState()
  }
  return cachedMarkerState
}

/**
 * Whether this packaged build must never initiate an upstream update check, download, or
 * install: true for both `preview` (a validated local-preview marker) and `unusable` (a marker
 * that exists but couldn't be read or validated). Only `absent` — no marker at all — is an
 * ordinary build that updates normally.
 */
export function isPackagedLocalPreview(): boolean {
  return getLocalPreviewMarkerState() !== 'absent'
}

/** Test-only: clears the per-process cache so a suite can exercise every marker state. */
export function resetLocalPreviewMarkerCacheForTests(): void {
  cachedMarkerState = undefined
}
