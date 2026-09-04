import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../api-types'

export const botsApi = {
  list: () => ipcRenderer.invoke('bots:list'),
  create: (input) => ipcRenderer.invoke('bots:create', input),
  update: (args) => ipcRenderer.invoke('bots:update', args),
  delete: (id) => ipcRenderer.invoke('bots:delete', id),
  rotateSession: (args) => ipcRenderer.invoke('bots:rotateSession', args),
  createResponsibility: (args) => ipcRenderer.invoke('bots:createResponsibility', args),
  runResponsibility: (args) => ipcRenderer.invoke('bots:runResponsibility', args)
} satisfies PreloadApi['bots']
