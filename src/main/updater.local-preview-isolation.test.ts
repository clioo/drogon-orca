import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as UpdaterModule from './updater'
import { loadUpdaterModule, warmUpdaterModule } from './updater-test-module-loader'
import type { UpdateStatus } from '../shared/update-status-types'

const {
  autoUpdaterMock,
  powerMonitorOnMock,
  appMock,
  fetchNudgeMock,
  moduleFactories,
  resetUpdaterMocks
} = await vi.hoisted(async () => (await import('./updater-test-harness')).createUpdaterMocks())
// Why a standalone mock (not routed through the shared harness): every other suite that file
// serves runs against an ordinary (unmarked) build, so adding this here keeps that file's
// max-lines budget for cases every updater test needs.
const isPackagedLocalPreviewMock = vi.hoisted(() => vi.fn(() => false))

vi.mock('electron', () => moduleFactories.electron())
vi.mock('electron-updater', () => moduleFactories.electronUpdater())
vi.mock('./electron-updater-loader', () => moduleFactories.electronUpdaterLoader())
vi.mock('@electron-toolkit/utils', () => moduleFactories.electronToolkitUtils())
vi.mock('./ipc/pty', () => moduleFactories.ipcPty())
vi.mock('./linux-update-package-type', () => moduleFactories.linuxUpdatePackageType())
vi.mock('./updater-local-preview-marker', () => ({
  isPackagedLocalPreview: isPackagedLocalPreviewMock
}))
vi.mock('./updater-lifecycle-diagnostics', () => moduleFactories.updaterLifecycleDiagnostics())
vi.mock('./updater-changelog', () => moduleFactories.updaterChangelog())
vi.mock('./updater-nudge', () => moduleFactories.updaterNudge())
vi.mock('./update-install-exit-watchdog', () => moduleFactories.updateInstallExitWatchdog())
vi.mock('./updater-prerelease-feed', () => moduleFactories.updaterPrereleaseFeed())
vi.mock('./local-builds/local-build-switch', () => moduleFactories.localBuildSwitch())
vi.mock('./local-builds/local-build-feed-server', () => moduleFactories.localBuildFeedServer())

const UNSUPPORTED_MESSAGE =
  'Automatic updates are unavailable for this preview. Install a newer preview build manually.'

/** A marked local preview must never check, download, or install — see docs/reference for
 *  the SSH/remote-wire boundaries this isolation deliberately does not touch (self-update only). */
warmUpdaterModule()

import type * as DrogonProductModeModule from '../shared/drogon-product-mode'
vi.mock('../shared/drogon-product-mode', async (importOriginal) => {
  const original = await importOriginal<typeof DrogonProductModeModule>()
  const visibility = original.DROGON_PRODUCT_MODE.surfaceVisibility
  // Why: upstream updater assertions exercise the checks-enabled path, so the
  // factory opens the softwareUpdates surface; product-off cases flip it back.
  const isVisible = vi.fn((surface: keyof typeof visibility) =>
    surface === 'softwareUpdates' ? true : visibility[surface]
  )
  return { ...original, isDrogonProductSurfaceVisible: isVisible }
})

describe('updater local preview isolation', () => {
  beforeEach(() => {
    resetUpdaterMocks()
    isPackagedLocalPreviewMock.mockReset().mockReturnValue(false)
  })

  async function startUpdater(
    getLastUpdateCheckAt: () => number | null = () => Date.now()
  ): Promise<{
    send: ReturnType<typeof vi.fn>
    updater: typeof UpdaterModule
  }> {
    vi.useFakeTimers()
    const send = vi.fn()
    const updater = await loadUpdaterModule()
    updater.setupAutoUpdater({ webContents: { send } } as never, {
      getLastUpdateCheckAt,
      installMode: 'interactive'
    })
    return { send, updater }
  }

  function lastStatus(send: ReturnType<typeof vi.fn>): UpdateStatus | undefined {
    return send.mock.calls.findLast(([channel]) => channel === 'updater:status')?.[1]
  }

  describe('marked preview build', () => {
    beforeEach(() => {
      isPackagedLocalPreviewMock.mockReturnValue(true)
    })

    it('never registers the release feed URL or starts a background check', async () => {
      const { send } = await startUpdater(() => null)

      expect(autoUpdaterMock.setFeedURL).not.toHaveBeenCalled()
      expect(autoUpdaterMock.checkForUpdates).not.toHaveBeenCalled()
      // Why undefined, not an error status: setup must stay quiet on every boot. An 'error'
      // status here would render a permanent status-bar segment for a build that was never
      // supposed to update — see UpdateStatusSegment.tsx, which renders unconditionally for any
      // 'error' state.
      expect(lastStatus(send)).toBeUndefined()
    })

    it('never sends a status at all during setup (quiet boot, no toast/segment)', async () => {
      const { send } = await startUpdater(() => null)
      await vi.advanceTimersByTimeAsync(0)

      expect(send.mock.calls.some(([channel]) => channel === 'updater:status')).toBe(false)
    })

    it('never registers the resume/focus listeners that would trigger a stale-nudge check', async () => {
      await startUpdater()

      expect(powerMonitorOnMock).not.toHaveBeenCalled()
      expect(appMock.on).not.toHaveBeenCalledWith('browser-window-focus', expect.any(Function))
    })

    it('never polls the nudge campaign', async () => {
      await startUpdater()
      await vi.advanceTimersByTimeAsync(0)

      expect(fetchNudgeMock).not.toHaveBeenCalled()
    })

    it('refuses a menu-triggered check', async () => {
      const { send, updater } = await startUpdater()
      updater.checkForUpdatesFromMenu()
      await vi.advanceTimersByTimeAsync(0)

      expect(autoUpdaterMock.checkForUpdates).not.toHaveBeenCalled()
      expect(lastStatus(send)).toEqual({
        state: 'error',
        message: UNSUPPORTED_MESSAGE,
        retryable: false
      })
    })

    it('refuses a menu-triggered local-build check', async () => {
      const { send, updater } = await startUpdater()
      updater.checkForUpdatesFromMenu({ localBuild: true })
      await vi.advanceTimersByTimeAsync(0)

      expect(autoUpdaterMock.setFeedURL).not.toHaveBeenCalled()
      expect(lastStatus(send)).toEqual({
        state: 'error',
        message: UNSUPPORTED_MESSAGE,
        retryable: false
      })
    })

    it('refuses downloadUpdate with no network side effect', async () => {
      const { send, updater } = await startUpdater()
      updater.downloadUpdate()
      await vi.advanceTimersByTimeAsync(0)

      expect(autoUpdaterMock.downloadUpdate).not.toHaveBeenCalled()
      expect(lastStatus(send)).toEqual({
        state: 'error',
        message: UNSUPPORTED_MESSAGE,
        retryable: false
      })
    })

    it('refuses quitAndInstall with no process side effect', async () => {
      const { send, updater } = await startUpdater()
      updater.quitAndInstall()
      await vi.advanceTimersByTimeAsync(1000)

      expect(autoUpdaterMock.quitAndInstall).not.toHaveBeenCalled()
      expect(appMock.quit).not.toHaveBeenCalled()
      expect(lastStatus(send)).toEqual({
        state: 'error',
        message: UNSUPPORTED_MESSAGE,
        retryable: false
      })
    })
  })

  describe('unmarked (ordinary) build', () => {
    beforeEach(() => {
      isPackagedLocalPreviewMock.mockReturnValue(false)
      fetchNudgeMock.mockResolvedValue(null)
    })

    it('still sets the release feed URL and starts a background check', async () => {
      autoUpdaterMock.checkForUpdates.mockResolvedValue(null)
      await startUpdater(() => null)
      await vi.advanceTimersByTimeAsync(0)

      expect(autoUpdaterMock.setFeedURL).toHaveBeenCalledWith({
        provider: 'generic',
        url: 'https://github.com/stablyai/orca/releases/latest/download'
      })
      expect(autoUpdaterMock.checkForUpdates).toHaveBeenCalled()
    })

    it('still allows a menu-triggered check', async () => {
      autoUpdaterMock.checkForUpdates.mockImplementation(() => {
        autoUpdaterMock.emit('checking-for-update')
        return Promise.resolve(undefined)
      })
      const { updater } = await startUpdater()
      autoUpdaterMock.checkForUpdates.mockClear()

      updater.checkForUpdatesFromMenu()
      await vi.advanceTimersByTimeAsync(0)

      expect(autoUpdaterMock.checkForUpdates).toHaveBeenCalled()
    })
  })

  describe('remote-server update support projection', () => {
    it('a marked preview reports automatic:false with the existing manual-update reason', async () => {
      isPackagedLocalPreviewMock.mockReturnValue(true)
      const { updater } = await startUpdater()

      expect(updater.getRemoteServerUpdateSupport()).toEqual({
        installMode: 'interactive',
        automatic: false,
        reason: 'manual-service-update-required'
      })
    })

    it('does not advertise available:true while its own update calls refuse', async () => {
      isPackagedLocalPreviewMock.mockReturnValue(true)
      const { updater } = await startUpdater()

      expect(() => updater.checkForRemoteServerUpdate('runtime-1')).toThrow(
        'remote_update_manual_required'
      )
      expect(autoUpdaterMock.checkForUpdates).not.toHaveBeenCalled()
    })

    it('leaves an ordinary (unmarked) build reporting automatic:true (regression)', async () => {
      isPackagedLocalPreviewMock.mockReturnValue(false)
      fetchNudgeMock.mockResolvedValue(null)
      autoUpdaterMock.checkForUpdates.mockResolvedValue(null)
      const { updater } = await startUpdater(() => null)
      await vi.advanceTimersByTimeAsync(0)

      expect(updater.getRemoteServerUpdateSupport()).toEqual({
        installMode: 'interactive',
        automatic: true,
        reason: 'available'
      })
    })
  })
})
