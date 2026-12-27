import { useEffect, useRef, useState, type PointerEvent } from 'react'

const SIZE = 480
const COLOURS = ['#1b1c1e', '#f4efe4', '#d8432e', '#ff7a2b', '#f0c22e', '#2f7d5b', '#2457a8', '#8a4a86']

function square(source: CanvasImageSource, width: number, height: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const c = canvas.getContext('2d')!
  const side = Math.min(width, height)
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, SIZE, SIZE)
  c.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIZE, SIZE)
  return canvas.toDataURL('image/jpeg', 0.84)
}

/** Shrinks any picture to a small square, which also drops its hidden photo data. */
export async function shrinkCover(url: string): Promise<string> {
  const image = new Image()
  image.src = url
  await image.decode()
  return square(image, image.naturalWidth, image.naturalHeight)
}

function DrawingPad({ onDone, onCancel }: { onDone: (cover: string) => void; onCancel: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [colour, setColour] = useState(COLOURS[2])
  const [width, setWidth] = useState(18)

  const fill = (paint: string) => {
    const c = canvas.current!.getContext('2d')!
    c.fillStyle = paint
    c.fillRect(0, 0, SIZE, SIZE)
  }
  useEffect(() => fill(COLOURS[1]), [])

  const draw = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const point = { x: ((event.clientX - box.left) / box.width) * SIZE, y: ((event.clientY - box.top) / box.height) * SIZE }
    const from = event.type === 'pointerdown' ? point : last.current
    if (!from) return
    const c = canvas.current!.getContext('2d')!
    c.strokeStyle = colour
    c.lineWidth = width
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(from.x, from.y)
    c.lineTo(point.x, point.y)
    c.stroke()
    last.current = point
  }

  return (
    <div className="pad">
      <div className="pad-disc">
        <canvas
          ref={canvas}
          width={SIZE}
          height={SIZE}
          aria-label="Drawing area for the cover"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            draw(event)
          }}
          onPointerMove={draw}
          onPointerUp={() => (last.current = null)}
          onPointerCancel={() => (last.current = null)}
        />
      </div>
      <div className="swatches">
        {COLOURS.map((option) => (
          <button
            key={option}
            aria-label={`Colour ${option}`}
            aria-pressed={colour === option}
            style={{ background: option }}
            onClick={() => setColour(option)}
          />
        ))}
      </div>
      <label className="check">
        Brush
        <input type="range" min={4} max={70} value={width} onChange={(event) => setWidth(Number(event.target.value))} />
      </label>
      <div className="toggles">
        <button onClick={() => onDone(square(canvas.current!, SIZE, SIZE))}>Use drawing</button>
        <button onClick={() => fill(colour)}>Fill</button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}

export function CoverMaker({ cover, onCover }: { cover?: string; onCover: (cover: string | undefined) => void }) {
  const [drawing, setDrawing] = useState(false)
  const [error, setError] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  const pick = async (file: File | undefined) => {
    if (!file) return
    const url = URL.createObjectURL(file)
    try {
      onCover(await shrinkCover(url))
      setError(false)
    } catch {
      setError(true)
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  if (drawing) {
    return (
      <DrawingPad
        onCancel={() => setDrawing(false)}
        onDone={(drawn) => {
          onCover(drawn)
          setDrawing(false)
        }}
      />
    )
  }
  return (
    <div className="cover-maker">
      {cover ? <img className="cover" src={cover} alt="Your cover" /> : <span className="cover" />}
      <div className="toggles">
        <button onClick={() => picker.current!.click()}>Choose picture</button>
        <button onClick={() => setDrawing(true)}>Draw</button>
        {cover && <button onClick={() => onCover(undefined)}>Remove</button>}
      </div>
      <input
        ref={picker}
        hidden
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          void pick(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      {error && <p role="alert">That picture could not be read. Try a PNG or JPEG.</p>}
    </div>
  )
}
