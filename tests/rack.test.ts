import { describe, expect, it } from 'vitest'
import { discEnded, formatTime, indexAfterMove, indexAfterRemoval, isOnDisc, slotsForPage, songIndex } from '../src/renderer/src/rack'
import type { Disc, PlaybackState } from '../src/shared/types'

const disc = (n: number): Disc => ({ uri: `spotify:album:${n}`, title: `${n}`, artist: '', kind: 'album' })
const at = (progressMs: number, change: Partial<PlaybackState> = {}): PlaybackState => ({
  contextUri: 'spotify:album:1',
  songUri: 'spotify:track:x',
  playing: true,
  title: '',
  artist: '',
  trackNumber: 1,
  progressMs,
  durationMs: 200_000,
  volume: null,
  shuffle: false,
  repeat: false,
  deviceName: null,
  ...change
})

describe('rack pages', () => {
  const rack = Array.from({ length: 8 }, (_, i) => disc(i))
  it('shows six discs and pads the last page', () => {
    expect(slotsForPage(rack, 0)).toHaveLength(6)
    expect(slotsForPage(rack, 1).map((d) => d?.title ?? null)).toEqual(['6', '7', null, null, null, null])
  })
  it('keeps pointing at the playing disc when another is removed', () => {
    expect(indexAfterRemoval(4, 2)).toBe(3)
    expect(indexAfterRemoval(4, 6)).toBe(4)
    expect(indexAfterRemoval(4, 4)).toBeNull()
  })
})

it('follows the playing disc when the rack is reordered', () => {
  const order = [0, 1, 2, 3, 4]
  for (const from of order)
    for (const to of order) {
      const moved = [...order]
      moved.splice(to, 0, ...moved.splice(from, 1))
      for (const disc of order) expect(moved[indexAfterMove(disc, from, to)!]).toBe(disc)
    }
})

describe('discEnded', () => {
  it('sees a disc run out', () => {
    expect(discEnded(at(199_000), null, false)).toBe(true)
    expect(discEnded(at(199_000), at(0, { playing: false }), true)).toBe(true)
    expect(discEnded(at(199_000), at(500, { contextUri: null }), false)).toBe(true)
  })
  it('ignores the next track, a pause, and other music chosen mid-track', () => {
    expect(discEnded(at(199_000), at(500), true)).toBe(false)
    expect(discEnded(at(196_000), at(197_000, { playing: false }), true)).toBe(false)
    expect(discEnded(at(90_000), at(500, { contextUri: 'spotify:album:2' }), false)).toBe(false)
  })
})

it('formats time', () => expect(formatTime(151_900)).toBe('2:31'))

describe('mix discs', () => {
  const songs = ['a', 'b'].map((id) => ({ uri: `spotify:track:${id}`, title: id.toUpperCase(), artist: 'Z' }))
  const mix: Disc = { uri: 'mix:1', title: 'Mix', artist: '', kind: 'mix', songs }
  const playing = (change: Partial<PlaybackState>) => at(0, { contextUri: null, ...change })
  it('recognises its songs, even under another address', () => {
    expect(songIndex(songs, playing({ songUri: 'spotify:track:b' }))).toBe(1)
    expect(isOnDisc(mix, songs, playing({ songUri: 'spotify:track:other', title: 'B', artist: 'Z' }))).toBe(true)
  })
  it('ignores other songs, and the same song played from an album', () => {
    expect(isOnDisc(mix, songs, playing({ songUri: 'spotify:track:q', title: 'Q' }))).toBe(false)
    expect(isOnDisc(mix, songs, at(0, { songUri: 'spotify:track:a' }))).toBe(false)
  })
})
