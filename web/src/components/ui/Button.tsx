import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Loader2 } from 'lucide-react'

// The shared button. Collapses the ~450 hand-styled <button>s and their repeated class
// strings into one component with a fixed set of roles. Semantic tokens only. The border
// is always present but transparent except where a variant colors it, so every variant
// keeps the same box size.
//   primary     — brand emphasis / confirm (red, solid)
//   secondary   — the default action / link-like (teal, solid)
//   forward     — positive / forward motion, e.g. Forward, Generate (lime, solid)
//   destructive — delete / discard (crimson, solid)
//   ghost       — low-emphasis filled neutral (the common Cancel/secondary action)
//   subtle      — text-only, fills on hover (a quiet Cancel or inline link)
//   danger      — destructive, outlined (fills red on hover) where solid is too loud
export type ButtonVariant = 'primary' | 'secondary' | 'forward' | 'destructive' | 'ghost' | 'subtle' | 'danger'
export type ButtonSize = 'sm' | 'md'

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-accent hover:bg-accent-hover text-content-primary border-transparent',
  secondary: 'bg-accent-secondary hover:bg-accent-secondary-hover text-black border-transparent',
  forward: 'bg-accent-tertiary hover:bg-accent-tertiary-hover text-black border-transparent',
  destructive: 'bg-semantic-error-bg hover:bg-semantic-error-hover text-content-primary border-transparent',
  ghost: 'bg-surface-input hover:bg-surface-hover text-content-secondary hover:text-content-primary border-transparent',
  subtle: 'bg-transparent hover:bg-surface-input text-content-secondary hover:text-content-primary border-transparent',
  danger: 'bg-transparent hover:bg-semantic-error-bg text-semantic-error hover:text-content-primary border-semantic-error/60',
}

const SIZE: Record<ButtonSize, string> = {
  sm: 'px-2.5 py-1 text-[11px] gap-1.5',
  md: 'px-3 py-1.5 text-xs gap-2',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Shows a spinner and disables the button. */
  loading?: boolean
  /** Leading icon; replaced by the spinner while loading. */
  icon?: ReactNode
  /** Forwarded to the underlying button (focus, measurement). */
  ref?: Ref<HTMLButtonElement>
}

export default function Button({
  variant = 'ghost',
  size = 'md',
  loading = false,
  icon,
  disabled,
  className = '',
  children,
  type = 'button',
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-sm border font-sans font-semibold tracking-wide transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent-secondary ${VARIANT[variant]} ${SIZE[size]} ${className}`}
    >
      {loading ? (
        <Loader2 size={size === 'sm' ? 13 : 14} className="animate-spin" aria-hidden="true" />
      ) : (
        icon
      )}
      {children}
    </button>
  )
}
