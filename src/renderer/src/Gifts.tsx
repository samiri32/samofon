import { useState } from 'react'
import type { Gift } from '../../shared/gift'
import type { Disc } from '../../shared/types'
import { loadCover } from './art'
import { shrinkCover } from './CoverMaker'
import type { Player } from './player'

const NAME_KEY = 'samofon.name'

/** Wraps a mix disc to send to someone. */
export function GiveDisc({ player, mix, onDone }: { player: Player; mix: Disc; onDone: () => void }) {
  const [from, setFrom] = useState(() => localStorage.getItem(NAME_KEY) ?? '')
  const [message, setMessage] = useState<string | null>(null)
  const songs = mix.songs ?? []

  const save = async (as: 'disc' | 'page') => {
    setMessage(null)
    localStorage.setItem(NAME_KEY, from.trim())
    let cover = mix.cover
    if (!cover && mix.imageUrl) {
      const loaded = await loadCover(mix.imageUrl)
      cover = loaded ? await shrinkCover(loaded).catch(() => undefined) : undefined
    }
    const gift: Gift = { uri: mix.uri, title: mix.title, from, note: mix.note ?? '', cover, songs }
    const result = await window.gifts.save(gift, as)
    if (!result.ok) setMessage(result.error)
    else if (result.value) setMessage(as === 'page' ? 'Web page saved. Send it like any file.' : 'Disc saved. Send it like any file.')
  }

  return (
    <>
      <nav>
        <button onClick={onDone}>‹ Back to the disc</button>
      </nav>
      <div className="scroll">
        <h2>Give “{mix.title}”</h2>
        <label className="field">
          Your name
          <input value={from} maxLength={40} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label className="field">
          Note
          <textarea
            rows={5}
            maxLength={500}
            value={mix.note ?? ''}
            onChange={(event) => player.updateMix(mix.uri, { note: event.target.value })}
          />
        </label>
        <p>Your friend sees the cover and note first. The songs stay hidden until each one plays.</p>
        <button className="solid" onClick={() => void save('disc')}>
          Save as a disc
        </button>
        <p className="hint">For friends who have Samofon. They double-click it.</p>
        <button className="outline" onClick={() => void save('page')}>
          Save as a web page
        </button>
        <p className="hint">For everyone else. It opens in a browser, with links to the songs on Spotify.</p>
        {message && <p role="status">{message}</p>}
      </div>
    </>
  )
}

/** The moment a gift arrives. */
export function GiftCard(props: { gift: Gift; owned: boolean; onAdd: (play: boolean) => void; onClose: () => void }) {
  const { gift, owned, onAdd, onClose } = props
  return (
    <div className="gift-shade">
      <section className="gift" role="dialog" aria-modal="true" aria-label="A disc for you">
        <div className="gift-disc">{gift.cover && <img src={gift.cover} alt="" />}</div>
        <div>
          <p className="hint">{gift.from ? `${gift.from} made you a disc` : 'Someone made you a disc'}</p>
          <h1>{gift.title}</h1>
          {gift.note && <p className="note">{gift.note}</p>}
          <p className="hint">
            {gift.songs.length === 1 ? '1 song' : `${gift.songs.length} songs`}, hidden until you hear {gift.songs.length === 1 ? 'it' : 'them'}
          </p>
          {owned ? (
            <div className="toggles">
              <button autoFocus onClick={onClose}>
                Already in your rack
              </button>
            </div>
          ) : (
            <div className="toggles">
              <button autoFocus className="strong" onClick={() => onAdd(true)}>
                Play it
              </button>
              <button onClick={() => onAdd(false)}>Put it in the rack</button>
              <button onClick={onClose}>Not now</button>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
