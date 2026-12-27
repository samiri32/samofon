import { contextBridge, ipcRenderer } from 'electron'
import type { SpotifyBridge } from '../shared/types'

const call =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(`spotify:${channel}`, ...args)

const bridge: SpotifyBridge = {
  platform: process.platform,
  redirectUri: 'http://127.0.0.1:8888/callback',
  status: call('status'),
  connect: call('connect'),
  disconnect: call('disconnect'),
  library: call('library'),
  search: call('search'),
  searchSongs: call('searchSongs'),
  albumSongs: call('albumSongs'),
  image: call('image'),
  playback: call('playback'),
  play: call('play'),
  pause: call('pause'),
  next: call('next'),
  previous: call('previous'),
  volume: call('volume'),
  openDashboard: call('openDashboard')
}

contextBridge.exposeInMainWorld('spotify', bridge)
