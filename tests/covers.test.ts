import { describe, expect, it } from 'vitest'
import { dressed, songCover, withCover } from '../src/renderer/src/covers'
import type { CoverTarget } from '../src/shared/group'
import type { Disc, PlaybackState } from '../src/shared/types'

const album: Disc = { uri: 'spotify:album:1', title: 'Drift', artist: 'Okta', kind: 'album', imageUrl: 'https://album' }
const song: CoverTarget = { uri: 'spotify:track:1', title: 'Drift', artist: 'Okta', of: 'song' }
const playing = (change: Partial<PlaybackState> = {}) =>
  ({ songUri: 'spotify:track:1', title: 'Drift', artist: 'Okta', imageUrl: 'https://song', ...change }) as PlaybackState
const onAlbum = withCover({}, { ...album, of: 'disc' }, 'data:album')

describe('custom covers', () => {
  it('finds a song under another address by title and artist', () => {
    const covers = withCover({}, song, 'data:song')
    expect(songCover(covers, { uri: 'spotify:track:2', title: 'drift', artist: 'Okta' })?.cover).toBe('data:song')
    expect(songCover(covers, { uri: 'spotify:track:2', title: 'Drift', artist: 'Someone else' })).toBeUndefined()
  })
  it('does not mistake an album for a song with the same name', () => {
    expect(songCover(onAlbum, song)).toBeUndefined()
  })
  it('replaces and removes a song cover saved under another address', () => {
    const covers = withCover({}, song, 'data:old')
    const other = { ...song, uri: 'spotify:track:2' }
    expect(Object.values(withCover(covers, other, 'data:new')).map(({ cover }) => cover)).toEqual(['data:new'])
    expect(withCover(covers, other, undefined)).toEqual({})
  })
  it('puts the song cover first, then the disc cover, then the original', () => {
    const both = withCover(onAlbum, song, 'data:song')
    expect(dressed(album, both, playing()).imageUrl).toBe('data:song')
    expect(dressed(album, both, playing({ songUri: 'x', title: 'Other' })).imageUrl).toBe('data:album')
    expect(dressed(album, both).imageUrl).toBe('data:album')
    expect(dressed(album, {}, playing())).toBe(album)
  })
  it('keeps showing album art as a playlist plays, unless it has its own cover', () => {
    const playlist: Disc = { ...album, uri: 'spotify:playlist:1', kind: 'playlist' }
    expect(dressed(playlist, {}, playing()).imageUrl).toBe('https://song')
    expect(dressed({ ...playlist, cover: 'data:own' }, {}, playing()).imageUrl).toBe('data:own')
  })
})
