import { app, powerMonitor } from 'electron'
import type { BrowserWindow } from 'electron'
import { is } from '@electron-toolkit/utils'
import type { ReleaseBuild, ReleaseChannel } from '../../shared/release-channel'
import type {
  LinuxPackageInstallInstructions,
  UpdateCheckOptions,
  UpdateStatus
} from '../../shared/update-status-types'
import type {
  RemoteServerUpdateInstallResult,
  RemoteServerUpdaterSnapshot,
  RemoteServerUpdateSupport
} from '../../shared/remote-server-update'
import { getLinuxPackageType } from '../linux-update-package-type'
import { createUpdaterDiagnosticLogger } from '../linux-package-install-diagnostic'
import { registerAutoUpdaterHandlers } from '../updater-events'
import { getServeUpdateHandoffFailure } from '../serve-update-handoff'
import { recordUpdaterLifecycle } from '../updater-lifecycle-diagnostics'
import { isPackagedLocalPreview } from '../updater-local-preview-marker'
import { isDrogonProductSurfaceVisible } from '../../shared/drogon-product-mode'
import { AUTO_UPDATE_CHECK_INTERVAL_MS } from './updater-state'
import { UpdaterDownloadInstall } from './updater-download-install'
import type { UpdateInstallMode } from './updater-state'

export type UpdaterSetupOptions = {
  getLastUpdateCheckAt?: () => number | null
  onBeforeQuit?: () => void | Promise<void>
  setLastUpdateCheckAt?: (timestamp: number) => void
  getPendingUpdateNudgeId?: () => string | null
  getDismissedUpdateNudgeId?: () => string | null
  setPendingUpdateNudgeId?: (id: string | null) => void
  setDismissedUpdateNudgeId?: (id: string | null) => void
  getReleaseChannelOverride?: () => ReleaseChannel | null
  installMode?: UpdateInstallMode
}

/** Initializes electron-updater and attaches lifecycle/event bridges. */
export class UpdaterSetup extends UpdaterDownloadInstall {
  checkForUpdates(): void {
    this.checkForUpdatesInBackground()
  }

  checkForUpdatesFromMenu(options?: UpdateCheckOptions): void {
    super.checkForUpdatesFromMenu(options)
  }

  downloadUpdate(): void {
    super.downloadUpdate()
  }

  quitAndInstall(): void {
    super.quitAndInstall()
  }

  isQuittingForUpdate(): boolean {
    return super.isQuittingForUpdate()
  }

  getUpdateStatus(): UpdateStatus {
    return super.getUpdateStatus()
  }

  getRemoteServerUpdateSupport(): RemoteServerUpdateSupport {
    return super.getRemoteServerUpdateSupport()
  }

  getRemoteServerUpdaterSnapshot(runtimeId: string): RemoteServerUpdaterSnapshot {
    return super.getRemoteServerUpdaterSnapshot(runtimeId)
  }

  checkForRemoteServerUpdate(
    runtimeId: string,
    options?: UpdateCheckOptions
  ): RemoteServerUpdaterSnapshot {
    return super.checkForRemoteServerUpdate(runtimeId, options)
  }

  downloadRemoteServerUpdate(runtimeId: string): RemoteServerUpdaterSnapshot {
    return super.downloadRemoteServerUpdate(runtimeId)
  }

  installRemoteServerUpdate(runtimeId: string): RemoteServerUpdateInstallResult {
    return super.installRemoteServerUpdate(runtimeId)
  }

  resolveUpdateInstallMode(isServeMode: boolean): UpdateInstallMode {
    return super.resolveUpdateInstallMode(isServeMode)
  }

  async getLinuxPackageInstallInstructions(): Promise<LinuxPackageInstallInstructions> {
    return super.getLinuxPackageInstallInstructions()
  }

  async showLinuxPackage(): Promise<void> {
    return super.showLinuxPackage()
  }

  async listAvailableReleaseBuilds(channel: ReleaseChannel): Promise<ReleaseBuild[]> {
    return super.listAvailableReleaseBuilds(channel)
  }

  dismissNudge(): void {
    super.dismissNudge()
  }

  dismissAvailableUpdate(): void {
    super.dismissAvailableUpdate()
  }

  setupAutoUpdater(mainWindow: BrowserWindow, opts?: UpdaterSetupOptions): void {
    // Why first, before even the dev/preview returns: Drogon manages updates
    // manually in every build flavor, and the log line is the startup proof.
    // No feed URL is ever set, no check is scheduled, no nudge polling starts.
    if (!isDrogonProductSurfaceVisible('softwareUpdates')) {
      console.log('[updater] automatic updates disabled by product default; skipping setup')
      return
    }
    this.mainWindowRef = mainWindow
    this.onBeforeQuitCleanup = opts?.onBeforeQuit ?? null
    this.persistLastUpdateCheckAt = opts?.setLastUpdateCheckAt ?? null
    this._getLastUpdateCheckAt = opts?.getLastUpdateCheckAt ?? null
    this._getPendingUpdateNudgeId = opts?.getPendingUpdateNudgeId ?? null
    this._getDismissedUpdateNudgeId = opts?.getDismissedUpdateNudgeId ?? null
    this._setPendingUpdateNudgeId = opts?.setPendingUpdateNudgeId ?? null
    this._setDismissedUpdateNudgeId = opts?.setDismissedUpdateNudgeId ?? null
    this.getReleaseChannelOverride = opts?.getReleaseChannelOverride ?? null
    this.updateInstallMode = opts?.installMode ?? 'interactive'
    this.lastInstallDeferralVersion = { download: null, install: null }

    const serveHandoffFailure = getServeUpdateHandoffFailure()
    if (serveHandoffFailure) {
      recordUpdaterLifecycle(
        'headless_serve_handoff_failed',
        { reason: serveHandoffFailure },
        { level: 'warn', message: 'Supervised serve update did not complete' }
      )
      this.sendErrorStatus(`The server update did not complete: ${serveHandoffFailure}`, true)
    }

    if (!app.isPackaged && !is.dev) {
      return
    }
    if (is.dev) {
      return
    }
    // Why here, before the feed URL, event handlers, background check, and nudge polling are ever
    // set up: a marked local preview must not just decline to *act* on an update, it must never
    // start a check in the first place. No listener below this point is ever registered.
    //
    // Why quiet (no sendStatus), matching the unpackaged/dev return above: this runs on every
    // boot, and an 'error' status here would render a permanent "Update failed" status-bar
    // segment for a build that was never supposed to update. currentStatus stays 'idle' — silent
    // until a user-initiated action (menu check, download, quit-and-install) explicitly asks and
    // gets the explanatory non-retryable status back.
    if (isPackagedLocalPreview()) {
      return
    }

    const autoUpdater = this.getAutoUpdater()
    autoUpdater.autoDownload = false
    if (this.activeUpdateSource === 'release') {
      autoUpdater.allowDowngrade = false
      autoUpdater.disableDifferentialDownload = false
    }
    // Why: supervised serve installs require an explicit handoff; ordinary service quits must never install implicitly.
    // Only an explicit AppImage/non-root marker may opt into electron-updater's implicit quit install.
    autoUpdater.autoInstallOnAppQuit =
      this.updateInstallMode === 'interactive' && getLinuxPackageType() === 'non-root'
    // Why: MacUpdater ignores quitAndInstall arguments; the surviving CLI supervisor must be the only serve relaunch owner.
    autoUpdater.autoRunAppAfterInstall = this.updateInstallMode === 'interactive'
    // Why: our only on-machine window into electron-updater; otherwise an unexpected update-not-available or failed fetch is invisible.
    autoUpdater.logger = createUpdaterDiagnosticLogger() as never

    // Security: never re-add a verifyUpdateCodeSignature override — a no-op disables electron-updater's built-in Authenticode check and accepts any installer.
    if (this.activeUpdateSource === 'release') {
      autoUpdater.setFeedURL({
        provider: 'generic',
        url: 'https://github.com/stablyai/orca/releases/latest/download'
      })
    }
    if (this.autoUpdaterInitialized) {
      return
    }
    this.autoUpdaterInitialized = true

    registerAutoUpdaterHandlers({
      autoUpdater,
      clearBackgroundCheckLaunchPending: () => this.clearBackgroundCheckLaunchPending(),
      clearAvailableUpdateContext: () => this.clearAvailableUpdateContext(),
      consumeMissingManifestPrereleaseFallbackResult: () =>
        this.consumeMissingManifestPrereleaseFallbackResult(),
      getPublishingWindowLastGoodCheck: () => this.getPublishingWindowLastGoodCheck(),
      getMissingManifestPrereleaseFallbackUserInitiated: () =>
        this.getMissingManifestPrereleaseFallbackUserInitiated(),
      getCurrentStatus: () => this.currentStatus,
      getActiveUpdateCheckEventAttemptId: () => this.getActiveUpdateCheckEventAttemptId(),
      getKnownReleaseUrl: () => this.getKnownReleaseUrl(),
      getPendingInstallVersion: () => this.getPendingInstallVersion(),
      getUserInitiatedCheck: () => this.userInitiatedCheck,
      handleQuitAndInstallFailure: (error) => this.handleQuitAndInstallFailure(error),
      isQuitAndInstallHandoffActive: () => this.isQuitAndInstallHandoffActive(),
      hasInstallableDownloadedVersion: () => this.hasInstallableDownloadedVersion(),
      isLocalBuildCheck: () => this.activeUpdateSource === 'local',
      // Why: pinned jumps are deliberate, so update-available/-downloaded must not reject them for being older than the running version.
      isPinnedBuildCheck: () => this.isPinnedBuildActive,
      shouldHandleUpdaterErrorEvent: () => this.shouldHandleUpdaterErrorEvent(),
      clearUpdateAvailableEventPending: (attemptId) =>
        this.clearUpdateAvailableEventPending(attemptId),
      isActiveUpdateCheckAttempt: (attemptId) => this.isActiveUpdateCheckAttempt(attemptId),
      markUpdateCheckEventAttempt: () => this.markUpdateCheckEventAttempt(),
      markUpdateAvailableEventPending: (attemptId) =>
        this.markUpdateAvailableEventPending(attemptId),
      markMissingManifestPrereleaseFallbackChecking: () =>
        this.markMissingManifestPrereleaseFallbackChecking(),
      performQuitAndInstall: () => this.performQuitAndInstall(),
      shouldDeferMacQuitForInstall: () => this.updateInstallMode === 'interactive',
      recordCompletedUpdateCheck: () => this.recordCompletedUpdateCheck(),
      restoreReleaseUpdateSource: () => this.restoreReleaseUpdateSource(),
      sendCheckFailureStatus: (message, userInitiated, source, sourceError) =>
        this.sendCheckFailureStatus(message, userInitiated, source, sourceError),
      sendErrorStatus: (message, userInitiated) => this.sendErrorStatus(message, userInitiated),
      sendStatus: (status) => this.sendStatus(status),
      scheduleAutomaticUpdateCheck: (delayMs) => this.scheduleAutomaticUpdateCheck(delayMs),
      shouldSuppressMissingManifestPrereleaseFallbackEvent: (message, error) =>
        this.shouldSuppressMissingManifestPrereleaseFallbackEvent(message, error),
      suppressMissingManifestPrereleaseFallbackPromiseFailure: (message) =>
        this.suppressMissingManifestPrereleaseFallbackPromiseFailure(message),
      setAvailableReleaseUrl: (releaseUrl) => {
        this.availableReleaseUrl = releaseUrl
      },
      setAvailableVersion: (version) => {
        this.availableVersion = version
      },
      setUserInitiatedCheck: (value) => {
        this.userInitiatedCheck = value
      }
    })

    void this.checkForUpdateNudge()
    this.scheduleUpdateNudgeCheck()

    const checkDailyOnWake = () => {
      void this.checkForUpdateNudge()
      if (
        this.backgroundCheckLaunchPending ||
        this.currentStatus.state === 'checking' ||
        this.currentStatus.state === 'downloading'
      ) {
        return
      }
      const lastCheck = this._getLastUpdateCheckAt?.() ?? null
      const msSince = lastCheck === null ? Number.POSITIVE_INFINITY : Date.now() - lastCheck
      if (msSince >= AUTO_UPDATE_CHECK_INTERVAL_MS) {
        this.runBackgroundUpdateCheck()
        this.scheduleAutomaticUpdateCheck(AUTO_UPDATE_CHECK_INTERVAL_MS)
      }
    }
    powerMonitor.on('resume', checkDailyOnWake)
    app.on('browser-window-focus', checkDailyOnWake)

    const lastUpdateCheckAt = opts?.getLastUpdateCheckAt?.() ?? null
    const msSinceLastCheck =
      lastUpdateCheckAt === null ? Number.POSITIVE_INFINITY : Date.now() - lastUpdateCheckAt
    if (msSinceLastCheck >= AUTO_UPDATE_CHECK_INTERVAL_MS) {
      this.runBackgroundUpdateCheck()
      this.scheduleAutomaticUpdateCheck(AUTO_UPDATE_CHECK_INTERVAL_MS)
    } else {
      this.scheduleAutomaticUpdateCheck(AUTO_UPDATE_CHECK_INTERVAL_MS - msSinceLastCheck)
    }
  }
}
