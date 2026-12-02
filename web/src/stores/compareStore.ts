import { create } from 'zustand'

// The pin-to-compare tray. Any surface that shows a request/response — History
// rows, Fuzz results — can pin an item here; when two are pinned the floating bar
// offers a byte-diff of them. A pin holds a resolver rather than the bytes, so
// pinning a row that isn't loaded costs nothing until Compare actually opens.

export interface Comparable {
  /** Stable id so toggling the same row twice un-pins it. */
  id: string
  /** One-line label for the tray and the diff header. */
  label: string
  /** Fetches the raw request/response bytes (already decoded) for the diff. */
  resolve: () => Promise<{ request: string; response: string }>
}

const MAX_PINS = 2

interface CompareState {
  pins: Comparable[]
  /** Whether the diff modal is open. Lifted out of CompareBar so a caller (History's
   *  bulk "Compare the 2 selected") can open the diff directly, not only the tray button. */
  open: boolean
  /** Pin or un-pin by id. A third pin drops the oldest, so the tray always holds
   *  the two most recent — the pair Compare will diff. */
  toggle: (c: Comparable) => void
  remove: (id: string) => void
  clear: () => void
  has: (id: string) => boolean
  setOpen: (open: boolean) => void
  /** Replace the tray with exactly these two and open the diff — the one-step path for
   *  "compare these two" from a multi-selection. The 2-only limit lives here. */
  showPair: (a: Comparable, b: Comparable) => void
}

export const useCompareStore = create<CompareState>((set, get) => ({
  pins: [],
  open: false,
  toggle: (c) => {
    const pins = get().pins
    if (pins.some((p) => p.id === c.id)) {
      set({ pins: pins.filter((p) => p.id !== c.id) })
      return
    }
    const next = [...pins, c]
    set({ pins: next.length > MAX_PINS ? next.slice(next.length - MAX_PINS) : next })
  },
  remove: (id) => set({ pins: get().pins.filter((p) => p.id !== id) }),
  clear: () => set({ pins: [], open: false }),
  has: (id) => get().pins.some((p) => p.id === id),
  setOpen: (open) => set({ open }),
  showPair: (a, b) => set({ pins: [a, b], open: true }),
}))
