// Builds an installed-acceptance E2E profile that reuses the canonical
// completed-onboarding profile verbatim, overriding only the disposable
// profile's telemetry opt-in flag. Never mutates the input, and never
// touches onboarding completion state — an explicit opt-out request must
// not also skip or alter onboarding.
export function withTelemetryOptedOut(onboardingProfile) {
  if (!onboardingProfile || typeof onboardingProfile !== 'object') {
    throw new Error('onboardingProfile must be an object')
  }
  if (!onboardingProfile.onboarding || onboardingProfile.onboarding.outcome !== 'completed') {
    throw new Error('onboardingProfile must already represent completed onboarding')
  }
  return {
    ...onboardingProfile,
    settings: {
      ...onboardingProfile.settings,
      telemetry: {
        ...onboardingProfile.settings?.telemetry,
        optedIn: false
      }
    }
  }
}

// Pure comparison against the app's own consent-resolution IPC response
// (`telemetry:getConsentState`), which reads live/persisted settings rather
// than the file this script wrote — an independent verification, not a
// re-check of our own seed.
export function isVerifiedOptedOut(consentState) {
  return (
    Boolean(consentState) &&
    consentState.effective === 'disabled' &&
    consentState.reason === 'user_opt_out'
  )
}
