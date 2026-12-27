import { useEffect } from 'react'
import { DiscFace, rackWidth } from './MiniRack'
import { Key } from './Key'
import type { Player, PlayerState } from './player'
import { Seek } from './Seek'

/**
 * The small window that floats above other apps: the current disc with its keys
 * under it. Hovering rolls the rack's discs out beside it, in a window of their own.
 * Drag it by any empty part.
 */
export function MiniPlayer({ player, state, onExpand }: { player: Player; state: PlayerState; onExpand: () => void }) {
  const { rack, current, phase, track, error } = state
  const disc = current === null ? null : rack[current]
  const running = phase === 'playing' || phase === 'paused'
  // Playlists and mixes wear the current song's cover, as on the big player.
  const songCover = !disc?.cover && (disc?.kind === 'playlist' || disc?.kind === 'mix') ? track?.imageUrl : undefined
  const name = track ? `${track.title} – ${track.artist}` : disc ? `${disc.title} – ${disc.artist}` : 'Samofon'

  useEffect(() => {
    void window.appWindow.setRackContents({
      discs: rack.map(({ uri, title, artist, kind, imageUrl }) => ({ uri, title, artist, kind, imageUrl })),
      current,
      changing: phase === 'changing',
      width: rackWidth(rack.length)
    })
  }, [rack, current, phase === 'changing'])

  useEffect(
    () =>
      window.appWindow.onPickDisc((index) => {
        const { rack, current } = player.snapshot()
        if (rack[index] && index !== current) void player.select(index)
      }),
    [player]
  )

  return (
    <section className="mini" aria-label="Mini player">
      <div className="mini-strip">
        <div className="mini-disc" title={error ?? name}>
          <DiscFace disc={disc && { ...disc, imageUrl: songCover ?? disc.imageUrl }} spinning={phase === 'playing'} />
          {error && <span className="mini-alert" role="alert" aria-label={error} />}
        </div>
        <div className="mini-keys">
          <Key label="Previous track" icon="previous" onPress={() => void player.skip(-1)} disabled={!running} />
          <Key
            label={phase === 'playing' ? 'Pause' : 'Play'}
            icon={phase === 'playing' ? 'pause' : 'play'}
            onPress={() => void player.toggle()}
            disabled={phase === 'changing' || rack.length === 0}
            main
          />
          <Key label="Next track" icon="next" onPress={() => void player.skip(1)} disabled={!running} />
          <Key label="Open the big player" icon="expand" onPress={onExpand} />
        </div>
        <Seek player={player} track={track} />
      </div>
    </section>
  )
}
