import { app } from 'electron'
import { is } from '@electron-toolkit/utils'
import type { UpdateCheckOptions } from '../../shared/update-status-types'
import type { ReleaseChannel } from '../../shared/release-channel'
import { isPackagedLocalPreview } from '../updater-local-preview-marker'
import { isDrogonProductSurfaceVisible } from '../../shared/drogon-product-mode'
import { createLocalPreviewUnsupportedStatus } from '../updater-local-preview-status'
import { UpdaterScheduling } from './updater-scheduling'

/** Handles checks initiated from the desktop menu and modifier-key variants. */
export abstract class UpdaterMenuChecks extends UpdaterScheduling {
  protected checkForUpdatesFromMenu(options?: UpdateCheckOptions): void {
    if (!app.isPackaged || is.dev) {
      this.sendStatus({ state: 'not-available', userInitiated: true })
      return
    }
    // Why before any variant branch (default/prerelease/perf/local-build/pinned-build): every one
    // of them ends in an upstream or local-feed checkForUpdates() call, which a marked preview must
    // never make regardless of which menu entry point triggered it.
    if (isPackagedLocalPreview()) {
      this.sendStatus(createLocalPreviewUnsupportedStatus())
      return
    }
    // Why: Drogon manages updates manually — a menu check must not hit the
    // Orca feed. Report not-available so the menu item resolves visibly.
    if (!isDrogonProductSurfaceVisible('softwareUpdates')) {
      this.sendStatus({ state: 'not-available', userInitiated: true })
      return
    }
    if (options?.localBuild) {
      void this.checkForLocalBuildFromMenu()
      return
    }
    if (options?.targetTag && options.channel) {
      void this.checkForPinnedBuild(options.channel, options.targetTag)
      return
    }
    if (this.localBuildSelectionInProgress || this.pinnedBuildSelectionInProgress) {
      return
    }
    if (
      this.activeUpdateSource !== 'release' &&
      (this.currentStatus.state === 'checking' || this.currentStatus.state === 'downloading')
    ) {
      return
    }
    this.restoreReleaseUpdateSource()

    const checkVariant = this.getUpdateCheckVariant(options)
    if (checkVariant === 'prerelease') {
      this.clearPrereleaseFallbackContext()
      this.enableIncludePrerelease()
    } else if (checkVariant === 'perf') {
      this.clearPrereleaseFallbackContext()
      // Why: perf checks need prerelease manifests now, but must not opt future default/background checks into the RC channel.
      this.enablePrereleaseManifestChecks()
    }

    const checkAlreadyInFlight =
      this.backgroundCheckLaunchPending || this.currentStatus.state === 'checking'
    this.userInitiatedCheck = true
    // Why: manual checks are nudge-independent; clear the marker so a later dismiss can't consume the campaign by accident.
    this.activeUpdateNudgeId = null
    // Why: respond visibly before feed pinning/updater events; duplicate broadcasts are suppressed by status equality below.
    this.sendStatus({ state: 'checking', userInitiated: true })
    if (checkAlreadyInFlight) {
      this.backgroundCheckPromotedToUserInitiated = true
      this.rearmActiveUpdateCheckStallTimer()
      if (checkVariant !== 'default') {
        // Why: in-flight check may have pinned the stable feed; queue a fresh modifier check to avoid a stale-channel result.
        this.pendingUserInitiatedCheckAfterInFlight = checkVariant
      }
      return
    }

    const attemptId = this.beginUpdateCheckAttempt()
    const autoUpdater = this.getAutoUpdater()
    const launch = (): Promise<unknown> | undefined => {
      if (!this.isActiveUpdateCheckAttempt(attemptId)) {
        return undefined
      }
      this.markUpdateCheckLaunched(attemptId)
      return autoUpdater.checkForUpdates()
    }
    const run = this.pinDefaultReleaseFeed(checkVariant).then((preflightResult) => {
      if (preflightResult === 'not-available') {
        if (!this.isActiveUpdateCheckAttempt(attemptId)) {
          return false
        }
        this.userInitiatedCheck = false
        this.finishActiveUpdateCheckAttempt()
        this.recordCompletedUpdateCheck()
        this.sendSettledCheckStatus({ state: 'not-available', userInitiated: true })
        return false
      }
      return launch()
    })
    void Promise.resolve(run)
      .then((launchResult) => {
        if (launchResult === false) {
          return
        }
        this.handleSettledUpdateCheckPromise(attemptId)
      })
      .catch((err) => {
        if (!this.isActiveUpdateCheckAttempt(attemptId)) {
          return
        }
        this.userInitiatedCheck = false
        void this.sendCheckFailureStatus(String(err?.message ?? err), true, 'promise', err)
      })
  }

  protected abstract checkForLocalBuildFromMenu(): Promise<void>
  protected abstract checkForPinnedBuild(channel: ReleaseChannel, tag: string): Promise<void>
}
