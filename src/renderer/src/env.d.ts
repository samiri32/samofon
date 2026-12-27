import type { SpotifyBridge, WindowBridge } from '../../shared/types'

declare global {
  interface Window {
    spotify: SpotifyBridge
    appWindow: WindowBridge
  }
}
