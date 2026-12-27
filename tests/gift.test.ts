import { describe, expect, it } from 'vitest'
import { giftPage, readGift, writeGift, type Gift } from '../src/shared/gift'

const gift: Gift = {
  uri: 'mix:abc1',
  title: 'Road trip',
  from: 'Samir',
  note: 'Play it loud.\nThen again.',
  cover: 'data:image/jpeg;base64,AAAA',
  songs: [{ uri: 'spotify:track:t1', title: 'One', artist: 'A', imageUrl: 'https://i.scdn.co/image/x' }]
}
const changed = (change: object) => JSON.stringify({ ...JSON.parse(writeGift(gift)), ...change })

describe('gift files', () => {
  it('survive the trip', () => expect(readGift(writeGift(gift))).toEqual(gift))

  it('are refused when they are something else', () => {
    for (const bad of ['', 'null', '[]', '{}', '<html>', changed({ songs: [] }), changed({ uri: 'mix:../x' }), 'x'.repeat(2_000_001)]) {
      expect(() => readGift(bad)).toThrow()
    }
    expect(() => readGift(changed({ samofon: 2 }))).toThrow(/newer/)
  })

  it('lose anything unsafe', () => {
    const song = { title: 1, artist: 'x'.repeat(999) }
    const read = readGift(
      changed({
        cover: 'https://evil.example/track.png',
        note: 5,
        songs: [
          { ...song, uri: 'file:///etc/passwd' },
          { ...song, uri: 'spotify:track:ok', imageUrl: 'https://evil.example/.scdn.co/a' }
        ]
      })
    )
    expect(read.cover).toBeUndefined()
    expect(read.note).toBe('')
    expect(read.songs).toEqual([{ uri: 'spotify:track:ok', title: '', artist: 'x'.repeat(200), imageUrl: undefined }])
  })

  it('cannot run code from the web page', () => {
    const page = giftPage({ ...gift, title: '<script>alert(1)</script>', note: '"><img src=x onerror=alert(1)>' })
    expect(page).not.toContain('<script')
    expect(page).not.toContain('<img src=x')
    expect(page).toContain('https://open.spotify.com/track/t1')
  })
})
