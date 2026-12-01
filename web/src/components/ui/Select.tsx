import type { SelectHTMLAttributes, Ref } from 'react'
import { ChevronDown } from 'lucide-react'

// The shared native <select>. One styled wrapper over the browser control: the same
// surface/border/focus grammar as Input, a chevron drawn in a token color (native arrow
// hidden via appearance-none), and tokenized option colors. Native, so keyboard behavior,
// typeahead and form semantics are the platform's. For a custom popover with search or
// multi-select use MultiSelectDropdown instead; this is the plain field-level control.
export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean
  ref?: Ref<HTMLSelectElement>
}

export default function Select({ invalid = false, className = '', children, ref, ...rest }: SelectProps) {
  const border = invalid
    ? 'border-semantic-error focus:border-semantic-error'
    : 'border-border focus:border-accent-secondary'
  return (
    <div className="relative inline-flex w-full items-center">
      <select
        ref={ref}
        {...rest}
        aria-invalid={invalid || undefined}
        className={`w-full appearance-none bg-surface-input text-xs text-content-primary pl-2 pr-7 py-1.5 rounded-sm border ${border} focus:outline-hidden [&>option]:bg-surface-input [&>option]:text-content-primary ${className}`}
      >
        {children}
      </select>
      <ChevronDown
        size={13}
        aria-hidden="true"
        className="pointer-events-none absolute right-2 text-content-muted"
      />
    </div>
  )
}
