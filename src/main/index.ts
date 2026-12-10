import { app, BrowserWindow, ipcMain } from 'electron'
import { join, dirname } from 'node:path'
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  copyFile,
  readdir,
} from 'node:fs/promises'
import { initial, type Session } from '../shared/model'
const root = () => (app.isPackaged ? dirname(process.execPath) : process.cwd())
const file = () => join(root(), 'data', 'session.json')
let queue = Promise.resolve()
app.whenReady().then(() => {
  ipcMain.handle('load', async () => {
    try {
      return JSON.parse(await readFile(file(), 'utf8'))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return initial
      throw e
    }
  })
  ipcMain.handle('save', (_e, s: Session) => {
    const job = queue
      .catch(() => {})
      .then(async () => {
        if (!s || !Array.isArray(s.history) || !Array.isArray(s.board?.rooms))
          throw Error('Invalid session')
        await mkdir(dirname(file()), { recursive: true })
        try {
          await copyFile(file(), file() + '.bak')
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
        }
        await writeFile(file() + '.tmp', JSON.stringify(s, null, 2), 'utf8')
        await rename(file() + '.tmp', file())
      })
    queue = job
    return job
  })
  ipcMain.handle('strategies', async () => {
    const dir = app.isPackaged
      ? join(process.resourcesPath, 'strategies')
      : join(root(), 'strategies')
    return Promise.all(
      (await readdir(dir))
        .filter((x) => x.endsWith('.json'))
        .map(async (x) => JSON.parse(await readFile(join(dir, x), 'utf8'))),
    )
  })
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
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  if (process.env.ELECTRON_RENDERER_URL)
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
})
app.on('window-all-closed', () => app.quit())
