import type { GiftBridge, SpotifyBridge, WindowBridge } from '../../shared/types'

declare global {
  interface Window {
    spotify: SpotifyBridge
    appWindow: WindowBridge
    gifts: GiftBridge
  }
}
