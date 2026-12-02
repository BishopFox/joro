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
//
// Multi-select is opt-in with `selectable` + `selectedKeys` + `onSelectionChange` (a controlled
// Set of row keys). It adds a leading checkbox column (header = select/clear all current rows)
// and interprets modifier clicks on the row body — Shift extends a range from the anchor over
// the current row order, Cmd/Ctrl toggles one — while a plain body click still single-selects.
// A body click always also fires `onRowClick` (the detail follows the clicked row); the checkbox
// is the select-without-viewing path. Consumers that pass none of these props are unaffected.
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
  /** Enables multi-select: a leading checkbox column plus Shift/Cmd/Ctrl range+toggle. */
  selectable?: boolean
  /** The multi-selection, by row key (controlled). */
  selectedKeys?: Set<string>
  /** Called when the multi-selection changes; `anchor` is the row the change pivoted on. */
  onSelectionChange?: (next: Set<string>, anchor?: T) => void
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
  selectable = false,
  selectedKeys,
  onSelectionChange,
}: DataTableProps<T>) {
  const selectedRowRef = useRef<HTMLTableRowElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  // The pivot for Shift-range selection: the last row plain- or toggle-clicked.
  const anchorRef = useRef<string | null>(null)
  const headerCbRef = useRef<HTMLInputElement>(null)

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

  // Multi-select bookkeeping. Counting over the current rows gives the header checkbox its
  // all/some/none state; it reflects only rows currently present (post-filter/sort).
  const multiOn = selectable && !!onSelectionChange
  const selectedVisible = multiOn && selectedKeys
    ? rows.reduce((n, r) => n + (selectedKeys.has(rowKey(r)) ? 1 : 0), 0)
    : 0
  const allSelected = multiOn && rows.length > 0 && selectedVisible === rows.length
  const someSelected = multiOn && selectedVisible > 0 && !allSelected
  const colCount = columns.length + (selectable ? 1 : 0)

  // Native checkboxes carry `indeterminate` only as a DOM property, not an attribute.
  useEffect(() => {
    if (headerCbRef.current) headerCbRef.current.indeterminate = someSelected
  }, [someSelected])

  // The row keys between (and including) the anchor and the target, in the current order —
  // the Shift-range set. Falls back to just the target if either key is no longer present.
  const rangeFrom = (anchorKey: string, targetKey: string): Set<string> => {
    const keys = rows.map(rowKey)
    const i = keys.indexOf(anchorKey)
    const j = keys.indexOf(targetKey)
    if (i === -1 || j === -1) return new Set([targetKey])
    const [lo, hi] = i <= j ? [i, j] : [j, i]
    return new Set(keys.slice(lo, hi + 1))
  }

  const toggleOne = (row: T) => {
    if (!onSelectionChange) return
    const key = rowKey(row)
    const next = new Set(selectedKeys)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    anchorRef.current = key
    onSelectionChange(next, row)
  }

  const toggleAll = () => {
    if (!onSelectionChange) return
    onSelectionChange(allSelected ? new Set() : new Set(rows.map(rowKey)))
  }

  // A click on the row body. With multi-select on, modifier keys drive the selection:
  // Shift extends a range from the anchor, Cmd/Ctrl toggles one. A plain click only views
  // and moves the anchor — it leaves the checkboxes alone, so ordinary browsing never
  // accumulates or wipes a selection (the checkbox column and modifiers own selection).
  // Either way the click fires onRowClick, so the detail pane follows the clicked row.
  const handleRowClick = (e: React.MouseEvent, row: T) => {
    if (multiOn) {
      const key = rowKey(row)
      if (e.shiftKey) {
        e.preventDefault()
        onSelectionChange!(rangeFrom(anchorRef.current ?? key, key), row)
      } else if (e.metaKey || e.ctrlKey) {
        toggleOne(row)
      } else {
        anchorRef.current = key
      }
    }
    onRowClick?.(row)
  }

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
  // step the selection one row and fire onRowClick so the caller loads the detail. Like a
  // plain click, it only views and moves the Shift anchor — it does not change the checkbox
  // selection.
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
      if (next !== current && rows[next]) {
        const row = rows[next]
        anchorRef.current = rowKey(row)
        onRowClick!(row)
      }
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

  // `index` is the row's absolute position in `rows` (not the position within the virtual
  // window), so the zebra stripe stays stable as the window scrolls and the spacer rows
  // never shift its parity.
  const renderRow = (row: T, index: number) => {
    const key = rowKey(row)
    const selected = key === selectedKey
    const multiSelected = multiOn && selectedKeys?.has(key)
    // On the virtual path, measureElement reports each row's real height back to the
    // virtualizer, so a wrapped or taller row never drifts the scroll position. On
    // the plain path the selected row carries the ref used to scroll it into view.
    const ref = virtual ? virtualizer.measureElement : selected ? selectedRowRef : undefined
    const clickable = onRowClick || multiOn
    return (
      <tr
        key={key}
        ref={ref}
        data-index={virtual ? index : undefined}
        className={`border-b border-border-subtle hover:bg-surface-hover ${
          clickable ? 'cursor-pointer' : ''
        } ${index % 2 === 1 ? 'joro-row-alt' : ''} ${multiSelected ? 'joro-row-selected' : ''} ${rowClassName ? rowClassName(row) : ''}`}
        style={rowStyle ? rowStyle(row) : undefined}
        // Shift+mousedown would otherwise extend the browser's text selection across the rows
        // (the click handler runs too late to stop it). Suppressing the default here kills the
        // stray highlight; the checkbox still toggles, since that fires on click, not mousedown.
        onMouseDown={multiOn ? (e) => { if (e.shiftKey) e.preventDefault() } : undefined}
        onClick={clickable ? (e) => handleRowClick(e, row) : undefined}
        onContextMenu={onRowContextMenu ? (e) => onRowContextMenu(e, row) : undefined}
      >
        {selectable && (
          // The checkbox is the select-without-viewing path: toggle only, no detail load,
          // so its click must not reach the row handler.
          <td className="px-2 py-1 w-8" onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              className="accent-accent cursor-pointer align-middle"
              checked={!!multiSelected}
              onChange={() => toggleOne(row)}
              aria-label="Select row"
            />
          </td>
        )}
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
            <td colSpan={colCount} style={{ height: paddingTop, padding: 0, border: 0 }} />
          </tr>
        )}
        {items.map((vi) => renderRow(rows[vi.index], vi.index))}
        {paddingBottom > 0 && (
          <tr aria-hidden="true">
            <td colSpan={colCount} style={{ height: paddingBottom, padding: 0, border: 0 }} />
          </tr>
        )}
      </>
    )
  } else {
    body = rows.map((row, i) => renderRow(row, i))
  }

  return (
    <div ref={scrollRef} className={`flex-1 overflow-auto min-h-0 ${className}`}>
      {loading && <div className="text-content-muted text-sm p-4">Loading…</div>}
      <table className="w-full text-xs font-data">
        <thead className="sticky top-0 z-10 bg-surface-card text-content-muted">
          <tr>
            {selectable && (
              <th className="px-2 py-1 w-8 text-left">
                <input
                  ref={headerCbRef}
                  type="checkbox"
                  className="accent-accent cursor-pointer align-middle"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Select all rows"
                  title="Select all / clear"
                />
              </th>
            )}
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
