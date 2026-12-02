import { useState, type ReactNode } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'

// The shared filter bar. The design rule: active filter state is never hidden, and config
// never eats the data pane. So the common filters stay on one always-visible row, every
// active filter shows as a chip you can clear at a glance, and the long tail of advanced
// filters collapses behind a disclosure instead of a four-row block that eats the top half
// of the pane (History) or a dot-only modal that hides them entirely (Map). Purely
// presentational — the caller owns the controls and the filter state; this only arranges
// them and renders the chips it is handed, so no filter is dropped, only re-homed.
export interface FilterChip {
  key: string
  label: ReactNode
  onClear: () => void
}

export interface FilterBarProps {
  /** Always-visible primary controls. */
  primary: ReactNode
  /** Active-filter chips — render only the filters currently narrowing the view. */
  chips?: FilterChip[]
  /** Advanced controls revealed by the disclosure. */
  advanced?: ReactNode
  advancedLabel?: string
  /** Icon for the disclosure toggle; defaults to the sliders glyph. */
  advancedIcon?: ReactNode
  /** Count of active advanced filters, shown on the disclosure toggle. */
  advancedActiveCount?: number
  /** A trailing info row (result count, limit, clear) kept visually distinct. */
  info?: ReactNode
  defaultOpen?: boolean
}

export default function FilterBar({
  primary,
  chips = [],
  advanced,
  advancedLabel = 'Advanced',
  advancedIcon,
  advancedActiveCount = 0,
  info,
  defaultOpen = false,
}: FilterBarProps) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="border-b border-border bg-surface-card shrink-0">
      {/* Primary row: the common filters, always visible, plus the disclosure toggle. */}
      <div className="flex flex-wrap items-center gap-2 lg:gap-3 px-2 py-1.5">
        {primary}
        {advanced && (
          <button
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className={`ml-auto shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-sm text-xs font-medium border transition-colors ${
              open || advancedActiveCount > 0
                ? 'bg-surface-input text-content-primary border-border'
                : 'text-content-secondary hover:text-content-primary border-transparent hover:bg-surface-input'
            }`}
          >
            {advancedIcon ?? <SlidersHorizontal size={12} />}
            {advancedLabel}
            {advancedActiveCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-sm bg-accent text-content-primary text-[10px] font-semibold">
                {advancedActiveCount}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Active-filter chips. */}
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-2 pb-1.5">
          {chips.map((c) => (
            <span
              key={c.key}
              className="inline-flex items-center gap-1 pl-1.5 pr-1 py-px rounded-sm bg-surface-input text-content-secondary text-[11px] font-medium"
            >
              {c.label}
              <button
                onClick={c.onClear}
                aria-label="Clear filter"
                className="flex items-center text-content-muted hover:text-content-primary"
              >
                <X size={11} />
              </button>
            </span>
          ))}
          {chips.length > 1 && (
            <button
              onClick={() => chips.forEach((c) => c.onClear())}
              className="text-[11px] text-accent-secondary hover:underline underline-offset-2 px-1"
            >
              Clear all
            </button>
          )}
        </div>
      )}

      {/* Advanced disclosure. */}
      {advanced && open && (
        <div className="border-t border-border-subtle px-2 py-1.5">{advanced}</div>
      )}

      {/* Info row. */}
      {info && (
        <div className="flex items-center gap-3 text-content-muted text-xs px-2 py-1 border-t border-border-subtle">
          {info}
        </div>
      )}
    </div>
  )
}
