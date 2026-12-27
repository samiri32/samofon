import { describe, expect, it } from 'vitest'
import { discEnded, formatTime, indexAfterRemoval, slotsForPage } from '../src/renderer/src/rack'
import type { Disc, PlaybackState } from '../src/shared/types'

const disc = (n: number): Disc => ({ uri: `spotify:album:${n}`, title: `${n}`, artist: '', kind: 'album' })
const at = (progressMs: number, change: Partial<PlaybackState> = {}): PlaybackState => ({
  contextUri: 'spotify:album:1',
  playing: true,
  title: '',
  artist: '',
  trackNumber: 1,
  progressMs,
  durationMs: 200_000,
  volume: null,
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

describe('discEnded', () => {
  const uri = 'spotify:album:1'
  it('sees a disc run out', () => {
    expect(discEnded(at(199_000), null, uri)).toBe(true)
    expect(discEnded(at(199_000), at(0, { playing: false }), uri)).toBe(true)
    expect(discEnded(at(199_000), at(500, { contextUri: null }), uri)).toBe(true)
  })
  it('ignores the next track, a pause, and other music chosen mid-track', () => {
    expect(discEnded(at(199_000), at(500), uri)).toBe(false)
    expect(discEnded(at(196_000), at(197_000, { playing: false }), uri)).toBe(false)
    expect(discEnded(at(90_000), at(500, { contextUri: 'spotify:album:2' }), uri)).toBe(false)
  })
})

it('formats time', () => expect(formatTime(151_900)).toBe('2:31'))
