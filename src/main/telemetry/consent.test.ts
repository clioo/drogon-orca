import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type { GlobalSettings } from '../../shared/global-settings-types'
import {
  DROGON_PRODUCT_MODE,
  isDrogonProductSurfaceVisible
} from '../../shared/drogon-product-mode'
import { resolveConsent, _resetMisconfigWarnCacheForTests } from './consent'

import type * as DrogonProductModeModule from '../../shared/drogon-product-mode'
vi.mock('../../shared/drogon-product-mode', async (importOriginal) => {
  const original = await importOriginal<typeof DrogonProductModeModule>()
  return {
    ...original,
    isDrogonProductSurfaceVisible: vi.fn(original.isDrogonProductSurfaceVisible)
  }
})

function mockTelemetrySurfaceVisible(visible: boolean): void {
  vi.mocked(isDrogonProductSurfaceVisible).mockImplementation((surface) =>
    surface === 'telemetry' ? visible : originalVisibility(surface)
  )
}

// Why: the mock wraps the real gate, so non-telemetry surfaces keep
// production behavior while tests control only `telemetry`.
function originalVisibility(surface: keyof typeof DROGON_PRODUCT_MODE.surfaceVisibility): boolean {
  return DROGON_PRODUCT_MODE.surfaceVisibility[surface]
}

// A minimal GlobalSettings stub — the resolver only reads `settings.telemetry`,
// so we cast through `unknown` rather than enumerating every unrelated field.
function settingsWithTelemetry(telemetry: GlobalSettings['telemetry']): GlobalSettings {
  return { telemetry } as unknown as GlobalSettings
}

// Keys cleared after each test so one case's env setup cannot leak into the
// next. `process.env` writes persist across vi.mock boundaries, so we track
// and restore explicitly.
const ENV_KEYS_UNDER_TEST = [
  'DO_NOT_TRACK',
  'ORCA_TELEMETRY_DISABLED',
  'CI',
  'GITHUB_ACTIONS',
  'GITLAB_CI',
  'CIRCLECI',
  'TRAVIS',
  'BUILDKITE',
  'JENKINS_URL',
  'TEAMCITY_VERSION'
]

describe('resolveConsent', () => {
  let savedEnv: Record<string, string | undefined>

  beforeEach(() => {
    savedEnv = {}
    for (const k of ENV_KEYS_UNDER_TEST) {
      savedEnv[k] = process.env[k]
      delete process.env[k]
    }
    _resetMisconfigWarnCacheForTests()
    // Why: upstream assertions cover the stored-preference path, so the
    // product gate opens here; product-default behavior has its own cases.
    mockTelemetrySurfaceVisible(true)
  })

  afterEach(() => {
    for (const k of ENV_KEYS_UNDER_TEST) {
      if (savedEnv[k] === undefined) {
        delete process.env[k]
      } else {
        process.env[k] = savedEnv[k]
      }
    }
  })

  // ── Env-var overrides (non-persistent, highest precedence) ──────────

  it('returns do_not_track when DO_NOT_TRACK=1', () => {
    process.env.DO_NOT_TRACK = '1'
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({
      effective: 'disabled',
      reason: 'do_not_track'
    })
  })

  it('returns do_not_track when DO_NOT_TRACK=true (case/whitespace insensitive)', () => {
    process.env.DO_NOT_TRACK = ' TRUE '
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({
      effective: 'disabled',
      reason: 'do_not_track'
    })
  })

  it('returns orca_disabled when ORCA_TELEMETRY_DISABLED=1', () => {
    process.env.ORCA_TELEMETRY_DISABLED = '1'
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({
      effective: 'disabled',
      reason: 'orca_disabled'
    })
  })

  it('prefers do_not_track over orca_disabled when both are set', () => {
    process.env.DO_NOT_TRACK = '1'
    process.env.ORCA_TELEMETRY_DISABLED = '1'
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({
      effective: 'disabled',
      reason: 'do_not_track'
    })
  })

  it.each([
    ['CI', 'true'],
    ['GITHUB_ACTIONS', 'true'],
    ['GITLAB_CI', 'true'],
    ['CIRCLECI', 'true'],
    ['TRAVIS', 'true'],
    ['BUILDKITE', 'true'],
    ['JENKINS_URL', 'http://ci.example.com/'],
    ['TEAMCITY_VERSION', '2023.11']
  ])('returns ci when %s is set', (name, value) => {
    process.env[name] = value
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({
      effective: 'disabled',
      reason: 'ci'
    })
  })

  it('does not treat CI="" (empty string) as a CI environment', () => {
    process.env.CI = ''
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({ effective: 'enabled' })
  })

  it('warns to stderr once for misconfigured env var values like "yes" / "on" / "FALSE"', () => {
    const spy = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
    try {
      process.env.DO_NOT_TRACK = 'yes'
      // Two resolves, only one warning written.
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0][0]).toContain('DO_NOT_TRACK')
    } finally {
      spy.mockRestore()
    }
  })

  it('treats a misconfigured DO_NOT_TRACK=0 as unset (not truthy)', () => {
    // This is the skills.sh regression called out in the plan doc: `=0` must
    // not count as truthy. Without the parse guard, a stringly-truthy check
    // would disable telemetry for anyone who types `DO_NOT_TRACK=0` expecting
    // it to mean "tracking allowed."
    process.env.DO_NOT_TRACK = '0'
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({ effective: 'enabled' })
  })

  // ── Persisted preference ────────────────────────────────────────────

  it('returns enabled when optedIn is true (new-user cohort after migration)', () => {
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({ effective: 'enabled' })
  })

  it('returns user_opt_out when optedIn is false', () => {
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: false,
          installId: 'x',
          existedBeforeTelemetryRelease: true
        })
      )
    ).toEqual({ effective: 'disabled', reason: 'user_opt_out' })
  })

  it('returns pending_banner when optedIn is null (existing-user cohort awaiting banner)', () => {
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: null,
          installId: 'x',
          existedBeforeTelemetryRelease: true
        })
      )
    ).toEqual({ effective: 'pending_banner' })
  })

  it('returns pending_banner when telemetry settings are absent (pre-migration defensive path)', () => {
    expect(resolveConsent(settingsWithTelemetry(undefined))).toEqual({
      effective: 'pending_banner'
    })
  })

  // ── Env-var precedence beats persisted preference ───────────────────

  it('env-var override wins over a stored optedIn=true', () => {
    process.env.DO_NOT_TRACK = '1'
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({ effective: 'disabled', reason: 'do_not_track' })
  })

  it('env-var override wins over a stored pending_banner state', () => {
    process.env.ORCA_TELEMETRY_DISABLED = '1'
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: null,
          installId: 'x',
          existedBeforeTelemetryRelease: true
        })
      )
    ).toEqual({ effective: 'disabled', reason: 'orca_disabled' })
  })

  // ── Drogon product default (telemetry surface hidden) ───────────────

  it('resolves to disabled with product_default when the telemetry surface is hidden', () => {
    mockTelemetrySurfaceVisible(false)
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({ effective: 'disabled', reason: 'product_default' })
  })

  it('resolves a pending-banner cohort to product_default instead of showing the banner', () => {
    mockTelemetrySurfaceVisible(false)
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: null,
          installId: 'x',
          existedBeforeTelemetryRelease: true
        })
      )
    ).toEqual({ effective: 'disabled', reason: 'product_default' })
  })

  it('keeps env-var reasons ahead of the product default', () => {
    mockTelemetrySurfaceVisible(false)
    process.env.DO_NOT_TRACK = '1'
    expect(
      resolveConsent(
        settingsWithTelemetry({
          optedIn: true,
          installId: 'x',
          existedBeforeTelemetryRelease: false
        })
      )
    ).toEqual({ effective: 'disabled', reason: 'do_not_track' })
  })
})
