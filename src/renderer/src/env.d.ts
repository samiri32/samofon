import type { SpotifyBridge } from '../../shared/types'

declare global {
  interface Window {
    spotify: SpotifyBridge
  }
}
