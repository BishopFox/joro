import type { HTMLAttributes, ReactNode } from 'react'

// The shared pill. One base (inline, rounded-sm, tight padding) with a fixed set of tones
// drawn from the semantic palette, so counts, statuses, methods and tags stop each
// re-deriving the string. `tone` picks the color pair; `solid` fills instead of tinting
// (for the one emphasized pill in a row). The severity/category pills in lib/severity.tsx
// keep their bespoke rubric — four semantic tokens are already spoken for there — and are
// not forced onto this; this covers the general case.
export type BadgeTone = 'neutral' | 'accent' | 'success' | 'error' | 'warning' | 'info' | 'special'

const TINT: Record<BadgeTone, string> = {
  neutral: 'bg-surface-input text-content-secondary',
  accent: 'bg-surface-input text-accent-secondary',
  success: 'bg-surface-input text-semantic-success',
  error: 'bg-surface-input text-semantic-error',
  warning: 'bg-surface-input text-semantic-warning',
  info: 'bg-surface-input text-semantic-info',
  special: 'bg-surface-input text-semantic-special',
}

const SOLID: Record<BadgeTone, string> = {
  neutral: 'bg-surface-hover text-content-primary',
  accent: 'bg-accent text-content-primary',
  success: 'bg-accent-tertiary text-black',
  error: 'bg-semantic-error-bg text-content-primary',
  warning: 'bg-semantic-warning text-black',
  info: 'bg-semantic-info text-black',
  special: 'bg-semantic-special text-content-primary',
}

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone
  solid?: boolean
  children: ReactNode
}

export default function Badge({ tone = 'neutral', solid = false, className = '', children, ...rest }: BadgeProps) {
  return (
    <span
      {...rest}
      className={`inline-flex items-center gap-1 px-1.5 py-px rounded-sm text-[11px] font-semibold leading-tight align-middle ${
        solid ? SOLID[tone] : TINT[tone]
      } ${className}`}
    >
      {children}
    </span>
  )
}
