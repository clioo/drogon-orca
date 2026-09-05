import type nodeFs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { appMock, readFileSyncMock } = vi.hoisted(() => ({
  appMock: { isPackaged: true },
  readFileSyncMock: vi.fn()
}))

vi.mock('electron', () => ({ app: appMock }))
// Why a passthrough mock (not the real module): EACCES needs to be simulated without relying on
// filesystem permission bits, which a root-run test process ignores.
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof nodeFs>()
  return { ...actual, readFileSync: readFileSyncMock }
})

const actualFs = await vi.importActual<typeof nodeFs>('node:fs')

const originalResourcesPath = process.resourcesPath as string | undefined

let resourcesDir: string

type MarkerModule = {
  LOCAL_PREVIEW_MARKER_FILENAME: string
  getLocalPreviewMarkerState: () => 'absent' | 'preview' | 'unusable'
  isPackagedLocalPreview: () => boolean
  resetLocalPreviewMarkerCacheForTests: () => void
}

function setResourcesPath(value: unknown): void {
  Object.defineProperty(process, 'resourcesPath', { configurable: true, value })
}

async function loadMarkerModule(): Promise<MarkerModule> {
  return import('./updater-local-preview-marker')
}

async function writeMarker(contents: string): Promise<void> {
  await fsp.writeFile(path.join(resourcesDir, 'orca-local-preview.json'), contents, 'utf8')
}

beforeEach(async () => {
  vi.resetModules()
  appMock.isPackaged = true
  resourcesDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'orca-local-preview-marker-'))
  setResourcesPath(resourcesDir)
  readFileSyncMock.mockReset().mockImplementation(actualFs.readFileSync)
})

afterEach(async () => {
  setResourcesPath(originalResourcesPath)
  await fsp.rm(resourcesDir, { recursive: true, force: true })
})

describe('getLocalPreviewMarkerState / isPackagedLocalPreview', () => {
  it('is absent when unpackaged, regardless of a marker on disk', async () => {
    appMock.isPackaged = false
    await writeMarker(JSON.stringify({ formatVersion: 1, isLocalPreview: true }))
    const { getLocalPreviewMarkerState, isPackagedLocalPreview } = await loadMarkerModule()

    expect(getLocalPreviewMarkerState()).toBe('absent')
    expect(isPackagedLocalPreview()).toBe(false)
  })

  it('ENOENT (genuinely no marker file): absent, ordinary release unchanged', async () => {
    const { getLocalPreviewMarkerState, isPackagedLocalPreview } = await loadMarkerModule()

    expect(getLocalPreviewMarkerState()).toBe('absent')
    expect(isPackagedLocalPreview()).toBe(false)
  })

  it('a valid preview marker: preview, updates unavailable', async () => {
    await writeMarker(JSON.stringify({ formatVersion: 1, isLocalPreview: true }))
    const { getLocalPreviewMarkerState, isPackagedLocalPreview } = await loadMarkerModule()

    expect(getLocalPreviewMarkerState()).toBe('preview')
    expect(isPackagedLocalPreview()).toBe(true)
  })

  it('tolerates additive fields a future writer might add (legacy metadata compatibility)', async () => {
    await writeMarker(
      JSON.stringify({
        formatVersion: 1,
        isLocalPreview: true,
        builtAt: '2026-09-05T00:00:00.000Z',
        attemptId: 'abc123'
      })
    )
    const { getLocalPreviewMarkerState, isPackagedLocalPreview } = await loadMarkerModule()

    expect(getLocalPreviewMarkerState()).toBe('preview')
    expect(isPackagedLocalPreview()).toBe(true)
  })

  it('EACCES (present but unreadable): unusable, updates unavailable — never silently ordinary', async () => {
    await writeMarker(JSON.stringify({ formatVersion: 1, isLocalPreview: true }))
    readFileSyncMock.mockImplementation(() => {
      const error = new Error('EACCES: permission denied') as NodeJS.ErrnoException
      error.code = 'EACCES'
      throw error
    })
    const { getLocalPreviewMarkerState, isPackagedLocalPreview } = await loadMarkerModule()

    expect(getLocalPreviewMarkerState()).toBe('unusable')
    expect(isPackagedLocalPreview()).toBe(true)
  })

  it('malformed JSON (present but unparsable): unusable, updates unavailable', async () => {
    await writeMarker('{not-json')
    const { getLocalPreviewMarkerState, isPackagedLocalPreview } = await loadMarkerModule()

    expect(getLocalPreviewMarkerState()).toBe('unusable')
    expect(isPackagedLocalPreview()).toBe(true)
  })

  it('unsupported/wrong schema (present but does not match the contract): unusable', async () => {
    await writeMarker(JSON.stringify({ formatVersion: 1, isLocalPreview: 'true' }))
    const { getLocalPreviewMarkerState, isPackagedLocalPreview } = await loadMarkerModule()

    expect(getLocalPreviewMarkerState()).toBe('unusable')
    expect(isPackagedLocalPreview()).toBe(true)
  })

  it('unsupported schema: missing formatVersion is also unusable', async () => {
    await writeMarker(JSON.stringify({ isLocalPreview: true }))
    const { getLocalPreviewMarkerState } = await loadMarkerModule()

    expect(getLocalPreviewMarkerState()).toBe('unusable')
  })

  it('is absent when resourcesPath is unavailable (not a real packaged Electron process)', async () => {
    setResourcesPath(undefined)
    const { getLocalPreviewMarkerState, isPackagedLocalPreview } = await loadMarkerModule()

    expect(getLocalPreviewMarkerState()).toBe('absent')
    expect(isPackagedLocalPreview()).toBe(false)
  })

  it('caches the result for the process lifetime until the test-only reset', async () => {
    const { getLocalPreviewMarkerState, resetLocalPreviewMarkerCacheForTests } =
      await loadMarkerModule()
    expect(getLocalPreviewMarkerState()).toBe('absent')

    await writeMarker(JSON.stringify({ formatVersion: 1, isLocalPreview: true }))
    expect(getLocalPreviewMarkerState()).toBe('absent')

    resetLocalPreviewMarkerCacheForTests()
    expect(getLocalPreviewMarkerState()).toBe('preview')
  })
})
