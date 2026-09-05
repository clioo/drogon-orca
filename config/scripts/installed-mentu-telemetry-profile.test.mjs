import assert from 'node:assert/strict'
import test from 'node:test'

import { isVerifiedOptedOut, withTelemetryOptedOut } from './installed-mentu-telemetry-profile.mjs'

const completedOnboardingProfile = {
  settings: {
    telemetry: { optedIn: true, installId: 'abc', existedBeforeTelemetryRelease: false }
  },
  onboarding: { flowVersion: 3, closedAt: 1, outcome: 'completed', lastCompletedStep: 'final' },
  ui: { featureTipsSeenIds: ['a'] }
}

test('withTelemetryOptedOut overrides only telemetry.optedIn, keeps onboarding completed', () => {
  const result = withTelemetryOptedOut(completedOnboardingProfile)
  assert.equal(result.settings.telemetry.optedIn, false)
  assert.equal(result.settings.telemetry.installId, 'abc')
  assert.equal(result.onboarding.outcome, 'completed')
  assert.deepEqual(result.ui, completedOnboardingProfile.ui)
})

test('withTelemetryOptedOut does not mutate the input profile', () => {
  const before = JSON.parse(JSON.stringify(completedOnboardingProfile))
  withTelemetryOptedOut(completedOnboardingProfile)
  assert.deepEqual(completedOnboardingProfile, before)
})

test('withTelemetryOptedOut rejects a profile without completed onboarding', () => {
  assert.throws(() => withTelemetryOptedOut({ settings: {}, onboarding: { outcome: 'pending' } }))
})

test('isVerifiedOptedOut only accepts the explicit user_opt_out consent state', () => {
  assert.equal(isVerifiedOptedOut({ effective: 'disabled', reason: 'user_opt_out' }), true)
  assert.equal(isVerifiedOptedOut({ effective: 'enabled' }), false)
  assert.equal(isVerifiedOptedOut({ effective: 'disabled', reason: 'ci' }), false)
  assert.equal(isVerifiedOptedOut({ effective: 'pending_banner' }), false)
  assert.equal(isVerifiedOptedOut(null), false)
})
