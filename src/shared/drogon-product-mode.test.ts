import { describe, expect, it } from 'vitest'
import {
  applyDrogonProductBrand,
  applyDrogonProductBrandToCatalog,
  DROGON_PRODUCT_MODE,
  isDrogonProductSurfaceVisible
} from './drogon-product-mode'

describe('Drogon product mode', () => {
  it('brands the local shell as Drogon', () => {
    expect(DROGON_PRODUCT_MODE.displayName).toBe('Drogon')
    expect(DROGON_PRODUCT_MODE.localOnly).toBe(true)
  })

  it('keeps cloud account/profile affordances hidden while local routes stay visible', () => {
    expect(isDrogonProductSurfaceVisible('cloudAccountProfile')).toBe(false)
    expect(isDrogonProductSurfaceVisible('sessions')).toBe(true)
    expect(isDrogonProductSurfaceVisible('bots')).toBe(true)
    expect(isDrogonProductSurfaceVisible('meetings')).toBe(true)
  })

  it('hides every out-of-scope MVP surface in one place', () => {
    expect(isDrogonProductSurfaceVisible('onboardingChecklist')).toBe(false)
    expect(isDrogonProductSurfaceVisible('mobile')).toBe(false)
    expect(isDrogonProductSurfaceVisible('mobileEmulator')).toBe(false)
    expect(isDrogonProductSurfaceVisible('githubStar')).toBe(false)
    expect(isDrogonProductSurfaceVisible('featureWall')).toBe(false)
    expect(isDrogonProductSurfaceVisible('petStatus')).toBe(false)
    expect(isDrogonProductSurfaceVisible('voice')).toBe(false)
    expect(isDrogonProductSurfaceVisible('computerUse')).toBe(false)
    expect(isDrogonProductSurfaceVisible('plugins')).toBe(false)
    expect(isDrogonProductSurfaceVisible('stats')).toBe(false)
    expect(isDrogonProductSurfaceVisible('remoteServers')).toBe(false)
    expect(isDrogonProductSurfaceVisible('extendedTaskProviders')).toBe(false)
    expect(isDrogonProductSurfaceVisible('telemetry')).toBe(false)
    expect(isDrogonProductSurfaceVisible('softwareUpdates')).toBe(false)
  })

  it('rebrands inherited presentation copy without changing compatibility identifiers', () => {
    expect(applyDrogonProductBrand("Open Orca. Orca's runtime is ready.")).toBe(
      "Open Drogon. Drogon's runtime is ready."
    )
    expect(applyDrogonProductBrand('orca ORCA_HOME orca://pair Orcad')).toBe(
      'orca ORCA_HOME orca://pair Orcad'
    )
  })

  it('brands nested translation catalogs without mutating the source catalog', () => {
    const catalog = {
      title: 'Open Orca',
      nested: { items: ['Orca Mobile', 1] }
    }

    expect(applyDrogonProductBrandToCatalog(catalog)).toEqual({
      title: 'Open Drogon',
      nested: { items: ['Drogon Mobile', 1] }
    })
    expect(catalog.title).toBe('Open Orca')
  })
})
