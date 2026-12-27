import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, shell } from 'electron'
import type { Result, SpotifyStatus } from '../shared/types'
import * as auth from './auth'
import * as spotify from './spotify'

const status = (): SpotifyStatus => ({ clientId: auth.customClientId(), connected: auth.isConnected() })

function handle<A extends unknown[], T>(channel: string, action: (...args: A) => T | Promise<T>): void {
  ipcMain.handle(`spotify:${channel}`, async (_event, ...args): Promise<Result<T>> => {
    try {
      return { ok: true, value: await action(...(args as A)) }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Something went wrong.'
      const offline = /fetch failed|timeout|aborted/i.test(message)
      return { ok: false, error: offline ? 'Spotify could not be reached. Check your connection.' : message }
    }
  })
}

handle('status', status)
handle('connect', async (clientId: string) => {
  await auth.connect(String(clientId).trim())
  BrowserWindow.getAllWindows()[0]?.focus()
  return status()
})
handle('disconnect', () => {
  auth.disconnect()
  return status()
})
handle('library', spotify.library)
handle('search', (query: string) => spotify.search(String(query)))
handle('searchSongs', (query: string) => spotify.searchSongs(String(query)))
handle('albumSongs', (uri: string) => spotify.albumSongs(String(uri)))
handle('image', (url: string) => spotify.image(String(url)))
handle('playback', spotify.playback)
handle('play', spotify.play)
handle('pause', spotify.pause)
handle('next', spotify.next)
handle('previous', spotify.previous)
handle('volume', spotify.volume)
handle('openDashboard', () => shell.openExternal('https://developer.spotify.com/dashboard'))

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1280,
    height: 780,
    minWidth: 820,
    minHeight: 600,
    show: false,
    title: 'Samofon',
    backgroundColor: '#cfccc6',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      // Discs must still change over while the window is hidden.
      backgroundThrottling: false
    }
  })
  window.once('ready-to-show', () => window.show())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devUrl) void window.loadURL(devUrl)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows()
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  void app.whenReady().then(() => {
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
