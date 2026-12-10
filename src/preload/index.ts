import { contextBridge, ipcRenderer } from 'electron'
import type { Session } from '../shared/model'
contextBridge.exposeInMainWorld('temple', {
  load: () => ipcRenderer.invoke('load'),
  save: (s: Session) => ipcRenderer.invoke('save', s),
  strategies: () => ipcRenderer.invoke('strategies'),
})
