import { useState, type ReactNode } from 'react'
import { GripVertical, X, Plus, Replace, Columns2, Rows2 } from 'lucide-react'
import { useDashboardLayoutStore, type LayoutMode } from '../../stores/dashboardLayoutStore'

// The edit-mode wrapper around one pane (leaf) of the Custom layout. It is the
// counterpart to SlotEditFrame, which wraps a fixed preset's named slot: the catalog,
// the add/replace picker and the drag-to-swap all behave the same, so this reuses the
// same drag MIME and the shared setSlot/swapSlots writes. What it adds — and why it is
// a separate component — is structure: a pane can be Split into columns or rows, and
// Closed (its sibling taking the space), the two tree operations the fixed presets have
// no equivalent for. Out of edit mode none of this mounts.
const DRAG_MIME = 'application/x-joro-slot'

export default function CustomLeafFrame({
  slotKey,
  label,
  mode,
  filled,
  onAdd,
  onReplace,
  children,
}: {
  slotKey: string
  label: string
  mode: LayoutMode
  filled: boolean
  onAdd: (slotKey: string) => void
  onReplace: (slotKey: string) => void
  children?: ReactNode
}) {
  const swapSlots = useDashboardLayoutStore((s) => s.swapSlots)
  const splitLeaf = useDashboardLayoutStore((s) => s.splitLeaf)
  const closeLeaf = useDashboardLayoutStore((s) => s.closeLeaf)
  const [dragOver, setDragOver] = useState(false)

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const from = e.dataTransfer.getData(DRAG_MIME)
    if (from && from !== slotKey) swapSlots(mode, from, slotKey)
  }
  const onDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes(DRAG_MIME)) {
      e.preventDefault()
      setDragOver(true)
    }
  }

  // The structural controls sit in the floating bar whether the pane is filled or not,
  // so an empty pane can still be split or closed. A filled pane's bar is draggable (to
  // swap/move its widget) and adds Replace; an empty pane shows the Add target as body.
  const bar = (
    <div
      draggable={filled}
      onDragStart={
        filled
          ? (e) => {
              e.dataTransfer.setData(DRAG_MIME, slotKey)
              e.dataTransfer.effectAllowed = 'move'
            }
          : undefined
      }
      className={`absolute inset-x-0 top-0 h-7 flex items-center gap-1 px-1.5 bg-surface-card/90 border-b border-accent-secondary/40 ${
        filled ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      {filled && <GripVertical size={13} className="text-content-muted shrink-0" />}
      <span className="flex-1 truncate text-[10px] text-content-secondary">{label}</span>
      <button
        type="button"
        onClick={() => splitLeaf(mode, slotKey, 'horizontal')}
        title="Split into columns"
        className="shrink-0 p-0.5 text-content-muted hover:text-content-primary"
      >
        <Columns2 size={12} />
      </button>
      <button
        type="button"
        onClick={() => splitLeaf(mode, slotKey, 'vertical')}
        title="Split into rows"
        className="shrink-0 p-0.5 text-content-muted hover:text-content-primary"
      >
        <Rows2 size={12} />
      </button>
      {filled && (
        <button
          type="button"
          onClick={() => onReplace(slotKey)}
          title="Replace widget"
          className="shrink-0 p-0.5 text-content-muted hover:text-content-primary"
        >
          <Replace size={12} />
        </button>
      )}
      <button
        type="button"
        onClick={() => closeLeaf(mode, slotKey)}
        title="Close pane"
        className="shrink-0 p-0.5 text-content-muted hover:text-semantic-error"
      >
        <X size={12} />
      </button>
    </div>
  )

  return (
    <div
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={() => setDragOver(false)}
      className={`relative flex-1 min-w-0 min-h-0 flex flex-col rounded ${dragOver ? 'ring-2 ring-accent-secondary' : ''}`}
    >
      {filled ? (
        children
      ) : (
        <button
          type="button"
          onClick={() => onAdd(slotKey)}
          className="flex-1 min-w-0 min-h-0 flex flex-col items-center justify-center gap-1 rounded border border-dashed border-border text-content-muted hover:border-accent-secondary hover:text-content-secondary transition-colors pt-7"
        >
          <Plus size={16} />
          <span className="text-[11px]">Add widget</span>
        </button>
      )}
      {bar}
    </div>
  )
}
