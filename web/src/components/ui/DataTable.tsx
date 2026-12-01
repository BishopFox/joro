import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { ChevronUp, ChevronDown } from 'lucide-react'
import { useVirtualizer } from '@tanstack/react-virtual'

// The shared data table. One sortable, keyboard-navigable table replacing the 6+ hand-rolled
// ones (History, Detect, Echo, Fuzz, Callbacks, SJ), each of which re-derives sticky headers,
// sort indicators and row selection slightly differently. Column-driven: a caller declares
// columns and row accessors, and keeps its own cell rendering (badges, highlights, protocol
// marks) through `cell`. Headers are sentence-case, not the old tracked-out uppercase — the
// type-scale rule. A single scroll container owns the rows.
//
// Virtualization is opt-in with `virtual` (plus an `estimatedRowHeight` matching the row's real
// line height): the big, "All"-limit pages (History, Detect, Map, Echo, Fuzz) render only the
// visible window, while small tables keep the plain full-DOM path unchanged. Rows stay inside a
// real <table> — two spacer rows hold the scroll height above and below the window — so sticky
// headers, column widths and selection styling are identical either way.
export interface Column<T> {
  key: string
  header: ReactNode
  /** Tailwind width utility, e.g. 'w-16'. */
  width?: string
  align?: 'left' | 'right'
  sortable?: boolean
  cell: (row: T) => ReactNode
  cellClassName?: string
}

export interface DataTableProps<T> {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  selectedKey?: string | null
  onRowClick?: (row: T) => void
  onRowContextMenu?: (e: React.MouseEvent, row: T) => void
  /** Extra classes per row (selection ring, etc.). */
  rowClassName?: (row: T) => string
  /** Inline per-row style (History's highlight backgrounds). */
  rowStyle?: (row: T) => CSSProperties | undefined
  sortColumn?: string
  sortDir?: 'asc' | 'desc'
  onToggleSort?: (key: string) => void
  /** Up/Down arrows move the selection through the rows (ignored while typing in a field). */
  keyboardNav?: boolean
  loading?: boolean
  /** Shown in place of the body when there are no rows. */
  emptyState?: ReactNode
  className?: string
  /** Render only the visible window of rows. Use on the large, unbounded tables. */
  virtual?: boolean
  /** Estimated row height in px for the virtualizer; must match the row's real height. */
  estimatedRowHeight?: number
}

export default function DataTable<T>({
  columns,
  rows,
  rowKey,
  selectedKey = null,
  onRowClick,
  onRowContextMenu,
  rowClassName,
  rowStyle,
  sortColumn,
  sortDir,
  onToggleSort,
  keyboardNav = false,
  loading = false,
  emptyState,
  className = '',
  virtual = false,
  estimatedRowHeight = 29,
}: DataTableProps<T>) {
  const selectedRowRef = useRef<HTMLTableRowElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimatedRowHeight,
    overscan: 14,
    // Disabled cheaply when not virtualizing: a zero-height estimate keeps it inert
    // and we never read its items on the full-DOM path.
    enabled: virtual,
  })

  const selectedIndex = selectedKey ? rows.findIndex((r) => rowKey(r) === selectedKey) : -1

  // Keep the selected row visible as selection moves (click or keyboard). The
  // virtual path can't rely on a DOM ref — the row may not be mounted — so it asks
  // the virtualizer to bring the index into view.
  useEffect(() => {
    if (virtual) {
      if (selectedIndex >= 0) virtualizer.scrollToIndex(selectedIndex, { align: 'auto' })
    } else {
      selectedRowRef.current?.scrollIntoView({ block: 'nearest' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey])

  // Arrow-key navigation. Mirrors History's original: don't hijack while a field is focused,
  // step the selection one row and fire onRowClick so the caller loads the detail.
  useEffect(() => {
    if (!keyboardNav || !onRowClick) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (rows.length === 0) return
      e.preventDefault()
      const current = selectedKey ? rows.findIndex((r) => rowKey(r) === selectedKey) : -1
      let next: number
      if (e.key === 'ArrowDown') next = current < rows.length - 1 ? current + 1 : current
      else next = current > 0 ? current - 1 : 0
      if (next !== current && rows[next]) onRowClick!(rows[next])
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [keyboardNav, onRowClick, rows, selectedKey, rowKey])

  const indicator = (key: string): ReactNode =>
    sortColumn === key
      ? sortDir === 'asc'
        ? <ChevronUp size={11} className="inline ml-0.5 align-[-1px]" />
        : <ChevronDown size={11} className="inline ml-0.5 align-[-1px]" />
      : null

  const renderRow = (row: T, virtualIndex?: number) => {
    const key = rowKey(row)
    const selected = key === selectedKey
    // On the virtual path, measureElement reports each row's real height back to the
    // virtualizer, so a wrapped or taller row never drifts the scroll position. On
    // the plain path the selected row carries the ref used to scroll it into view.
    const ref = virtualIndex !== undefined ? virtualizer.measureElement : selected ? selectedRowRef : undefined
    return (
      <tr
        key={key}
        ref={ref}
        data-index={virtualIndex}
        className={`border-b border-border-subtle hover:bg-surface-hover ${
          onRowClick ? 'cursor-pointer' : ''
        } ${rowClassName ? rowClassName(row) : ''}`}
        style={rowStyle ? rowStyle(row) : undefined}
        onClick={onRowClick ? () => onRowClick(row) : undefined}
        onContextMenu={onRowContextMenu ? (e) => onRowContextMenu(e, row) : undefined}
      >
        {columns.map((c) => (
          <td
            key={c.key}
            className={`px-2 py-1 ${c.align === 'right' ? 'text-right' : ''} ${c.cellClassName ?? ''}`}
          >
            {c.cell(row)}
          </td>
        ))}
      </tr>
    )
  }

  // The virtual window plus the two spacer rows that stand in for the off-screen
  // rows above and below, so the scrollbar and total height stay honest.
  let body: ReactNode
  if (virtual) {
    const items = virtualizer.getVirtualItems()
    const paddingTop = items.length > 0 ? items[0].start : 0
    const paddingBottom = items.length > 0 ? virtualizer.getTotalSize() - items[items.length - 1].end : 0
    body = (
      <>
        {paddingTop > 0 && (
          <tr aria-hidden="true">
            <td colSpan={columns.length} style={{ height: paddingTop, padding: 0, border: 0 }} />
          </tr>
        )}
        {items.map((vi) => renderRow(rows[vi.index], vi.index))}
        {paddingBottom > 0 && (
          <tr aria-hidden="true">
            <td colSpan={columns.length} style={{ height: paddingBottom, padding: 0, border: 0 }} />
          </tr>
        )}
      </>
    )
  } else {
    body = rows.map((row) => renderRow(row))
  }

  return (
    <div ref={scrollRef} className={`flex-1 overflow-auto min-h-0 ${className}`}>
      {loading && <div className="text-content-muted text-sm p-4">Loading…</div>}
      <table className="w-full text-xs font-data">
        <thead className="sticky top-0 z-10 bg-surface-card text-content-muted">
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                className={`px-2 py-1 font-sans text-label font-medium ${c.align === 'right' ? 'text-right' : 'text-left'} ${
                  c.width ?? ''
                } ${c.sortable && onToggleSort ? 'cursor-pointer select-none hover:text-content-primary' : ''}`}
                onClick={c.sortable && onToggleSort ? () => onToggleSort(c.key) : undefined}
              >
                {c.header}
                {c.sortable && indicator(c.key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{body}</tbody>
      </table>
      {!loading && rows.length === 0 && emptyState}
    </div>
  )
}
