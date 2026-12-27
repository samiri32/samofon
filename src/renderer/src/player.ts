import type { Gift } from '../../shared/gift'
import type { CoverTarget } from '../../shared/group'
import type { Disc, PlaybackState, PlayTarget, Result, Song } from '../../shared/types'
import { dressed, loadCovers, saveCovers, withCover, type Covers } from './covers'
import { demoRack, demoTracks } from './demo'
import { discEnded, indexAfterMove, indexAfterRemoval, isOnDisc, pageOf, songIndex, SLOTS, slotOf, slotsForPage } from './rack'

export type Phase = 'stopped' | 'changing' | 'playing' | 'paused'

/** Pause after some minutes, or stop when the disc ends. */
export interface Sleep {
  after: number | 'disc'
  at: number | null
}

export interface PlayerState {
  rack: Disc[]
  covers: Covers
  page: number
  current: number | null
  phase: Phase
  track: PlaybackState | null
  volume: number
  shuffle: boolean
  repeat: boolean
  sleep: Sleep | null
  connected: boolean
  clientId: string
  error: string | null
}

/** The moving parts, implemented by the 3D scene. */
export interface Mechanism {
  setDiscs(discs: (Disc | null)[]): void
  /** Changes the picture on a loaded disc without swapping it. */
  print(slot: number, disc: Disc): void
  /** Resolves once the clamper holds the disc in this slot. */
  moveTo(slot: number): Promise<void>
  spin(on: boolean): void
  /** Lifts the clamper clear while other discs are on show. */
  release(): void
}

const RACK_KEY = 'samofon.rack'
const SYNC_MS = 4000
const COMMAND_GRACE_MS = 3000
const BROWSE_MS = 10_000
export const MIX_LIMIT = 100
const isDemo = (disc: Disc | undefined) => disc?.kind === 'demo'

function savedRack(): Disc[] {
  try {
    const rack = JSON.parse(localStorage.getItem(RACK_KEY) ?? 'null')
    if (Array.isArray(rack) && rack.every((disc) => typeof disc?.uri === 'string')) return rack
  } catch {
    // Fall through to the demo discs.
  }
  return demoRack
}

export class Player {
  private state: PlayerState = {
    rack: savedRack(),
    covers: {},
    page: 0,
    current: null,
    phase: 'stopped',
    track: null,
    volume: 60,
    shuffle: false,
    repeat: false,
    sleep: null,
    connected: false,
    clientId: '',
    error: null
  }
  private listeners = new Set<() => void>()
  private mechanism: Mechanism | null = null
  /** Bumped by every new action so that older ones know to stop. */
  private turn = 0
  /** The songs a mix disc held when it started; later edits wait for a restart. */
  private mixSongs: Song[] = []
  private commands: Promise<unknown> = Promise.resolve()
  private lastCommand = 0
  private lastSync = 0
  private lastTick = performance.now()
  private syncing = false
  private volumeTimer = 0
  private seekTimer = 0
  private browseTimer = 0

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  snapshot = () => this.state

  private set(change: Partial<PlayerState>): void {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((listener) => listener())
  }

  attach(mechanism: Mechanism): () => void {
    this.mechanism = mechanism
    mechanism.setDiscs(this.discsOn(this.state.page))
    void this.restoreCovers()
    const timer = window.setInterval(() => this.tick(), 500)
    void this.start()
    return () => {
      window.clearInterval(timer)
      this.mechanism = null
    }
  }

  private discsOn(page: number): (Disc | null)[] {
    return slotsForPage(this.state.rack, page).map((disc) => disc && dressed(disc, this.state.covers))
  }

  private async restoreCovers(): Promise<void> {
    try {
      const saved = await loadCovers()
      this.set({ covers: { ...saved, ...this.state.covers } })
      this.reprint()
    } catch {
      this.set({ error: 'Your own covers could not be loaded.' })
    }
  }

  /** Changes the cover of a disc or a song, or goes back to the original when it is undefined. */
  async setCover(target: CoverTarget, cover: string | undefined, from?: string): Promise<void> {
    const before = this.state.covers
    const covers = withCover(before, target, cover, from)
    this.set({ covers })
    this.reprint()
    try {
      await saveCovers(before, covers)
    } catch {
      this.set({ error: 'That cover could not be saved, so it will be gone after a restart.' })
    }
  }

  /** Brings the pictures on show up to date. */
  private reprint(): void {
    const { rack, covers, page, current, track } = this.state
    slotsForPage(rack, page).forEach((disc, slot) => {
      if (disc) this.mechanism?.print(slot, dressed(disc, covers, page * SLOTS + slot === current ? track : null))
    })
  }

  private async start(): Promise<void> {
    const status = await window.spotify.status()
    if (!status.ok) return
    this.set(status.value)
    if (status.value.connected) await this.adopt()
  }

  /** Picks up a disc that Spotify is already playing. */
  private async adopt(): Promise<void> {
    const turn = this.turn
    const now = await window.spotify.playback()
    if (!now.ok || !now.value || turn !== this.turn || this.state.phase !== 'stopped') return
    if (now.value.volume !== null) this.set({ volume: now.value.volume })
    const found = now.value
    const index = this.state.rack.findIndex((disc) => isOnDisc(disc, disc.songs ?? [], found))
    if (index < 0 || !found.playing) return
    this.mixSongs = this.state.rack[index].songs ?? []
    this.turn++
    this.show(index)
    this.set({ current: index, track: this.numbered(found), phase: 'playing' })
    this.printSong(found)
    await this.settle(index)
  }

  /** Runs Spotify commands one at a time, skipping any that are out of date. */
  private command<T>(turn: number | null, run: () => Promise<Result<T>>): Promise<Result<T> | null> {
    const next = this.commands.then(async () => {
      if (turn !== null && turn !== this.turn) return null
      this.lastCommand = performance.now()
      const result = await run()
      this.lastCommand = performance.now()
      return result
    })
    this.commands = next.catch(() => undefined)
    return next
  }

  private show(index: number): void {
    const page = pageOf(index)
    if (page === this.state.page) return
    this.set({ page })
    this.mechanism?.setDiscs(this.discsOn(page))
  }

  /** Mix discs count their own songs instead of each song's album position. */
  private numbered(track: PlaybackState): PlaybackState {
    if (this.mixSongs.length === 0) return track
    return { ...track, trackNumber: songIndex(this.mixSongs, track) + 1 || null }
  }

  /** While it plays, a disc can wear the cover of its current song. */
  private printSong(track: PlaybackState | null): void {
    const { current, rack, covers } = this.state
    const disc = current === null ? undefined : rack[current]
    if (disc) this.mechanism?.print(slotOf(current!), dressed(disc, covers, track))
  }

  /** Flips through the rack without touching the music. */
  browse(step: 1 | -1): void {
    const { rack, page, phase } = this.state
    const next = page + step
    if (phase === 'changing' || next < 0 || next > pageOf(Math.max(0, rack.length - 1))) return
    this.showPage(next)
    window.clearTimeout(this.browseTimer)
    this.browseTimer = window.setTimeout(() => this.returnToPlaying(), BROWSE_MS)
  }

  private returnToPlaying(): void {
    const { current, phase, page } = this.state
    if (current === null || (phase !== 'playing' && phase !== 'paused') || page === pageOf(current)) return
    this.showPage(pageOf(current))
  }

  private showPage(page: number): void {
    const { current, phase, track } = this.state
    this.set({ page })
    this.mechanism?.release()
    this.mechanism?.setDiscs(this.discsOn(page))
    if (current === null || page !== pageOf(current)) return
    if (phase === 'playing' || phase === 'paused') this.printSong(track)
    void this.settle(current)
  }

  private async settle(index: number): Promise<void> {
    const turn = this.turn
    await this.mechanism?.moveTo(slotOf(index))
    if (turn === this.turn && this.state.phase === 'playing') this.mechanism?.spin(true)
  }

  /** Plays a disc from its first song, or from the one given. */
  async select(index: number, startAt?: string): Promise<void> {
    const disc = this.state.rack[index]
    if (!disc) return
    if (disc.kind === 'mix' && !disc.songs?.length) {
      this.set({ error: `“${disc.title}” is empty. Add songs to it first.` })
      return
    }
    const previous = this.state.current === null ? undefined : this.state.rack[this.state.current]
    const audible = this.state.phase === 'playing' && previous && !isDemo(previous)
    const turn = ++this.turn
    window.clearTimeout(this.browseTimer)
    this.mechanism?.spin(false)
    this.printSong(null)
    this.set({ current: index, phase: 'changing', track: null, error: null })
    const silence = audible ? this.command(null, () => window.spotify.pause()) : null
    this.show(index)
    await Promise.all([silence, this.mechanism?.moveTo(slotOf(index))])
    if (turn !== this.turn) return

    if (isDemo(disc)) {
      this.set({ phase: 'playing', track: this.demoTrack(disc, Number(startAt?.split('#')[1] ?? 0)) })
      this.printSong(this.state.track)
    } else {
      if (!this.state.connected) {
        this.set({ phase: 'stopped', error: 'Connect Spotify to play this disc.' })
        return
      }
      this.mixSongs = disc.songs ?? []
      const target: PlayTarget = disc.songs
        ? { songUris: disc.songs.map((song) => song.uri), startAt }
        : { contextUri: disc.uri, startAt }
      const result = await this.command(turn, () => window.spotify.play(target))
      if (!result || turn !== this.turn) return
      if (!result.ok) {
        this.set({ phase: 'stopped', error: result.error })
        return
      }
      this.set({ phase: 'playing' })
      this.syncSoon()
    }
    this.mechanism?.spin(true)
  }

  private demoTrack(disc: Disc, number: number): PlaybackState {
    const { title, durationMs } = demoTracks(disc.uri)[number]
    return {
      contextUri: disc.uri,
      songUri: null,
      playing: true,
      title,
      artist: disc.artist,
      trackNumber: number + 1,
      progressMs: 0,
      durationMs,
      volume: null,
      shuffle: false,
      repeat: this.state.repeat,
      deviceName: null
    }
  }

  async toggle(): Promise<void> {
    const { phase, current, rack } = this.state
    if (phase === 'changing') return
    if (phase === 'stopped') return this.select(current ?? 0)
    const playing = phase === 'paused'
    const turn = ++this.turn
    this.set({ phase: playing ? 'playing' : 'paused', error: null })
    this.mechanism?.spin(playing)
    if (isDemo(rack[current!])) return
    const result = await this.command(turn, () => (playing ? window.spotify.play() : window.spotify.pause()))
    if (result && !result.ok && turn === this.turn) {
      this.set({ phase, error: result.error })
      this.mechanism?.spin(!playing)
    }
  }

  async stop(): Promise<void> {
    const { phase, current, rack } = this.state
    if (phase === 'stopped') return
    this.turn++
    this.set({ phase: 'stopped', track: null })
    this.mechanism?.spin(false)
    this.printSong(null)
    if (current !== null && !isDemo(rack[current])) {
      const result = await this.command(null, () => window.spotify.pause())
      if (result && !result.ok) this.set({ error: result.error })
    }
  }

  async skip(step: 1 | -1): Promise<void> {
    const { phase, current, rack, track } = this.state
    if (current === null || (phase !== 'playing' && phase !== 'paused')) return
    const disc = rack[current]
    if (isDemo(disc)) {
      const number = (track?.trackNumber ?? 1) - 1 + step
      if (number >= demoTracks(disc.uri).length) return this.nextDisc()
      this.set({ track: this.demoTrack(disc, Math.max(0, number)) })
      this.printSong(this.state.track)
      return
    }
    const turn = this.turn
    const result = await this.command(turn, () => (step > 0 ? window.spotify.next() : window.spotify.previous()))
    if (result && !result.ok) this.set({ error: result.error })
    else this.syncSoon()
  }

  private async nextDisc(): Promise<void> {
    const { current, repeat, sleep } = this.state
    if (sleep?.after === 'disc') {
      this.set({ sleep: null })
      return this.stop()
    }
    if (repeat && current !== null) return this.select(current)
    const next = (current ?? -1) + 1
    if (next < this.state.rack.length) await this.select(next)
    else await this.stop()
  }

  /** Plays the disc before or after this one. */
  async skipDisc(step: 1 | -1): Promise<void> {
    const { current } = this.state
    await this.select(current === null ? 0 : current + step)
  }

  seek(progressMs: number): void {
    const { current, rack, track } = this.state
    if (current === null || !track) return
    this.set({ track: { ...track, progressMs } })
    if (isDemo(rack[current])) return
    // Keeps a sync from pulling the slider back while it is being dragged.
    this.lastCommand = performance.now()
    window.clearTimeout(this.seekTimer)
    const turn = this.turn
    this.seekTimer = window.setTimeout(async () => {
      const result = await this.command(turn, () => window.spotify.seek(progressMs))
      if (result && !result.ok) this.set({ error: result.error })
    }, 250)
  }

  setShuffle = (shuffle: boolean) => this.setMode({ shuffle }, () => window.spotify.shuffle(shuffle))
  setRepeat = (repeat: boolean) => this.setMode({ repeat }, () => window.spotify.repeat(repeat))

  private async setMode(change: { shuffle: boolean } | { repeat: boolean }, send: () => Promise<Result<void>>): Promise<void> {
    const { current, rack, shuffle, repeat } = this.state
    this.set(change)
    if (current === null || isDemo(rack[current])) return
    const result = await this.command(null, send)
    if (result && !result.ok) this.set({ shuffle, repeat, error: result.error })
  }

  setSleep(after: Sleep['after'] | null): void {
    this.set({ sleep: after === null ? null : { after, at: after === 'disc' ? null : Date.now() + after * 60_000 } })
  }

  setVolume(volume: number): void {
    this.set({ volume })
    if (!this.state.connected) return
    window.clearTimeout(this.volumeTimer)
    this.volumeTimer = window.setTimeout(async () => {
      const result = await this.command(null, () => window.spotify.volume(volume))
      if (result && !result.ok) this.set({ error: result.error })
    }, 250)
  }

  add(discs: Disc[]): void {
    const known = new Set(this.state.rack.map((disc) => disc.uri))
    this.changeRack([...this.state.rack, ...discs.filter((disc) => !known.has(disc.uri))], this.state.current)
  }

  createMix(): string {
    const uri = `mix:${Date.now().toString(36)}`
    const count = this.state.rack.filter((disc) => disc.kind === 'mix').length
    this.add([{ uri, title: count ? `My mix ${count + 1}` : 'My mix', artist: 'Mix disc', kind: 'mix', songs: [] }])
    return uri
  }

  updateMix(uri: string, change: Partial<Pick<Disc, 'title' | 'songs' | 'cover' | 'note'>>): void {
    const index = this.state.rack.findIndex((disc) => disc.uri === uri)
    if (index < 0) return
    const disc = { ...this.state.rack[index], ...change }
    disc.songs = disc.songs?.slice(0, MIX_LIMIT)
    disc.imageUrl = disc.cover ?? disc.songs?.[0]?.imageUrl
    this.changeRack(this.state.rack.with(index, disc), this.state.current)
    this.reprint()
  }

  remove(index: number): void {
    if (index === this.state.current) void this.stop()
    this.changeRack(
      this.state.rack.filter((_, i) => i !== index),
      indexAfterRemoval(this.state.current, index)
    )
  }

  move(from: number, to: number): void {
    const rack = [...this.state.rack]
    if (from === to || !rack[from] || !rack[to]) return
    rack.splice(to, 0, ...rack.splice(from, 1))
    this.changeRack(rack, indexAfterMove(this.state.current, from, to))
  }

  clear(): void {
    void this.stop()
    this.changeRack([], null)
  }

  restoreDemo(): void {
    this.add(demoRack)
  }

  private saveRack(): void {
    try {
      localStorage.setItem(RACK_KEY, JSON.stringify(this.state.rack))
    } catch {
      this.set({ error: 'The rack is too full to save. Remove a disc with its own cover.' })
    }
  }

  /** Puts a gift in the rack and says where it went. */
  receive(gift: Gift): number {
    const { from, songs, cover, note, title, uri } = gift
    this.add([
      {
        uri,
        title,
        artist: from ? `From ${from}` : 'A gift',
        kind: 'mix',
        imageUrl: cover ?? songs[0].imageUrl,
        songs,
        cover,
        note,
        gift: { from, heard: [] }
      }
    ])
    return this.state.rack.findIndex((disc) => disc.uri === uri)
  }

  /** A gift's songs stay secret until they have been played. */
  private hear(track: PlaybackState): void {
    const { current, rack } = this.state
    const disc = current === null ? undefined : rack[current]
    if (!disc?.gift || !disc.songs) return
    const uri = disc.songs[songIndex(disc.songs, track)]?.uri
    if (!uri || disc.gift.heard.includes(uri)) return
    this.set({ rack: rack.with(current!, { ...disc, gift: { ...disc.gift, heard: [...disc.gift.heard, uri] } }) })
    this.saveRack()
  }

  private changeRack(rack: Disc[], current: number | null): void {
    const before = this.state.current
    const away = before !== null && this.state.page !== pageOf(before)
    const lastPage = Math.max(0, pageOf(rack.length - 1))
    const page = current === null ? Math.min(this.state.page, lastPage) : pageOf(current)
    this.set({ rack, current, page })
    this.saveRack()
    const moves = current !== null && (current !== before || away)
    if (moves) this.mechanism?.release()
    this.mechanism?.setDiscs(this.discsOn(page))
    if (moves) void this.settle(current)
  }

  async connect(clientId: string): Promise<boolean> {
    const result = await window.spotify.connect(clientId)
    if (result.ok) {
      this.set({ ...result.value, error: null })
      void this.adopt()
    } else this.set({ error: result.error })
    return result.ok
  }

  async disconnect(): Promise<void> {
    const { current, rack } = this.state
    if (current !== null && !isDemo(rack[current])) await this.stop()
    const result = await window.spotify.disconnect()
    if (result.ok) this.set(result.value)
  }

  fail = (error: string) => this.set({ error })
  dismissError = () => this.set({ error: null })

  private syncSoon(): void {
    window.setTimeout(() => void this.sync(true), 900)
  }

  private tick(): void {
    const now = performance.now()
    const elapsed = now - this.lastTick
    this.lastTick = now
    const { phase, track, current, rack, sleep } = this.state
    if (sleep?.at && Date.now() >= sleep.at) {
      this.set({ sleep: null })
      if (phase === 'playing') return void this.toggle()
    }
    if (current === null || (phase !== 'playing' && phase !== 'paused')) return
    if (phase === 'playing' && track) {
      const progressMs = Math.min(track.durationMs, track.progressMs + elapsed)
      this.set({ track: { ...track, progressMs } })
      if (isDemo(rack[current]) && progressMs >= track.durationMs) void this.skip(1)
    }
    if (!isDemo(rack[current]) && now - this.lastSync > SYNC_MS) void this.sync(false)
  }

  private async sync(force: boolean): Promise<void> {
    if (this.syncing || (!force && performance.now() - this.lastCommand < COMMAND_GRACE_MS)) return
    const turn = this.turn
    this.syncing = true
    this.lastSync = performance.now()
    const result = await window.spotify.playback()
    this.syncing = false
    const { current, rack, track, phase } = this.state
    if (turn !== this.turn || current === null || (phase !== 'playing' && phase !== 'paused')) return
    const disc = rack[current]
    if (isDemo(disc)) return
    if (!result.ok) {
      this.set({ error: result.error })
      return
    }
    const now = result.value
    const onDisc = now !== null && isOnDisc(disc, this.mixSongs, now)
    if (onDisc && (now.playing || now.progressMs > 0)) {
      const playing = now.playing
      // Straight after a command Spotify can still report the old play state.
      const settled = performance.now() - this.lastCommand > COMMAND_GRACE_MS
      this.set({ track: this.numbered(now), volume: now.volume ?? this.state.volume })
      if (settled) this.set({ shuffle: now.shuffle, repeat: now.repeat })
      this.printSong(now)
      this.hear(now)
      if (settled && playing !== (phase === 'playing')) {
        this.set({ phase: playing ? 'playing' : 'paused' })
        this.mechanism?.spin(playing)
      }
      return
    }
    if (performance.now() - this.lastCommand < COMMAND_GRACE_MS) return
    if (phase === 'playing' && discEnded(track, now, onDisc)) {
      await this.nextDisc()
      return
    }
    // Something else was chosen in Spotify, so let go without interrupting it.
    this.turn++
    this.set({ phase: 'stopped', track: null })
    this.mechanism?.spin(false)
    this.printSong(null)
  }
}
