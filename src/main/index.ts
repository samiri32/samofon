import { app, ipcMain, shell } from 'electron'
import type { Result, SpotifyStatus } from '../shared/types'
import * as auth from './auth'
import * as gifts from './gifts'
import * as group from './group'
import { pauseOnQuit } from './quit'
import * as spotify from './spotify'
import { createTray } from './tray'
import { createWindow, mainWindow, openFull, registerWindowControls, sendCommand, showWindow, toggleMiniAt } from './window'

const status = (): SpotifyStatus => ({ clientId: auth.customClientId(), connected: auth.isConnected() })

function handle<A extends unknown[], T>(channel: string, action: (...args: A) => T | Promise<T>): void {
  ipcMain.handle(channel.includes(':') ? channel : `spotify:${channel}`, async (_event, ...args): Promise<Result<T>> => {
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
  mainWindow()?.focus()
  return status()
})
handle('disconnect', () => {
  auth.disconnect()
  return status()
})
handle('library', spotify.library)
handle('search', (query: string) => spotify.search(String(query)))
handle('searchSongs', (query: string) => spotify.searchSongs(String(query)))
handle('discSongs', (uri: string) => spotify.discSongs(String(uri)))
handle('image', (url: string) => spotify.image(String(url)))
handle('playback', spotify.playback)
handle('play', spotify.play)
handle('pause', spotify.pause)
handle('next', spotify.next)
handle('previous', spotify.previous)
handle('volume', spotify.volume)
handle('seek', spotify.seek)
handle('shuffle', spotify.shuffle)
handle('repeat', spotify.repeat)
handle('openDashboard', () => shell.openExternal('https://developer.spotify.com/dashboard'))

handle('gift:save', gifts.save)
handle('gift:choose', gifts.choose)
ipcMain.handle('gift:waiting', gifts.takeWaiting)
gifts.listenForFiles(() => void openFull())

handle('group:membership', group.membership)
handle('group:create', group.create)
handle('group:join', group.joinWith)
handle('group:leave', group.leave)
handle('group:view', group.view)
handle('group:share', group.share)
handle('group:unshare', group.unshare)
handle('group:image', group.image)

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, args) => {
    gifts.receiveFromArguments(args)
    showWindow()
  })
  void app.whenReady().then(() => {
    registerWindowControls()
    pauseOnQuit()
    gifts.receiveFromArguments(process.argv)
    app.on('browser-window-created', (_event, window) => window.on('closed', () => mainWindow() ?? gifts.windowGone()))
    createWindow()
    createTray({
      toggleMini: (icon) => void toggleMiniAt(icon),
      openFull: () => void openFull(),
      send: sendCommand
    })
    app.on('activate', showWindow)
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
