import type { ReactNode } from 'react'

// The shared empty state. The design bar says a blank screen is an invitation to act, not a
// void — so this gives the many "no data yet" panels one form: a muted icon, a short title,
// one line of guidance in the interface's voice, and an optional action. Centered in its
// container. Use it for first-run (nothing captured yet) and for filtered-to-nothing alike;
// the message is the caller's job — say what to do, not just that it is empty.
export interface EmptyStateProps {
  /** A lucide icon element, e.g. <Inbox size={28} />. Rendered muted. */
  icon?: ReactNode
  title: string
  /** One line of guidance — what to do next. */
  hint?: ReactNode
  /** Optional call to action (a Button). */
  action?: ReactNode
  className?: string
}

export default function EmptyState({ icon, title, hint, action, className = '' }: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center gap-2 px-6 py-10 ${className}`}
    >
      {icon && (
        <div className="text-content-muted" aria-hidden="true">
          {icon}
        </div>
      )}
      <div className="text-sm font-semibold text-content-secondary">{title}</div>
      {hint && <div className="text-xs text-content-muted max-w-xs leading-relaxed">{hint}</div>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  )
}
