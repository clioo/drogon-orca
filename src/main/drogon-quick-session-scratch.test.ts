import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getAppEnvironment,
  hasAppEnvironment,
  setAppEnvironment,
  type AppEnvironment
} from '../shared/app-environment'
import { buildDrogonQuickSessionWorkspace } from '../shared/drogon-quick-session'

const { authorizeExternalPathMock, getSshFilesystemProviderMock } = vi.hoisted(() => ({
  authorizeExternalPathMock: vi.fn(),
  getSshFilesystemProviderMock: vi.fn()
}))

vi.mock('./ipc/filesystem-auth', () => ({
  authorizeExternalPath: authorizeExternalPathMock
}))

vi.mock('./providers/ssh-filesystem-dispatch', () => ({
  getSshFilesystemProvider: getSshFilesystemProviderMock
}))

import {
  cleanupDrogonQuickSessionScratch,
  createDrogonQuickSessionScratch,
  inspectDrogonQuickSessionScratch
} from './drogon-quick-session-scratch'

const ENVIRONMENT_SLOT = Symbol.for('orca.host.appEnvironment')

describe('Drogon Quick Session local scratch ownership', () => {
  let userDataPath = ''
  let priorEnvironment: AppEnvironment | null = null

  beforeEach(async () => {
    priorEnvironment = hasAppEnvironment() ? getAppEnvironment() : null
    userDataPath = await mkdtemp(path.join(tmpdir(), 'drogon-quick-session-test-'))
    setAppEnvironment({
      getPath: () => userDataPath,
      getAppPath: () => userDataPath,
      getVersion: () => 'test',
      isPackaged: () => false,
      onWillQuit: () => {},
      exit: () => {},
      getAppMetrics: () => []
    })
    authorizeExternalPathMock.mockReset()
    getSshFilesystemProviderMock.mockReset()
  })

  afterEach(async () => {
    await rm(userDataPath, { recursive: true, force: true })
    if (priorEnvironment) {
      setAppEnvironment(priorEnvironment)
    } else {
      const globalSlot = globalThis as unknown as Record<symbol, AppEnvironment | null>
      globalSlot[ENVIRONMENT_SLOT] = null
    }
  })

  it('creates, restores, and explicitly removes an owned scratch directory', async () => {
    const scratch = await createDrogonQuickSessionScratch('quick-1', 'local', null)
    const identity = buildDrogonQuickSessionWorkspace({
      id: 'quick-1',
      folderPath: scratch.path,
      executionHostId: 'local',
      agent: 'codex',
      now: 42
    }).quickSession

    expect(identity).toBeDefined()
    expect(authorizeExternalPathMock).toHaveBeenCalledWith(scratch.path)
    await expect(inspectDrogonQuickSessionScratch(identity!)).resolves.toEqual({
      pathExists: true,
      ownershipValid: true,
      hostReachable: true
    })

    await cleanupDrogonQuickSessionScratch(identity!)

    await expect(access(scratch.path)).rejects.toThrow()
  })

  it('refuses to delete a directory whose ownership marker was replaced', async () => {
    const scratch = await createDrogonQuickSessionScratch('quick-2', 'local', null)
    const identity = buildDrogonQuickSessionWorkspace({
      id: 'quick-2',
      folderPath: scratch.path,
      executionHostId: 'local',
      agent: 'codex',
      now: 42
    }).quickSession
    const markerPath = path.join(scratch.path, '.orca-quick-session.json')
    const originalMarker = await readFile(markerPath, 'utf8')
    await writeFile(markerPath, JSON.stringify({ owner: 'someone-else', workspaceId: 'quick-2' }))

    await expect(cleanupDrogonQuickSessionScratch(identity!)).rejects.toThrow(
      'quick_session_scratch_ownership_invalid'
    )
    await expect(access(scratch.path)).resolves.toBeUndefined()

    await writeFile(markerPath, originalMarker)
    await cleanupDrogonQuickSessionScratch(identity!)
  })

  it('rejects contradictory host ownership before creating scratch state', async () => {
    await expect(createDrogonQuickSessionScratch('quick-3', 'local', 'ssh-1')).rejects.toThrow(
      'quick_session_connection_owner_mismatch'
    )
    expect(authorizeExternalPathMock).not.toHaveBeenCalled()
  })
})
