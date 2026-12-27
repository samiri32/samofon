import type { Gift } from './gift'
import type { CoverTarget, GroupView, Membership } from './group'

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

/** What rolls out beside the mini player. */
export interface RackContents {
  discs: Pick<Disc, 'uri' | 'title' | 'artist' | 'kind' | 'imageUrl'>[]
  current: number | null
  changing: boolean
  /** How wide the whole row is. */
  width: number
}

export interface WindowBridge {
  /** True in the window that the mini player's rack rolls out in. */
  isRack: boolean
  /** True when this window opened as the mini player. */
  startsMini: boolean
  setMini(mini: boolean): Promise<void>
  /** Called when the menu bar icon switches between the two players. */
  onMini(listener: (mini: boolean) => void): () => void
  onCommand(listener: (command: PlayerCommand) => void): () => void
  /** Called in the rack's window as it should roll out (to the player's left when `left`) or back in. */
  onRack(listener: (rack: { open: true; left: boolean } | { open: false }) => void): () => void
  /** Tells the rack's window what to show. */
  setRackContents(contents: RackContents): Promise<void>
  onRackContents(listener: (contents: RackContents) => void): () => void
  /** The rack's window is listening. */
  rackReady(): Promise<void>
  /** Plays a disc from the rack's window, which rolls in and stays in until the cursor leaves. */
  pickDisc(index: number): Promise<void>
  onPickDisc(listener: (index: number) => void): () => void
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

export interface GroupBridge {
  /** Null while not in a group. */
  membership(): Promise<Result<Membership | null>>
  create(name: string): Promise<Result<Membership | null>>
  join(name: string, code: string): Promise<Result<Membership | null>>
  leave(): Promise<Result<void>>
  view(): Promise<Result<GroupView>>
  share(target: CoverTarget, cover: string): Promise<Result<void>>
  unshare(id: string): Promise<Result<void>>
  /** A shared cover as a data URL. */
  image(id: string): Promise<Result<string>>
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
