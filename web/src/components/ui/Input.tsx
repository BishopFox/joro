import type { InputHTMLAttributes, ReactNode, Ref } from 'react'

// The shared text input. Encodes the one convention the ~40 hand-styled inputs already
// share — surface-input ground, a token border that turns teal on focus, muted placeholder
// — so a new field inherits it instead of re-typing the string. Any native input attribute
// passes through; `icon` renders a leading glyph and `invalid` swaps the border to the error
// token. Streamer-sensitive fields keep their `joro-redact-field` by passing it in className.
export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Leading icon, tinted by currentColor (muted). */
  icon?: ReactNode
  /** Error state — border and focus ring turn to the error token. */
  invalid?: boolean
  ref?: Ref<HTMLInputElement>
}

export default function Input({ icon, invalid = false, className = '', ref, ...rest }: InputProps) {
  const border = invalid
    ? 'border-semantic-error focus:border-semantic-error'
    : 'border-border focus:border-accent-secondary'
  const field = (
    <input
      ref={ref}
      {...rest}
      aria-invalid={invalid || undefined}
      className={
        icon
          ? `w-full bg-transparent text-xs text-content-primary placeholder:text-content-muted focus:outline-hidden ${className}`
          : `w-full bg-surface-input text-xs text-content-primary px-2 py-1.5 rounded-sm border ${border} placeholder:text-content-muted focus:outline-hidden ${className}`
      }
    />
  )
  if (!icon) return field
  return (
    <div
      className={`flex items-center gap-1.5 bg-surface-input px-2 py-1.5 rounded-sm border ${border} focus-within:border-accent-secondary`}
    >
      <span className="shrink-0 text-content-muted flex items-center" aria-hidden="true">
        {icon}
      </span>
      {field}
    </div>
  )
}
