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

export type PresetId = 'intel' | 'classic' | 'triptych' | 'grid' | 'stack'

// The two layout modes. Declared here rather than imported from the layout store
// so this module stays a leaf the store depends on, never the reverse.
type DashMode = 'team' | 'local'

export interface SlotDef {
  key: string
  label: string
}

// RenderCtx is what a preset's renderRow receives:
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
  /** Renders the preset's resizable row area from the render context. */
  renderRow: (ctx: RenderCtx) => ReactNode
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
    renderRow: (ctx) => (
      <DashRegion
        mode={ctx.mode}
        id="intel-main"
        direction="horizontal"
        defaultFraction={0.6}
        firstOn={ctx.present('headlines') || ctx.present('findings') || ctx.present('interactions')}
        first={
          // Left column: the Threat Intel hero over the operator's own session.
          <DashRegion
            mode={ctx.mode}
            id="intel-left"
            direction="vertical"
            defaultFraction={0.667}
            firstOn={ctx.present('headlines')}
            first={ctx.slot('headlines')}
            secondOn={ctx.present('findings') || ctx.present('interactions')}
            second={
              <DashRegion
                mode={ctx.mode}
                id="intel-session"
                direction="horizontal"
                defaultFraction={0.5}
                firstOn={ctx.present('findings')}
                first={ctx.slot('findings')}
                secondOn={ctx.present('interactions')}
                second={ctx.slot('interactions')}
              />
            }
          />
        }
        // Right column: a single full-height CISA KEV box.
        secondOn={ctx.present('kev')}
        second={ctx.slot('kev')}
      />
    ),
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
    renderRow: (ctx) => (
      <DashRegion
        mode={ctx.mode}
        id="classic-main"
        direction="horizontal"
        defaultFraction={0.5}
        firstOn={ctx.present('main')}
        first={ctx.slot('main')}
        secondOn={ctx.present('sideTop') || ctx.present('sideBottom')}
        second={
          <DashRegion
            mode={ctx.mode}
            id="classic-side"
            direction="vertical"
            defaultFraction={0.5}
            firstOn={ctx.present('sideTop')}
            first={ctx.slot('sideTop')}
            secondOn={ctx.present('sideBottom')}
            second={ctx.slot('sideBottom')}
          />
        }
      />
    ),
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
    renderRow: (ctx) => (
      <DashRegion
        mode={ctx.mode}
        id="triptych-1"
        direction="horizontal"
        defaultFraction={1 / 3}
        firstOn={ctx.present('left')}
        first={ctx.slot('left')}
        secondOn={ctx.present('center') || ctx.present('right')}
        second={
          <DashRegion
            mode={ctx.mode}
            id="triptych-2"
            direction="horizontal"
            defaultFraction={0.5}
            firstOn={ctx.present('center')}
            first={ctx.slot('center')}
            secondOn={ctx.present('right')}
            second={ctx.slot('right')}
          />
        }
      />
    ),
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
    renderRow: (ctx) => (
      <DashRegion
        mode={ctx.mode}
        id="grid-rows"
        direction="vertical"
        defaultFraction={0.5}
        firstOn={ctx.present('topLeft') || ctx.present('topRight')}
        first={
          <DashRegion
            mode={ctx.mode}
            id="grid-top"
            direction="horizontal"
            defaultFraction={0.5}
            firstOn={ctx.present('topLeft')}
            first={ctx.slot('topLeft')}
            secondOn={ctx.present('topRight')}
            second={ctx.slot('topRight')}
          />
        }
        secondOn={ctx.present('bottomLeft') || ctx.present('bottomRight')}
        second={
          <DashRegion
            mode={ctx.mode}
            id="grid-bottom"
            direction="horizontal"
            defaultFraction={0.5}
            firstOn={ctx.present('bottomLeft')}
            first={ctx.slot('bottomLeft')}
            secondOn={ctx.present('bottomRight')}
            second={ctx.slot('bottomRight')}
          />
        }
      />
    ),
  },
  {
    id: 'stack',
    label: 'Single',
    description: 'One full-width panel.',
    slots: [{ key: 'main', label: 'Main' }],
    renderRow: (ctx) =>
      ctx.present('main') ? <div className="flex flex-1 min-h-0 min-w-0">{ctx.slot('main')}</div> : null,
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
