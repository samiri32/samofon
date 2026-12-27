import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Drawer } from './Drawer'
import { Player } from './player'
import { SLOTS, formatTime } from './rack'
import { PlayerScene } from './scene'

const player = new Player()

const icons = {
  previous: 'M6 5h2v14H6zM19 5v14L9 12z',
  next: 'M16 5h2v14h-2zM5 5v14l10-7z',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  stop: 'M6 6h12v12H6z',
  earlier: 'M15 5l1.6 1.6L11.2 12l5.4 5.4L15 19l-7-7z',
  later: 'M9 5L7.4 6.6l5.4 5.4-5.4 5.4L9 19l7-7z',
  turn: 'M4 7h9v10H4zm2 2v6h5V9zM15 5a6 6 0 0 1 5 6h2l-3 4-3-4h2a4 4 0 0 0-3-4z'
}

function Key(props: { label: string; icon: keyof typeof icons; onPress: () => void; disabled?: boolean; main?: boolean }) {
  return (
    <button
      className={props.main ? 'key key-main' : 'key'}
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onPress}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={icons[props.icon]} fillRule="evenodd" />
      </svg>
    </button>
  )
}

export function App() {
  const state = useSyncExternalStore(player.subscribe, player.snapshot)
  const stage = useRef<HTMLDivElement>(null)
  const scene = useRef<PlayerScene | null>(null)
  const [vertical, setVertical] = useState(() => localStorage.getItem('samofon.vertical') === 'yes')
  const [open, setOpen] = useState(false)
  const { rack, page, current, phase, track } = state
  const disc = current === null ? null : rack[current]
  const running = phase === 'playing' || phase === 'paused'

  const pressSlot = useCallback((slot: number) => {
    const { rack, page } = player.snapshot()
    const index = page * SLOTS + slot
    if (rack[index]) void player.select(index)
    else setOpen(true)
  }, [])

  useEffect(() => {
    const built = new PlayerScene(stage.current!)
    scene.current = built
    built.onSlot = pressSlot
    const detach = player.attach(built)
    return () => {
      detach()
      built.dispose()
      scene.current = null
    }
  }, [pressSlot])

  useEffect(() => {
    scene.current?.setVertical(vertical)
    localStorage.setItem('samofon.vertical', vertical ? 'yes' : 'no')
  }, [vertical])

  useEffect(() => {
    scene.current?.setLid(open)
    scene.current?.setInsets({ top: 44, bottom: 104, right: open ? 380 : 0 })
  }, [open])

  useEffect(() => {
    scene.current?.setDisplay({
      disc: current === null ? '–' : String(current + 1),
      track: track?.trackNumber ? String(track.trackNumber).padStart(2, '0') : '--',
      time: track ? formatTime(track.progressMs) : '-:--',
      title: track?.title ?? disc?.title ?? 'Samofon'
    })
  }, [current, disc, track])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return setOpen(false)
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.target instanceof HTMLInputElement) return
      if (/^[1-6]$/.test(event.key)) pressSlot(Number(event.key) - 1)
      else if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault()
        void player.toggle()
      } else if (event.key === 'ArrowRight') void player.skip(1)
      else if (event.key === 'ArrowLeft') void player.skip(-1)
      else if (event.key === 'ArrowDown' && !open) player.browse(1)
      else if (event.key === 'ArrowUp' && !open) player.browse(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pressSlot, open])

  const pages = Math.ceil(rack.length / SLOTS)

  return (
    <div className={open ? 'app drawer-open' : 'app'}>
      <div className="titlebar" />
      <div className="stage" ref={stage} />

      {state.error && (
        <div className="notice" role="alert">
          <span>{state.error}</span>
          {!state.connected && disc?.kind !== 'demo' && <button onClick={() => setOpen(true)}>Set up Spotify</button>}
          <button onClick={player.dismissError}>Dismiss</button>
        </div>
      )}

      <footer className="keypad">
        <div className="now">
          <strong>{track?.title ?? disc?.title ?? 'Pick a disc'}</strong>
          <span>
            {track ? `${track.artist} · ${disc?.title}` : disc ? disc.artist : 'Click one, or press 1 to 6'}
          </span>
        </div>
        <div className="transport">
          <Key label="Previous track" icon="previous" onPress={() => void player.skip(-1)} disabled={!running} />
          <Key
            label={phase === 'playing' ? 'Pause' : 'Play'}
            icon={phase === 'playing' ? 'pause' : 'play'}
            onPress={() => void player.toggle()}
            disabled={phase === 'changing' || rack.length === 0}
            main
          />
          <Key label="Stop" icon="stop" onPress={() => void player.stop()} disabled={phase === 'stopped'} />
          <Key label="Next track" icon="next" onPress={() => void player.skip(1)} disabled={!running} />
        </div>
        <div className="extras">
          {pages > 1 && (
            <div className="pager">
              <Key label="Earlier discs" icon="earlier" onPress={() => player.browse(-1)} disabled={page === 0} />
              <span className="pages">
                Discs {page * SLOTS + 1}–{Math.min(rack.length, (page + 1) * SLOTS)} of {rack.length}
              </span>
              <Key label="Later discs" icon="later" onPress={() => player.browse(1)} disabled={page >= pages - 1} />
            </div>
          )}
          {state.connected && (
            <input
              type="range"
              min={0}
              max={100}
              value={state.volume}
              aria-label="Volume"
              title="Volume"
              onChange={(event) => player.setVolume(Number(event.target.value))}
            />
          )}
          <Key label={vertical ? 'Lay flat' : 'Stand upright'} icon="turn" onPress={() => setVertical(!vertical)} />
          <button className="rack-button" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Close rack' : 'Open rack'}
          </button>
        </div>
      </footer>

      {open && <Drawer player={player} state={state} />}
    </div>
  )
}
