export type DrogonProductSurface = 'cloudAccountProfile' | 'sessions' | 'bots' | 'meetings'

export type DrogonProductMode = {
  readonly displayName: 'Drogon'
  readonly localOnly: true
  readonly surfaceVisibility: Readonly<Record<DrogonProductSurface, boolean>>
}

export const DROGON_PRODUCT_MODE = {
  displayName: 'Drogon',
  localOnly: true,
  surfaceVisibility: {
    cloudAccountProfile: false,
    sessions: true,
    bots: true,
    meetings: true
  }
} as const satisfies DrogonProductMode

export function isDrogonProductSurfaceVisible(surface: DrogonProductSurface): boolean {
  return DROGON_PRODUCT_MODE.surfaceVisibility[surface]
}
