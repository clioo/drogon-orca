import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../api-types'

export const drogonQuickSessionApi = {
  create: (args) => ipcRenderer.invoke('drogonQuickSession:create', args),
  restore: () => ipcRenderer.invoke('drogonQuickSession:restore'),
  promote: (args) => ipcRenderer.invoke('drogonQuickSession:promote', args)
} satisfies PreloadApi['drogonQuickSession']
