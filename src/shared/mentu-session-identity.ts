import type { Tab } from './tab-types'

type MentuSessionIdentityTab = Pick<
  Tab,
  'id' | 'entityId' | 'contentType' | 'structuredSessionId' | 'mentuSessionId'
>

/** Returns the stable session identity that Mentu UI state follows. */
export function getMentuSessionIdForTab(
  tab: MentuSessionIdentityTab | null | undefined
): string | null {
  if (!tab) {
    return null
  }
  if (tab.contentType === 'recipe') {
    return tab.mentuSessionId ?? tab.entityId ?? tab.id ?? null
  }
  if (tab.contentType === 'agent-session') {
    return tab.structuredSessionId ?? tab.entityId ?? tab.id ?? null
  }
  return tab.entityId || tab.id || null
}
