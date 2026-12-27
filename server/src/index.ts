import {
  COVER_MAX_LENGTH,
  MAX_MEMBERS,
  MAX_SHARED,
  fingerprint,
  newCode,
  readCode,
  readCover,
  readName,
  readTarget,
  type GroupView,
  type Member,
  type Membership,
  type SharedCover
} from '../../src/shared/group'

interface Env {
  DB: D1Database
  DOOR: RateLimit
}

/** Far more than a circle of friends needs, and few enough to stay within the free plan. */
const MAX_GROUPS = 50

/** A problem to explain to the person using the app. */
class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

async function hash(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const newToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('')

async function body(request: Request): Promise<Record<string, unknown>> {
  const limit = COVER_MAX_LENGTH + 5000
  if (Number(request.headers.get('content-length') ?? Infinity) > limit) throw new Refusal(413, 'That is too big to share.')
  const data = await request.json().catch(() => null)
  if (typeof data !== 'object' || data === null) throw new Refusal(400, 'That request was not understood.')
  return data as Record<string, unknown>
}

/** Slows down anyone trying to get in over and over. */
async function knock(request: Request, door: RateLimit): Promise<void> {
  const { success } = await door.limit({ key: request.headers.get('cf-connecting-ip') ?? 'local' })
  if (!success) throw new Refusal(429, 'Too many tries. Wait a minute, then try again.')
}

async function memberOf(request: Request, db: D1Database): Promise<{ id: string; group: string }> {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1]
  const member = token
    ? await db
        .prepare('SELECT id, group_id AS "group" FROM members WHERE token_hash = ?')
        .bind(await hash(token))
        .first<{ id: string; group: string }>()
    : null
  if (!member) throw new Refusal(401, 'You are no longer in this group.')
  return member
}

/** Adds someone to a group, unless it is full. */
async function enter(db: D1Database, group: string, name: string, code: string): Promise<Membership & { token: string }> {
  const token = newToken()
  const id = crypto.randomUUID()
  const { meta } = await db
    .prepare(
      `INSERT INTO members (id, group_id, name, token_hash, joined_at)
       SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM members WHERE group_id = ?2) < ?6`
    )
    .bind(id, group, name, await hash(token), Date.now(), MAX_MEMBERS)
    .run()
  if (meta.changes === 0) throw new Refusal(409, `That group is full. A group holds ${MAX_MEMBERS} people.`)
  return { memberId: id, name, code, token }
}

function nameIn(data: Record<string, unknown>): string {
  const name = readName(data.name)
  if (!name) throw new Refusal(400, 'Enter your name first, so friends know whose covers are yours.')
  return name
}

async function createGroup(request: Request, db: D1Database) {
  const name = nameIn(await body(request))
  const id = crypto.randomUUID()
  const code = newCode()
  const { meta } = await db
    .prepare('INSERT INTO groups (id, code_hash) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM groups) < ?3')
    .bind(id, await hash(code), MAX_GROUPS)
    .run()
  if (meta.changes === 0) throw new Refusal(409, 'There is no room for another group right now.')
  return enter(db, id, name, code)
}

async function joinGroup(request: Request, db: D1Database) {
  const data = await body(request)
  const name = nameIn(data)
  const code = readCode(data.code)
  const group = code
    ? await db.prepare('SELECT id FROM groups WHERE code_hash = ?').bind(await hash(code)).first<{ id: string }>()
    : null
  if (!code || !group) throw new Refusal(404, 'No group has that invite code. Check it and try again.')
  return enter(db, group.id, name, code)
}

async function viewGroup(request: Request, db: D1Database): Promise<GroupView> {
  const { group } = await memberOf(request, db)
  const [members, covers] = await db.batch([
    db.prepare('SELECT id, name FROM members WHERE group_id = ? ORDER BY joined_at').bind(group),
    db
      .prepare(
        `SELECT id, member_id AS memberId, uri, kind AS "of", title, artist, version
         FROM covers WHERE group_id = ? ORDER BY shared_at DESC`
      )
      .bind(group)
  ])
  return { members: members.results as Member[], covers: covers.results as SharedCover[] }
}

/** The last one out takes the group with them. */
async function leaveGroup(request: Request, db: D1Database) {
  const { id, group } = await memberOf(request, db)
  await db.batch([
    db.prepare('DELETE FROM covers WHERE member_id = ?').bind(id),
    db.prepare('DELETE FROM members WHERE id = ?').bind(id),
    db.prepare('DELETE FROM groups WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM members WHERE group_id = ?1)').bind(group)
  ])
  return {}
}

async function shareCover(request: Request, db: D1Database) {
  const { id, group } = await memberOf(request, db)
  const data = await body(request)
  const target = readTarget(data)
  const cover = readCover(data.cover)
  if (!target || !cover) throw new Refusal(400, 'That cover cannot be shared.')
  const { meta } = await db
    .prepare(
      `INSERT INTO covers (id, group_id, member_id, uri, kind, title, artist, cover, version, shared_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10
       WHERE (SELECT COUNT(*) FROM covers WHERE member_id = ?3 AND uri <> ?4) < ?11
       ON CONFLICT (member_id, uri) DO UPDATE SET
         title = excluded.title, artist = excluded.artist, cover = excluded.cover,
         version = excluded.version, shared_at = excluded.shared_at`
    )
    .bind(
      crypto.randomUUID(), group, id, target.uri, target.of, target.title, target.artist,
      cover, fingerprint(cover), Date.now(), MAX_SHARED
    )
    .run()
  if (meta.changes === 0) throw new Refusal(409, `You have shared ${MAX_SHARED} covers, which is the most. Stop sharing one first.`)
  return {}
}

async function readShared(request: Request, db: D1Database, cover: string) {
  const { group } = await memberOf(request, db)
  const found = await db
    .prepare('SELECT cover FROM covers WHERE id = ? AND group_id = ?')
    .bind(cover, group)
    .first<{ cover: string }>()
  if (!found) throw new Refusal(404, 'That cover is no longer shared.')
  return found
}

async function unshareCover(request: Request, db: D1Database, cover: string) {
  const { id } = await memberOf(request, db)
  await db.prepare('DELETE FROM covers WHERE id = ? AND member_id = ?').bind(cover, id).run()
  return {}
}

async function route(request: Request, { DB: db, DOOR }: Env): Promise<object> {
  const { pathname } = new URL(request.url)
  const cover = /^\/covers\/([0-9a-f-]{36})$/.exec(pathname)?.[1]
  if (cover && request.method === 'GET') return readShared(request, db, cover)
  if (cover && request.method === 'DELETE') return unshareCover(request, db, cover)
  switch (`${request.method} ${pathname}`) {
    case 'POST /groups':
      await knock(request, DOOR)
      return createGroup(request, db)
    case 'POST /join':
      await knock(request, DOOR)
      return joinGroup(request, db)
    case 'POST /leave':
      return leaveGroup(request, db)
    case 'GET /group':
      return viewGroup(request, db)
    case 'POST /covers':
      return shareCover(request, db)
  }
  throw new Refusal(404, 'Not found.')
}

export default {
  async fetch(request, env) {
    const headers = { 'Cache-Control': 'no-store' }
    try {
      return Response.json(await route(request, env), { headers })
    } catch (error) {
      if (error instanceof Refusal) return Response.json({ error: error.message }, { status: error.status, headers })
      console.error(error)
      return Response.json({ error: 'The group server had a problem. Try again in a moment.' }, { status: 500, headers })
    }
  }
} satisfies ExportedHandler<Env>
