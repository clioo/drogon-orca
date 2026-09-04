import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../api-types'

export const meetingsApi = {
  selectRoot: (args) => ipcRenderer.invoke('meetings:select-root', args),
  list: (args) => ipcRenderer.invoke('meetings:list', args),
  mount: (args) => ipcRenderer.invoke('meetings:mount', args)
} satisfies PreloadApi['meetings']
