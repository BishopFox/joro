import { useState, type ReactNode } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { Tooltip } from '../Tooltip'
import SplitPane from './SplitPane'

// The canonical two-pane request/response view. Today req-vs-resp is shown three ways —
// side-by-side, a tab toggle, and a single either/or editor — so the grammar drifts between
// History, Detect, Intercept, Map, Manipulate and Fuzz. This is the one side-by-side shape
// they share: two titled panes over a persisted, resizable SplitPane, each with a maximize
// control so a long response can be read full-width without living in a 25–50% slice.
//
// It owns only the layout. Each pane's tabs and body are the caller's (PaneSpec), because the
// lens/params/render/echo tab sets differ per page and must not be flattened — the no-removal
// rule. The body goes in a `relative min-h-0` box, which is exactly what RawView expects.
export interface PaneSpec {
  title: ReactNode
  /** The tab row (caller builds it — keeps each page's lens set intact). */
  tabs?: ReactNode
  /** Right-aligned header controls (wrap toggle, pretty-print, …). */
  actions?: ReactNode
  body: ReactNode
  /** Optional footer below the body (e.g. a status/size meta bar), shrink-0. */
  footer?: ReactNode
}

export interface ReqRespViewProps {
  request: PaneSpec
  response: PaneSpec
  /** Persist the split fraction across navigation under this id. */
  persistId?: string
  defaultFraction?: number
  onContextMenu?: (e: React.MouseEvent) => void
  className?: string
}

function Pane({
  spec,
  maximized,
  onToggleMax,
}: {
  spec: PaneSpec
  maximized: boolean
  onToggleMax: () => void
}) {
  return (
    <>
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-border bg-surface-card shrink-0">
        <span className="text-xs font-semibold text-content-primary">{spec.title}</span>
        {spec.tabs && <div className="flex items-center gap-0.5 ml-2">{spec.tabs}</div>}
        <div className="flex items-center gap-1 ml-auto">
          {spec.actions}
          <Tooltip content={maximized ? 'Restore split' : 'Maximize pane'}>
            <button
              onClick={onToggleMax}
              aria-label={maximized ? 'Restore split' : 'Maximize pane'}
              className="w-6 h-5 flex items-center justify-center rounded-sm bg-surface-input text-content-secondary hover:bg-surface-hover hover:text-content-primary"
            >
              {maximized ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            </button>
          </Tooltip>
        </div>
      </div>
      <div className="flex-1 relative min-h-0">{spec.body}</div>
      {spec.footer}
    </>
  )
}

export default function ReqRespView({
  request,
  response,
  persistId,
  defaultFraction = 0.5,
  onContextMenu,
  className = '',
}: ReqRespViewProps) {
  const [solo, setSolo] = useState<'first' | 'second' | null>(null)

  return (
    <SplitPane
      direction="horizontal"
      className={className}
      persistId={persistId}
      defaultFraction={defaultFraction}
      solo={solo}
      onContextMenu={onContextMenu}
      first={
        <Pane
          spec={request}
          maximized={solo === 'first'}
          onToggleMax={() => setSolo((s) => (s === 'first' ? null : 'first'))}
        />
      }
      second={
        <Pane
          spec={response}
          maximized={solo === 'second'}
          onToggleMax={() => setSolo((s) => (s === 'second' ? null : 'second'))}
        />
      }
    />
  )
}
