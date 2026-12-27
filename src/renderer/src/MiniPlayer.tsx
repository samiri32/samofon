import { Cover } from './Drawer'
import { Key } from './Key'
import type { Player, PlayerState } from './player'
import { Seek } from './Seek'

/** The small window that floats above other apps. Drag it by any empty part. */
export function MiniPlayer({ player, state, onExpand }: { player: Player; state: PlayerState; onExpand: () => void }) {
  const { rack, current, phase, track, error } = state
  const disc = current === null ? null : rack[current]
  const running = phase === 'playing' || phase === 'paused'
  // Playlists and mixes wear the current song's cover, as on the big player.
  const songCover = !disc?.cover && (disc?.kind === 'playlist' || disc?.kind === 'mix') ? track?.imageUrl : undefined
  const detail = error ?? (track ? track.artist : disc ? disc.artist : 'Press play to start')

  return (
    <section className="mini" aria-label="Mini player">
      <Seek player={player} track={track} />
      <div className={phase === 'playing' ? 'mini-disc spinning' : 'mini-disc'}>
        {disc && <Cover key={disc.uri} disc={{ ...disc, imageUrl: songCover ?? disc.imageUrl }} />}
      </div>
      <div className="mini-body">
        <div className="mini-head">
          <div className="now" title={detail}>
            <strong>{track?.title ?? disc?.title ?? 'Samofon'}</strong>
            <span role={error ? 'alert' : undefined}>{detail}</span>
          </div>
          <Key label="Open the big player" icon="expand" onPress={onExpand} />
        </div>
        <div className="mini-keys">
          <Key label="Previous track" icon="previous" onPress={() => void player.skip(-1)} disabled={!running} />
          <Key
            label={phase === 'playing' ? 'Pause' : 'Play'}
            icon={phase === 'playing' ? 'pause' : 'play'}
            onPress={() => void player.toggle()}
            disabled={phase === 'changing' || rack.length === 0}
          />
          <Key label="Next track" icon="next" onPress={() => void player.skip(1)} disabled={!running} />
          <div className="mini-changer">
            <Key label="Previous disc" icon="earlier" onPress={() => void player.skipDisc(-1)} disabled={!current} />
            <span>
              Disc {current === null ? '–' : current + 1}/{rack.length}
            </span>
            <Key
              label="Next disc"
              icon="later"
              onPress={() => void player.skipDisc(1)}
              disabled={rack.length === 0 || (current !== null && current >= rack.length - 1)}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
