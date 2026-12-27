import type { Disc, PlaybackState } from '../../shared/types'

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

const END_WINDOW_MS = 8000

/**
 * True when a disc ran out by itself, as opposed to someone pausing it or
 * choosing other music in Spotify. `before` is the last known position.
 */
export function discEnded(before: PlaybackState | null, now: PlaybackState | null, uri: string): boolean {
  if (!before || before.durationMs === 0) return false
  if (before.durationMs - before.progressMs > END_WINDOW_MS) return false
  if (!now || now.contextUri !== uri) return true
  return !now.playing && now.progressMs === 0
}

export function formatTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
