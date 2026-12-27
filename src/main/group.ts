import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, safeStorage } from 'electron'
import { readCover, readName, readTarget, type GroupView, type Membership } from '../shared/group'

/** Where the group server runs. To use one on this computer instead, see server/README.md. */
const SERVER = import.meta.env.MAIN_VITE_GROUP_SERVER || 'https://samofon.samirsimnica32.workers.dev'
const ID = /^[0-9a-f-]{36}$/

type Session = Membership & { token: string }

const sessionPath = () => join(app.getPath('userData'), 'group-session.bin')
let session: Session | null | undefined

function load(): Session | null {
  if (session !== undefined) return session
  try {
    session = existsSync(sessionPath())
      ? (JSON.parse(safeStorage.decryptString(readFileSync(sessionPath()))) as Session)
      : null
  } catch {
    session = null
  }
  return session
}

function keep(next: Session): void {
  session = next
  // Without OS encryption the session is kept in memory only.
  if (safeStorage.isEncryptionAvailable()) {
    writeFileSync(sessionPath(), safeStorage.encryptString(JSON.stringify(next)), { mode: 0o600 })
  }
}

function forget(): void {
  session = null
  rmSync(sessionPath(), { force: true })
}

async function request<T>(method: string, path: string, data?: object): Promise<T> {
  const token = load()?.token
  let response: Response
  try {
    response = await fetch(SERVER + path, {
      method,
      headers: {
        ...(data && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` })
      },
      body: data && JSON.stringify(data),
      signal: AbortSignal.timeout(15_000)
    })
  } catch {
    throw new Error('Your group could not be reached. Try again in a moment.')
  }
  const answer = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (response.ok) return answer
  // Only if nothing newer replaced it while this was on its way.
  if (response.status === 401 && load()?.token === token) forget()
  throw new Error(typeof answer.error === 'string' ? answer.error : 'The group server had a problem. Try again in a moment.')
}

/** The token stays here: the window never needs it. */
export function membership(): Membership | null {
  const current = load()
  return current && { memberId: current.memberId, name: current.name, code: current.code }
}

async function enter(path: string, data: object): Promise<Membership | null> {
  if (load()) throw new Error('Leave your group first.')
  const { memberId, name, code, token } = await request<Session>('POST', path, data)
  keep({ memberId, name, code, token })
  return membership()
}

export const create = (name: unknown) => enter('/groups', { name })
export const joinWith = (name: unknown, code: unknown) => enter('/join', { name, code })

export async function leave(): Promise<void> {
  await request('POST', '/leave')
  forget()
}

/** Other people wrote most of this, so everything in it is checked. */
export async function view(): Promise<GroupView> {
  const { members, covers } = await request<GroupView>('GET', '/group')
  return {
    members: members.filter(({ id }) => ID.test(id)).map(({ id, name }) => ({ id, name: readName(name) })),
    covers: covers.flatMap((cover) => {
      const target = readTarget(cover)
      if (!target || !ID.test(cover.id) || !ID.test(cover.memberId)) return []
      return [{ ...target, id: cover.id, memberId: cover.memberId, version: String(cover.version) }]
    })
  }
}

export async function share(unchecked: unknown, picture: unknown): Promise<void> {
  const target = readTarget(unchecked)
  const cover = readCover(picture)
  if (!target || !cover) throw new Error('That cover cannot be shared.')
  await request('POST', '/covers', { ...target, cover })
}

const covers = (id: unknown) => {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('That cover could not be found.')
  return `/covers/${id}`
}

export const unshare = (id: unknown) => request('DELETE', covers(id)).then(() => undefined)

export async function image(id: unknown): Promise<string> {
  const cover = readCover((await request<{ cover: string }>('GET', covers(id))).cover)
  if (!cover) throw new Error('That cover could not be read.')
  return cover
}
