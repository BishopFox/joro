import type { ReactNode } from 'react'

// The shared Settings presentation DSL. The Settings page established this
// grammar — a borderless titled Group holding a divided stack of label/value
// Rows — and FeedsSettings, the webhook and plugin panels and the dashboard
// layout editor all reach for the same rhythm. Keeping one copy means the type
// scale and spacing move together instead of drifting panel to panel.

/** Group is a borderless titled sub-section rendered inside a content card. The
 *  heading is sans, sentence-case and weight-led — not tracked-out all-caps — per
 *  the type-scale rule. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="py-5 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2 mb-2">
        <span className="w-1 h-3 rounded-full bg-accent-secondary shrink-0" />
        <h3 className="font-sans text-heading font-semibold text-content-secondary">{title}</h3>
      </div>
      {children}
    </section>
  )
}

/** Rows stacks label/value Rows with hairline separators between them. */
export function Rows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-border-subtle">{children}</div>
}

/** Row is one label-on-the-left, control-on-the-right line inside a Rows stack. */
export function Row({ label, title, children }: { label: ReactNode; title?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5" title={title}>
      <span className="font-sans text-label text-content-secondary min-w-0 truncate">{label}</span>
      <div className="shrink-0 flex items-center gap-2">{children}</div>
    </div>
  )
}

/** SubLabel is a muted caption that heads a cluster of controls within a Group. */
export function SubLabel({ children }: { children: ReactNode }) {
  return <div className="font-sans text-micro font-semibold text-content-muted mt-2.5 mb-1.5">{children}</div>
}

/** ValueChip renders a monospace value — a path, an id, a count — as a small pill. */
export function ValueChip({ children }: { children: ReactNode }) {
  return <code className="font-mono text-[11px] bg-surface-input text-content-primary px-1.5 py-0.5 rounded-sm">{children}</code>
}
