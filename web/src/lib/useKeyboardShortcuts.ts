import { useEffect, useRef } from 'react'
import { isEditableTarget, matchChord, parseChord, type Chord } from './keymap'

export interface ShortcutBinding {
  /** A chord spec ('mod+k', '?', 'arrowdown') or an already-parsed Chord. */
  keys: string | Chord
  handler: (e: KeyboardEvent) => void
  /** Fire even while a field or editor has focus. Default false. */
  allowInEditable?: boolean
  /** preventDefault on a match. Default true. */
  preventDefault?: boolean
  /** Skip this binding when false (keeps the array stable across toggles). */
  enabled?: boolean
}

/**
 * Registers a window-level keydown listener for a set of chord bindings. The
 * bindings are read through a ref, so passing a fresh array every render does not
 * re-bind the listener — the handlers always see current closures. The first
 * matching, enabled binding wins and the rest are skipped.
 */
export function useKeyboardShortcuts(bindings: ShortcutBinding[]): void {
  const ref = useRef(bindings)
  ref.current = bindings

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      for (const b of ref.current) {
        if (b.enabled === false) continue
        if (!b.allowInEditable && isEditableTarget(e.target)) continue
        const chord = typeof b.keys === 'string' ? parseChord(b.keys) : b.keys
        if (matchChord(e, chord)) {
          if (b.preventDefault !== false) e.preventDefault()
          b.handler(e)
          return
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
