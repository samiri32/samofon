import { shell } from 'electron'
import type { Disc, PlaybackState, PlayTarget, Song } from '../shared/types'
import { accessToken } from './auth'

const API = 'https://api.spotify.com/v1'
let blockedUntil = 0
/** Waits before asking again when Spotify's servers fail for a moment. */
const RETRY_DELAYS_MS = [500, 1500, 3000]

interface Image {
  url: string
  width: number | null
}
interface ApiAlbum {
  uri: string
  name: string
  images: Image[] | null
  artists: { name: string }[]
}
interface ApiTrack {
  uri: string
  name: string
  artists: { name: string }[]
  album?: { images: Image[] | null }
}
interface ApiPlaylist {
  uri: string
  name: string
  images: Image[] | null
  owner: { display_name: string | null }
}
interface ApiDevice {
  id: string | null
  is_active: boolean
  is_restricted: boolean
  type: string
}
interface ApiPlayback {
  is_playing: boolean
  progress_ms: number | null
  shuffle_state?: boolean
  repeat_state?: 'off' | 'track' | 'context'
  context: { uri: string } | null
  device: { name: string; volume_percent: number | null } | null
  item: {
    uri: string
    name: string
    duration_ms: number
    track_number?: number
    artists?: { name: string }[]
    album?: { images: Image[] | null }
  } | null
}

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    message: string
  ) {
    super(message)
  }
}

function describe(status: number, reason: string, message: string): string {
  if (reason === 'PREMIUM_REQUIRED' || /premium/i.test(message)) return 'Spotify Premium is needed to control playback.'
  if (reason === 'NO_ACTIVE_DEVICE') return 'Open Spotify on this computer, then try again.'
  if (status >= 500) return `Spotify is having trouble right now (${status}).`
  if (/not registered/i.test(message)) {
    return 'This Spotify account is not on the guest list yet. Ask whoever gave you Samofon to add it.'
  }
  if (status === 403) return `Spotify did not allow that${message ? `: ${message}` : '.'}`
  return `Spotify returned an error (${status}${message ? `: ${message}` : ''}).`
}

async function request<T>(method: string, path: string, body?: unknown, retried = false, attempt = 0): Promise<T | null> {
  const wait = blockedUntil - Date.now()
  if (wait > 0) throw new ApiError(429, 'RATE_LIMITED', `Spotify asked us to wait ${Math.ceil(wait / 1000)} seconds.`)
  const response = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${await accessToken(retried)}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(12_000)
  })
  if (response.status === 401 && !retried) return request(method, path, body, true, attempt)
  // Only reads are repeated: a skip or play that did get through must not run twice.
  if (response.status >= 500 && method === 'GET' && attempt < RETRY_DELAYS_MS.length) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]))
    return request(method, path, body, retried, attempt + 1)
  }
  const text = await response.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // Some player commands answer with a plain-text id.
  }
  if (response.ok) return data as T | null
  if (response.status === 429) {
    const seconds = Number(response.headers.get('retry-after')) || 30
    blockedUntil = Date.now() + seconds * 1000
    throw new ApiError(429, 'RATE_LIMITED', `Spotify asked us to wait ${seconds} seconds.`)
  }
  const error = (data as { error?: { message?: string; reason?: string } } | null)?.error
  const reason = error?.reason ?? ''
  throw new ApiError(response.status, reason, describe(response.status, reason, error?.message ?? (data === null ? text.slice(0, 200) : '')))
}

const cover = (images: Image[] | null) => images?.[0]?.url

const albumDisc = (album: ApiAlbum): Disc => ({
  uri: album.uri,
  title: album.name,
  artist: album.artists.map((artist) => artist.name).join(', '),
  kind: 'album',
  imageUrl: cover(album.images)
})

const playlistDisc = (playlist: ApiPlaylist): Disc => ({
  uri: playlist.uri,
  title: playlist.name,
  artist: playlist.owner.display_name ?? 'Playlist',
  kind: 'playlist',
  imageUrl: cover(playlist.images)
})

export async function library(): Promise<Disc[]> {
  const [albums, playlists] = await Promise.allSettled([
    request<{ items: { album: ApiAlbum }[] }>('GET', '/me/albums?limit=50'),
    request<{ items: (ApiPlaylist | null)[] }>('GET', '/me/playlists?limit=50')
  ])
  // One half failing should not hide the other.
  if (albums.status === 'rejected' && playlists.status === 'rejected') throw albums.reason
  const savedAlbums = albums.status === 'fulfilled' ? albums.value?.items : null
  const savedPlaylists = playlists.status === 'fulfilled' ? playlists.value?.items : null
  return [
    ...(savedAlbums ?? []).map((item) => albumDisc(item.album)),
    ...(savedPlaylists ?? []).filter((item) => item !== null).map(playlistDisc)
  ]
}

export async function search(query: string): Promise<Disc[]> {
  const params = new URLSearchParams({ q: query, type: 'album,playlist', limit: '10' })
  const found = await request<{
    albums?: { items: (ApiAlbum | null)[] }
    playlists?: { items: (ApiPlaylist | null)[] }
  }>('GET', `/search?${params}`)
  return [
    ...(found?.albums?.items ?? []).filter((item) => item !== null).map(albumDisc),
    ...(found?.playlists?.items ?? []).filter((item) => item !== null).map(playlistDisc)
  ]
}

const names = (artists: { name: string }[]) => artists.map((artist) => artist.name).join(', ')

export async function searchSongs(query: string): Promise<Song[]> {
  const params = new URLSearchParams({ q: query, type: 'track', limit: '10' })
  const found = await request<{ tracks?: { items: (ApiTrack | null)[] } }>('GET', `/search?${params}`)
  return (found?.tracks?.items ?? [])
    .filter((item) => item !== null)
    .map((item) => ({ uri: item.uri, title: item.name, artist: names(item.artists), imageUrl: cover(item.album?.images ?? null) }))
}

async function albumSongs(uri: string): Promise<Song[]> {
  const id = /^spotify:album:([A-Za-z0-9]+)$/.exec(uri)?.[1]
  if (!id) throw new Error('That album could not be opened.')
  const album = await request<ApiAlbum & { tracks: { items: ApiTrack[]; total: number } }>('GET', `/albums/${id}`)
  if (!album) return []
  const tracks = [...album.tracks.items]
  while (tracks.length < album.tracks.total) {
    const page = await request<{ items: ApiTrack[] }>('GET', `/albums/${id}/tracks?limit=50&offset=${tracks.length}`)
    if (!page?.items.length) break
    tracks.push(...page.items)
  }
  return tracks.map((item) => ({ uri: item.uri, title: item.name, artist: names(item.artists), imageUrl: cover(album.images) }))
}

const PLAYLIST_SONGS = 200

async function playlistSongs(id: string): Promise<Song[]> {
  type Entry = { item?: ApiTrack | null; track?: ApiTrack | null }
  const songs: Song[] = []
  try {
    for (let offset = 0; offset < PLAYLIST_SONGS; offset += 50) {
      const page = await request<{ items?: Entry[]; next: string | null }>('GET', `/playlists/${id}/items?limit=50&offset=${offset}`)
      for (const entry of page?.items ?? []) {
        const song = entry.item ?? entry.track
        // Podcast episodes and files from someone's computer cannot be picked.
        if (!song?.uri.startsWith('spotify:track:')) continue
        songs.push({ uri: song.uri, title: song.name, artist: names(song.artists), imageUrl: cover(song.album?.images ?? null) })
      }
      if (!page?.next) break
    }
  } catch (error) {
    if (!(error instanceof ApiError) || (error.status !== 403 && error.status !== 404)) throw error
    throw new Error('Spotify only shares the song list of your own playlists. This one still plays as usual.')
  }
  return songs
}

export async function discSongs(uri: string): Promise<Song[]> {
  const playlist = /^spotify:playlist:([A-Za-z0-9]+)$/.exec(uri)?.[1]
  return playlist ? playlistSongs(playlist) : albumSongs(uri)
}

/** Loads cover art here so the window itself never needs network access. */
export async function image(url: string): Promise<string> {
  const { protocol, hostname } = new URL(url)
  if (protocol !== 'https:' || !/\.(scdn\.co|spotifycdn\.com)$/.test(hostname)) {
    throw new Error('That cover image is not hosted by Spotify.')
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) })
  const type = response.headers.get('content-type') ?? ''
  if (!response.ok || !type.startsWith('image/')) throw new Error('The cover image could not be loaded.')
  return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`
}

export async function playback(): Promise<PlaybackState | null> {
  const state = await request<ApiPlayback>('GET', '/me/player')
  if (!state) return null
  return {
    contextUri: state.context?.uri ?? null,
    songUri: state.item?.uri ?? null,
    playing: state.is_playing,
    title: state.item?.name ?? '',
    artist: state.item?.artists?.map((artist) => artist.name).join(', ') ?? '',
    imageUrl: cover(state.item?.album?.images ?? null),
    trackNumber: state.item?.track_number ?? null,
    progressMs: state.progress_ms ?? 0,
    durationMs: state.item?.duration_ms ?? 0,
    volume: state.device?.volume_percent ?? null,
    shuffle: state.shuffle_state ?? false,
    repeat: (state.repeat_state ?? 'off') !== 'off',
    deviceName: state.device?.name ?? null
  }
}

async function findDevice(): Promise<string | null> {
  const devices = (await request<{ devices: ApiDevice[] }>('GET', '/me/player/devices'))?.devices ?? []
  const usable = devices.filter((device) => device.id && !device.is_restricted)
  const best =
    usable.find((device) => device.is_active) ?? usable.find((device) => device.type === 'Computer') ?? usable[0]
  return best?.id ?? null
}

/** Uses the active Spotify device, opening the Spotify app when there is none. */
async function requireDevice(): Promise<string> {
  let device = await findDevice()
  if (device) return device
  await shell.openExternal('spotify:').catch(() => undefined)
  for (let attempt = 0; attempt < 8 && !device; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    device = await findDevice()
  }
  if (!device) throw new Error('Open Spotify on this computer, then try again.')
  return device
}

/** Spotify resumes where a disc was left unless it is told where to start. */
function startOf(target: PlayTarget): object {
  const { startAt } = target
  if (startAt !== undefined && !/^spotify:track:[A-Za-z0-9]+$/.test(startAt)) throw new Error('That song cannot be played on Spotify.')
  if ('contextUri' in target && /^spotify:(album|playlist):[A-Za-z0-9]+$/.test(target.contextUri)) {
    return { context_uri: target.contextUri, offset: startAt ? { uri: startAt } : { position: 0 }, position_ms: 0 }
  }
  if ('songUris' in target && target.songUris.length && target.songUris.every((uri) => /^spotify:track:[A-Za-z0-9]+$/.test(uri))) {
    const position = startAt ? Math.max(0, target.songUris.indexOf(startAt)) : 0
    return { uris: target.songUris, offset: { position }, position_ms: 0 }
  }
  throw new Error('That disc cannot be played on Spotify.')
}

export async function play(target?: PlayTarget): Promise<void> {
  const body = target && startOf(target)
  const device = await requireDevice()
  await request('PUT', `/me/player/play?device_id=${encodeURIComponent(device)}`, body)
}

export async function pause(): Promise<void> {
  try {
    await request('PUT', '/me/player/pause')
  } catch (error) {
    // Already paused, or nothing is active: either way it is silent.
    if (error instanceof ApiError && (error.status === 404 || /restriction/i.test(error.message))) return
    throw error
  }
}

export const next = () => request('POST', '/me/player/next').then(() => undefined)
export const previous = () => request('POST', '/me/player/previous').then(() => undefined)

export async function volume(percent: number): Promise<void> {
  const value = Math.round(Math.min(100, Math.max(0, Number(percent) || 0)))
  await request('PUT', `/me/player/volume?volume_percent=${value}`)
}

export async function seek(ms: number): Promise<void> {
  await request('PUT', `/me/player/seek?position_ms=${Math.max(0, Math.round(Number(ms) || 0))}`)
}

export async function shuffle(on: boolean): Promise<void> {
  await request('PUT', `/me/player/shuffle?state=${on === true}`)
}

export async function repeat(on: boolean): Promise<void> {
  await request('PUT', `/me/player/repeat?state=${on === true ? 'context' : 'off'}`)
}
