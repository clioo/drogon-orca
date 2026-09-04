import { describe, expect, it } from 'vitest'
import { DROGON_PRODUCT_MODE, isDrogonProductSurfaceVisible } from './drogon-product-mode'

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
})
