import { useSyncExternalStore } from 'react'
import { sameTarget, type CoverTarget, type GroupView, type Membership, type SharedCover } from '../../shared/group'
import type { Result } from '../../shared/types'

interface FriendsState extends GroupView {
  membership: Membership | null
  busy: boolean
  error: string | null
}

const nobody: GroupView = { members: [], covers: [] }

/** The group this person shares covers with, if any. */
class Friends {
  private state: FriendsState = { ...nobody, membership: null, busy: false, error: null }
  private listeners = new Set<() => void>()
  private images = new Map<string, Promise<string | null>>()

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  snapshot = () => this.state

  private set(change: Partial<FriendsState>): void {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((listener) => listener())
  }

  /** Looks for new covers. */
  refresh = async (): Promise<void> => {
    const membership = await window.group.membership()
    if (!membership.ok) return
    if (!membership.value) return this.set({ ...nobody, membership: null })
    this.set({ membership: membership.value })
    const view = await window.group.view()
    if (view.ok) return this.set({ ...view.value, error: null })
    // The server may have said this person is no longer a member.
    const still = await window.group.membership()
    this.set({ error: view.error, ...(still.ok && !still.value && { ...nobody, membership: null }) })
  }

  /** Runs one change at a time, then shows how things stand. */
  private async change(run: () => Promise<Result<unknown>>): Promise<void> {
    if (this.state.busy) return
    this.set({ busy: true, error: null })
    const result = await run()
    await this.refresh()
    this.set({ busy: false, ...(!result.ok && { error: result.error }) })
  }

  create = (name: string) => this.change(() => window.group.create(name))
  join = (name: string, code: string) => this.change(() => window.group.join(name, code))
  leave = () => this.change(() => window.group.leave())
  unshare = (cover: SharedCover) => this.change(() => window.group.unshare(cover.id))
  /** Sharing again replaces what was shared before, even if Spotify now uses another address. */
  share = (target: CoverTarget, cover: string) =>
    this.change(() => window.group.share({ ...target, uri: this.mine(target)?.uri ?? target.uri }, cover))

  mine(target: CoverTarget): SharedCover | undefined {
    const { covers, membership } = this.state
    return covers.find((cover) => cover.memberId === membership?.memberId && sameTarget(cover, target))
  }

  /** What friends made for this disc or song. */
  others(target: CoverTarget): SharedCover[] {
    const { covers, membership } = this.state
    return covers.filter((cover) => cover.memberId !== membership?.memberId && sameTarget(cover, target))
  }

  nameOf = (cover: SharedCover) => this.state.members.find(({ id }) => id === cover.memberId)?.name ?? 'A friend'

  image({ id, version }: SharedCover): Promise<string | null> {
    const key = `${id} ${version}`
    let image = this.images.get(key)
    if (!image) {
      image = window.group.image(id).then((result) => {
        if (!result.ok) this.images.delete(key)
        return result.ok ? result.value : null
      })
      this.images.set(key, image)
    }
    return image
  }
}

export const friends = new Friends()
export const useFriends = () => useSyncExternalStore(friends.subscribe, friends.snapshot)
