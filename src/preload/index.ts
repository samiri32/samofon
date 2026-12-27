import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { GiftBridge, GroupBridge, SpotifyBridge, WindowBridge } from '../shared/types'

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
  discSongs: call('discSongs'),
  image: call('image'),
  playback: call('playback'),
  play: call('play'),
  pause: call('pause'),
  next: call('next'),
  previous: call('previous'),
  volume: call('volume'),
  seek: call('seek'),
  shuffle: call('shuffle'),
  repeat: call('repeat'),
  openDashboard: call('openDashboard')
}

function listen<T>(channel: string, listener: (value: T) => void): () => void {
  const receive = (_event: IpcRendererEvent, value: T) => listener(value)
  ipcRenderer.on(channel, receive)
  return () => ipcRenderer.off(channel, receive)
}

const windowBridge: WindowBridge = {
  isRack: process.argv.includes('--samofon-rack'),
  startsMini: process.argv.includes('--samofon-mini'),
  setMini: (mini) => ipcRenderer.invoke('window:mini', mini),
  onMini: (listener) => listen('window:mini-changed', listener),
  onCommand: (listener) => listen('window:command', listener),
  onRack: (listener) => listen('window:rack', listener),
  setRackContents: (contents) => ipcRenderer.invoke('window:rack-contents', contents),
  onRackContents: (listener) => listen('window:rack-contents', listener),
  rackReady: () => ipcRenderer.invoke('window:rack-ready'),
  pickDisc: (index) => ipcRenderer.invoke('window:rack-pick', index),
  onPickDisc: (listener) => listen('window:rack-pick', listener),
  nowPlaying: (now) => ipcRenderer.invoke('window:now-playing', now),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close')
}

const giftBridge: GiftBridge = {
  save: (gift, as) => ipcRenderer.invoke('gift:save', gift, as),
  choose: () => ipcRenderer.invoke('gift:choose'),
  waiting: () => ipcRenderer.invoke('gift:waiting'),
  onOpened: (listener) => listen('gift:opened', listener)
}

const groupBridge: GroupBridge = {
  membership: () => ipcRenderer.invoke('group:membership'),
  create: (name) => ipcRenderer.invoke('group:create', name),
  join: (name, code) => ipcRenderer.invoke('group:join', name, code),
  leave: () => ipcRenderer.invoke('group:leave'),
  view: () => ipcRenderer.invoke('group:view'),
  share: (target, cover) => ipcRenderer.invoke('group:share', target, cover),
  unshare: (id) => ipcRenderer.invoke('group:unshare', id),
  image: (id) => ipcRenderer.invoke('group:image', id)
}

contextBridge.exposeInMainWorld('gifts', giftBridge)
contextBridge.exposeInMainWorld('group', groupBridge)
contextBridge.exposeInMainWorld('spotify', bridge)
contextBridge.exposeInMainWorld('appWindow', windowBridge)
