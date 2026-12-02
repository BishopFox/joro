import type { ReactNode } from 'react'
import { NO_WIDGET } from './dashboardWidgets'
import SplitPane from '../components/ui/SplitPane'

// Dashboard layout presets.
//
// A preset describes only the *row* area. The bottom bar (a resizable,
// full-width strip split into a main region and a narrow sidebar) is part of
// the dashboard frame and is shared by every preset — that's what keeps the
// resizer working when the operator swaps chat out of it.
//
// A preset's regions are resizable: each boundary is a shared SplitPane, so the
// proportions are no longer locked to a hardcoded flex ratio. The fraction
// persists across navigation under a per-mode key (SplitPane's own localStorage,
// like every other split in the app — not the layout store, so no schema version
// rides on it), clamps to sane min/max, and resets on a double-click of the
// divider. Edit mode's Reset clears a mode's region fractions (clearRegionFractions).

export type PresetId = 'intel' | 'classic' | 'triptych' | 'grid' | 'stack' | 'custom'

// A GridNode is the operator-built geometry of the 'custom' preset: a binary tree
// of splits whose leaves name a slot. It carries *structure only* — no widget ids
// (those stay in ModeLayout.slots, keyed by leaf slot, so setSlot/swapSlots/resolve
// work on a custom layout unchanged) and no fractions (a split's resize fraction
// persists under its node id via SplitPane's own localStorage, exactly as every
// preset's DashRegion already does — so no schema version rides on a proportion and
// clearRegionFractions resets a custom layout too). It is the data form of what each
// built-in preset writes by hand as a tree of DashRegion elements.
export type GridNode =
  | {
      type: 'split'
      id: string
      dir: 'horizontal' | 'vertical'
      /** The first pane's share (0..1). Carries a preset's proportions into a cloned
       *  custom layout; omitted nodes default to an even split. */
      fraction?: number
      first: GridNode
      second: GridNode
    }
  | { type: 'leaf'; slot: string }

// Bounds on a stored/hand-edited custom grid. Mirrors the bounded-write discipline
// in jsruntime/flow: sanitizeGrid rejects anything past these so a pathological tree
// can neither be persisted nor rendered. A rejected tree falls back to a single pane.
export const MAX_GRID_NODES = 64
export const MAX_GRID_DEPTH = 8

let gridIdSeq = 0
// A fresh, non-recycled id. Random-suffixed so an id minted this session can never
// collide with one already saved in the tree (whose split fractions live in
// localStorage keyed by that id) — a recycled id would inherit a stale proportion.
function freshGridId(prefix: string): string {
  gridIdSeq += 1
  return `${prefix}-${Date.now().toString(36)}${gridIdSeq.toString(36)}${Math.random().toString(36).slice(2, 5)}`
}
export function newSplitId(): string {
  return freshGridId('s')
}
export function freshLeaf(): Extract<GridNode, { type: 'leaf' }> {
  return { type: 'leaf', slot: freshGridId('p') }
}
// The empty custom layout: one full-width pane with nothing in it.
export function defaultCustomGrid(): GridNode {
  return freshLeaf()
}

// gridLeaves lists a tree's leaf slot keys in visual (left-to-right, top-to-bottom) order.
export function gridLeaves(node: GridNode): string[] {
  return node.type === 'leaf' ? [node.slot] : [...gridLeaves(node.first), ...gridLeaves(node.second)]
}

// mapLeaf returns a copy of the tree with the leaf matching `slot` replaced by fn(leaf).
export function mapLeaf(
  node: GridNode,
  slot: string,
  fn: (leaf: Extract<GridNode, { type: 'leaf' }>) => GridNode
): GridNode {
  if (node.type === 'leaf') return node.slot === slot ? fn(node) : node
  return { ...node, first: mapLeaf(node.first, slot, fn), second: mapLeaf(node.second, slot, fn) }
}

// removeLeaf drops the leaf matching `slot`, collapsing its parent split onto the
// surviving sibling subtree. Returns null if the whole tree was that one leaf — the
// caller substitutes a fresh empty pane so a custom layout always has at least one.
export function removeLeaf(node: GridNode, slot: string): GridNode | null {
  if (node.type === 'leaf') return node.slot === slot ? null : node
  const first = removeLeaf(node.first, slot)
  const second = removeLeaf(node.second, slot)
  if (first === null) return second
  if (second === null) return first
  return { ...node, first, second }
}

// sanitizeGrid validates an untrusted grid blob into a well-formed, bounded GridNode,
// or null if it is malformed, too deep, too large, or has a duplicate leaf slot. The
// caller falls back to a single empty pane on null.
export function sanitizeGrid(raw: unknown): GridNode | null {
  const seen = new Set<string>()
  const walk = (r: unknown, depth: number, count: { n: number }): GridNode | null => {
    if (depth > MAX_GRID_DEPTH || count.n >= MAX_GRID_NODES) return null
    if (!r || typeof r !== 'object') return null
    const o = r as {
      type?: unknown
      slot?: unknown
      id?: unknown
      dir?: unknown
      fraction?: unknown
      first?: unknown
      second?: unknown
    }
    if (o.type === 'leaf') {
      if (typeof o.slot !== 'string' || !o.slot || seen.has(o.slot)) return null
      seen.add(o.slot)
      count.n += 1
      return { type: 'leaf', slot: o.slot }
    }
    if (o.type === 'split') {
      const first = walk(o.first, depth + 1, count)
      const second = walk(o.second, depth + 1, count)
      if (!first || !second) return null
      count.n += 1
      const fraction = typeof o.fraction === 'number' && o.fraction > 0 && o.fraction < 1 ? o.fraction : undefined
      return {
        type: 'split',
        id: typeof o.id === 'string' && o.id ? o.id : newSplitId(),
        dir: o.dir === 'vertical' ? 'vertical' : 'horizontal',
        ...(fraction !== undefined ? { fraction } : {}),
        first,
        second,
      }
    }
    return null
  }
  return walk(raw, 0, { n: 0 })
}

// cloneGeo deep-copies a preset's geometry into a fresh custom subtree: every split gets
// a new id (so its resize fraction is independent of the preset's saved one) while keeping
// the preset's direction and default fraction, and every leaf gets a fresh slot carrying
// whatever widget `pick` returns for the preset slot it came from.
function cloneGeo(node: GridNode, pick: (slotKey: string) => string): { node: GridNode; slots: SlotMap } {
  if (node.type === 'leaf') {
    const leaf = freshLeaf()
    return { node: leaf, slots: { [leaf.slot]: pick(node.slot) } }
  }
  const a = cloneGeo(node.first, pick)
  const b = cloneGeo(node.second, pick)
  return {
    node: {
      type: 'split',
      id: newSplitId(),
      dir: node.dir,
      ...(node.fraction !== undefined ? { fraction: node.fraction } : {}),
      first: a.node,
      second: b.node,
    },
    slots: { ...a.slots, ...b.slots },
  }
}

// seedCustomFromPreset builds a custom layout that reproduces a preset's form: its row
// geometry cloned with the operator's current widgets, and — because the custom layout
// has no bottom bar — the preset's bar widgets (Team Chat, Active Users) appended as a
// bottom strip, preserving the wide-main / narrow-aside proportion. This is what
// "Duplicate to customize" uses, so the layout keeps its shape until the operator edits it.
export function seedCustomFromPreset(
  preset: PresetDef,
  currentSlots: SlotMap
): { grid: GridNode; slots: SlotMap } {
  const pick = (k: string) => {
    const w = currentSlots[k]
    return w && w !== NO_WIDGET ? w : NO_WIDGET
  }
  const row = cloneGeo(preset.geometry, pick)

  const barWidgets = BAR_SLOTS.map((s) => currentSlots[s.key]).filter(
    (v): v is string => !!v && v !== NO_WIDGET
  )
  if (barWidgets.length === 0) return { grid: row.node, slots: row.slots }

  const barLeaves = barWidgets.map((w) => ({ leaf: freshLeaf(), w }))
  const slots: SlotMap = { ...row.slots }
  barLeaves.forEach(({ leaf, w }) => {
    slots[leaf.slot] = w
  })
  // Right-leaning horizontal chain: wide main (0.8) then the narrow aside.
  let bar: GridNode = barLeaves[barLeaves.length - 1].leaf
  for (let i = barLeaves.length - 2; i >= 0; i--) {
    bar = { type: 'split', id: newSplitId(), dir: 'horizontal', fraction: 0.8, first: barLeaves[i].leaf, second: bar }
  }
  const grid: GridNode = { type: 'split', id: newSplitId(), dir: 'vertical', fraction: 0.72, first: row.node, second: bar }
  return { grid, slots }
}

// The two layout modes. Declared here rather than imported from the layout store
// so this module stays a leaf the store depends on, never the reverse.
type DashMode = 'team' | 'local'

export interface SlotDef {
  key: string
  label: string
}

// RenderCtx is what renderRoot/renderGeometry receive:
//  - slot(key): the widget node for a slot (or its edit frame), null when empty.
//  - present(key): whether that slot's area is occupied, so a DashRegion collapses
//    to its filled side when a widget is absent — preserving the pre-split behavior
//    where an unavailable widget handed its space to its sibling rather than leaving
//    a gap. While editing a customizable preset every slot counts as present, so the
//    full grid stays visible to arrange.
//  - mode: which mode's layout is on screen, so a region's persisted size is scoped
//    per mode (as the bottom-bar height is).
export interface RenderCtx {
  slot: (key: string) => ReactNode
  present: (key: string) => boolean
  mode: DashMode
}

export interface PresetDef {
  id: PresetId
  label: string
  description: string
  /** Row slots, in visual order. */
  slots: SlotDef[]
  /** The preset's row geometry as data: a tree whose leaves name row slots and whose
   *  splits carry stable ids (so saved region fractions survive) and default fractions.
   *  renderRoot draws it, and seedCustomFromPreset clones it — one source of truth for
   *  the shape, so "Duplicate to customize" reproduces the preset exactly. The 'custom'
   *  preset's geometry is a placeholder: its real tree is the operator's ModeLayout.grid. */
  geometry: GridNode
}

// The two bar slots exist in every preset.
export const BAR_SLOTS: SlotDef[] = [
  { key: 'barMain', label: 'Bottom bar' },
  { key: 'barAside', label: 'Bottom bar sidebar' },
]

// The localStorage key prefix SplitPane writes a dashboard region's fraction under,
// for a given mode. Mirrors SplitPane's own `joro-split-${persistId}` with our
// `dash-${mode}-...` persistId namespace. clearRegionFractions removes these.
const REGION_KEY_PREFIX = (mode: DashMode) => `joro-split-dash-${mode}-`

// DashRegion is a resizable boundary between two dashboard areas. It wraps the
// shared SplitPane — so the fraction persists per mode, clamps, and double-click
// resets — but collapses to a single full-bleed pane when one side is absent, so an
// unavailable or empty widget's slot gives its space to its sibling exactly as the
// old flex layout did. Both sides absent renders nothing.
function DashRegion({
  mode,
  id,
  direction,
  defaultFraction,
  first,
  firstOn,
  second,
  secondOn,
}: {
  mode: DashMode
  /** Stable per-preset boundary name; namespaced to `dash-${mode}-${id}` for persistence. */
  id: string
  direction: 'horizontal' | 'vertical'
  defaultFraction: number
  first: ReactNode
  firstOn: boolean
  second: ReactNode
  secondOn: boolean
}): ReactNode {
  if (!firstOn && !secondOn) return null
  if (!secondOn) return <div className="flex flex-1 min-h-0 min-w-0">{first}</div>
  if (!firstOn) return <div className="flex flex-1 min-h-0 min-w-0">{second}</div>
  return (
    <SplitPane
      direction={direction}
      persistId={`dash-${mode}-${id}`}
      defaultFraction={defaultFraction}
      first={first}
      second={second}
      className="flex-1 min-h-0"
    />
  )
}

// clearRegionFractions forgets every stored region size for a mode, so edit mode's
// Reset returns the preset's proportions to their defaults along with its slots.
// Keyed by prefix, so it covers whichever preset the mode is on without enumerating
// region ids. Private windows and blocked site-data throw on access — ignored, same
// as SplitPane's own writes.
export function clearRegionFractions(mode: DashMode) {
  try {
    const prefix = REGION_KEY_PREFIX(mode)
    const stale: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(prefix)) stale.push(k)
    }
    stale.forEach((k) => localStorage.removeItem(k))
  } catch {
    /* ignore quota / privacy-mode failures */
  }
}

// subtreePresent reports whether any leaf in a subtree resolves to a visible widget (or,
// while editing, is simply present) — so a DashRegion collapses onto the side that has
// content. It reproduces exactly the per-side `firstOn`/`secondOn` the presets used to
// compute by hand (the OR of a side's descendant leaves).
function subtreePresent(node: GridNode, present: (key: string) => boolean): boolean {
  return node.type === 'leaf'
    ? present(node.slot)
    : subtreePresent(node.first, present) || subtreePresent(node.second, present)
}

// renderGeometry draws a geometry tree — a preset's fixed one or a custom layout's — as
// DashRegion splits around leaf slots. A split's id is the DashRegion persistId (so a
// preset keeps its saved proportions and a custom split its own), and its fraction is
// the default the divider resets to.
function renderGeometry(node: GridNode, ctx: RenderCtx): ReactNode {
  if (node.type === 'leaf') return ctx.slot(node.slot)
  return (
    <DashRegion
      mode={ctx.mode}
      id={node.id}
      direction={node.dir}
      defaultFraction={node.fraction ?? 0.5}
      firstOn={subtreePresent(node.first, ctx.present)}
      first={renderGeometry(node.first, ctx)}
      secondOn={subtreePresent(node.second, ctx.present)}
      second={renderGeometry(node.second, ctx)}
    />
  )
}

// renderRoot is the row area's entry point. A split fills on its own (DashRegion is
// flex-1); a lone leaf needs a flex wrapper to fill, and collapses to nothing when empty.
export function renderRoot(node: GridNode, ctx: RenderCtx): ReactNode {
  if (node.type === 'leaf') {
    return ctx.present(node.slot) ? (
      <div className="flex flex-1 min-h-0 min-w-0">{ctx.slot(node.slot)}</div>
    ) : null
  }
  return renderGeometry(node, ctx)
}

export const PRESETS: PresetDef[] = [
  {
    // The curated "Default" dashboard: a freeform, non-customizable intel console. The CVE
    // ticker rides above the whole page; this is an asymmetric magazine layout — a tall Threat
    // Intel hero with the operator's own findings/interactions beneath it, beside a single
    // full-height CISA KEV box. Team Chat + Active Users are pinned to the bottom bar.
    //
    // The id stays 'intel' (not 'default') on purpose: renaming it would need a layout-version
    // migration and could orphan a stored layout. The operator only ever sees the label.
    // DashboardLayoutSettings locks this preset's slot editors; the slot *arrangement* is fixed.
    // The region proportions remain resizable (a view preference, not a slot change) and reset
    // on a double-click.
    id: 'intel',
    label: 'Default',
    description: 'The curated intel dashboard (not customizable).',
    slots: [
      { key: 'headlines', label: 'Threat intel' },
      { key: 'findings', label: 'Findings' },
      { key: 'interactions', label: 'Interactions' },
      { key: 'kev', label: 'CISA KEV' },
    ],
    // Left column: the Threat Intel hero over the operator's own session (findings +
    // interactions); right column: a single full-height CISA KEV box.
    geometry: {
      type: 'split', id: 'intel-main', dir: 'horizontal', fraction: 0.6,
      first: {
        type: 'split', id: 'intel-left', dir: 'vertical', fraction: 0.667,
        first: { type: 'leaf', slot: 'headlines' },
        second: {
          type: 'split', id: 'intel-session', dir: 'horizontal', fraction: 0.5,
          first: { type: 'leaf', slot: 'findings' },
          second: { type: 'leaf', slot: 'interactions' },
        },
      },
      second: { type: 'leaf', slot: 'kev' },
    },
  },
  {
    id: 'classic',
    label: 'Classic',
    description: 'One large panel beside a stacked pair.',
    slots: [
      { key: 'main', label: 'Main' },
      { key: 'sideTop', label: 'Side top' },
      { key: 'sideBottom', label: 'Side bottom' },
    ],
    geometry: {
      type: 'split', id: 'classic-main', dir: 'horizontal', fraction: 0.5,
      first: { type: 'leaf', slot: 'main' },
      second: {
        type: 'split', id: 'classic-side', dir: 'vertical', fraction: 0.5,
        first: { type: 'leaf', slot: 'sideTop' },
        second: { type: 'leaf', slot: 'sideBottom' },
      },
    },
  },
  {
    id: 'triptych',
    label: 'Triptych',
    description: 'Three equal columns.',
    slots: [
      { key: 'left', label: 'Left' },
      { key: 'center', label: 'Centre' },
      { key: 'right', label: 'Right' },
    ],
    geometry: {
      type: 'split', id: 'triptych-1', dir: 'horizontal', fraction: 1 / 3,
      first: { type: 'leaf', slot: 'left' },
      second: {
        type: 'split', id: 'triptych-2', dir: 'horizontal', fraction: 0.5,
        first: { type: 'leaf', slot: 'center' },
        second: { type: 'leaf', slot: 'right' },
      },
    },
  },
  {
    id: 'grid',
    label: 'Grid',
    description: 'Four equal panels, two by two.',
    slots: [
      { key: 'topLeft', label: 'Top left' },
      { key: 'topRight', label: 'Top right' },
      { key: 'bottomLeft', label: 'Bottom left' },
      { key: 'bottomRight', label: 'Bottom right' },
    ],
    geometry: {
      type: 'split', id: 'grid-rows', dir: 'vertical', fraction: 0.5,
      first: {
        type: 'split', id: 'grid-top', dir: 'horizontal', fraction: 0.5,
        first: { type: 'leaf', slot: 'topLeft' },
        second: { type: 'leaf', slot: 'topRight' },
      },
      second: {
        type: 'split', id: 'grid-bottom', dir: 'horizontal', fraction: 0.5,
        first: { type: 'leaf', slot: 'bottomLeft' },
        second: { type: 'leaf', slot: 'bottomRight' },
      },
    },
  },
  {
    id: 'stack',
    label: 'Single',
    description: 'One full-width panel.',
    slots: [{ key: 'main', label: 'Main' }],
    geometry: { type: 'leaf', slot: 'main' },
  },
  {
    // The operator-built layout. Unlike every preset above, its geometry is not fixed
    // JSX but a GridNode tree carried in ModeLayout.grid, which the operator shapes by
    // splitting and closing panes in edit mode. Its `slots` is empty here — the real
    // slot set is the tree's leaves (see rowSlotDefs) — so it's never a fixed list.
    id: 'custom',
    label: 'Custom',
    description: 'Build your own layout by splitting panes.',
    slots: [],
    // Placeholder only — the custom layout's real geometry is the operator's
    // ModeLayout.grid, which Dashboard passes to renderRoot instead of this.
    geometry: { type: 'leaf', slot: 'custom' },
  },
]

export const PRESET_BY_ID = new Map<string, PresetDef>(PRESETS.map((p) => [p.id, p]))

export function presetOrDefault(id: string, fallback: PresetId): PresetDef {
  return PRESET_BY_ID.get(id) ?? PRESET_BY_ID.get(fallback)!
}

// allSlots returns a preset's row slots followed by the two shared bar slots.
export function allSlots(preset: PresetDef): SlotDef[] {
  return [...preset.slots, ...BAR_SLOTS]
}

export type SlotMap = Record<string, string>

export interface ModeLayout {
  preset: PresetId
  slots: SlotMap
  /** The geometry of the 'custom' preset. Absent for the fixed presets. */
  grid?: GridNode
}

// rowSlotDefs is a layout's row slots: a built-in preset's declared slots, or — for
// 'custom' — one SlotDef per grid leaf, in visual order. The counterpart to a preset's
// static `slots`, usable when the slot set is data (the custom tree) not JSX.
export function rowSlotDefs(modeLayout: ModeLayout): SlotDef[] {
  if (modeLayout.preset === 'custom') {
    const leaves = gridLeaves(modeLayout.grid ?? defaultCustomGrid())
    return leaves.map((slot, i) => ({ key: slot, label: `Panel ${i + 1}` }))
  }
  return presetOrDefault(modeLayout.preset, 'intel').slots
}

// effectiveSlots is rowSlotDefs plus the two shared bar slots — the allSlots of a
// layout whose preset may be the data-driven custom one.
export function effectiveSlots(modeLayout: ModeLayout): SlotDef[] {
  return [...rowSlotDefs(modeLayout), ...BAR_SLOTS]
}

// Local default: the curated intel console. Threat Intel leads as the hero over the operator's
// own findings/interactions, beside a single CISA KEV box; the CVE ticker rides above the page,
// and the Team Chat + Consoles widget (chat pinned leftmost, C2 session consoles alongside) +
// Active Users are pinned to the bottom bar (always present, both modes).
export const DEFAULT_LOCAL_LAYOUT: ModeLayout = {
  preset: 'intel',
  slots: {
    headlines: 'threat-headlines',
    findings: 'detect-findings',
    interactions: 'recent-interactions',
    kev: 'kev-feed',
    barMain: 'team-console',
    barAside: 'active-users',
  },
}

// Team default: the SAME curated console. The two layouts stay independent — an operator can
// still switch either to a different, customizable preset — but both default to the console.
export const DEFAULT_TEAM_LAYOUT: ModeLayout = {
  preset: 'intel',
  slots: { ...DEFAULT_LOCAL_LAYOUT.slots },
}

// V2_DEFAULT_LOCAL is the local default Joro shipped at layout version 2 (the 2×2 grid). Kept
// only so the v2→v3 migration can tell a pristine default — which it upgrades to the intel
// console — from a layout the operator arranged, which it leaves alone. See migrateV2.
export const V2_DEFAULT_LOCAL: ModeLayout = {
  preset: 'grid',
  slots: {
    topLeft: 'detect-findings',
    topRight: 'recent-interactions',
    bottomLeft: 'automation-activity',
    bottomRight: 'proxy-health',
    barMain: NO_WIDGET,
    barAside: NO_WIDGET,
  },
}
