import { Fragment, useEffect, useState, type FormEvent } from 'react'
import type { CoverTarget } from '../../shared/group'
import type { Disc } from '../../shared/types'
import { demoThumb, loadCover } from './art'
import { CoverButton, CoverPanel } from './CoverPanel'
import { dressed } from './covers'
import { demoRack } from './demo'
import type { Look } from './finishes'
import { FriendsTab } from './FriendsTab'
import { MixEditor } from './MixEditor'
import { Options } from './Options'
import type { Player, PlayerState } from './player'
import { Songs } from './Songs'

export function Cover({ disc }: { disc: Pick<Disc, 'kind' | 'uri' | 'imageUrl'> }) {
  const plain = disc.kind === 'demo' ? demoThumb(disc.uri) : null
  const [source, setSource] = useState<string | null>(plain)
  useEffect(() => {
    if (!disc.imageUrl) return setSource(plain)
    let live = true
    void loadCover(disc.imageUrl).then((cover) => live && setSource(cover))
    return () => {
      live = false
    }
  }, [plain, disc.imageUrl])
  return source ? <img className="cover" src={source} alt="" /> : <span className="cover" />
}

function Setup({ player, state }: { player: Player; state: PlayerState }) {
  const [clientId, setClientId] = useState(state.clientId)
  const [waiting, setWaiting] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => setClientId(state.clientId), [state.clientId])

  const connect = async (id: string) => {
    setWaiting(true)
    await player.connect(id)
    setWaiting(false)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void connect(clientId)
  }

  return (
    <div className="setup">
      <p>Sign in to add your albums and playlists. You need Spotify Premium and the Spotify app.</p>
      <button className="solid" onClick={() => void connect('')}>
        {waiting ? 'Waiting for your browser. Click to retry' : 'Connect Spotify'}
      </button>
      <details>
        <summary>Use your own Client ID</summary>
        <form onSubmit={submit}>
          <ol>
            <li>
              Open the{' '}
              <button type="button" className="link" onClick={() => void window.spotify.openDashboard()}>
                Spotify developer dashboard
              </button>{' '}
              and create an app. Tick Web API.
            </li>
            <li>
              Add this as the redirect URI:
              <code>{window.spotify.redirectUri}</code>
              <button
                type="button"
                className="link"
                onClick={() =>
                  void navigator.clipboard.writeText(window.spotify.redirectUri).then(() => setCopied(true))
                }
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            </li>
            <li>Paste the app’s Client ID here.</li>
          </ol>
          <label>
            Client ID
            <input
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <button className="solid" disabled={!clientId.trim()}>
            Connect with this ID
          </button>
        </form>
      </details>
    </div>
  )
}

function Library({ player, state }: { player: Player; state: PlayerState }) {
  const [query, setQuery] = useState('')
  const [discs, setDiscs] = useState<Disc[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const search = query.trim()

  useEffect(() => {
    let live = true
    setDiscs(null)
    setError(null)
    const timer = window.setTimeout(
      async () => {
        const result = await (search ? window.spotify.search(search) : window.spotify.library())
        if (!live) return
        if (result.ok) setDiscs(result.value)
        else setError(result.error)
      },
      search ? 450 : 0
    )
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [search, attempt])

  const loaded = new Set(state.rack.map((disc) => disc.uri))
  const fresh = discs?.filter((disc) => !loaded.has(disc.uri)) ?? []

  return (
    <>
      <input
        type="search"
        placeholder="Search albums and playlists"
        aria-label="Search albums and playlists"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="row-head">
        <span>{search ? 'Results' : 'Your library'}</span>
        {fresh.length > 1 && (
          <button className="link" onClick={() => player.add(fresh)}>
            Add all {fresh.length}
          </button>
        )}
      </div>
      {error && (
        <p>
          {error}{' '}
          <button className="link" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </button>
        </p>
      )}
      {!discs && !error && <p>Loading…</p>}
      {discs?.length === 0 && <p>{search ? 'Nothing found.' : 'No saved albums or playlists yet. Search for one.'}</p>}
      <ul>
        {discs?.map((disc) => (
          <li key={disc.uri}>
            <button className="disc" disabled={loaded.has(disc.uri)} onClick={() => player.add([disc])}>
              <Cover disc={disc} />
              <span className="names">
                <strong>{disc.title}</strong>
                <span>{disc.artist}</span>
              </span>
              <span className="action">{loaded.has(disc.uri) ? 'In rack' : 'Add'}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

const targetOf = ({ uri, title, artist }: Disc): CoverTarget => ({ uri, title, artist, of: 'disc' })

export function Drawer(props: { player: Player; state: PlayerState; look: Look; onLook: (look: Look) => void; onOpenGift: () => void }) {
  const { player, state, look, onLook, onOpenGift } = props
  const [dragged, setDragged] = useState<number | null>(null)
  const [tab, setTab] = useState<'rack' | 'add' | 'songs' | 'friends' | 'options'>('rack')
  const [editing, setEditing] = useState<string | null>(null)
  const [designing, setDesigning] = useState<string | null>(null)
  const mix = state.rack.find((disc) => disc.uri === editing)
  // A mix exists only here, so throwing one away is worth a question.
  const mayDiscard = (discs: Disc[]) => {
    const mixes = discs.filter((disc) => disc.songs?.length)
    if (mixes.length === 0) return true
    const what = mixes.length === 1 ? `“${mixes[0].title}”` : `${mixes.length} mix discs`
    return window.confirm(`Delete ${what}? This can’t be undone.`)
  }
  const missingDemo = demoRack.some((demo) => !state.rack.some((disc) => disc.uri === demo.uri))

  if (mix) {
    return (
      <aside className="drawer" aria-label="Edit mix disc">
        <MixEditor
          key={mix.uri}
          player={player}
          mix={mix}
          connected={state.connected}
          onDone={() => setEditing(null)}
        />
      </aside>
    )
  }

  return (
    <aside className="drawer" aria-label="Disc rack">
      <nav>
        <button aria-pressed={tab === 'rack'} onClick={() => setTab('rack')}>
          Rack ({state.rack.length})
        </button>
        <button aria-pressed={tab === 'add'} onClick={() => setTab('add')}>
          Add discs
        </button>
        <button aria-pressed={tab === 'songs'} onClick={() => setTab('songs')}>
          Songs
        </button>
        <button aria-pressed={tab === 'friends'} onClick={() => setTab('friends')}>
          Friends
        </button>
        <button aria-pressed={tab === 'options'} onClick={() => setTab('options')}>
          Options
        </button>
      </nav>
      <div className="scroll">
        {tab === 'songs' ? (
          <Songs player={player} state={state} />
        ) : tab === 'friends' ? (
          <FriendsTab />
        ) : tab === 'options' ? (
          <Options player={player} state={state} look={look} onLook={onLook} />
        ) : tab === 'rack' ? (
          <>
            <div className="pair">
              <button className="outline" onClick={() => setEditing(player.createMix())}>
                New mix disc
              </button>
              <button className="outline" onClick={onOpenGift}>
                Open a gift
              </button>
            </div>
            {state.rack.length === 0 && <p>The rack is empty. Add albums or playlists under Add discs.</p>}
            <ul>
              {state.rack.map((disc, index) => (
                <Fragment key={disc.uri}>
                  <li
                    className={index === state.current ? 'current' : undefined}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'move'
                      setDragged(index)
                    }}
                    onDragEnd={() => setDragged(null)}
                    onDragOver={(event) => dragged !== null && event.preventDefault()}
                    onDrop={() => dragged !== null && player.move(dragged, index)}
                    onKeyDown={(event) => {
                      const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
                      if (event.altKey && step) player.move(index, index + step)
                    }}
                  >
                    <button className="disc" onClick={() => void player.select(index)}>
                      <span className="number">{index + 1}</span>
                      <Cover disc={dressed(disc, state.covers)} />
                      <span className="names">
                        <strong>{disc.title}</strong>
                        <span>{disc.artist}</span>
                      </span>
                    </button>
                    {disc.kind === 'mix' && !disc.gift && (
                      <button className="link" aria-label={`Edit ${disc.title}`} onClick={() => setEditing(disc.uri)}>
                        Edit
                      </button>
                    )}
                    {disc.kind !== 'mix' && (
                      <CoverButton
                        target={targetOf(disc)}
                        open={designing === disc.uri}
                        onToggle={() => setDesigning(designing === disc.uri ? null : disc.uri)}
                      />
                    )}
                    <button
                      className="remove"
                      aria-label={`Remove ${disc.title}`}
                      title="Remove"
                      onClick={() => mayDiscard([disc]) && player.remove(index)}
                    >
                      ×
                    </button>
                  </li>
                  {designing === disc.uri && (
                    <li className="designing">
                      <CoverPanel player={player} target={targetOf(disc)} own={state.covers[disc.uri]} />
                    </li>
                  )}
                </Fragment>
              ))}
            </ul>
            <div className="row-head">
              {state.rack.length > 0 && (
                <button className="link" onClick={() => mayDiscard(state.rack) && player.clear()}>
                  Empty the rack
                </button>
              )}
              {missingDemo && (
                <button className="link" onClick={() => player.restoreDemo()}>
                  Add the demo discs
                </button>
              )}
            </div>
          </>
        ) : state.connected ? (
          <>
            <Library player={player} state={state} />
            <div className="row-head">
              <button className="link" onClick={() => void player.disconnect()}>
                Disconnect Spotify
              </button>
            </div>
          </>
        ) : (
          <Setup player={player} state={state} />
        )}
      </div>
    </aside>
  )
}
