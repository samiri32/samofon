export interface Disc {
  /** Spotify context URI, or `demo:<name>` for a built-in disc. */
  uri: string
  title: string
  artist: string
  kind: 'album' | 'playlist' | 'demo'
  imageUrl?: string
}

export interface PlaybackState {
  contextUri: string | null
  playing: boolean
  title: string
  artist: string
  /** Cover of the song that is playing. */
  imageUrl?: string
  trackNumber: number | null
  progressMs: number
  durationMs: number
  volume: number | null
  deviceName: string | null
}

export interface SpotifyStatus {
  clientId: string
  connected: boolean
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export interface SpotifyBridge {
  platform: string
  redirectUri: string
  status(): Promise<Result<SpotifyStatus>>
  connect(clientId: string): Promise<Result<SpotifyStatus>>
  disconnect(): Promise<Result<SpotifyStatus>>
  library(): Promise<Result<Disc[]>>
  search(query: string): Promise<Result<Disc[]>>
  image(url: string): Promise<Result<string>>
  playback(): Promise<Result<PlaybackState | null>>
  /** Starts a disc from its first track, or resumes when no URI is given. */
  play(uri?: string): Promise<Result<void>>
  pause(): Promise<Result<void>>
  next(): Promise<Result<void>>
  previous(): Promise<Result<void>>
  volume(percent: number): Promise<Result<void>>
  openDashboard(): Promise<Result<void>>
}
