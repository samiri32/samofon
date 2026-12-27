import { finishes, type FinishId, type Look } from './finishes'
import type { Player, PlayerState, Sleep } from './player'

const sleepChoices: { label: string; value: Sleep['after'] | null }[] = [
  { label: 'Off', value: null },
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '60 min', value: 60 },
  { label: 'End of disc', value: 'disc' }
]

export function Options(props: { player: Player; state: PlayerState; look: Look; onLook: (look: Look) => void }) {
  const { player, state, look, onLook } = props
  const { sleep } = state
  const left = sleep?.at ? Math.max(1, Math.ceil((sleep.at - Date.now()) / 60_000)) : null

  return (
    <div className="options">
      <h2>Finish</h2>
      <div className="finishes">
        {(Object.keys(finishes) as FinishId[]).map((id) => (
          <button key={id} aria-pressed={look.finish === id} onClick={() => onLook({ ...look, finish: id })}>
            <span style={{ background: finishes[id].shell }} />
            {finishes[id].name}
          </button>
        ))}
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={look.matchWall}
          onChange={(event) => onLook({ ...look, matchWall: event.target.checked })}
        />
        Match the wall to the cover
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={look.sounds}
          onChange={(event) => onLook({ ...look, sounds: event.target.checked })}
        />
        Mechanical sounds
      </label>
      <h2>Sleep timer</h2>
      <div className="toggles">
        {sleepChoices.map(({ label, value }) => (
          <button key={label} aria-pressed={(sleep?.after ?? null) === value} onClick={() => player.setSleep(value)}>
            {label}
          </button>
        ))}
      </div>
      {left !== null && <p>Pauses in {left === 1 ? '1 minute' : `${left} minutes`}.</p>}
      {sleep?.after === 'disc' && <p>Stops when this disc ends.</p>}
    </div>
  )
}
