// The method-token palette shared by the surfaces that list requests as a flat
// table (Site Map, Dead Drop) and want every verb scannable at a glance. It is
// the full-color reading: each common method gets its own semantic tone.
//
// This is deliberately NOT the only method palette. The SJ and Chain views keep
// their own `methodClass` (lib/sjStatus, lib/chainStatus): those encode a more
// restrained per-domain choice (the three accents are spoken for by selection
// and primary actions there), so they are not folded in here.

const METHOD_COLOR: Record<string, string> = {
  GET: 'text-semantic-success',
  POST: 'text-semantic-info',
  PUT: 'text-semantic-warning',
  DELETE: 'text-semantic-error',
  PATCH: 'text-semantic-special',
}

/** methodColor tints an HTTP method token; an unknown verb reads as muted. */
export function methodColor(method: string): string {
  return METHOD_COLOR[method.toUpperCase()] ?? 'text-content-secondary'
}
