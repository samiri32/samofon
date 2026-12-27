import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Disc } from '../../shared/types'
import { Cover } from './Drawer'
import { Key } from './Key'
import type { Player, PlayerState } from './player'
import { Seek } from './Seek'

/** Must match .mini-rack in styles.css: disc size plus the gap between discs. */
const DISC = 104
const GAP = 10
const EMPTY_WIDTH = 170

/** A cover worn as a disc: a silver hub and centre hole, as on the rack. */
function DiscFace({ disc, spinning }: { disc: Pick<Disc, 'kind' | 'uri' | 'imageUrl'> | null; spinning?: boolean }) {
  return <span className={spinning ? 'disc-face spinning' : 'disc-face'}>{disc && <Cover key={disc.uri} disc={disc} />}</span>
}

/**
 * The small window that floats above other apps: the current disc with its keys
 * under it. Hovering grows the window so the rack's discs roll out beside it.
 * Drag it by any empty part.
 */
export function MiniPlayer({ player, state, onExpand }: { player: Player; state: PlayerState; onExpand: () => void }) {
  const { rack, current, phase, track, error } = state
  const disc = current === null ? null : rack[current]
  const running = phase === 'playing' || phase === 'paused'
  // Playlists and mixes wear the current song's cover, as on the big player.
  const songCover = !disc?.cover && (disc?.kind === 'playlist' || disc?.kind === 'mix') ? track?.imageUrl : undefined
  const name = track ? `${track.title} – ${track.artist}` : disc ? `${disc.title} – ${disc.artist}` : 'Samofon'
  const [shelf, setShelf] = useState({ open: false, left: true })
  const row = useRef<HTMLDivElement>(null)

  useEffect(() => window.appWindow.onRack(setShelf), [])

  useEffect(() => {
    void window.appWindow.setRackWidth(rack.length ? rack.length * (DISC + GAP) + GAP : EMPTY_WIDTH)
  }, [rack.length])

  // Start with the discs nearest the player in view, which is the end of the row when it opens leftward.
  useLayoutEffect(() => {
    const element = row.current
    if (!shelf.open || !element) return
    const track = element.firstElementChild as HTMLElement | null
    element.scrollLeft = shelf.left && track ? Math.max(0, track.offsetWidth - element.clientWidth) : 0
  }, [shelf])

  const pick = (index: number) => {
    void window.appWindow.closeRack()
    if (index !== current) void player.select(index)
  }

  const classes = ['mini', shelf.left ? 'grows-left' : 'grows-right', shelf.open ? 'rack-out' : ''].join(' ')
  return (
    <section className={classes} aria-label="Mini player">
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
      <div
        className="mini-rack"
        ref={row}
        inert={!shelf.open}
        aria-label="Rack"
        onWheel={(event) => {
          if (row.current) row.current.scrollLeft += event.deltaX + event.deltaY
        }}
      >
        {rack.length === 0 ? (
          <p className="mini-note">No discs yet. Open the big player to add some.</p>
        ) : (
          <div className="mini-row">
            {rack.map((item, index) => {
              // How far this disc sits from the player, which sets how far it rolls and when.
              const away = shelf.left ? rack.length - 1 - index : index
              return (
                <button
                  key={item.uri}
                  className={index === current ? 'mini-slot current' : 'mini-slot'}
                  style={{ '--away': away } as CSSProperties}
                  title={`${index + 1}. ${item.title} – ${item.artist}`}
                  aria-label={`Play disc ${index + 1}, ${item.title}`}
                  aria-current={index === current ? 'true' : undefined}
                  disabled={phase === 'changing'}
                  onClick={() => pick(index)}
                >
                  <DiscFace disc={item} />
                  <span className="mini-number">{index + 1}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
