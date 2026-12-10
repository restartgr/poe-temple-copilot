import { contextBridge, ipcRenderer } from 'electron'
import type { TempleApi } from '../shared/ipc'

const temple: TempleApi = {
  load: () => ipcRenderer.invoke('load'),
  save: (session) => ipcRenderer.invoke('save', session),
  strategies: () => ipcRenderer.invoke('strategies'),
  onCloseRequested: (flush) => {
    const handler = () => {
      void flush().then(
        () => ipcRenderer.send('close-flushed', true),
        () => ipcRenderer.send('close-flushed', false),
      )
    }
    ipcRenderer.on('flush-before-close', handler)
    ipcRenderer.send('close-handler-ready', true)
    return () => {
      ipcRenderer.removeListener('flush-before-close', handler)
      ipcRenderer.send('close-handler-ready', false)
    }
  },
}
contextBridge.exposeInMainWorld('temple', temple)
