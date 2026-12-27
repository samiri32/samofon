import { useEffect, useState, type FormEvent } from 'react'
import { NAME_LIMIT } from '../../shared/group'
import { FriendImage } from './CoverPanel'
import { friends, useFriends } from './friends'

function Welcome({ busy }: { busy: boolean }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const join = (event: FormEvent) => {
    event.preventDefault()
    void friends.join(name, code)
  }
  return (
    <>
      <p>See the covers your friends make, and share your own. Only covers you choose to share are sent.</p>
      <label className="field">
        Your name
        <input value={name} maxLength={NAME_LIMIT} onChange={(event) => setName(event.target.value)} />
      </label>
      <h2>Join a group</h2>
      <form onSubmit={join}>
        <label className="field">
          Invite code
          <input value={code} maxLength={40} placeholder="XXXX-XXXX-XXXX-XXXX" onChange={(event) => setCode(event.target.value)} />
        </label>
        <button className="solid" disabled={busy || !name.trim() || !code.trim()}>
          Join
        </button>
      </form>
      <h2>Or start one</h2>
      <button className="outline" disabled={busy || !name.trim()} onClick={() => void friends.create(name)}>
        Start a group
      </button>
    </>
  )
}

/** The group: who is in it, how to invite someone, and what was shared lately. */
export function FriendsTab() {
  const { membership, members, covers, busy, error } = useFriends()
  const [copied, setCopied] = useState(false)
  useEffect(() => void friends.refresh(), [])

  const leave = () => {
    if (window.confirm('Leave this group? Friends will no longer see the covers you shared.')) void friends.leave()
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!membership ? (
        <Welcome busy={busy} />
      ) : (
        <>
          <div className="row-head">Invite code</div>
          <div className="setup">
            <code>{membership.code}</code>
          </div>
          <button
            className="outline"
            onClick={() => void navigator.clipboard.writeText(membership.code).then(() => setCopied(true))}
          >
            {copied ? 'Copied' : 'Copy invite code'}
          </button>
          <p className="hint">Anyone with this code can join and see the shared covers.</p>
          <div className="row-head">{members.length === 1 ? '1 person' : `${members.length} people`}</div>
          <ul>
            {members.map(({ id, name }) => (
              <li key={id}>
                <span className="disc">
                  {name}
                  {id === membership.memberId && ' (you)'}
                </span>
              </li>
            ))}
          </ul>
          <div className="row-head">
            <span>Shared covers</span>
            <button className="link" onClick={() => void friends.refresh()}>
              Refresh
            </button>
          </div>
          {covers.length === 0 && <p>Nothing yet. Make a cover, then choose Share design.</p>}
          <ul>
            {covers.map((cover) => (
              <li key={cover.id}>
                <span className="disc">
                  <FriendImage cover={cover} />
                  <span className="names">
                    <strong>{cover.title}</strong>
                    <span>
                      {cover.memberId === membership.memberId ? 'You' : friends.nameOf(cover)} · {cover.of === 'song' ? 'Song' : 'Disc'}
                    </span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className="row-head">
            <button className="link" disabled={busy} onClick={leave}>
              Leave group
            </button>
          </div>
        </>
      )}
    </>
  )
}
