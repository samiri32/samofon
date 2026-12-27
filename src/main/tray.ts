import { app, Menu, nativeImage, Tray, type NativeImage } from 'electron'
import type { PlayerCommand } from '../shared/types'

const isMac = process.platform === 'darwin'

/** Draws the disc icon: a ring with a hub, sharp on high-density screens. */
function discIcon(): NativeImage {
  const size = 36
  const pixels = Buffer.alloc(size * size * 4)
  const middle = (size - 1) / 2
  const cover = (inside: number) => Math.min(1, Math.max(0, inside + 0.5))
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x - middle, y - middle)
      const rim = Math.min(cover(15.5 - r), cover(r - 12.5))
      const hub = Math.min(cover(6.5 - r), cover(r - 2.5))
      const alpha = Math.max(rim, hub)
      // macOS recolours the black icon to suit the menu bar. Windows gets amber.
      const [blue, green, red] = isMac ? [0, 0, 0] : [43, 122, 255]
      pixels.set([blue * alpha, green * alpha, red * alpha, 255 * alpha].map(Math.round), (y * size + x) * 4)
    }
  const icon = nativeImage.createFromBitmap(pixels, { width: size, height: size, scaleFactor: 2 })
  icon.setTemplateImage(isMac)
  return icon
}

interface Actions {
  toggleMini(icon: Electron.Rectangle): void
  openFull(): void
  send(command: PlayerCommand): void
}

let tray: Tray | null = null
let song = ''
let playing = false

export function setNowPlaying(title: string, isPlaying: boolean): void {
  song = title
  playing = isPlaying
  tray?.setToolTip(title || 'Samofon')
}

export function createTray(actions: Actions): Tray {
  const icon = new Tray(discIcon())
  tray = icon
  icon.setToolTip('Samofon')
  icon.on('click', () => actions.toggleMini(icon.getBounds()))
  icon.on('right-click', () => {
    const item = (label: string, command: PlayerCommand) => ({ label, click: () => actions.send(command) })
    icon.popUpContextMenu(
      Menu.buildFromTemplate([
        ...(song ? [{ label: song, enabled: false }, { type: 'separator' as const }] : []),
        item(playing ? 'Pause' : 'Play', 'toggle'),
        item('Next Track', 'nextTrack'),
        item('Previous Track', 'previousTrack'),
        item('Next Disc', 'nextDisc'),
        item('Previous Disc', 'previousDisc'),
        { type: 'separator' },
        { label: 'Open Big Player', click: actions.openFull },
        { label: 'Quit Samofon', click: () => app.quit() }
      ])
    )
  })
  return icon
}
