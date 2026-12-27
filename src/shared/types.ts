import type { Gift } from './gift'

export interface Song {
  uri: string
  title: string
  artist: string
  imageUrl?: string
}

/** What to load from the start: a whole album or playlist, or chosen songs. */
export type PlayTarget = ({ contextUri: string } | { songUris: string[] }) & {
  /** The song to begin with, when it is not the first. */
  startAt?: string
}

export interface Disc {
  /** Spotify context URI, `demo:<name>` for a built-in disc, or `mix:<id>`. */
  uri: string
  title: string
  artist: string
  kind: 'album' | 'playlist' | 'demo' | 'mix'
  imageUrl?: string
  /** The rest is only on mix discs. */
  songs?: Song[]
  /** A cover someone chose or drew, as a data URL. */
  cover?: string
  note?: string
  /** Set on a disc from someone else: who sent it, and which songs were heard. */
  gift?: { from: string; heard: string[] }
}

export interface PlaybackState {
  contextUri: string | null
  songUri: string | null
  playing: boolean
  title: string
  artist: string
  /** Cover of the song that is playing. */
  imageUrl?: string
  trackNumber: number | null
  progressMs: number
  durationMs: number
  volume: number | null
  shuffle: boolean
  repeat: boolean
  deviceName: string | null
}

export interface SpotifyStatus {
  /** Set only when someone uses their own Client ID. */
  clientId: string
  connected: boolean
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export type PlayerCommand = 'toggle' | 'nextTrack' | 'previousTrack' | 'nextDisc' | 'previousDisc'

export interface WindowBridge {
  /** True when this window opened as the mini player. */
  startsMini: boolean
  setMini(mini: boolean): Promise<void>
  /** Called when the menu bar icon switches between the two players. */
  onMini(listener: (mini: boolean) => void): () => void
  onCommand(listener: (command: PlayerCommand) => void): () => void
  /** Called as the mini player grows to show the rack (to its left when `left`) or shrinks back. */
  onRack(listener: (rack: { open: boolean; left: boolean }) => void): () => void
  /** How wide the mini player's row of discs is, so the window can grow to fit it. */
  setRackWidth(width: number): Promise<void>
  /** Rolls the discs back in, and keeps them in until the cursor leaves the window. */
  closeRack(): Promise<void>
  /** `spotify` is set only while one of our discs is playing there. */
  nowPlaying(now: { title: string; playing: boolean; spotify: { contextUri: string | null } | null }): Promise<void>
  minimize(): Promise<void>
  maximize(): Promise<void>
  close(): Promise<void>
}

export interface GiftBridge {
  /** False when the person cancels. */
  save(gift: Gift, as: 'disc' | 'page'): Promise<Result<boolean>>
  choose(): Promise<Result<Gift | null>>
  /** A gift that was opened before the window was ready. */
  waiting(): Promise<Result<Gift> | null>
  onOpened(listener: (gift: Result<Gift>) => void): () => void
}

export interface SpotifyBridge {
  platform: string
  redirectUri: string
  status(): Promise<Result<SpotifyStatus>>
  /** An empty Client ID means the one built into Samofon. */
  connect(clientId: string): Promise<Result<SpotifyStatus>>
  disconnect(): Promise<Result<SpotifyStatus>>
  library(): Promise<Result<Disc[]>>
  search(query: string): Promise<Result<Disc[]>>
  searchSongs(query: string): Promise<Result<Song[]>>
  /** The songs on an album or playlist. */
  discSongs(uri: string): Promise<Result<Song[]>>
  image(url: string): Promise<Result<string>>
  playback(): Promise<Result<PlaybackState | null>>
  /** Starts from the first song, or resumes when nothing is given. */
  play(target?: PlayTarget): Promise<Result<void>>
  pause(): Promise<Result<void>>
  next(): Promise<Result<void>>
  previous(): Promise<Result<void>>
  volume(percent: number): Promise<Result<void>>
  seek(ms: number): Promise<Result<void>>
  shuffle(on: boolean): Promise<Result<void>>
  repeat(on: boolean): Promise<Result<void>>
  openDashboard(): Promise<Result<void>>
}
