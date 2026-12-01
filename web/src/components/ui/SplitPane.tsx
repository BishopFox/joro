import { useRef, type CSSProperties, type ReactNode } from 'react'
import { useResizable } from '../../lib/useResizable'

// The shared two-pane split. Wraps useResizable (the proven captured-pointer drag) and adds
// the three things every hand-assembled split around it lacks: a fraction that PERSISTS per
// page across navigation (today only the Dashboard bottom bar does), configurable min/max,
// and a controlled SOLO that shows one pane full-bleed — the mechanic behind both a collapse
// toggle and a maximize control (for two panes they are the same layout, differing only in
// which button the caller labels). Double-click the divider still resets, now to the true
// default rather than the stored size. The ~20 `flex min-h-0 … style={{flex}}` splits migrate
// onto this so the spatial grammar — and spatial memory — stops drifting page to page.

const KEY = (id: string) => `joro-split-${id}`

function readFraction(id: string | undefined, fallback: number): number {
  if (!id) return fallback
  try {
    const raw = localStorage.getItem(KEY(id))
    if (raw == null) return fallback
    const n = Number(raw)
    return Number.isFinite(n) && n > 0 && n < 1 ? n : fallback
  } catch {
    return fallback
  }
}

function writeFraction(id: string, f: number) {
  try {
    localStorage.setItem(KEY(id), String(f))
  } catch {
    // Private windows and blocked site-data throw; the split still works, it just
    // forgets across navigation. Nothing to recover.
  }
}

export interface SplitPaneProps {
  direction: 'horizontal' | 'vertical'
  first: ReactNode
  second: ReactNode
  /** The true default fraction (first pane's share). Double-click resets here. */
  defaultFraction?: number
  /** When set, the fraction persists to localStorage under this id across navigation. */
  persistId?: string
  min?: number
  max?: number
  /** Show only one pane full-bleed (hides the other and the divider). Controlled. */
  solo?: 'first' | 'second' | null
  className?: string
  firstClassName?: string
  secondClassName?: string
  /** Forwarded to the container (e.g. a detail-area context menu). */
  onContextMenu?: (e: React.MouseEvent) => void
  style?: CSSProperties
}

export default function SplitPane({
  direction,
  first,
  second,
  defaultFraction = 0.5,
  persistId,
  min = 0.1,
  max = 0.9,
  solo = null,
  className = '',
  firstClassName = '',
  secondClassName = '',
  onContextMenu,
  style,
}: SplitPaneProps) {
  const initial = useRef(readFraction(persistId, defaultFraction)).current
  const { containerRef, fraction, handleProps } = useResizable(direction, initial, {
    min,
    max,
    resetFraction: defaultFraction,
    onChange: persistId ? (f) => writeFraction(persistId, f) : undefined,
  })

  const row = direction === 'horizontal'
  const handleClass = row ? 'drag-handle-h' : 'drag-handle-v'
  const paneBase = 'flex flex-col min-h-0 min-w-0 overflow-hidden'

  const firstStyle: CSSProperties = solo === 'first' ? { flex: 1 } : { flex: fraction }
  const secondStyle: CSSProperties = solo === 'second' ? { flex: 1 } : { flex: 1 - fraction }

  return (
    <div
      ref={containerRef}
      onContextMenu={onContextMenu}
      style={style}
      className={`flex ${row ? 'flex-row' : 'flex-col'} min-h-0 min-w-0 ${className}`}
    >
      <div hidden={solo === 'second'} className={`${paneBase} ${firstClassName}`} style={firstStyle}>
        {first}
      </div>
      <div hidden={solo != null} className={handleClass} {...handleProps} />
      <div hidden={solo === 'first'} className={`${paneBase} ${secondClassName}`} style={secondStyle}>
        {second}
      </div>
    </div>
  )
}
