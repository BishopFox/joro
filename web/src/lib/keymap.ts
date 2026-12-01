// The keyboard layer. One place decides what counts as a chord, what counts as
// "typing" (so a shortcut never eats a keystroke meant for a field or an editor),
// and how a chord is spelled for the operator in the shortcuts overlay. The App
// already owns the streamer-mode chord by hand; everything added in Phase 2 goes
// through here so the overlay and the bindings cannot drift apart.

export const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)

/** A keystroke is "editable" when it is meant for a field, a native control or a
 *  CodeMirror surface — a shortcut must stand down there. Mirrors the guard the
 *  streamer-mode handler in App.tsx uses, kept in one place now that more than one
 *  handler needs it. */
export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return !!el?.closest?.('input, textarea, select, [contenteditable="true"], .cm-editor')
}

export interface Chord {
  key: string // a lowercase e.key value, e.g. 'k', '/', 'arrowdown', or 'escape'
  mod?: boolean // Ctrl on Windows/Linux, Cmd on macOS (either is accepted)
  shift?: boolean
  alt?: boolean
}

/** Parses a spec like 'mod+k', 'mod+shift+.', '?' or 'g' into a Chord. The last
 *  segment is the key; the rest are modifiers. A bare '?' keeps its shift implied
 *  by the glyph, so shift is left unset and not required at match time. */
export function parseChord(spec: string): Chord {
  const parts = spec.split('+').map((p) => p.trim().toLowerCase())
  const key = parts[parts.length - 1]
  return {
    key,
    mod: parts.includes('mod') || parts.includes('ctrl') || parts.includes('cmd'),
    shift: parts.includes('shift') || undefined,
    alt: parts.includes('alt') || undefined,
  }
}

/** True when the event is exactly this chord. Modifiers are strict when the chord
 *  names them (mod required ⇒ a plain press does not match, and vice-versa); shift
 *  and alt are only checked when the chord asks for them, so '?' matches whether or
 *  not the layout needed shift to produce it. */
export function matchChord(e: KeyboardEvent, chord: Chord): boolean {
  if (e.key.toLowerCase() !== chord.key) return false
  const mod = e.ctrlKey || e.metaKey
  if (!!chord.mod !== mod) return false
  if (chord.shift !== undefined && e.shiftKey !== chord.shift) return false
  if (chord.alt !== undefined && e.altKey !== chord.alt) return false
  return true
}

/** Human spelling of a spec for the overlay: 'mod+k' → '⌘ K' on macOS, 'Ctrl K'
 *  elsewhere. Purely presentational. */
export function formatChord(spec: string): string {
  return spec
    .split('+')
    .map((p) => {
      const t = p.trim().toLowerCase()
      if (t === 'mod') return isMac ? '⌘' : 'Ctrl'
      if (t === 'shift') return isMac ? '⇧' : 'Shift'
      if (t === 'alt') return isMac ? '⌥' : 'Alt'
      if (t === 'arrowup') return '↑'
      if (t === 'arrowdown') return '↓'
      if (t === 'escape') return 'Esc'
      if (t === 'enter') return '↵'
      return t.length === 1 ? t.toUpperCase() : t.charAt(0).toUpperCase() + t.slice(1)
    })
    .join(isMac ? ' ' : ' ')
}

export interface ShortcutDoc {
  keys: string // a chord spec, e.g. 'mod+k'
  description: string
  group: string
}

// The catalog the `?` overlay renders. It is documentation, not behaviour — each
// entry's handler is wired where it belongs (App for the global ones, a page for
// its own). Keep an entry here when you add a global binding so the overlay stays
// honest.
export const SHORTCUTS: ShortcutDoc[] = [
  { keys: 'mod+k', description: 'Command palette', group: 'Global' },
  { keys: '?', description: 'Keyboard shortcuts', group: 'Global' },
  { keys: 'mod+shift+.', description: 'Toggle streamer mode', group: 'Global' },
  { keys: 'arrowup', description: 'Previous row', group: 'Lists & tables' },
  { keys: 'arrowdown', description: 'Next row', group: 'Lists & tables' },
  { keys: 'escape', description: 'Close the palette, an overlay or a modal', group: 'Overlays' },
]
