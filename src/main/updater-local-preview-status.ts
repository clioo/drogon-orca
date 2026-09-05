import type { UpdateStatus } from '../shared/update-status-types'

// Why no app name and no "get the latest release" advice: this build's name/appId are packaging
// overrides the marker deliberately does not trust (see updater-local-preview-marker.ts), and
// "latest release" would point a preview user at an unrelated upstream release, not a newer
// preview of the same build.
export const LOCAL_PREVIEW_UPDATE_UNSUPPORTED_MESSAGE =
  'Automatic updates are unavailable for this preview. Install a newer preview build manually.'

/** The one status a marked local-preview build ever reports for any update action. */
export function createLocalPreviewUnsupportedStatus(): UpdateStatus {
  return {
    state: 'error',
    message: LOCAL_PREVIEW_UPDATE_UNSUPPORTED_MESSAGE,
    retryable: false
  }
}
