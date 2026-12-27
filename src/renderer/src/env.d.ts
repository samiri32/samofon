import type { GiftBridge, GroupBridge, SpotifyBridge, WindowBridge } from '../../shared/types'

declare global {
  interface Window {
    spotify: SpotifyBridge
    appWindow: WindowBridge
    gifts: GiftBridge
    group: GroupBridge
  }
}
