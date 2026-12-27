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
  /** Only on mix discs. */
  songs?: Song[]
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
  nowPlaying(title: string, playing: boolean): Promise<void>
  minimize(): Promise<void>
  maximize(): Promise<void>
  close(): Promise<void>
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
