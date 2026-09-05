import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const {
  LOCAL_PREVIEW_MARKER_FILENAME,
  isLocalPreviewPackageBuild,
  writeLocalPreviewMarker
} = require('./local-preview-build-marker.cjs')
const contract = require('../../src/shared/local-preview-marker-contract.json')

let resourcesDir
const originalEnv = process.env.ORCA_LOCAL_PREVIEW_BUILD

beforeEach(async () => {
  resourcesDir = await mkdtemp(join(tmpdir(), 'orca-local-preview-package-'))
  delete process.env.ORCA_LOCAL_PREVIEW_BUILD
})

afterEach(async () => {
  await rm(resourcesDir, { recursive: true, force: true })
  if (originalEnv === undefined) {
    delete process.env.ORCA_LOCAL_PREVIEW_BUILD
  } else {
    process.env.ORCA_LOCAL_PREVIEW_BUILD = originalEnv
  }
})

describe('local preview build marker', () => {
  it('is not requested by default (ordinary packaging runs)', () => {
    expect(isLocalPreviewPackageBuild()).toBe(false)
  })

  it('is requested only via the explicit ORCA_LOCAL_PREVIEW_BUILD=1 env var', () => {
    process.env.ORCA_LOCAL_PREVIEW_BUILD = '1'
    expect(isLocalPreviewPackageBuild()).toBe(true)

    process.env.ORCA_LOCAL_PREVIEW_BUILD = 'true'
    expect(isLocalPreviewPackageBuild()).toBe(false)
  })

  it('writes the shared contract verbatim, immutable across writer/reader', async () => {
    writeLocalPreviewMarker(resourcesDir)
    const written = JSON.parse(
      await readFile(join(resourcesDir, LOCAL_PREVIEW_MARKER_FILENAME), 'utf8')
    )

    expect(written).toEqual(contract)
    expect(written.isLocalPreview).toBe(true)
    expect(typeof written.formatVersion).toBe('number')
  })

  it('matches the filename src/main/updater-local-preview-marker.ts reads at runtime', () => {
    expect(LOCAL_PREVIEW_MARKER_FILENAME).toBe('orca-local-preview.json')
  })
})
