import { useEffect, useMemo, useState } from 'react'
import { fingerprint, type CoverTarget, type SharedCover } from '../../shared/group'
import { CoverMaker } from './CoverMaker'
import type { CustomCover } from './covers'
import { friends, useFriends } from './friends'
import type { Player } from './player'

export function FriendImage({ cover }: { cover: SharedCover }) {
  const [source, setSource] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void friends.image(cover).then((image) => live && setSource(image))
    return () => {
      live = false
    }
  }, [cover.id, cover.version])
  return source ? <img className="cover" src={source} alt="" /> : <span className="cover" />
}

function Share({ target, own }: { target: CoverTarget; own: CustomCover | undefined }) {
  const { membership, busy, error } = useFriends()
  const version = useMemo(() => own && fingerprint(own.cover), [own])
  if (!membership) {
    return own ? <p className="hint">To share this design, start or join a group under Friends.</p> : null
  }
  const mine = friends.mine(target)
  const current = mine !== undefined && mine.version === version
  return (
    <>
      {own?.from && <p className="hint">Made by {own.from}.</p>}
      {(mine || (own && !own.from)) && (
        <div className="toggles">
          {own && !own.from && (
            <button disabled={busy || current} onClick={() => void friends.share(target, own.cover)}>
              {current ? 'Shared with friends' : mine ? 'Share new version' : 'Share design'}
            </button>
          )}
          {mine && (
            <button disabled={busy} onClick={() => void friends.unshare(mine)}>
              Stop sharing
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}

/** Everything about the cover of one disc or song: making it, sharing it, and what friends made. */
export function CoverPanel({ player, target, own }: { player: Player; target: CoverTarget; own: CustomCover | undefined }) {
  useFriends()
  const theirs = friends.others(target)

  const use = async (cover: SharedCover) => {
    const image = await friends.image(cover)
    if (!image) return player.fail('That cover could not be loaded.')
    // A drawing cannot be brought back, so replacing one is worth a question.
    if (own && !own.from && !window.confirm('Replace your own cover? This can’t be undone.')) return
    void player.setCover(target, image, friends.nameOf(cover))
  }

  return (
    <div className="cover-panel">
      <CoverMaker cover={own?.cover} onCover={(cover) => void player.setCover(target, cover)} />
      <Share target={target} own={own} />
      {theirs.length > 0 && (
        <>
          <div className="row-head">Friends’ covers</div>
          <div className="friend-covers">
            {theirs.map((cover) => (
              <button key={cover.id} title="Use this cover" aria-label={`Use the cover by ${friends.nameOf(cover)}`} onClick={() => void use(cover)}>
                <FriendImage cover={cover} />
                <span>{friends.nameOf(cover)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** Opens and closes the panel, and tells how many friends made a cover. */
export function CoverButton(props: { target: CoverTarget; open: boolean; onToggle: () => void }) {
  const { target, open, onToggle } = props
  useFriends()
  const count = friends.others(target).length
  const theirs = count ? `, ${count} from friends` : ''
  return (
    <button className="link" aria-label={`Change the cover of ${target.title}${theirs}`} aria-expanded={open} onClick={onToggle}>
      Cover{count > 0 && ` · ${count}`}
    </button>
  )
}
