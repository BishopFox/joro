import { create } from 'zustand'

// Interface density. The type scale is defined in rem, so scaling the root font
// size breathes the whole hierarchy together — headings, labels and the rem-based
// utilities move in proportion rather than only the table rows. A per-operator
// screen preference like streamer mode, so it lives in localStorage, never in a
// project config. main.tsx applies the stored value before first paint (same key)
// so the page doesn't reflow one frame in.

const STORAGE_KEY = 'joro-density'
export const DENSITY_VERSION = 1

export type Density = 'compact' | 'comfortable'

/** The root-font-size multiplier each density maps to. Comfortable is the 16px
 *  baseline; compact tightens it without dropping any token below its floor. */
export const DENSITY_SCALE: Record<Density, number> = {
  compact: 0.92,
  comfortable: 1,
}

export interface DensityPrefs {
  version: number
  density: Density
}

// Compact is the shipped default — the dense baseline this audience expects. An
// operator who prefers the roomier scale opts into 'comfortable', which then persists.
function defaults(): DensityPrefs {
  return { version: DENSITY_VERSION, density: 'compact' }
}

/** sanitize is the single gate for stored prefs. A bumped version with no
 *  migration step here silently resets the operator's choice — add the step. */
export function sanitize(raw: unknown): DensityPrefs {
  if (!raw || typeof raw !== 'object') return defaults()
  const obj = raw as Partial<DensityPrefs>
  if (obj.version !== DENSITY_VERSION) return defaults()
  return { version: DENSITY_VERSION, density: obj.density === 'compact' ? 'compact' : 'comfortable' }
}

function load(): DensityPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? sanitize(JSON.parse(raw)) : defaults()
  } catch {
    return defaults()
  }
}

function persist(prefs: DensityPrefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    /* ignore quota / privacy-mode failures */
  }
}

/** applyScale sets the --font-scale custom property that index.css multiplies the
 *  root font size by. main.tsx sets the same property from the same key before
 *  React mounts; the two must stay in step. */
export function applyScale(density: Density) {
  document.documentElement.style.setProperty('--font-scale', String(DENSITY_SCALE[density]))
}

interface DensityState {
  density: Density
  setDensity: (d: Density) => void
}

export const useDensityStore = create<DensityState>((set) => ({
  density: load().density,
  setDensity: (d) => {
    persist({ version: DENSITY_VERSION, density: d })
    applyScale(d)
    set({ density: d })
  },
}))
