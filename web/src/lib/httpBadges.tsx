import type { ReactNode } from 'react'

// HTTP method and status rendering, shared across History / Detect / Intercept / Fuzz so the
// colored verb box and the four status buckets read identically on every tab (they drifted
// apart when each page hand-rolled its own — GET and POST were even swapped between two of
// them).
//
// Methods render as a tinted box, not bare colored text: the background is a low-alpha wash
// of the same semantic tone as the text, via Tailwind's `/NN` color-mix on the theme token,
// so the verb stands out against the mono path without a second color. font-data keeps the
// glyphs monospaced and tabular, in line with the data regions around them.
const METHOD_BADGE: Record<string, string> = {
  GET: 'bg-semantic-success/15 text-semantic-success',
  POST: 'bg-semantic-info/15 text-semantic-info',
  PUT: 'bg-semantic-warning/15 text-semantic-warning',
  PATCH: 'bg-semantic-special/15 text-semantic-special',
  DELETE: 'bg-semantic-error/20 text-semantic-error',
}

export function methodBadge(method: string): ReactNode {
  const tone = METHOD_BADGE[method] ?? 'bg-surface-input text-content-secondary'
  return (
    <span
      className={`inline-flex items-center px-1.5 py-px rounded-sm text-[11px] font-semibold font-data leading-tight ${tone}`}
    >
      {method}
    </span>
  )
}

// Four buckets, not three: 3xx redirects read info/teal rather than being lumped in with 4xx
// client errors, and 5xx server errors keep the hard red — so a wall of 404s never camouflages
// the one 500. A zero code (no response captured yet) shows a muted dash instead of a green 0.
export function statusBadge(code: number): ReactNode {
  if (!code) return <span className="text-content-muted">—</span>
  const color =
    code < 300
      ? 'text-semantic-success'
      : code < 400
        ? 'text-semantic-info'
        : code < 500
          ? 'text-semantic-warning'
          : 'text-semantic-error'
  return <span className={`font-semibold ${color}`}>{code}</span>
}
