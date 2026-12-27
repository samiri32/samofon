import type { Disc, PlaybackState, Song } from '../../shared/types'

export const SLOTS = 6

export const pageOf = (index: number) => Math.floor(index / SLOTS)
export const slotOf = (index: number) => index % SLOTS

/** The six discs on show for a page of the rack, padded with empty slots. */
export function slotsForPage(rack: Disc[], page: number): (Disc | null)[] {
  return Array.from({ length: SLOTS }, (_, slot) => rack[page * SLOTS + slot] ?? null)
}

/** Where the playing disc ends up once the disc at `removed` is taken out. */
export function indexAfterRemoval(current: number | null, removed: number): number | null {
  if (current === null || current === removed) return null
  return current > removed ? current - 1 : current
}

/**
 * Where a song sits on a mix disc, or -1. Spotify may swap a song for the same
 * recording under another address, so a matching title and artist also counts.
 */
export function songIndex(songs: Song[], now: PlaybackState): number {
  const exact = songs.findIndex((song) => song.uri === now.songUri)
  if (exact >= 0) return exact
  return songs.findIndex((song) => song.title === now.title && song.artist === now.artist)
}

/** Whether Spotify is on this disc. `songs` is what the mix held when it started. */
export function isOnDisc(disc: Disc, songs: Song[], now: PlaybackState): boolean {
  if (disc.kind === 'mix') return now.contextUri === null && songIndex(songs, now) >= 0
  return now.contextUri === disc.uri
}

/** Where a disc ends up when the one at `from` is moved to `to`. */
export function indexAfterMove(index: number | null, from: number, to: number): number | null {
  if (index === null) return null
  if (index === from) return to
  if (from < index && index <= to) return index - 1
  if (to <= index && index < from) return index + 1
  return index
}

const END_WINDOW_MS = 8000

/**
 * True when a disc ran out by itself, as opposed to someone pausing it or
 * choosing other music in Spotify. `before` is the last known position.
 */
export function discEnded(before: PlaybackState | null, now: PlaybackState | null, onDisc: boolean): boolean {
  if (!before || before.durationMs === 0) return false
  if (before.durationMs - before.progressMs > END_WINDOW_MS) return false
  if (!now || !onDisc) return true
  return !now.playing && now.progressMs === 0
}

export function formatTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
