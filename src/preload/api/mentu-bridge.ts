import { ipcRenderer } from 'electron'
import type { MentuApi } from './mentu-api'

export const mentuApi: MentuApi = {
  capability: (target) => ipcRenderer.invoke('mentu:capability', target),
  listRecipes: (target) => ipcRenderer.invoke('mentu:listRecipes', target),
  loadRecipe: (args) => ipcRenderer.invoke('mentu:loadRecipe', args),
  saveRecipe: (args) => ipcRenderer.invoke('mentu:saveRecipe', args),
  check: (args) => ipcRenderer.invoke('mentu:check', args),
  doctor: (args) => ipcRenderer.invoke('mentu:doctor', args),
  run: (args) => ipcRenderer.invoke('mentu:run', args),
  resume: (args) => ipcRenderer.invoke('mentu:resume', args),
  retryStep: (args) => ipcRenderer.invoke('mentu:retryStep', args),
  readRun: (args) => ipcRenderer.invoke('mentu:readRun', args)
}
