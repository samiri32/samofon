import { isCover } from './gift'

/** What a cover was made for. */
export interface CoverTarget {
  uri: string
  title: string
  artist: string
  of: 'disc' | 'song'
}

export interface Member {
  id: string
  name: string
}

/** A cover someone shared. The picture itself is fetched separately. */
export interface SharedCover extends CoverTarget {
  id: string
  memberId: string
  /** Changes with the picture. */
  version: string
}

export interface GroupView {
  members: Member[]
  /** Newest first. */
  covers: SharedCover[]
}

/** This person's place in their group. */
export interface Membership {
  memberId: string
  name: string
  code: string
}

export const NAME_LIMIT = 40
export const MAX_MEMBERS = 12
export const MAX_SHARED = 300
export const COVER_MAX_LENGTH = 400_000

const text = (value: unknown, limit: number) => (typeof value === 'string' ? value.trim().slice(0, limit) : '')
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Whether two covers are for the same thing. Spotify lists one recording under
 * several addresses, so for songs a matching title and artist also counts.
 */
export const sameTarget = (a: CoverTarget, b: CoverTarget) =>
  a.of === b.of && (a.uri === b.uri || (a.of === 'song' && same(a.title, b.title) && same(a.artist, b.artist)))

export const readName = (value: unknown) => text(value, NAME_LIMIT)

const DISC = /^(spotify:(album|playlist):[A-Za-z0-9]{1,40}|demo:[a-z]{1,20})$/
const SONG = /^(spotify:track:[A-Za-z0-9]{1,40}|demo:[a-z]{1,20}#\d{1,3})$/

/** Checks what a cover is for, or gives null. Used on both ends, as neither trusts the other. */
export function readTarget(value: unknown): CoverTarget | null {
  const { uri, title, artist, of } = (value ?? {}) as Record<string, unknown>
  if (typeof uri !== 'string' || (of !== 'disc' && of !== 'song') || !(of === 'disc' ? DISC : SONG).test(uri)) return null
  return { uri, title: text(title, 200), artist: text(artist, 200), of }
}

export const readCover = (value: unknown): string | null =>
  isCover(value) && value.length <= COVER_MAX_LENGTH ? value : null

// Without the letters that are easily misread: I, L, O and U.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const CODE_LENGTH = 16

/** An invite code such as 7KQ2-M0XR-…, with 80 random bits so it cannot be guessed. */
export function newCode(): string {
  const letters = Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (byte) => ALPHABET[byte & 31]).join('')
  return letters.match(/.{4}/g)!.join('-')
}

/** Tidies a typed code, or gives null when it cannot be one. */
export function readCode(value: unknown): string | null {
  const letters = text(value, 100).toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  if (letters.length !== CODE_LENGTH || [...letters].some((letter) => !ALPHABET.includes(letter))) return null
  return letters.match(/.{4}/g)!.join('-')
}

/** A short name for a picture's contents, to tell versions apart. Not for security. */
export function fingerprint(cover: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < cover.length; i++) {
    const character = cover.charCodeAt(i)
    a = Math.imul(a ^ character, 2654435761)
    b = Math.imul(b ^ character, 1597334677)
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0')
}
