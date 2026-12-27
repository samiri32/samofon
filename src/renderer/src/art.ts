import type { Disc } from '../../shared/types'

const SIZE = 768
const images = new Map<string, Promise<string | null>>()

/** Cover art as a data URL, fetched once per address. */
export function loadCover(url: string): Promise<string | null> {
  if (url.startsWith('data:')) return Promise.resolve(url)
  let cover = images.get(url)
  if (!cover) {
    cover = window.spotify.image(url).then((result) => {
      if (!result.ok) images.delete(url)
      return result.ok ? result.value : null
    })
    images.set(url, cover)
  }
  return cover
}

type Painter = (c: CanvasRenderingContext2D) => void

function fill(c: CanvasRenderingContext2D, colour: string): void {
  c.fillStyle = colour
  c.fillRect(0, 0, SIZE, SIZE)
}

function circle(c: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string): void {
  c.fillStyle = colour
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}

const M = SIZE / 2
const painters: Record<string, Painter> = {
  rings: (c) => {
    fill(c, '#e8dfcc')
    ;['#c8452d', '#e8dfcc', '#1f3d4d', '#e8dfcc', '#d99a2b'].forEach((colour, i) => circle(c, M, M, 350 - i * 52, colour))
  },
  split: (c) => {
    fill(c, '#1d4fa3')
    c.fillStyle = '#f1ede4'
    c.fillRect(0, M, SIZE, M)
    circle(c, M + 150, M, 110, '#e2562f')
  },
  stripes: (c) => {
    fill(c, '#f0c22e')
    c.fillStyle = '#17181a'
    for (let i = 0; i < 12; i++) c.fillRect(i * 66, 0, 6 + i * 4, SIZE)
  },
  dots: (c) => {
    fill(c, '#dfe6e6')
    for (let x = 0; x < 9; x++) for (let y = 0; y < 9; y++) circle(c, x * 90 + 24, y * 90 + 24, 6 + ((x * 5 + y * 3) % 8) * 4, '#2c7a78')
  },
  arc: (c) => {
    fill(c, '#17181a')
    c.lineWidth = 34
    ;['#f3e9d8', '#e98a6a', '#b9405a', '#5b2a57'].forEach((colour, i) => {
      c.strokeStyle = colour
      c.beginPath()
      c.arc(M, SIZE * 0.86, 520 - i * 74, Math.PI, 0)
      c.stroke()
    })
  },
  grid: (c) => {
    fill(c, '#22315c')
    for (let x = 0; x < 8; x++)
      for (let y = 0; y < 8; y++) {
        c.fillStyle = (x * 7 + y * 11) % 5 === 0 ? '#f7d774' : '#31447a'
        c.fillRect(x * 96 + 12, y * 96 + 12, 72, 72)
      }
  },
  wedge: (c) => {
    fill(c, '#f39a2d')
    for (let i = 0; i < 12; i += 2) {
      c.fillStyle = '#fbe3b4'
      c.beginPath()
      c.moveTo(M, M)
      c.arc(M, M, 540, (i * Math.PI) / 6, ((i + 1) * Math.PI) / 6)
      c.fill()
    }
  },
  waves: (c) => {
    fill(c, '#eef0ec')
    c.lineWidth = 20
    c.strokeStyle = '#1b5e7a'
    for (let y = -20; y < SIZE + 40; y += 58) {
      c.beginPath()
      for (let x = 0; x <= SIZE; x += 8) c.lineTo(x, y + Math.sin(x / 62 + y / 90) * 18)
      c.stroke()
    }
  }
}

export function paintDemo(uri: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const c = canvas.getContext('2d')!
  ;(painters[uri.slice(5)] ?? painters.rings)(c)
  return canvas
}

const thumbs = new Map<string, string>()

export function demoThumb(uri: string): string {
  let thumb = thumbs.get(uri)
  if (!thumb) {
    const small = document.createElement('canvas')
    small.width = small.height = 112
    small.getContext('2d')!.drawImage(paintDemo(uri), 0, 0, 112, 112)
    thumb = small.toDataURL()
    thumbs.set(uri, thumb)
  }
  return thumb
}

/** The square artwork that gets printed on a disc's face. */
export async function discArt(disc: Disc): Promise<HTMLCanvasElement> {
  if (disc.kind === 'demo' && !disc.imageUrl) return paintDemo(disc.uri)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const c = canvas.getContext('2d')!
  fill(c, '#c9cbcd')
  const cover = disc.imageUrl ? await loadCover(disc.imageUrl) : null
  if (cover) {
    const image = new Image()
    image.src = cover
    await image.decode().catch(() => undefined)
    if (image.naturalWidth) {
      const side = Math.min(image.naturalWidth, image.naturalHeight)
      c.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, SIZE, SIZE)
      return canvas
    }
  }
  c.fillStyle = '#222'
  c.textAlign = 'center'
  c.font = '600 54px "Helvetica Neue", Arial, sans-serif'
  c.fillText(disc.title, M, 200, 520)
  return canvas
}
