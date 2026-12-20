import { checkUpdate, portableRoot, launchTarget, confirmBoot } from './updates'
import { app, BrowserWindow, dialog, ipcMain, net, shell } from 'electron'
import { dirname, join } from 'node:path'
import { isGuideSourceUrl } from '../shared/links'
import { ninjaSource } from './ninja'
import { createPriceService } from './prices'
import { createSessionStore, loadPlaybooks } from './storage'

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let window: BrowserWindow | undefined
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.whenReady().then(async () => {
    const exeDir = dirname(process.execPath)
    const portable =
      app.isPackaged && process.platform === 'win32' && process.arch === 'x64'
    const root = portable
      ? portableRoot(exeDir)
      : app.isPackaged
        ? exeDir
        : process.cwd()
    const version = app.getVersion()
    if (portable && root === exeDir) {
      const target = await launchTarget(root, version).catch(() => undefined)
      if (target) {
        app.relaunch({ execPath: target, args: [] })
        app.exit(0)
        return
      }
    }
    let checking: Promise<string | undefined> | undefined
    ipcMain.handle('updates:check', async () => {
      if (!portable) return { version, message: '开发模式' }
      try {
        checking ??= checkUpdate(root, version, (url, opts) =>
          net.fetch(url, opts),
        ).finally(() => {
          checking = undefined
        })
        const pending = await checking
        return {
          version,
          message: pending
            ? '已准备 ' + pending + '，下次打开自动更新'
            : '已是最新版本',
        }
      } catch (e) {
        return {
          version,
          message:
            e instanceof Error && /^GitHub HTTP [0-9]{3}$/.test(e.message)
              ? e.message + '，点击重试'
              : '更新检查失败，悬停查看原因',
          error: e instanceof Error ? e.message : '网络不可用',
        }
      }
    })
    const sessionFile = join(root, 'data', 'session.json')
    const store = createSessionStore(sessionFile)
    const strategies = app.isPackaged ? process.resourcesPath : root
    ipcMain.handle('load', () => store.load())
    ipcMain.handle('save', (_event, session: unknown) => store.save(session))
    ipcMain.handle('strategies', () =>
      loadPlaybooks(join(strategies, 'strategies')),
    )
    // Market prices of temple rewards, read hourly. Only GET requests; nothing about the player is sent.
    const prices = createPriceService({
      file: join(root, 'data', 'prices.json'),
      source: ninjaSource,
      fetchJson: async (url) => {
        const response = await net.fetch(url, {
          headers: {
            Accept: 'application/json',
            'User-Agent': `TempleCopilot/${app.getVersion()}`,
          },
        })
        if (!response.ok)
          throw new Error(`价格请求失败：HTTP ${response.status}`)
        return response.json()
      },
      onUpdate: (state) => {
        if (window && !window.isDestroyed())
          window.webContents.send('prices:update', state)
      },
    })
    const pricesReady = prices.start()
    ipcMain.handle('prices', async () => (await pricesReady, prices.get()))
    ipcMain.handle('prices:refresh', async () => {
      await pricesReady
      return prices.refresh()
    })
    ipcMain.handle('prices:options', async (_event, options: unknown) => {
      await pricesReady
      const { enabled, league } = (options ?? {}) as {
        enabled?: unknown
        league?: unknown
      }
      return prices.setOptions({
        enabled: typeof enabled === 'boolean' ? enabled : undefined,
        league: typeof league === 'string' ? league.slice(0, 80) : undefined,
      })
    })
    app.on('before-quit', () => prices.stop())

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
      if (event.sender === win.webContents) {
        closeHandlerReady = ready
        if (ready && portable && root !== exeDir)
          void confirmBoot(root, version).catch(console.error)
      }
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
      if (isGuideSourceUrl(url))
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
