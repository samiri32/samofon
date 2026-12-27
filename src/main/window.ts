import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, screen, type Rectangle } from 'electron'
import type { PlayerCommand, RackContents, WindowBridge } from '../shared/types'
import { setPlaying } from './quit'
import { setNowPlaying } from './tray'

const FULL = { width: 1280, height: 780, minWidth: 820, minHeight: 600 }
const MINI = { width: 124, height: 154 }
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
/** Where the menu bar icon put the mini player, which is not a spot to remember. */
let anchored: { x: number; y: number } | null = null
let quitting = false
let main: BrowserWindow | null = null
/**
 * The rack's discs roll out in a second, see-through window beside the mini player.
 * The player's own window never moves or resizes for it: on Windows that shows the
 * old picture in the wrong place for a frame, which made the disc and keys jump.
 */
let shelf: BrowserWindow | null = null
let shelfReady = false
let contents: RackContents = { discs: [], current: null, changing: false, width: 0 }
/** Where the mini player was when the rack rolled out beside it, or null while the rack is in. */
let openedAt: { x: number; y: number } | null = null
let rollingIn: NodeJS.Timeout | null = null
/** After a disc is picked or the player is dragged, the rack stays in until the cursor has left. */
let waitForLeave = false
let hoverTimer: NodeJS.Timeout | null = null
let enteredAt = 0
let leftAt = 0
const OPEN_AFTER_MS = 150
const CLOSE_AFTER_MS = 400
/** A little longer than the page takes to roll the discs back in. */
const ROLL_IN_MS = 260
/**
 * How far the rack and the player overlap, so rounding on scaled displays cannot leave a
 * gap. On a Mac it goes far enough to fill in behind the player's rounded corners.
 * Must match --tuck in styles.css.
 */
const OVERLAP = isMac ? 20 : 2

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
  if (anchored && Math.abs(anchored.x - x) + Math.abs(anchored.y - y) < 4) return
  anchored = null
  saved.miniAt = { x, y }
  save()
}

function floatOnTop(window: BrowserWindow, on: boolean): void {
  window.setAlwaysOnTop(on, 'floating')
  if (!isMac) return
  window.setVisibleOnAllWorkspaces(on, { skipTransformProcessType: true })
  window.setWindowButtonVisibility(!on)
}

function createShelf(): void {
  if (shelf) return
  const window = new BrowserWindow({
    width: MINI.width,
    height: MINI.height,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    roundedCorners: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    // Picking a disc should not take the keyboard from the app underneath.
    focusable: false,
    acceptFirstMouse: true,
    title: 'Samofon rack',
    webPreferences: { ...webPreferences(), additionalArguments: ['--samofon-rack'] }
  })
  shelf = window
  window.setAlwaysOnTop(true, 'floating')
  if (isMac) window.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true })
  window.on('closed', () => {
    if (shelf !== window) return
    shelf = null
    shelfReady = false
    forgetRack()
  })
  loadPage(window)
}

function destroyShelf(): void {
  const window = shelf
  shelf = null
  shelfReady = false
  forgetRack()
  window?.destroy()
}

function forgetRack(): void {
  if (rollingIn) clearTimeout(rollingIn)
  rollingIn = null
  openedAt = null
}

/** Rolls the discs out beside the mini player, right to left when there is room. */
function openRack(window: BrowserWindow): void {
  if (!shelf || !shelfReady || openedAt || contents.width <= 0) return
  const bounds = window.getBounds()
  const { workArea } = screen.getDisplayMatching(bounds)
  const leftRoom = bounds.x - workArea.x
  const rightRoom = workArea.x + workArea.width - (bounds.x + bounds.width)
  const left = leftRoom >= contents.width || leftRoom >= rightRoom
  const width = Math.min(contents.width, left ? leftRoom : rightRoom)
  if (width <= 0) return
  openedAt = { x: bounds.x, y: bounds.y }
  shelf.setBounds({
    x: left ? bounds.x - width : bounds.x + bounds.width - OVERLAP,
    y: bounds.y,
    width: width + OVERLAP,
    height: bounds.height
  })
  shelf.showInactive()
  // Behind the player on a Mac. Elsewhere in front, to cover the thin border Windows draws around it.
  if (isMac) window.moveTop()
  else shelf.moveTop()
  shelf.webContents.send('window:rack', { open: true, left })
}

function closeRack(animate = true): void {
  if (!shelf || !openedAt || (rollingIn && animate)) return
  shelf.webContents.send('window:rack', { open: false })
  if (rollingIn) clearTimeout(rollingIn)
  const done = () => {
    forgetRack()
    shelf?.hide()
  }
  if (animate) rollingIn = setTimeout(done, ROLL_IN_MS)
  else done()
}

const holds = (b: Rectangle, point: { x: number; y: number }) =>
  point.x >= b.x && point.x < b.x + b.width && point.y >= b.y && point.y < b.y + b.height

/** Windows gives the page no hover over the part you drag the window by, so the cursor is watched from here. */
function watchHover(window: BrowserWindow): void {
  if (hoverTimer) clearInterval(hoverTimer)
  enteredAt = leftAt = 0
  hoverTimer = setInterval(() => {
    if (window.isDestroyed()) return stopHover()
    if (!saved.mini || !window.isVisible() || rollingIn) return
    const point = screen.getCursorScreenPoint()
    const inside = holds(window.getBounds(), point) || (openedAt !== null && shelf !== null && holds(shelf.getBounds(), point))
    const now = Date.now()
    if (inside) {
      leftAt = 0
      enteredAt ||= now
      if (!openedAt && !waitForLeave && now - enteredAt >= OPEN_AFTER_MS) openRack(window)
    } else {
      enteredAt = 0
      waitForLeave = false
      leftAt ||= now
      if (openedAt && now - leftAt >= CLOSE_AFTER_MS) closeRack()
    }
  }, 60)
}

function stopHover(): void {
  if (hoverTimer) clearInterval(hoverTimer)
  hoverTimer = null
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
    stopHover()
    rememberSpot(window)
    destroyShelf()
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
  if (mini) {
    createShelf()
    watchHover(window)
  }
  save()
}

export function registerWindowControls(): void {
  const on = (channel: string, action: (window: BrowserWindow, value: unknown) => unknown) =>
    ipcMain.handle(`window:${channel}`, (event, value) => {
      const window = BrowserWindow.fromWebContents(event.sender)
      return window ? action(window, value) : undefined
    })
  on('mini', (window, mini) => setMini(window, mini === true))
  on('rack-contents', (_window, value) => {
    contents = value as RackContents
    shelf?.webContents.send('window:rack-contents', contents)
  })
  on('rack-ready', (window) => {
    if (window !== shelf) return
    shelfReady = true
    window.webContents.send('window:rack-contents', contents)
  })
  on('rack-pick', (window, index) => {
    if (window !== shelf || !Number.isInteger(index)) return
    waitForLeave = true
    closeRack()
    main?.webContents.send('window:rack-pick', index)
  })
  on('minimize', (window) => window.minimize())
  on('maximize', (window) => (window.isMaximized() ? window.unmaximize() : window.maximize()))
  on('close', (window) => window.close())
  on('now-playing', (_window, value) => {
    const { title, playing, spotify } = value as Parameters<WindowBridge['nowPlaying']>[0]
    setNowPlaying(String(title).slice(0, 80), playing === true)
    setPlaying(spotify)
  })
  app.on('before-quit', () => (quitting = true))
}

/** Samofon's own window, never the one the mini player's rack rolls out in. */
export const mainWindow = () => main

const currentWindow = () => main ?? createWindow()

/** Shows the mini player beside the menu bar icon, or hides it again. */
export async function toggleMiniAt(icon: Rectangle): Promise<void> {
  const window = currentWindow()
  if (saved.mini && window.isVisible()) {
    window.hide()
    return
  }
  closeRack(false)
  const { workArea } = screen.getDisplayMatching(icon)
  const x = Math.round(icon.x + icon.width / 2 - MINI.width / 2)
  const iconOnTop = icon.y < workArea.y + workArea.height / 2
  const spot = {
    x: Math.min(workArea.x + workArea.width - MINI.width - 8, Math.max(workArea.x + 8, x)),
    y: iconOnTop ? workArea.y + 6 : workArea.y + workArea.height - MINI.height - 6
  }
  const wasMini = saved.mini
  await setMini(window, true)
  anchored = spot
  window.setPosition(spot.x, spot.y)
  if (!wasMini) window.webContents.send('window:mini-changed', true)
  window.showInactive()
}

export async function openFull(): Promise<void> {
  const window = currentWindow()
  if (saved.mini) {
    await setMini(window, false)
    window.webContents.send('window:mini-changed', false)
  }
  if (window.isMinimized()) window.restore()
  window.show()
}

export function showWindow(): void {
  const window = currentWindow()
  if (window.isMinimized()) window.restore()
  window.show()
}

export function sendCommand(command: PlayerCommand): void {
  currentWindow().webContents.send('window:command', command)
}

const webPreferences = () => ({
  preload: join(__dirname, '../preload/index.js'),
  sandbox: true,
  contextIsolation: true,
  // Discs must still change over while the window is hidden.
  backgroundThrottling: false
})

function loadPage(window: BrowserWindow): void {
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devUrl) void window.loadURL(devUrl)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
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
    webPreferences: { ...webPreferences(), additionalArguments: mini ? ['--samofon-mini'] : [] }
  })
  main = window
  if (mini) {
    floatOnTop(window, true)
    createShelf()
    watchHover(window)
  }
  window.on('closed', () => {
    main = null
    stopHover()
    destroyShelf()
  })
  window.on('hide', () => closeRack(false))
  window.on('minimize', () => closeRack(false))
  // The rack tucks away as soon as the player is dragged, rather than trailing after it.
  window.on('move', () => {
    if (!openedAt) return
    const { x, y } = window.getBounds()
    if (Math.abs(x - openedAt.x) + Math.abs(y - openedAt.y) <= 2) return
    waitForLeave = true
    closeRack(false)
  })
  // On a Mac, closing leaves Samofon playing from the menu bar.
  window.on('close', (event) => {
    if (!isMac || quitting) return
    event.preventDefault()
    window.hide()
  })
  window.on('moved', () => rememberSpot(window))
  window.once('ready-to-show', () => window.show())
  loadPage(window)
  return window
}
