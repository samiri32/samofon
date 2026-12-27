import { useEffect, useState } from 'react'
import type { Disc, Song } from '../../shared/types'
import { CoverMaker } from './CoverMaker'
import { Cover } from './Drawer'
import { GiveDisc } from './Gifts'
import { MIX_LIMIT, type Player } from './player'

interface Results {
  songs: Song[]
  albums: Disc[]
}

/** Searches songs and albums, or lists saved albums when nothing is typed. */
function useResults(search: string, attempt: number) {
  const [results, setResults] = useState<Results | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setResults(null)
    setError(null)
    const timer = window.setTimeout(
      async () => {
        const [songs, discs] = await Promise.all([
          search ? window.spotify.searchSongs(search) : null,
          search ? window.spotify.search(search) : window.spotify.library()
        ])
        if (!live) return
        if (!discs.ok) return setError(discs.error)
        if (songs && !songs.ok) return setError(songs.error)
        setResults({ songs: songs?.value ?? [], albums: discs.value.filter((disc) => disc.kind === 'album') })
      },
      search ? 450 : 0
    )
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [search, attempt])
  return { results, error }
}

function SongPick({ song, picked, onToggle }: { song: Song; picked: boolean; onToggle: () => void }) {
  return (
    <li>
      <label className="disc">
        <input type="checkbox" checked={picked} onChange={onToggle} />
        <Cover disc={{ ...song, kind: 'album' }} />
        <span className="names">
          <strong>{song.title}</strong>
          <span>{song.artist}</span>
        </span>
      </label>
    </li>
  )
}

function SongFinder({ picked, onToggle }: { picked: Song[]; onToggle: (song: Song) => void }) {
  const [query, setQuery] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [album, setAlbum] = useState<Disc | null>(null)
  const [albumSongs, setAlbumSongs] = useState<Song[] | null>(null)
  const [albumError, setAlbumError] = useState<string | null>(null)
  const search = query.trim()
  const { results, error } = useResults(search, attempt)
  const isPicked = (song: Song) => picked.some((other) => other.uri === song.uri)

  useEffect(() => {
    if (!album) return
    let live = true
    setAlbumSongs(null)
    setAlbumError(null)
    void window.spotify.discSongs(album.uri).then((result) => {
      if (!live) return
      if (result.ok) setAlbumSongs(result.value)
      else setAlbumError(result.error)
    })
    return () => {
      live = false
    }
  }, [album])

  if (album) {
    return (
      <>
        <div className="row-head">
          <span>{album.title}</span>
          <button className="link" onClick={() => setAlbum(null)}>
            Back to search
          </button>
        </div>
        {albumError && <p>{albumError}</p>}
        {!albumSongs && !albumError && <p>Loading…</p>}
        <ul>
          {albumSongs?.map((song) => (
            <SongPick key={song.uri} song={song} picked={isPicked(song)} onToggle={() => onToggle(song)} />
          ))}
        </ul>
      </>
    )
  }

  return (
    <>
      <input
        type="search"
        placeholder="Search songs and albums"
        aria-label="Search songs and albums"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {error && (
        <p>
          {error}{' '}
          <button className="link" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </button>
        </p>
      )}
      {!results && !error && <p>Loading…</p>}
      {results && results.songs.length > 0 && <div className="row-head">Songs</div>}
      <ul>
        {results?.songs.map((song) => (
          <SongPick key={song.uri} song={song} picked={isPicked(song)} onToggle={() => onToggle(song)} />
        ))}
      </ul>
      {results && results.albums.length > 0 && <div className="row-head">{search ? 'Albums' : 'Your albums'}</div>}
      <ul>
        {results?.albums.map((disc) => (
          <li key={disc.uri}>
            <button className="disc" onClick={() => setAlbum(disc)}>
              <Cover disc={disc} />
              <span className="names">
                <strong>{disc.title}</strong>
                <span>{disc.artist}</span>
              </span>
              <span className="action">Open</span>
            </button>
          </li>
        ))}
      </ul>
      {results && results.songs.length + results.albums.length === 0 && (
        <p>{search ? 'Nothing found.' : 'Search for a song or an album.'}</p>
      )}
    </>
  )
}

export function MixEditor(props: { player: Player; mix: Disc; connected: boolean; onDone: () => void }) {
  const { player, mix, connected, onDone } = props
  const [giving, setGiving] = useState(false)
  const songs = mix.songs ?? []
  const save = (next: Song[]) => player.updateMix(mix.uri, { songs: next })
  const toggle = (song: Song) => {
    const without = songs.filter((other) => other.uri !== song.uri)
    save(without.length < songs.length ? without : [...songs, song])
  }
  const swap = (index: number) => save(songs.with(index, songs[index + 1]).with(index + 1, songs[index]))

  if (giving) return <GiveDisc player={player} mix={mix} onDone={() => setGiving(false)} />

  return (
    <>
      <nav>
        <button onClick={onDone}>‹ Done</button>
        <button className="end" disabled={songs.length === 0} onClick={() => setGiving(true)}>
          Give this disc
        </button>
      </nav>
      <div className="scroll">
        <label className="field">
          Name
          <input
            value={mix.title}
            maxLength={60}
            onChange={(event) => player.updateMix(mix.uri, { title: event.target.value })}
            onBlur={() => mix.title.trim() || player.updateMix(mix.uri, { title: 'My mix' })}
          />
        </label>
        <div className="row-head">Cover</div>
        <CoverMaker cover={mix.cover} onCover={(cover) => player.updateMix(mix.uri, { cover })} />
        <div className="row-head">
          <span>
            {songs.length === 1 ? '1 song' : `${songs.length} songs`}
            {songs.length >= MIX_LIMIT && ', disc full'}
          </span>
        </div>
        <ul>
          {songs.map((song, index) => (
            <li key={song.uri}>
              <span className="disc">
                <span className="number">{index + 1}</span>
                <span className="names">
                  <strong>{song.title}</strong>
                  <span>{song.artist}</span>
                </span>
              </span>
              <button className="remove" aria-label={`Move ${song.title} up`} disabled={index === 0} onClick={() => swap(index - 1)}>
                ↑
              </button>
              <button
                className="remove"
                aria-label={`Move ${song.title} down`}
                disabled={index === songs.length - 1}
                onClick={() => swap(index)}
              >
                ↓
              </button>
              <button className="remove" aria-label={`Remove ${song.title}`} onClick={() => toggle(song)}>
                ×
              </button>
            </li>
          ))}
        </ul>
        <h2>Add songs</h2>
        {connected ? (
          <SongFinder picked={songs} onToggle={toggle} />
        ) : (
          <p>Connect Spotify first, under Add discs.</p>
        )}
      </div>
    </>
  )
}
