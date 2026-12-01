import { useCallback, useRef, useState } from 'react'
import { beginPointerDrag } from './pointerDrag'

/** Options for the divider. All optional and backward-compatible — the two-arg
 *  call keeps its original behavior (clamp 0.1–0.9, reset to initialFraction).
 *
 *  - `min`/`max` clamp the fraction (defaults 0.1 / 0.9).
 *  - `resetFraction` is where a double-click returns to; defaults to
 *    initialFraction. SplitPane passes the true default here while seeding
 *    initialFraction from persisted storage, so reset escapes the stored size.
 *  - `onChange` fires on every fraction change (drag frames included), the seam
 *    SplitPane persists through. */
export interface ResizableOptions {
  min?: number
  max?: number
  resetFraction?: number
  onChange?: (fraction: number) => void
}

/** A divider between two panes, as a fraction of the container.
 *
 *  Spread `handleProps` onto the divider element; see pointerDrag.ts for why the
 *  gesture is a captured pointer drag and not mouse events on `document`. */
export function useResizable(
  direction: 'horizontal' | 'vertical',
  initialFraction = 0.5,
  opts: ResizableOptions = {},
) {
  const { min = 0.1, max = 0.9, resetFraction = initialFraction, onChange } = opts
  const containerRef = useRef<HTMLDivElement>(null)
  const [fraction, setFraction] = useState(initialFraction)

  // onChange is read through a ref so a caller passing an inline closure does not
  // re-arm the pointer handler on every render.
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const set = useCallback((next: number) => {
    setFraction((prev) => {
      if (prev === next) return prev
      onChangeRef.current?.(next)
      return next
    })
  }, [])

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) return
      if (!containerRef.current) return

      beginPointerDrag(e, direction === 'horizontal' ? 'col-resize' : 'row-resize', (ev) => {
        const container = containerRef.current
        if (!container) return
        // Measured per frame, not once at pointerdown: a banner appearing or a
        // window resize during the drag moves the container out from under a
        // rect taken at the start. One read at the top of a frame, before any
        // write, so it does not thrash layout.
        const rect = container.getBoundingClientRect()
        const pos =
          direction === 'horizontal'
            ? (ev.clientX - rect.left) / rect.width
            : (ev.clientY - rect.top) / rect.height
        const next = Math.max(min, Math.min(max, pos))
        set(next)
      })
    },
    [direction, min, max, set],
  )

  // Reset. Deliberately the native dblclick rather than a click count taken in
  // onPointerDown: the second press starts a drag of its own, whose first move
  // would recompute the fraction from the pointer's position on the old divider
  // and silently undo the reset. preventDefault on pointerdown suppresses the
  // compatibility mousedown/mouseup, not click or dblclick.
  const onDoubleClick = useCallback(() => set(resetFraction), [resetFraction, set])

  return { containerRef, fraction, setFraction: set, handleProps: { onPointerDown, onDoubleClick } }
}
