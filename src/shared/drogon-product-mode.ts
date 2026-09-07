export type DrogonProductSurface =
  | 'cloudAccountProfile'
  | 'sessions'
  | 'bots'
  | 'meetings'
  | 'onboardingChecklist'
  | 'mobile'
  | 'mobileEmulator'
  | 'githubStar'
  | 'featureWall'
  | 'petStatus'
  | 'voice'
  | 'computerUse'
  | 'plugins'
  | 'stats'
  | 'remoteServers'
  | 'extendedTaskProviders'
  | 'telemetry'
  | 'softwareUpdates'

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
    meetings: true,
    onboardingChecklist: false,
    mobile: false,
    mobileEmulator: false,
    githubStar: false,
    featureWall: false,
    petStatus: false,
    voice: false,
    computerUse: false,
    plugins: false,
    stats: false,
    remoteServers: false,
    extendedTaskProviders: false,
    telemetry: false,
    softwareUpdates: false
  }
} as const satisfies DrogonProductMode

const UPSTREAM_PRODUCT_NAME_PATTERN = /\bOrca\b/g

/**
 * Projects inherited user-facing copy into the Drogon product brand without
 * renaming compatibility identifiers such as `orca`, `ORCA_*`, or `orca://`.
 */
export function applyDrogonProductBrand(value: string): string {
  return value.replace(UPSTREAM_PRODUCT_NAME_PATTERN, DROGON_PRODUCT_MODE.displayName)
}

/**
 * Brands translation resources before i18next interpolates user or runtime
 * values. This keeps an actual project, host, or account named "Orca" intact.
 */
export function applyDrogonProductBrandToCatalog<T>(value: T): T {
  if (typeof value === 'string') {
    return applyDrogonProductBrand(value) as T
  }
  if (Array.isArray(value)) {
    return value.map((entry) => applyDrogonProductBrandToCatalog(entry)) as T
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, applyDrogonProductBrandToCatalog(entry)])
    ) as T
  }
  return value
}

export function isDrogonProductSurfaceVisible(surface: DrogonProductSurface): boolean {
  return DROGON_PRODUCT_MODE.surfaceVisibility[surface]
}
