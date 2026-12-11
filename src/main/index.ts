import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { dirname, join } from 'node:path'
import { isGuideVideoUrl } from '../shared/links'
import { createSessionStore, loadPlaybooks } from './storage'

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let window: BrowserWindow | undefined
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.whenReady().then(() => {
    const root = app.isPackaged ? dirname(process.execPath) : process.cwd()
    const sessionFile = join(root, 'data', 'session.json')
    const store = createSessionStore(sessionFile)
    const strategies = app.isPackaged ? process.resourcesPath : root
    ipcMain.handle('load', () => store.load())
    ipcMain.handle('save', (_event, session: unknown) => store.save(session))
    ipcMain.handle('strategies', () =>
      loadPlaybooks(join(strategies, 'strategies')),
    )

    const win = new BrowserWindow({
      width: 1200,
      height: 900,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    window = win
    let closeHandlerReady = false
    let closePending = false
    let safeToClose = false
    ipcMain.on('close-handler-ready', (event, ready: boolean) => {
      if (event.sender === win.webContents) closeHandlerReady = ready
    })
    ipcMain.on('close-flushed', (event, success: boolean) => {
      if (event.sender !== win.webContents || !closePending) return
      closePending = false
      if (success) {
        safeToClose = true
        win.close()
        return
      }
      // A read-only folder or a locked file would otherwise keep the window open for good.
      void dialog
        .showMessageBox(win, {
          type: 'warning',
          title: 'Temple Copilot',
          message: '最近的修改没有写入存档。',
          detail: `存档位置：${sessionFile}\n请确认解压目录可写，且文件没有被其他程序占用。直接退出会丢失未保存的修改。`,
          buttons: ['返回窗口', '不保存直接退出'],
          defaultId: 0,
          cancelId: 0,
        })
        .then(({ response }) => {
          if (response !== 1 || win.isDestroyed()) return
          safeToClose = true
          win.close()
        })
    })
    win.on('close', (event) => {
      if (!closeHandlerReady || safeToClose || win.webContents.isCrashed())
        return
      event.preventDefault()
      if (closePending) return
      closePending = true
      win.webContents.send('flush-before-close')
    })
    win.on('closed', () => {
      window = undefined
    })
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (isGuideVideoUrl(url))
        void shell.openExternal(new URL(url).href).catch(console.error)
      return { action: 'deny' }
    })
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
      void win.loadURL(process.env.ELECTRON_RENDERER_URL)
    } else {
      void win.loadFile(join(__dirname, '../renderer/index.html'))
    }
  })
  app.on('window-all-closed', () => app.quit())
}
