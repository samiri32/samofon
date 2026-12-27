import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Disc, RackContents } from '../../shared/types'
import { Cover } from './Drawer'

/** Must match .mini-row in styles.css: disc size plus the gap between discs. */
const DISC = 104
const GAP = 10
const EMPTY_WIDTH = 170

export const rackWidth = (discs: number) => (discs ? discs * (DISC + GAP) + GAP : EMPTY_WIDTH)

/** A cover worn as a disc: a silver hub and centre hole, as on the rack. */
export function DiscFace({ disc, spinning }: { disc: Pick<Disc, 'kind' | 'uri' | 'imageUrl'> | null; spinning?: boolean }) {
  return <span className={spinning ? 'disc-face spinning' : 'disc-face'}>{disc && <Cover key={disc.uri} disc={disc} />}</span>
}

/** The discs that roll out beside the mini player, alone in a see-through window. */
export function MiniRack() {
  const [{ discs, current, changing }, setContents] = useState<RackContents>({ discs: [], current: null, changing: false, width: 0 })
  const [shelf, setShelf] = useState<{ step: 'in' | 'out' | 'rolling-in'; left: boolean }>({ step: 'in', left: true })
  const row = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let frame = 0
    const stopContents = window.appWindow.onRackContents(setContents)
    const stopRack = window.appWindow.onRack((rack) => {
      cancelAnimationFrame(frame)
      if (!rack.open) return setShelf(({ left }) => ({ step: 'rolling-in', left }))
      // Draw the empty window at its new size first, so the roll starts from its first frame.
      setShelf({ step: 'in', left: rack.left })
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setShelf({ step: 'out', left: rack.left }))
      })
    })
    void window.appWindow.rackReady()
    return () => {
      cancelAnimationFrame(frame)
      stopContents()
      stopRack()
    }
  }, [])

  // Start with the discs nearest the player in view, which is the end of the row when it opens leftward.
  useLayoutEffect(() => {
    const element = row.current
    if (shelf.step === 'out' && element) element.scrollLeft = shelf.left ? element.scrollWidth : 0
  }, [shelf])

  return (
    <div
      className={`mini-rack ${shelf.left ? 'to-left' : 'to-right'} ${shelf.step}`}
      ref={row}
      aria-label="Rack"
      onWheel={(event) => {
        if (row.current) row.current.scrollLeft += event.deltaX + event.deltaY
      }}
    >
      {discs.length === 0 ? (
        <p className="mini-note">No discs yet. Open the big player to add some.</p>
      ) : (
        <div className="mini-row">
          {discs.map((disc, index) => (
            <button
              key={disc.uri}
              className={index === current ? 'mini-slot current' : 'mini-slot'}
              // How far this disc sits from the player, which sets how far it rolls and when.
              style={{ '--away': shelf.left ? discs.length - 1 - index : index } as CSSProperties}
              title={`${index + 1}. ${disc.title} – ${disc.artist}`}
              aria-label={`Play disc ${index + 1}, ${disc.title}`}
              aria-current={index === current ? 'true' : undefined}
              disabled={changing}
              onClick={() => void window.appWindow.pickDisc(index)}
            >
              <DiscFace disc={disc} />
              <span className="mini-number">{index + 1}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
