import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Pencil, Check, RotateCcw, Copy } from 'lucide-react'
import { beginPointerDrag } from '../lib/pointerDrag'
import {
  SlotChromeProvider,
  ROW_CHROME,
  BAR_MAIN_CHROME,
  BAR_ASIDE_CHROME,
  type SlotChrome,
} from '../components/DashboardPanel'
import {
  WIDGET_BY_ID,
  NO_WIDGET,
  isAvailable,
  type AvailabilityCtx,
  type DataNeed,
  type WidgetDef,
} from '../lib/dashboardWidgets'
import {
  presetOrDefault,
  effectiveSlots,
  rowSlotDefs,
  renderRoot,
  defaultCustomGrid,
  PRESETS,
  clearRegionFractions,
} from '../lib/dashboardPresets'
import CveTicker from '../components/dashboard/CveTicker'
import SlotEditFrame from '../components/dashboard/SlotEditFrame'
import CustomLeafFrame from '../components/dashboard/CustomLeafFrame'
import AddWidgetModal from '../components/dashboard/AddWidgetModal'
import Button from '../components/ui/Button'
import { useDashboardPolling } from '../lib/useDashboardPolling'
import {
  useDashboardLayoutStore,
  MIN_BAR_HEIGHT,
  MAX_BAR_HEIGHT,
  type LayoutMode,
} from '../stores/dashboardLayoutStore'
import { useDashboardDataStore } from '../stores/dashboardDataStore'

interface DashboardProps {
  teamMode?: boolean
}

// The customizable presets offered by the inline Layout switcher. The curated
// Default ('intel') is excluded here — it is reached through Duplicate-to-customize
// and the Settings panel, never by switching into a locked arrangement mid-edit.
const PRESET_OPTIONS = PRESETS.filter((p) => p.id !== 'intel')

// UnavailableSlot fills a slot whose assigned widget can't render in this session
// (a team widget while running solo, say), so edit mode still shows the slot as
// occupied rather than offering to add over it.
function UnavailableSlot() {
  return (
    <div className="flex-1 min-w-0 min-h-0 flex items-center justify-center bg-surface-card border border-border rounded text-[11px] text-content-muted">
      Not available in this session
    </div>
  )
}

// Dashboard is a frame, not a layout: it resolves the operator's stored layout
// for the current mode into widgets, then renders the preset's rows above a
// shared, resizable bottom bar. Everything visible comes from the widget
// catalog in lib/dashboardWidgets.tsx.
export default function Dashboard({ teamMode = false }: DashboardProps) {
  const mode = useDashboardDataStore((s) => s.mode)
  const layout = useDashboardLayoutStore((s) => s.layout)
  const setBarHeight = useDashboardLayoutStore((s) => s.setBarHeight)
  const setPreset = useDashboardLayoutStore((s) => s.setPreset)
  const resetMode = useDashboardLayoutStore((s) => s.resetMode)

  // Inline layout editing. `editing` is a view mode local to this session — the
  // Settings panel remains the other way in. `picker` holds the slot an add/replace
  // dialog is open for.
  const [editing, setEditing] = useState(false)
  const [picker, setPicker] = useState<string | null>(null)

  // Live height during a drag; committed to the store (and localStorage) once
  // on mouseup rather than on every mousemove.
  const [dragHeight, setDragHeight] = useState<number | null>(null)
  const barHeight = dragHeight ?? layout.barHeight

  // The layout actually in use is what inline editing writes to.
  const layoutMode: LayoutMode = teamMode ? 'team' : 'local'
  const modeLayout = teamMode ? layout.team : layout.local
  const preset = presetOrDefault(modeLayout.preset, 'intel')
  // The curated Default is a fixed arrangement; it is duplicated into a
  // customizable preset rather than edited in place.
  const locked = preset.id === 'intel'

  const ctx: AvailabilityCtx = useMemo(() => ({ mode, teamMode }), [mode, teamMode])

  const slotLabel = useCallback(
    (key: string) => effectiveSlots(modeLayout).find((s) => s.key === key)?.label ?? key,
    [modeLayout]
  )

  // A slot resolves to a widget only if the id is known AND available in this
  // session. Unresolved slots render nothing and collapse — flex siblings take
  // the space, which is how the pre-layout dashboard behaved when it hid the
  // network graph in listener mode or flagged requests when solo. The stored id
  // is never rewritten, so a team widget survives a trip through local mode.
  const resolve = useCallback(
    (slotKey: string): WidgetDef | null => {
      const id = modeLayout.slots[slotKey]
      if (!id || id === NO_WIDGET) return null
      const def = WIDGET_BY_ID.get(id)
      return def && isAvailable(def, ctx) ? def : null
    },
    [modeLayout, ctx]
  )

  // Whether a slot's area is occupied: a resolved widget, or — while editing a
  // customizable preset — any slot, so an empty slot still shows its Add frame and a
  // region doesn't collapse mid-arrangement. Drives DashRegion's collapse, matching the
  // pre-split behavior where an unavailable widget gave its space to its sibling.
  const present = useCallback(
    (key: string) => resolve(key) !== null || (editing && !locked),
    [resolve, editing, locked]
  )

  // The poll loop fetches exactly what the resolved layout asks for.
  const needs = useMemo(() => {
    const set = new Set<DataNeed>()
    for (const key of Object.keys(modeLayout.slots)) {
      const id = modeLayout.slots[key]
      const def = id && id !== NO_WIDGET ? WIDGET_BY_ID.get(id) : undefined
      if (def && isAvailable(def, ctx)) def.needs.forEach((n) => set.add(n))
    }
    return set
  }, [modeLayout, ctx])

  useDashboardPolling(needs, teamMode)

  // A captured pointer drag, not mouse events on document: the bar is dragged
  // upward across the main area, which may hold a dashboard plugin iframe, and
  // an iframe swallows the events of the document it sits in. See pointerDrag.ts.
  const handleDragStart = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) return
      const startY = e.clientY
      const startHeight = barHeight
      let latest = startHeight

      beginPointerDrag(
        e,
        'row-resize',
        (ev) => {
          latest = Math.min(MAX_BAR_HEIGHT, Math.max(MIN_BAR_HEIGHT, startHeight + (startY - ev.clientY)))
          setDragHeight(latest)
        },
        () => {
          setDragHeight(null)
          setBarHeight(latest)
        }
      )
    },
    [barHeight, setBarHeight]
  )

  const slot = useCallback(
    (key: string, chrome: SlotChrome): ReactNode => {
      const def = resolve(key)
      if (!def) return null
      return (
        <SlotChromeProvider key={def.id} chrome={chrome}>
          {def.render()}
        </SlotChromeProvider>
      )
    },
    [resolve]
  )

  // In edit mode (and only on a customizable preset) each row slot is wrapped so it
  // can be dragged, replaced, removed or — when empty — filled. The widget whose id
  // is assigned but can't render in this session still counts as filled, so editing
  // never silently drops a widget meant for the other mode.
  const rowSlot = useCallback(
    (key: string): ReactNode => {
      const inner = slot(key, ROW_CHROME)
      if (!editing || locked) return inner
      const assigned = modeLayout.slots[key]
      const filled = !!assigned && assigned !== NO_WIDGET
      // The custom layout's panes carry the structural split/close controls; the fixed
      // presets' named slots do not. Both frames share the add/replace/drag-swap props.
      const Frame = preset.id === 'custom' ? CustomLeafFrame : SlotEditFrame
      return (
        <Frame
          key={key}
          slotKey={key}
          label={slotLabel(key)}
          mode={layoutMode}
          filled={filled}
          onAdd={setPicker}
          onReplace={setPicker}
        >
          {inner ?? (filled ? <UnavailableSlot /> : null)}
        </Frame>
      )
    },
    [slot, editing, locked, modeLayout, layoutMode, slotLabel, preset]
  )
  const barMain = slot('barMain', BAR_MAIN_CHROME)
  const barAside = slot('barAside', BAR_ASIDE_CHROME)
  // The custom layout has no pinned bottom bar — Team Chat and Active Users are ordinary
  // grid widgets there, placed like any other. The fixed presets keep the shared bar.
  const showBar = preset.id !== 'custom' && Boolean(barMain || barAside)
  const hasRowWidget = rowSlotDefs(modeLayout).some((s) => resolve(s.key) !== null)

  return (
    <div className="flex flex-col h-full">
      {/* The CVE ticker is page chrome, docked under the global header — not a layout
          slot. It gates itself: nothing when feeds are unavailable, an enable prompt when
          they are off. */}
      <CveTicker />

      {/* Inline edit toolbar. The Settings → Appearance panel is still the other
          way in; this is the on-canvas shortcut. */}
      <div className="shrink-0 flex items-center justify-end gap-1.5 px-2 pt-1.5">
        {editing && !locked && (
          <select
            value={preset.id}
            onChange={(e) => setPreset(layoutMode, e.target.value as typeof preset.id)}
            className="bg-surface-input text-[11px] px-2 py-1 rounded-sm border border-border mr-auto"
            title="Layout"
          >
            {PRESET_OPTIONS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        )}
        {editing && locked && (
          <Button size="sm" variant="forward" icon={<Copy size={12} />} onClick={() => setPreset(layoutMode, 'custom')}>
            Duplicate to customize
          </Button>
        )}
        {editing && !locked && (
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw size={12} />}
            onClick={() => {
              resetMode(layoutMode)
              clearRegionFractions(layoutMode)
            }}
          >
            Reset
          </Button>
        )}
        <Button
          size="sm"
          variant={editing ? 'secondary' : 'ghost'}
          icon={editing ? <Check size={12} /> : <Pencil size={12} />}
          onClick={() => setEditing((v) => !v)}
        >
          {editing ? 'Done' : 'Edit layout'}
        </Button>
      </div>

      <div className="flex flex-col flex-1 min-h-0 p-2 pt-1 gap-2">
        {hasRowWidget || (editing && !locked) ? (
          renderRoot(
            preset.id === 'custom' ? modeLayout.grid ?? defaultCustomGrid() : preset.geometry,
            { slot: rowSlot, present, mode: layoutMode }
          )
        ) : (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <span className="text-content-muted text-xs">
              No widgets in this layout -{' '}
              <Link
                to="/settings?panel=appearance"
                className="text-accent-secondary hover:underline"
              >
                configure the dashboard
              </Link>
            </span>
          </div>
        )}

        {showBar && (
          <>
            <div
              onPointerDown={handleDragStart}
              className="shrink-0 h-1.5 touch-none cursor-row-resize rounded-full bg-border hover:bg-accent-secondary transition-colors"
            />
            <div
              className="shrink-0 flex bg-surface-terminal border border-border rounded"
              style={{ height: barHeight }}
            >
              {barMain}
              {barAside}
            </div>
          </>
        )}
      </div>

      {picker && (
        <AddWidgetModal
          mode={layoutMode}
          slotKey={picker}
          ctx={ctx}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  )
}
