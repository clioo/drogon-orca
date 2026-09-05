import type { MentuPaneMode } from './mentu-pane-types'
import type { MentuSessionStatesByKey } from './mentu-session-state-types'

export function makeMentuUiStateSample(
  selectedPath = '.mentu/recipes/example.json',
  mode: MentuPaneMode = 'graph'
): MentuSessionStatesByKey {
  return {
    'mentu:local:workspace:session': { selectedPath, mode, draftSourceByPath: {} }
  }
}
