import { create } from 'zustand'
import {
  DEFAULT_LOCAL_LAYOUT,
  DEFAULT_TEAM_LAYOUT,
  V2_DEFAULT_LOCAL,
  allSlots,
  presetOrDefault,
  rowSlotDefs,
  gridLeaves,
  mapLeaf,
  removeLeaf,
  freshLeaf,
  newSplitId,
  sanitizeGrid,
  seedCustomFromPreset,
  defaultCustomGrid,
  type ModeLayout,
  type PresetId,
  type SlotMap,
} from '../lib/dashboardPresets'
import { NO_WIDGET } from '../lib/dashboardWidgets'

const STORAGE_KEY = 'joro-dashboard-layout'
// The dashboard's bottom-bar height used to live under its own key.
const LEGACY_HEIGHT_KEY = 'joro-chat-height'

export const LAYOUT_VERSION = 7
export const DEFAULT_BAR_HEIGHT = 256
export const MIN_BAR_HEIGHT = 100
export const MAX_BAR_HEIGHT = 600

export type LayoutMode = 'team' | 'local'

export interface DashboardLayout {
  version: number
  team: ModeLayout
  local: ModeLayout
  /** Bottom-bar height in pixels, shared by both modes. */
  barHeight: number
}

function defaultFor(mode: LayoutMode): ModeLayout {
  return mode === 'team' ? DEFAULT_TEAM_LAYOUT : DEFAULT_LOCAL_LAYOUT
}

function clampHeight(n: unknown, fallback: number): number {
  const v = typeof n === 'number' ? n : NaN
  if (!Number.isFinite(v)) return fallback
  return Math.min(MAX_BAR_HEIGHT, Math.max(MIN_BAR_HEIGHT, Math.round(v)))
}

function sanitizeMode(raw: unknown, mode: LayoutMode): ModeLayout {
  const fallback = defaultFor(mode)
  if (!raw || typeof raw !== 'object') return { ...fallback, slots: { ...fallback.slots } }
  const obj = raw as { preset?: unknown; slots?: unknown; grid?: unknown }
  const preset = presetOrDefault(String(obj.preset ?? ''), fallback.preset)
  const stored = (obj.slots && typeof obj.slots === 'object' ? obj.slots : {}) as Record<string, unknown>

  // The custom preset's slot set is its grid's leaves, not a fixed list, and it has no
  // bottom bar. Validate the tree (bounded; a malformed blob falls back to a single
  // empty pane) and key the slots off its leaves only. Unknown widget ids are preserved
  // for the same downgrade-safety reason as the fixed presets below.
  if (preset.id === 'custom') {
    const grid = sanitizeGrid(obj.grid) ?? defaultCustomGrid()
    const slots: SlotMap = {}
    for (const key of gridLeaves(grid)) {
      const v = stored[key]
      slots[key] = typeof v === 'string' && v ? v : NO_WIDGET
    }
    return { preset: 'custom', slots, grid }
  }

  // Keep only slots the chosen preset declares, and fall back per key so a
  // partially-written blob still produces a usable layout.
  //
  // Note what is deliberately NOT validated here: widget ids. An id this build
  // doesn't know is preserved verbatim. Dropping it would mean a downgrade
  // silently destroys a layout built on a newer version, since the next
  // setSlot would persist the stripped copy. Unknown and unavailable ids are
  // both resolved away at render time instead (see resolveSlot).
  const slots: SlotMap = {}
  for (const s of allSlots(preset)) {
    const v = stored[s.key]
    slots[s.key] = typeof v === 'string' && v ? v : fallback.slots[s.key] ?? NO_WIDGET
  }
  return { preset: preset.id, slots }
}

function defaults(): DashboardLayout {
  return {
    version: LAYOUT_VERSION,
    team: { ...DEFAULT_TEAM_LAYOUT, slots: { ...DEFAULT_TEAM_LAYOUT.slots } },
    local: { ...DEFAULT_LOCAL_LAYOUT, slots: { ...DEFAULT_LOCAL_LAYOUT.slots } },
    barHeight: DEFAULT_BAR_HEIGHT,
  }
}

// The slot the v1 local default put the network graph in.
const V1_LOCAL_GRAPH_SLOT = 'bottomLeft'

// migrateV1 upgrades a version-1 blob: the local dashboard's bottom-left slot
// changed from the network graph to automation activity.
//
// One slot, local only, and only where it still holds the widget the v1 default
// put there. An operator who moved the graph elsewhere, switched preset, or chose
// something else keeps what they arranged — this resurrects nothing and discards
// nothing else. Same discipline as backfillOHTTPDefaults on the Go side: patch the
// specific entry rather than unioning the whole default set, so a deliberate
// choice is never overwritten by a shipped default.
//
// There is deliberately no preset check. A local layout on any preset other than
// 'grid' has no bottomLeft key at all (sanitizeMode prunes slots to the active
// preset before anything is persisted), so the lookup misses and this no-ops.
function migrateV1(obj: Partial<DashboardLayout>): Partial<DashboardLayout> {
  const local = obj.local as { preset?: unknown; slots?: Record<string, unknown> } | undefined
  const slots = local?.slots
  if (slots && slots[V1_LOCAL_GRAPH_SLOT] === 'network-graph') {
    return {
      ...obj,
      version: 2,
      local: { ...local, slots: { ...slots, [V1_LOCAL_GRAPH_SLOT]: 'automation-activity' } },
    } as Partial<DashboardLayout>
  }
  return { ...obj, version: 2 }
}

// migrateV2 upgrades a version-2 blob to the intel-console local default.
//
// Only a local layout that is still exactly the shipped v2 grid default (isV2DefaultLocal) is
// swapped to the new DEFAULT_LOCAL_LAYOUT; a layout the operator arranged — any other preset,
// slot, or widget — is left untouched. Same "only where it still holds the default" discipline
// as migrateV1, so a customized dashboard is never stomped; those operators adopt the console
// via per-mode Reset. The team layout is unchanged, and a fresh install gets the intel default
// straight from defaults().
function migrateV2(obj: Partial<DashboardLayout>): Partial<DashboardLayout> {
  const next = { ...obj, version: 3 } as Partial<DashboardLayout>
  if (isV2DefaultLocal(obj.local)) {
    next.local = { ...DEFAULT_LOCAL_LAYOUT, slots: { ...DEFAULT_LOCAL_LAYOUT.slots } }
  }
  return next
}

// migrateV3 upgrades a version-3 blob to version 4 by resetting BOTH layouts to the current
// Default.
//
// Unlike migrateV1/V2 (which touch only a pristine default), this is a deliberate, one-time
// full reset: the Default changed substantially (Threat Intel hero, a single CISA KEV box, and
// Team Chat + Active Users pinned to the bottom bar), and every operator should land on it. A
// plain sanitize would otherwise keep a stored `barMain: 'none'` and the old slots. The
// customizable presets remain, so an operator can rebuild a prior arrangement afterward; the
// saved bar height is preserved.
function migrateV3(obj: Partial<DashboardLayout>): Partial<DashboardLayout> {
  return {
    ...obj,
    version: 4,
    local: { ...DEFAULT_LOCAL_LAYOUT, slots: { ...DEFAULT_LOCAL_LAYOUT.slots } },
    team: { ...DEFAULT_TEAM_LAYOUT, slots: { ...DEFAULT_TEAM_LAYOUT.slots } },
  }
}

// migrateV4 upgrades a version-4 blob to version 5: the pinned bottom-bar chat widget
// becomes the Team Chat + Consoles widget (chat still leftmost, plus C2 session
// consoles the map opens). Only a barMain still holding the old 'team-chat' default is
// swapped, so an operator who put something else there keeps it; same "only where it
// still holds the default" discipline as migrateV1/V2. Both modes are patched.
function migrateV4(obj: Partial<DashboardLayout>): Partial<DashboardLayout> {
  const patch = (m: unknown): unknown => {
    const l = m as { preset?: unknown; slots?: Record<string, unknown> } | undefined
    if (l?.slots && l.slots.barMain === 'team-chat') {
      return { ...l, slots: { ...l.slots, barMain: 'team-console' } }
    }
    return m
  }
  return { ...obj, version: 5, local: patch(obj.local) as ModeLayout, team: patch(obj.team) as ModeLayout }
}

// migrateV5 upgrades a version-5 blob to version 6. Version 6 only ADDS the optional
// 'custom' preset (a grid tree on ModeLayout) — every existing layout is still valid
// as-is — so this is a pure version bump with nothing to transform. It exists only
// because sanitize falls back to defaults() for any version it doesn't recognise:
// bumping LAYOUT_VERSION without a step here would reset every operator's layout.
function migrateV5(obj: Partial<DashboardLayout>): Partial<DashboardLayout> {
  return { ...obj, version: 6 }
}

// migrateV6 upgrades a version-6 blob to version 7: the standalone 'team-chat' widget is
// gone — 'team-console' ("Team Chat & Consoles") is the one chat widget — so any slot still
// holding 'team-chat' is swapped to 'team-console'. Every slot in both modes is checked (not
// just the bar, as migrateV4 did), since by v6 chat could sit in any custom-grid leaf too.
function migrateV6(obj: Partial<DashboardLayout>): Partial<DashboardLayout> {
  const patch = (m: unknown): unknown => {
    const l = m as { slots?: Record<string, unknown> } | undefined
    if (!l?.slots) return m
    const slots: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(l.slots)) slots[k] = v === 'team-chat' ? 'team-console' : v
    return { ...l, slots }
  }
  return { ...obj, version: 7, local: patch(obj.local) as ModeLayout, team: patch(obj.team) as ModeLayout }
}

// isV2DefaultLocal reports whether a stored local layout is the pristine v2 grid default: the
// grid preset with its four default widgets and an empty bottom bar. Bar slots are treated as
// empty whether stored as 'none' or absent.
function isV2DefaultLocal(local: unknown): boolean {
  const l = local as { preset?: unknown; slots?: Record<string, unknown> } | undefined
  if (!l || l.preset !== V2_DEFAULT_LOCAL.preset || !l.slots) return false
  const want = V2_DEFAULT_LOCAL.slots
  for (const k of ['topLeft', 'topRight', 'bottomLeft', 'bottomRight']) {
    if (l.slots[k] !== want[k]) return false
  }
  const barEmpty = (k: string) => !l.slots![k] || l.slots![k] === NO_WIDGET
  return barEmpty('barMain') && barEmpty('barAside')
}

// sanitize is the single gate for untrusted layout data, used by both the
// localStorage load and the User Config rehydration.
//
// A *known* older version is migrated; an unrecognized one still falls back to
// defaults. Bumping LAYOUT_VERSION without adding a migration step here therefore
// resets every operator's layout — add the step.
export function sanitize(raw: unknown): DashboardLayout {
  if (!raw || typeof raw !== 'object') return defaults()
  let obj = raw as Partial<DashboardLayout>
  if (obj.version === 1) obj = migrateV1(obj)
  if (obj.version === 2) obj = migrateV2(obj)
  if (obj.version === 3) obj = migrateV3(obj)
  if (obj.version === 4) obj = migrateV4(obj)
  if (obj.version === 5) obj = migrateV5(obj)
  if (obj.version === 6) obj = migrateV6(obj)
  if (obj.version !== LAYOUT_VERSION) return defaults()
  return {
    version: LAYOUT_VERSION,
    team: sanitizeMode(obj.team, 'team'),
    local: sanitizeMode(obj.local, 'local'),
    barHeight: clampHeight(obj.barHeight, DEFAULT_BAR_HEIGHT),
  }
}

function load(): DashboardLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      const layout = sanitize(parsed)
      // Persist once when the stored blob was an older schema, so the upgrade
      // actually completes rather than re-running on every load and leaving the
      // file claiming a schema it no longer has.
      //
      // This is NOT an exception to the never-written-back rule that governs
      // resolve() in Dashboard.tsx. That rule keeps render-time reconciliation
      // non-destructive, so a downgrade cannot eat a layout built on a newer
      // build. A migration is the opposite kind of operation: it has to land on
      // disk to be one.
      if ((parsed as { version?: unknown } | null)?.version !== LAYOUT_VERSION) persist(layout)
      return layout
    }
    // First run on a build that has this feature: carry over the bar height
    // from the key the chat panel used to own.
    const legacy = parseInt(localStorage.getItem(LEGACY_HEIGHT_KEY) || '', 10)
    const base = defaults()
    return Number.isNaN(legacy) ? base : { ...base, barHeight: clampHeight(legacy, base.barHeight) }
  } catch {
    return defaults()
  }
}

function persist(layout: DashboardLayout) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout))
  } catch {
    /* ignore quota / privacy-mode failures */
  }
}

// layoutIncludes reports whether a widget occupies a slot in one mode's layout.
// Slots are pruned to the active preset's keys by sanitizeMode, so this only
// sees widgets that would actually be drawn.
export function layoutIncludes(
  layout: DashboardLayout,
  mode: LayoutMode,
  widget: string
): boolean {
  return Object.values(layout[mode].slots).includes(widget)
}

interface DashboardLayoutState {
  layout: DashboardLayout
  setPreset: (mode: LayoutMode, preset: PresetId) => void
  setSlot: (mode: LayoutMode, slot: string, widget: string) => void
  /** Exchanges the widgets in two slots — the write behind drag-to-rearrange. */
  swapSlots: (mode: LayoutMode, a: string, b: string) => void
  /** Splits one custom-grid pane into two, the new pane empty. No-op off 'custom'. */
  splitLeaf: (mode: LayoutMode, leafSlot: string, dir: 'horizontal' | 'vertical') => void
  /** Closes one custom-grid pane, its sibling taking the space. No-op off 'custom'. */
  closeLeaf: (mode: LayoutMode, leafSlot: string) => void
  setBarHeight: (h: number) => void
  resetMode: (mode: LayoutMode) => void
  /** Applies a layout loaded from a User Config. Sanitized like storage. */
  setLayout: (raw: unknown) => void
}

// changePreset carries widget choices across a preset change positionally, so
// trying a preset and switching back doesn't wipe the operator's picks.
function changePreset(current: ModeLayout, next: PresetId, mode: LayoutMode): ModeLayout {
  // The 'intel' (Default) layout is a fixed, non-customizable arrangement — switching to it
  // restores the canonical widgets rather than carrying slots over positionally.
  if (next === 'intel') {
    return { preset: 'intel', slots: { ...DEFAULT_LOCAL_LAYOUT.slots } }
  }
  const fallback = defaultFor(mode).slots
  // Widgets currently in row slots, in visual order — the source for carrying picks
  // across the change. rowSlotDefs handles a current custom layout (its grid leaves),
  // and equals a fixed preset's own slots otherwise, so this preserves the prior
  // fixed->fixed behaviour while also carrying out of custom.
  const carried = rowSlotDefs(current)
    .map((s) => current.slots[s.key])
    .filter((v): v is string => !!v)

  // Switching INTO custom reproduces the current preset's form: its geometry cloned with
  // the operator's current widgets, plus the bar widgets (Team Chat, Active Users) as a
  // bottom strip, since custom has no pinned bar. So "Duplicate to customize" keeps the
  // layout's shape until the operator edits it, rather than collapsing it into one row.
  if (next === 'custom') {
    const from = presetOrDefault(current.preset, defaultFor(mode).preset)
    const seed = seedCustomFromPreset(from, current.slots)
    return { preset: 'custom', slots: seed.slots, grid: seed.grid }
  }

  const to = presetOrDefault(next, defaultFor(mode).preset)
  const slots: SlotMap = {}
  to.slots.forEach((s, i) => {
    slots[s.key] = carried[i] ?? fallback[s.key] ?? NO_WIDGET
  })
  // The bar slots exist in every preset and carry across unchanged.
  for (const s of allSlots(to).slice(to.slots.length)) {
    slots[s.key] = current.slots[s.key] ?? fallback[s.key] ?? NO_WIDGET
  }
  return { preset: to.id, slots }
}

export const useDashboardLayoutStore = create<DashboardLayoutState>((set, get) => ({
  layout: load(),

  setPreset: (mode, preset) => {
    const layout = { ...get().layout, [mode]: changePreset(get().layout[mode], preset, mode) }
    persist(layout)
    set({ layout })
  },

  setSlot: (mode, slot, widget) => {
    const current = get().layout
    const layout = {
      ...current,
      [mode]: { ...current[mode], slots: { ...current[mode].slots, [slot]: widget } },
    }
    persist(layout)
    set({ layout })
  },

  swapSlots: (mode, a, b) => {
    if (a === b) return
    const current = get().layout
    const slots = current[mode].slots
    const layout = {
      ...current,
      [mode]: { ...current[mode], slots: { ...slots, [a]: slots[b] ?? NO_WIDGET, [b]: slots[a] ?? NO_WIDGET } },
    }
    persist(layout)
    set({ layout })
  },

  splitLeaf: (mode, leafSlot, dir) => {
    const current = get().layout
    const ml = current[mode]
    if (ml.preset !== 'custom' || !ml.grid) return
    const leaf = freshLeaf()
    const grid = mapLeaf(ml.grid, leafSlot, (existing) => ({
      type: 'split',
      id: newSplitId(),
      dir,
      first: existing,
      second: leaf,
    }))
    const slots = { ...ml.slots, [leaf.slot]: NO_WIDGET }
    const layout = { ...current, [mode]: { ...ml, grid, slots } }
    persist(layout)
    set({ layout })
  },

  closeLeaf: (mode, leafSlot) => {
    const current = get().layout
    const ml = current[mode]
    if (ml.preset !== 'custom' || !ml.grid) return
    const grid = removeLeaf(ml.grid, leafSlot) ?? defaultCustomGrid()
    const slots = { ...ml.slots }
    delete slots[leafSlot]
    // Collapsing the last pane substitutes a fresh empty one — give it a slot entry.
    for (const k of gridLeaves(grid)) if (!(k in slots)) slots[k] = NO_WIDGET
    const layout = { ...current, [mode]: { ...ml, grid, slots } }
    persist(layout)
    set({ layout })
  },

  setBarHeight: (h) => {
    const layout = { ...get().layout, barHeight: clampHeight(h, DEFAULT_BAR_HEIGHT) }
    persist(layout)
    set({ layout })
  },

  resetMode: (mode) => {
    const def = defaultFor(mode)
    const layout = { ...get().layout, [mode]: { ...def, slots: { ...def.slots } } }
    persist(layout)
    set({ layout })
  },

  setLayout: (raw) => {
    const layout = sanitize(raw)
    persist(layout)
    set({ layout })
  },
}))
