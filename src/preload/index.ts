import { contextBridge, ipcRenderer } from 'electron'
import type { TempleApi } from '../shared/ipc'

const temple: TempleApi = {
  checkUpdate: () => ipcRenderer.invoke('updates:check'),
  restartToUpdate: (auto) => ipcRenderer.invoke('updates:restart', auto),
  load: () => ipcRenderer.invoke('load'),
  save: (session) => ipcRenderer.invoke('save', session),
  archive: (rounds, first) => ipcRenderer.invoke('archive', rounds, first),
  strategies: () => ipcRenderer.invoke('strategies'),
  prices: () => ipcRenderer.invoke('prices'),
  refreshPrices: () => ipcRenderer.invoke('prices:refresh'),
  setPriceOptions: (options) => ipcRenderer.invoke('prices:options', options),
  onPrices: (listener) => {
    const handler = (_event: unknown, state: Parameters<typeof listener>[0]) =>
      listener(state)
    ipcRenderer.on('prices:update', handler)
    return () => {
      ipcRenderer.removeListener('prices:update', handler)
    }
  },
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
