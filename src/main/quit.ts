import { app, powerMonitor } from 'electron'
import { pause, playback } from './spotify'

const PATIENCE_MS = 2500

/** What a Samofon disc is playing on Spotify right now, if anything. */
let playing: { contextUri: string | null } | null = null
let finished = false
let shuttingDown = false

export const setPlaying = (now: { contextUri: string | null } | null) => (playing = now)

/** Pauses only our own music, not something chosen in Spotify since. */
async function hush(expected: string | null): Promise<void> {
  const now = await playback()
  if (now?.playing && now.contextUri === expected) await pause()
}

/** Quitting switches the player off, so its music stops too. */
export function pauseOnQuit(): void {
  // Holding up a quit here would cancel the whole shutdown or log out.
  powerMonitor.on('shutdown', () => (shuttingDown = true))
  app.on('before-quit', (event) => {
    if (finished || !playing) return
    const { contextUri } = playing
    const done = hush(contextUri).catch(() => undefined)
    if (shuttingDown) return
    event.preventDefault()
    void Promise.race([done, new Promise((resolve) => setTimeout(resolve, PATIENCE_MS))]).then(() => {
      finished = true
      app.quit()
    })
  })
}
