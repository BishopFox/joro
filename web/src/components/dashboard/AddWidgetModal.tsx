import ModalShell from '../ui/ModalShell'
import {
  WIDGETS,
  isAvailable,
  unavailableReason,
  type AvailabilityCtx,
} from '../../lib/dashboardWidgets'
import { useDashboardLayoutStore, layoutIncludes, type LayoutMode } from '../../stores/dashboardLayoutStore'

// The visual widget picker shown when an operator adds to (or replaces) a slot in
// edit mode. It is driven by the same catalog the Settings dropdown uses, so every
// widget and its availability gating appears here with no second list to maintain.
// Unavailable widgets are shown but disabled, with the reason, so the picker
// explains itself rather than silently hiding options for the other mode.
export default function AddWidgetModal({
  mode,
  slotKey,
  ctx,
  onClose,
}: {
  mode: LayoutMode
  slotKey: string
  ctx: AvailabilityCtx
  onClose: () => void
}) {
  const setSlot = useDashboardLayoutStore((s) => s.setSlot)
  const layout = useDashboardLayoutStore((s) => s.layout)

  return (
    <ModalShell onClose={onClose} widthClass="max-w-lg" labelledBy="add-widget-title">
      <div className="px-4 py-2.5 border-b border-border">
        <h2 id="add-widget-title" className="text-sm font-semibold text-content-primary">Add a widget</h2>
      </div>
      <div className="overflow-y-auto p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {WIDGETS.map((w) => {
          const available = isAvailable(w, ctx)
          const inUse = layoutIncludes(layout, mode, w.id)
          return (
            <button
              key={w.id}
              type="button"
              disabled={!available}
              onClick={() => {
                setSlot(mode, slotKey, w.id)
                onClose()
              }}
              className="text-left rounded border border-border bg-surface-input hover:bg-surface-hover disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-surface-input px-3 py-2"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-content-primary">{w.label}</span>
                {inUse && available && <span className="text-[10px] text-accent-secondary">in use</span>}
                {!available && <span className="text-[10px] text-content-muted">{unavailableReason(w, ctx)}</span>}
              </div>
              <p className="mt-0.5 text-[11px] text-content-muted leading-snug">{w.description}</p>
            </button>
          )
        })}
      </div>
    </ModalShell>
  )
}
