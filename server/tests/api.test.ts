import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import worker from '../src/index'

// A real D1 database that lives only in memory.
let proxy: Awaited<ReturnType<typeof getPlatformProxy>>
beforeAll(async () => {
  proxy = await getPlatformProxy({ configPath: new URL('../wrangler.jsonc', import.meta.url).pathname, persist: false })
  const sql = readFileSync(new URL('../migrations/0001_groups.sql', import.meta.url), 'utf8').replace(/^--.*$/gm, '')
  const db = proxy.env.DB as any
  await db.batch(sql.split(';').filter((part) => part.trim()).map((part) => db.prepare(part)))
})
afterAll(() => proxy.dispose())

/** Lets the tests in as often as they like, until one shuts it. */
let doorOpen = true
const DOOR = { limit: async () => ({ success: doorOpen }) }

async function call(method: string, path: string, token?: string, data?: object) {
  const text = data && JSON.stringify(data)
  const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {}
  if (text) headers['content-length'] = String(text.length)
  const request = new Request(`http://samofon${path}`, { method, headers, body: text })
  const response: Response = await (worker as any).fetch(request, { ...proxy.env, DOOR })
  return { status: response.status, data: (await response.json()) as any }
}

const picture = (seed = 'AAAA') => `data:image/jpeg;base64,${seed}`
const album = { uri: 'spotify:album:1', title: 'Drift', artist: 'Okta', of: 'disc' }
const start = async (name = 'Ana') => (await call('POST', '/groups', undefined, { name })).data
const join = (code: string, name = 'Ben') => call('POST', '/join', undefined, { code, name })

describe('groups', () => {
  it('lets a friend in with the code, however it is typed', async () => {
    const ana = await start()
    const ben = await join(` ${ana.code.toLowerCase().replaceAll('-', ' ')} `)
    expect(ben.status).toBe(200)
    const { data } = await call('GET', '/group', ben.data.token)
    expect(data.members.map((member: any) => member.name)).toEqual(['Ana', 'Ben'])
  })
  it('keeps out wrong codes, missing names and strangers', async () => {
    expect((await join('0000-0000-0000-0000')).status).toBe(404)
    expect((await join((await start()).code, ' ')).status).toBe(400)
    expect((await call('GET', '/group')).status).toBe(401)
    expect((await call('GET', '/group', 'a'.repeat(64))).status).toBe(401)
  })
  it('stops at twelve people', async () => {
    const { code } = await start()
    for (let i = 0; i < 11; i++) expect((await join(code)).status).toBe(200)
    expect((await join(code)).status).toBe(409)
  })
  it('turns away someone who tries too often, but not members', async () => {
    const ana = await start()
    doorOpen = false
    try {
      expect((await join(ana.code)).status).toBe(429)
      expect((await call('POST', '/groups', undefined, { name: 'Eve' })).status).toBe(429)
      expect((await call('GET', '/group', ana.token)).status).toBe(200)
    } finally {
      doorOpen = true
    }
  })
  it('stores neither codes nor tokens', async () => {
    const ana = await start()
    const db = proxy.env.DB as any
    const rows = JSON.stringify([await db.prepare('SELECT * FROM groups').all(), await db.prepare('SELECT * FROM members').all()])
    expect(rows).not.toContain(ana.code)
    expect(rows).not.toContain(ana.token)
  })
  it('forgets someone and their covers when they leave, and the group after the last one', async () => {
    const ana = await start()
    const ben = (await join(ana.code)).data
    await call('POST', '/covers', ben.token, { ...album, cover: picture() })
    await call('POST', '/leave', ben.token)
    expect((await call('GET', '/group', ben.token)).status).toBe(401)
    const { data } = await call('GET', '/group', ana.token)
    expect([data.members.length, data.covers.length]).toEqual([1, 0])
    await call('POST', '/leave', ana.token)
    expect((await join(ana.code)).status).toBe(404)
  })
})

describe('shared covers', () => {
  it('shows a cover to the group and nobody else', async () => {
    const ana = await start()
    const ben = (await join(ana.code)).data
    const stranger = await start('Eve')
    expect((await call('POST', '/covers', ana.token, { ...album, cover: picture() })).status).toBe(200)
    const [shared] = (await call('GET', '/group', ben.token)).data.covers
    expect(shared).toMatchObject({ ...album, memberId: ana.memberId })
    expect((await call('GET', `/covers/${shared.id}`, ben.token)).data.cover).toBe(picture())
    expect((await call('GET', `/covers/${shared.id}`, stranger.token)).status).toBe(404)
    expect((await call('GET', '/group', stranger.token)).data.covers).toEqual([])
  })
  it('replaces a cover that is shared again', async () => {
    const ana = await start()
    await call('POST', '/covers', ana.token, { ...album, cover: picture() })
    const before = (await call('GET', '/group', ana.token)).data.covers[0]
    await call('POST', '/covers', ana.token, { ...album, cover: picture('BBBB') })
    const { covers } = (await call('GET', '/group', ana.token)).data
    expect(covers).toHaveLength(1)
    expect(covers[0].version).not.toBe(before.version)
  })
  it('only lets the maker stop sharing', async () => {
    const ana = await start()
    const ben = (await join(ana.code)).data
    await call('POST', '/covers', ana.token, { ...album, cover: picture() })
    const count = async () => (await call('GET', '/group', ana.token)).data.covers.length
    const [{ id }] = (await call('GET', '/group', ana.token)).data.covers
    await call('DELETE', `/covers/${id}`, ben.token)
    expect(await count()).toBe(1)
    await call('DELETE', `/covers/${id}`, ana.token)
    expect(await count()).toBe(0)
  })
  it('refuses anything that is not a small picture for a real disc or song', async () => {
    const { token } = await start()
    const send = async (change: object) => (await call('POST', '/covers', token, { ...album, cover: picture(), ...change })).status
    expect(await send({ cover: 'https://example.com/a.png' })).toBe(400)
    expect(await send({ cover: 'data:image/svg+xml;base64,AAAA' })).toBe(400)
    expect(await send({ uri: 'mix:abc' })).toBe(400)
    expect(await send({ of: 'song' })).toBe(400)
    expect(await send({ cover: picture('A'.repeat(500_000)) })).toBe(413)
  })
})
