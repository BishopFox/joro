import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

// In-surface sub-tabs (Detect's Findings/Rules/Scans, Manipulate's HTTP/WS, the
// Settings panels) were local component state, so a sub-view could not be linked,
// shared or reached with the back button. This backs a sub-tab by a URL search
// param instead: the value is read from the URL and writing it pushes a history
// entry, so Back returns to the previous sub-tab and a pasted link opens the right
// one. An unknown value falls back, so a hand-edited URL never wedges the page.
export function useTabParam<T extends string>(
  param: string,
  values: readonly T[],
  fallback: T
): [T, (v: T) => void] {
  const [params, setParams] = useSearchParams()
  const raw = params.get(param)
  const current = (values as readonly string[]).includes(raw ?? '') ? (raw as T) : fallback

  const set = useCallback(
    (v: T) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set(param, v)
          return next
        },
        { replace: false }
      )
    },
    [param, setParams]
  )

  return [current, set]
}
