import type { HTMLAttributes, ReactNode } from 'react'

// The shared surface container. A card/panel ground with a token border and consistent
// radius, so a bounded region (an inspector block, a settings group, a stat tile) stops
// re-deriving `bg-surface-card border border-border rounded`. `pad` toggles the default
// inset for callers that manage their own; `inset` uses the deeper input surface for a
// well sunk into a card. Nothing here is interactive — compose controls inside it.
export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  pad?: boolean
  inset?: boolean
  children: ReactNode
}

export default function Card({ pad = true, inset = false, className = '', children, ...rest }: CardProps) {
  return (
    <div
      {...rest}
      className={`${inset ? 'bg-surface-input' : 'bg-surface-card'} border border-border rounded ${
        pad ? 'p-3' : ''
      } ${className}`}
    >
      {children}
    </div>
  )
}
