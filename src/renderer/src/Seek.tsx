import type { PlaybackState } from '../../shared/types'
import type { Player } from './player'
import { formatTime } from './rack'

export function Seek({ player, track }: { player: Player; track: PlaybackState | null }) {
  const length = track?.durationMs ?? 0
  const at = Math.min(length, track?.progressMs ?? 0)
  return (
    <input
      className="seek"
      type="range"
      min={0}
      max={length || 1}
      step={1000}
      value={at}
      disabled={!length}
      aria-label="Position in song"
      aria-valuetext={`${formatTime(at)} of ${formatTime(length)}`}
      style={{ '--played': `${length ? (at / length) * 100 : 0}%` } as React.CSSProperties}
      onChange={(event) => player.seek(Number(event.target.value))}
    />
  )
}
