import { Loader2 } from 'lucide-react'

// The shared loading spinner. One lucide Loader2 with the spin animation and an accessible
// label, so a wait no longer renders as a bare static icon or a hand-rolled CSS keyframe.
// Honors reduced-motion through the animate-spin utility's own media guard. Tints via
// currentColor like every icon — pass a text token through className to recolor.
export interface SpinnerProps {
  size?: number
  className?: string
  /** Screen-reader label; the element gets role="status". Set '' to silence (decorative). */
  label?: string
}

export default function Spinner({ size = 14, className = '', label = 'Loading' }: SpinnerProps) {
  return (
    <Loader2
      size={size}
      className={`animate-spin ${className}`}
      role="status"
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    />
  )
}
