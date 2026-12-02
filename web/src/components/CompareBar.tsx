import { useEffect, useState } from 'react'
import { GitCompareArrows, X } from 'lucide-react'
import ModalShell from './ui/ModalShell'
import DiffView from './ui/DiffView'
import Button from './ui/Button'
import { useCompareStore, type Comparable } from '../stores/compareStore'

// The floating pin tray. It appears only once something is pinned, lists the
// pinned items, and turns the Compare action on at two — the pair the diff needs.
// Mounted once at the app root so pinning works on every surface and a comparison
// can even span two (a History row against a Fuzz result).
export default function CompareBar() {
  const pins = useCompareStore((s) => s.pins)
  const remove = useCompareStore((s) => s.remove)
  const clear = useCompareStore((s) => s.clear)
  // Open state lives in the store so a bulk "Compare the 2 selected" can open the diff
  // directly (via showPair), not only this bar's Compare button.
  const open = useCompareStore((s) => s.open)
  const setOpen = useCompareStore((s) => s.setOpen)

  if (pins.length === 0) return null

  return (
    <>
      <div className="fixed bottom-3 right-3 z-40 flex items-center gap-2 bg-surface-card border border-border rounded-md shadow-lg px-2.5 py-1.5 max-w-[90vw]">
        <GitCompareArrows size={14} className="text-accent-secondary shrink-0" />
        <div className="flex items-center gap-1.5 min-w-0">
          {pins.map((p) => (
            <span
              key={p.id}
              className="flex items-center gap-1 bg-surface-input rounded-sm pl-2 pr-1 py-0.5 text-[11px] text-content-secondary max-w-[14rem]"
            >
              <span className="truncate">{p.label}</span>
              <button
                onClick={() => remove(p.id)}
                className="shrink-0 text-content-muted hover:text-content-primary"
                aria-label={`Unpin ${p.label}`}
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
        <Button size="sm" variant="secondary" disabled={pins.length < 2} onClick={() => setOpen(true)}>
          Compare
        </Button>
        <Button size="sm" variant="subtle" onClick={clear}>
          Clear
        </Button>
      </div>

      {open && pins.length >= 2 && (
        <CompareModal a={pins[0]} b={pins[1]} onClose={() => setOpen(false)} />
      )}
    </>
  )
}

type Resolved = { request: string; response: string }

function CompareModal({ a, b, onClose }: { a: Comparable; b: Comparable; onClose: () => void }) {
  const [side, setSide] = useState<'request' | 'response'>('response')
  const [data, setData] = useState<{ a: Resolved; b: Resolved } | null>(null)
  const [error, setError] = useState('')

  // Resolve both sides once when the modal opens.
  useEffect(() => {
    let live = true
    Promise.all([a.resolve(), b.resolve()])
      .then(([ra, rb]) => live && setData({ a: ra, b: rb }))
      .catch((e) => live && setError(String(e instanceof Error ? e.message : e)))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <ModalShell onClose={onClose} widthClass="max-w-[72rem]" className="h-[85vh]" labelledBy="compare-title">
      <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-border shrink-0">
        <h2 id="compare-title" className="text-sm font-semibold text-content-primary">Compare</h2>
        <div className="flex rounded-sm overflow-hidden border border-border-subtle text-[11px]">
          {(['request', 'response'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setSide(s)}
              className={`px-2.5 py-1 capitalize ${
                side === s ? 'bg-accent text-content-primary' : 'text-content-secondary hover:bg-surface-hover'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-stretch text-[11px] border-b border-border shrink-0">
        <div className="flex-1 px-3 py-1 truncate text-content-secondary border-r border-border-subtle" title={a.label}>
          <span className="text-semantic-error">A</span> · {a.label}
        </div>
        <div className="flex-1 px-3 py-1 truncate text-content-secondary" title={b.label}>
          <span className="text-semantic-success">B</span> · {b.label}
        </div>
      </div>

      <div className="flex-1 min-h-0">
        {error ? (
          <div className="p-4 text-xs text-semantic-error">Could not load: {error}</div>
        ) : !data ? (
          <div className="p-4 text-xs text-content-muted">Loading…</div>
        ) : (
          <DiffView left={data.a[side]} right={data.b[side]} />
        )}
      </div>
    </ModalShell>
  )
}
