import { useState, type ReactNode } from 'react'
import { GripVertical, X, Plus, Replace } from 'lucide-react'
import { useDashboardLayoutStore, type LayoutMode } from '../../stores/dashboardLayoutStore'
import { NO_WIDGET } from '../../lib/dashboardWidgets'

// The edit-mode wrapper around one dashboard slot. In edit mode a filled slot
// gets a drag handle (drag it onto another slot to swap the two), a replace
// control and a remove control; an empty slot becomes an add-widget target. Out
// of edit mode none of this mounts, so the running dashboard is untouched.
//
// Rearranging is a swap, not an insert, because the layout model is a fixed set of
// named slots per preset — there is no list to splice. Dropping A on B trades their
// widgets, which is exactly what the positional slot model can express.
const DRAG_MIME = 'application/x-joro-slot'

export default function SlotEditFrame({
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
  const setSlot = useDashboardLayoutStore((s) => s.setSlot)
  const swapSlots = useDashboardLayoutStore((s) => s.swapSlots)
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

  if (!filled) {
    return (
      <button
        type="button"
        onClick={() => onAdd(slotKey)}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={() => setDragOver(false)}
        className={`flex-1 min-w-0 min-h-0 flex flex-col items-center justify-center gap-1 rounded border border-dashed transition-colors ${
          dragOver ? 'border-accent-secondary bg-surface-hover' : 'border-border text-content-muted hover:border-accent-secondary hover:text-content-secondary'
        }`}
      >
        <Plus size={16} />
        <span className="text-[11px]">Add widget</span>
        <span className="text-[10px] text-content-muted">{label}</span>
      </button>
    )
  }

  return (
    <div
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={() => setDragOver(false)}
      className={`relative flex-1 min-w-0 min-h-0 flex flex-col rounded ${dragOver ? 'ring-2 ring-accent-secondary' : ''}`}
    >
      {children}
      {/* The edit bar floats over the widget's own title row so the slot doesn't
          reflow between view and edit mode. */}
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_MIME, slotKey)
          e.dataTransfer.effectAllowed = 'move'
        }}
        className="absolute inset-x-0 top-0 h-7 flex items-center gap-1 px-1.5 bg-surface-card/90 border-b border-accent-secondary/40 cursor-grab active:cursor-grabbing"
      >
        <GripVertical size={13} className="text-content-muted shrink-0" />
        <span className="flex-1 truncate text-[10px] text-content-secondary">{label}</span>
        <button
          type="button"
          onClick={() => onReplace(slotKey)}
          title="Replace widget"
          className="shrink-0 p-0.5 text-content-muted hover:text-content-primary"
        >
          <Replace size={12} />
        </button>
        <button
          type="button"
          onClick={() => setSlot(mode, slotKey, NO_WIDGET)}
          title="Remove widget"
          className="shrink-0 p-0.5 text-content-muted hover:text-semantic-error"
        >
          <X size={12} />
        </button>
      </div>
    </div>
  )
}
