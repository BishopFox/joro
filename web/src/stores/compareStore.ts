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
  /** Pin or un-pin by id. A third pin drops the oldest, so the tray always holds
   *  the two most recent — the pair Compare will diff. */
  toggle: (c: Comparable) => void
  remove: (id: string) => void
  clear: () => void
  has: (id: string) => boolean
}

export const useCompareStore = create<CompareState>((set, get) => ({
  pins: [],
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
  clear: () => set({ pins: [] }),
  has: (id) => get().pins.some((p) => p.id === id),
}))
