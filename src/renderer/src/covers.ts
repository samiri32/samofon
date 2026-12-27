import { sameTarget, type CoverTarget } from '../../shared/group'
import type { Disc, PlaybackState, Song } from '../../shared/types'

/** A cover someone chose or drew, as a data URL. */
export interface CustomCover extends CoverTarget {
  cover: string
  /** The friend who made it. */
  from?: string
}

/** Custom covers by the address of their disc or song. */
export type Covers = Record<string, CustomCover>

type Named = Pick<Song, 'title' | 'artist'> & { uri: string | null }

/**
 * The cover made for a song. Spotify lists one recording under several
 * addresses, so a matching title and artist also counts.
 */
export function songCover(covers: Covers, song: Named): CustomCover | undefined {
  const exact = song.uri ? covers[song.uri] : undefined
  if (exact?.of === 'song') return exact
  const target: CoverTarget = { uri: song.uri ?? '', title: song.title, artist: song.artist, of: 'song' }
  return Object.values(covers).find((other) => sameTarget(other, target))
}

/** Adds a cover, or takes it away when `cover` is undefined. */
export function withCover(covers: Covers, target: CoverTarget, cover: string | undefined, from?: string): Covers {
  const next = { ...covers }
  const old = target.of === 'song' ? songCover(covers, target)?.uri : target.uri
  if (old) delete next[old]
  if (cover) next[target.uri] = { uri: target.uri, title: target.title, artist: target.artist, of: target.of, cover, from }
  return next
}

/**
 * The disc with the picture it should wear: the playing song's own cover, then
 * the disc's own, then for playlists and mixes the playing song's album art.
 */
export function dressed(disc: Disc, covers: Covers, track: PlaybackState | null = null): Disc {
  const song = track ? songCover(covers, { uri: track.songUri, title: track.title, artist: track.artist }) : undefined
  const changing = disc.kind === 'playlist' || disc.kind === 'mix'
  const imageUrl =
    song?.cover ?? disc.cover ?? covers[disc.uri]?.cover ?? (changing ? track?.imageUrl : undefined) ?? disc.imageUrl
  return imageUrl === disc.imageUrl ? disc : { ...disc, imageUrl }
}

// Covers are kept in IndexedDB, because the storage the rack uses fills up after a few dozen pictures.

const STORE = 'covers'
let opened: Promise<IDBDatabase> | null = null

const finished = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

function database(): Promise<IDBDatabase> {
  if (!opened) {
    const request = indexedDB.open('samofon', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'uri' })
    opened = finished(request)
    opened.catch(() => (opened = null))
  }
  return opened
}

export async function loadCovers(): Promise<Covers> {
  const store = (await database()).transaction(STORE).objectStore(STORE)
  const all = (await finished(store.getAll())) as CustomCover[]
  return Object.fromEntries(all.map((cover) => [cover.uri, cover]))
}

/** Writes only what differs between the two. */
export async function saveCovers(before: Covers, after: Covers): Promise<void> {
  const transaction = (await database()).transaction(STORE, 'readwrite')
  const store = transaction.objectStore(STORE)
  for (const uri of Object.keys(before)) if (!after[uri]) store.delete(uri)
  for (const cover of Object.values(after)) if (before[cover.uri] !== cover) store.put(cover)
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}
