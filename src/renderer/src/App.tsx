import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { readGift, type Gift } from '../../shared/gift'
import type { Result } from '../../shared/types'
import { Drawer } from './Drawer'
import { finishes, loadLook, saveLook } from './finishes'
import { friends } from './friends'
import { GiftCard } from './Gifts'
import { Key } from './Key'
import { MiniPlayer } from './MiniPlayer'
import { Player } from './player'
import { SLOTS, formatTime } from './rack'
import { PlayerScene } from './scene'
import { Seek } from './Seek'
import { setSounds } from './sound'

const player = new Player()

export function App() {
  const state = useSyncExternalStore(player.subscribe, player.snapshot)
  const stage = useRef<HTMLDivElement>(null)
  const scene = useRef<PlayerScene | null>(null)
  const [vertical, setVertical] = useState(() => localStorage.getItem('samofon.vertical') === 'yes')
  const [open, setOpen] = useState(false)
  const [mini, setMini] = useState(window.appWindow.startsMini)
  const [gift, setGift] = useState<Gift | null>(null)
  const [look, setLook] = useState(loadLook)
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
      if (event.key === 'Escape') return gift ? setGift(null) : setOpen(false)
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (gift || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (/^[1-6]$/.test(event.key)) pressSlot(Number(event.key) - 1)
      else if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault()
        void player.toggle()
      } else if (event.key === 'ArrowRight') void player.skip(1)
      else if (event.key === 'ArrowLeft') void player.skip(-1)
      else if (event.key === 'ArrowDown' && mini) void player.skipDisc(1)
      else if (event.key === 'ArrowUp' && mini) void player.skipDisc(-1)
      else if (event.key === 'ArrowDown' && !open) player.browse(1)
      else if (event.key === 'ArrowUp' && !open) player.browse(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pressSlot, open, mini, gift])

  useEffect(() => {
    scene.current?.setFinish(finishes[look.finish], look.matchWall)
    setSounds(look.sounds)
    saveLook(look)
  }, [look])

  useEffect(() => scene.current?.setDrawing(!mini), [mini])

  useEffect(() => {
    const stopMini = window.appWindow.onMini((next) => {
      setOpen(false)
      setMini(next)
    })
    const stopCommands = window.appWindow.onCommand((command) => {
      if (command === 'toggle') void player.toggle()
      else if (command === 'nextTrack') void player.skip(1)
      else if (command === 'previousTrack') void player.skip(-1)
      else void player.skipDisc(command === 'nextDisc' ? 1 : -1)
    })
    return () => {
      stopMini()
      stopCommands()
    }
  }, [])

  // Friends share covers at any time, so look again whenever the app or its rack comes up.
  useEffect(() => {
    void friends.refresh()
    window.addEventListener('focus', friends.refresh)
    return () => window.removeEventListener('focus', friends.refresh)
  }, [open])

  const showGift = useCallback((result: Result<Gift | null>) => {
    if (!result.ok) player.fail(result.error)
    else if (result.value) setGift(result.value)
  }, [])

  useEffect(() => {
    void window.gifts.waiting().then((result) => result && showGift(result))
    return window.gifts.onOpened(showGift)
  }, [showGift])

  const dropGift = async (file: File | undefined) => {
    if (!file) return
    try {
      setGift(readGift(await file.text()))
    } catch (error) {
      player.fail(error instanceof Error ? error.message : 'That disc could not be opened.')
    }
  }

  const song = track ? `${track.title} – ${track.artist}` : ''
  const onSpotify = phase === 'playing' && disc !== null && disc.kind !== 'demo'
  const contextUri = disc?.kind === 'mix' ? null : (disc?.uri ?? null)
  useEffect(() => {
    void window.appWindow.nowPlaying({
      title: song,
      playing: phase === 'playing',
      spotify: onSpotify ? { contextUri } : null
    })
  }, [song, phase, onSpotify, contextUri])

  const switchMini = async (next: boolean) => {
    setOpen(false)
    // Shrink the contents first and grow them last, so neither is seen cut off.
    if (next) setMini(true)
    await window.appWindow.setMini(next)
    if (!next) setMini(false)
  }

  const pages = Math.ceil(rack.length / SLOTS)

  return (
    <div className={mini ? 'app is-mini' : open ? 'app drawer-open' : 'app'}
      onDragOver={(event) => event.dataTransfer.types.includes('Files') && event.preventDefault()}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        void dropGift(event.dataTransfer.files[0])
      }}
    >
      {mini && <MiniPlayer player={player} state={state} onExpand={() => void switchMini(false)} />}
      <div className="titlebar" />
      {window.spotify.platform !== 'darwin' && (
        <div className="window-buttons">
          <button aria-label="Minimize" onClick={() => void window.appWindow.minimize()}>
            –
          </button>
          <button aria-label="Maximize" onClick={() => void window.appWindow.maximize()}>
            □
          </button>
          <button aria-label="Close" onClick={() => void window.appWindow.close()}>
            ×
          </button>
        </div>
      )}
      <div className="stage" ref={stage} />

      {state.error && (
        <div className="notice" role="alert">
          <span>{state.error}</span>
          {!state.connected && disc?.kind !== 'demo' && <button onClick={() => setOpen(true)}>Set up Spotify</button>}
          <button onClick={player.dismissError}>Dismiss</button>
        </div>
      )}

      <footer className="keypad">
        <Seek player={player} track={track} />
        <div className="now">
          <strong>{track?.title ?? disc?.title ?? 'Pick a disc'}</strong>
          <span>
            {track ? `${formatTime(track.progressMs)} / ${formatTime(track.durationMs)} · ${track.artist} · ${disc?.title}` : disc ? disc.artist : 'Click one, or press 1 to 6'}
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
          <Key label="Mini player" icon="shrink" onPress={() => void switchMini(true)} />
          <Key label={vertical ? 'Lay flat' : 'Stand upright'} icon="turn" onPress={() => setVertical(!vertical)} />
          <button className="rack-button" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Close rack' : 'Open rack'}
          </button>
        </div>
      </footer>

      {open && <Drawer player={player} state={state} look={look} onLook={setLook} onOpenGift={() => void window.gifts.choose().then(showGift)} />}
      {gift && !mini && (
        <GiftCard
          gift={gift}
          owned={rack.some((disc) => disc.uri === gift.uri)}
          onClose={() => setGift(null)}
          onAdd={(play) => {
            const index = player.receive(gift)
            setGift(null)
            if (play) void player.select(index)
          }}
        />
      )}
    </div>
  )
}
