import type { Song } from './types'

export interface Gift {
  uri: string
  title: string
  from: string
  note: string
  /** A picture as a data URL. */
  cover?: string
  songs: Song[]
}

export const GIFT_EXTENSION = 'samofon'
export const GIFT_MAX_BYTES = 2_000_000
const VERSION = 1
const MAX_SONGS = 100

const text = (value: unknown, limit: number) => (typeof value === 'string' ? value.trim().slice(0, limit) : '')

export const isCover = (value: unknown): value is string =>
  typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)

export const writeGift = (gift: Gift): string => JSON.stringify({ samofon: VERSION, ...gift })

/** Reads a gift file. It came from someone else, so nothing in it is trusted. */
export function readGift(source: string): Gift {
  const broken = new Error('That file is not a Samofon disc, or it is damaged.')
  if (source.length > GIFT_MAX_BYTES) throw broken
  let data: Record<string, unknown>
  try {
    data = JSON.parse(source)
  } catch {
    throw broken
  }
  if (typeof data !== 'object' || data === null || typeof data.samofon !== 'number') throw broken
  if (data.samofon > VERSION) throw new Error('This disc was made with a newer Samofon. Update yours to open it.')
  if (typeof data.uri !== 'string' || !/^mix:[a-z0-9]{1,24}$/.test(data.uri) || !Array.isArray(data.songs)) throw broken
  const songs: Song[] = []
  for (const song of data.songs.slice(0, MAX_SONGS)) {
    if (typeof song?.uri !== 'string' || !/^spotify:track:[A-Za-z0-9]{1,40}$/.test(song.uri)) continue
    const hosted = typeof song.imageUrl === 'string' && /^https:\/\/[a-z0-9.-]+\.(scdn\.co|spotifycdn\.com)\//.test(song.imageUrl)
    songs.push({
      uri: song.uri,
      title: text(song.title, 200),
      artist: text(song.artist, 200),
      imageUrl: hosted ? song.imageUrl : undefined
    })
  }
  if (songs.length === 0) throw broken
  return {
    uri: data.uri,
    title: text(data.title, 60) || 'A mix for you',
    from: text(data.from, 40),
    note: text(data.note, 500),
    cover: isCover(data.cover) ? data.cover : undefined,
    songs
  }
}

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)

/** A page anyone can open in a browser, with or without Samofon. */
export function giftPage(gift: Gift): string {
  const songs = gift.songs
    .map(
      (song, index) =>
        `<li><details><summary>Song ${index + 1}</summary><a href="https://open.spotify.com/track/${song.uri.split(':')[2]}" target="_blank" rel="noopener">${escape(song.title)}</a><span>${escape(song.artist)}</span></details></li>`
    )
    .join('\n')
  const face = gift.cover ? `<img src="${escape(gift.cover)}" alt="">` : ''
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>${escape(gift.title)}</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;padding:7vh 24px 60px;background:#cfccc6;color:#1b1c1e;font:17px/1.5 "Helvetica Neue",Helvetica,Arial,sans-serif}
main{max-width:420px;margin:auto}
.disc{position:relative;width:min(300px,76vw);aspect-ratio:1;margin:0 auto 36px;border-radius:50%;background:#ff7a2b;box-shadow:0 18px 30px rgb(0 0 0/.22)}
.disc img{width:100%;height:100%;display:block;border-radius:50%;object-fit:cover;animation:spin 9s linear infinite}
.disc:after{content:"";position:absolute;inset:41%;border-radius:50%;border:14px solid #c9cbcd;background:#cfccc6}
@keyframes spin{to{transform:rotate(1turn)}}
@media(prefers-reduced-motion:reduce){.disc img{animation:none}}
h1{margin:0;font-size:32px;font-weight:500;line-height:1.15;overflow-wrap:anywhere}
.from{margin:6px 0 0;color:#5f5e5a}
.note{margin:22px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.hint{margin:34px 0 8px;color:#5f5e5a;font-size:15px}
ol{list-style:none;margin:0;padding:0;border-top:1px solid #b4b0a7}
li{border-bottom:1px solid #b4b0a7}
summary{padding:12px 0;cursor:pointer}
details[open] summary{padding-bottom:0;color:#5f5e5a;font-size:14px}
a{display:block;color:inherit;font-weight:500;text-underline-offset:3px}
details span{display:block;padding-bottom:12px;color:#5f5e5a;font-size:15px}
</style>
<main>
<div class="disc">${face}</div>
<h1>${escape(gift.title)}</h1>
${gift.from ? `<p class="from">A disc from ${escape(gift.from)}</p>` : ''}
${gift.note ? `<p class="note">${escape(gift.note)}</p>` : ''}
<p class="hint">The songs are hidden. Open them one at a time, then play them on Spotify.</p>
<ol>
${songs}
</ol>
</main>
</html>
`
}
