import { useEffect, useState } from 'react'
import type { Disc, Song } from '../../shared/types'
import { demoSongs } from './demo'
import type { Player, PlayerState } from './player'

function useSongs(disc: Disc | null, attempt: number) {
  const [songs, setSongs] = useState<Song[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setError(null)
    if (!disc) return setSongs([])
    if (disc.kind === 'demo') return setSongs(demoSongs(disc.uri))
    if (disc.kind === 'mix') return setSongs(disc.songs ?? [])
    let live = true
    setSongs(null)
    void window.spotify.discSongs(disc.uri).then((result) => {
      if (!live) return
      if (result.ok) setSongs(result.value)
      else setError(result.error)
    })
    return () => {
      live = false
    }
  }, [disc?.uri, disc?.songs, attempt])
  return { songs, error }
}

/** What is on the current disc, with shuffle and repeat. */
export function Songs({ player, state }: { player: Player; state: PlayerState }) {
  const { rack, current, track, shuffle, repeat } = state
  const disc = current === null ? null : rack[current]
  const [attempt, setAttempt] = useState(0)
  const { songs, error } = useSongs(disc, attempt)
  if (!disc || current === null) return <p>Play a disc to see its songs.</p>

  const isSecret = (song: Song) => disc.gift !== undefined && !disc.gift.heard.includes(song.uri)
  const isPlaying = (song: Song) =>
    track !== null && (song.uri === track.songUri || (song.title === track.title && song.artist === track.artist))

  return (
    <>
      <div className="toggles">
        <button aria-pressed={shuffle} disabled={disc.kind === 'demo'} onClick={() => void player.setShuffle(!shuffle)}>
          Shuffle
        </button>
        <button aria-pressed={repeat} onClick={() => void player.setRepeat(!repeat)}>
          Repeat disc
        </button>
      </div>
      <div className="row-head">{disc.title}</div>
      {disc.gift && disc.note && <p className="note">{disc.note}</p>}
      {error && (
        <p>
          {error}{' '}
          <button className="link" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </button>
        </p>
      )}
      {!songs && !error && <p>Loading…</p>}
      <ul>
        {songs?.map((song, index) => (
          <li key={`${song.uri} ${index}`} className={isPlaying(song) ? 'current' : undefined}>
            <button className="disc" onClick={() => void player.select(current, song.uri)}>
              <span className="number">{index + 1}</span>
              <span className="names">
                <strong>{isSecret(song) ? 'A surprise' : song.title}</strong>
                <span>{isSecret(song) ? 'Shown once it plays' : song.artist}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
