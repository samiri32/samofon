import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, screen, type Rectangle } from 'electron'

const FULL = { width: 1280, height: 780, minWidth: 820, minHeight: 600 }
const MINI = { width: 360, height: 112 }
const EDGE = 24
const isMac = process.platform === 'darwin'

interface Saved {
  mini: boolean
  miniAt?: { x: number; y: number }
}

const savePath = () => join(app.getPath('userData'), 'window.json')

function load(): Saved {
  try {
    const saved = JSON.parse(readFileSync(savePath(), 'utf8')) as Saved
    const { x, y } = saved.miniAt ?? {}
    return { mini: saved.mini === true, miniAt: Number.isFinite(x) && Number.isFinite(y) ? saved.miniAt : undefined }
  } catch {
    return { mini: false }
  }
}

let saved: Saved = { mini: false }
let fullBounds: Rectangle | null = null

const save = () => writeFileSync(savePath(), JSON.stringify(saved))

/** The mini player's last spot, or the bottom right corner, always on a screen. */
function miniBounds(near: Rectangle): Rectangle {
  const wanted = saved.miniAt && { ...saved.miniAt, ...MINI }
  const { workArea } = screen.getDisplayMatching(wanted ?? near)
  const right = workArea.x + workArea.width - MINI.width
  const bottom = workArea.y + workArea.height - MINI.height
  return {
    x: wanted ? Math.min(right, Math.max(workArea.x, wanted.x)) : right - EDGE,
    y: wanted ? Math.min(bottom, Math.max(workArea.y, wanted.y)) : bottom - EDGE,
    ...MINI
  }
}

function rememberSpot(window: BrowserWindow): void {
  if (!saved.mini || window.isDestroyed()) return
  const { x, y } = window.getBounds()
  saved.miniAt = { x, y }
  save()
}

function floatOnTop(window: BrowserWindow, on: boolean): void {
  window.setAlwaysOnTop(on, 'floating')
  if (!isMac) return
  window.setVisibleOnAllWorkspaces(on, { skipTransformProcessType: true })
  window.setWindowButtonVisibility(!on)
}

async function setMini(window: BrowserWindow, mini: boolean): Promise<void> {
  if (mini === saved.mini) return
  if (mini) {
    if (window.isFullScreen()) {
      const left = new Promise<void>((resolve) => window.once('leave-full-screen', () => resolve()))
      window.setFullScreen(false)
      await left
    }
    if (window.isMaximized()) window.unmaximize()
    fullBounds = window.getBounds()
    window.setMinimumSize(MINI.width, MINI.height)
    window.setBounds(miniBounds(fullBounds))
  } else {
    rememberSpot(window)
    window.setResizable(true)
    window.setMinimumSize(FULL.minWidth, FULL.minHeight)
    if (fullBounds) window.setBounds(fullBounds)
    else {
      window.setSize(FULL.width, FULL.height)
      window.center()
    }
  }
  saved.mini = mini
  window.setResizable(!mini)
  window.setMaximizable(!mini)
  window.setFullScreenable(!mini)
  floatOnTop(window, mini)
  save()
}

export function registerWindowControls(): void {
  const on = (channel: string, action: (window: BrowserWindow, value: unknown) => unknown) =>
    ipcMain.handle(`window:${channel}`, (event, value) => {
      const window = BrowserWindow.fromWebContents(event.sender)
      return window ? action(window, value) : undefined
    })
  on('mini', (window, mini) => setMini(window, mini === true))
  on('minimize', (window) => window.minimize())
  on('maximize', (window) => (window.isMaximized() ? window.unmaximize() : window.maximize()))
  on('close', (window) => window.close())
}

export function createWindow(): BrowserWindow {
  saved = load()
  fullBounds = null
  const { mini } = saved
  const start = mini ? miniBounds(screen.getPrimaryDisplay().workArea) : { width: FULL.width, height: FULL.height }
  const window = new BrowserWindow({
    ...start,
    minWidth: mini ? MINI.width : FULL.minWidth,
    minHeight: mini ? MINI.height : FULL.minHeight,
    resizable: !mini,
    maximizable: !mini,
    fullscreenable: !mini,
    show: false,
    title: 'Samofon',
    backgroundColor: mini ? '#17181a' : '#cfccc6',
    // The mini player has no title bar, and Windows cannot drop one later, so
    // the app draws its own window buttons there.
    ...(isMac ? { titleBarStyle: 'hiddenInset' as const } : { frame: false }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      additionalArguments: mini ? ['--samofon-mini'] : [],
      sandbox: true,
      contextIsolation: true,
      // Discs must still change over while the window is hidden.
      backgroundThrottling: false
    }
  })
  if (mini) floatOnTop(window, true)
  window.on('moved', () => rememberSpot(window))
  window.once('ready-to-show', () => window.show())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devUrl) void window.loadURL(devUrl)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
  return window
}
