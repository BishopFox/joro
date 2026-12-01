import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// The shared modal scaffold. One place that owns dialog accessibility — portal to the body,
// role="dialog" + aria-modal, focus moved in and trapped, Escape to close, and a body-scroll
// lock — so the ~23 hand-rolled `fixed inset-0 … bg-black/60` modals can be refactored onto
// it instead of each re-implementing (and omitting) that behavior. Content, header and footer
// are supplied by the caller; this only provides the overlay, card and behavior.
interface ModalShellProps {
  onClose: () => void
  children: ReactNode
  /** Tailwind z-index class; a modal opened over another passes a higher tier. */
  zIndexClass?: string
  /** Max-width class for the card. */
  widthClass?: string
  /** Height class(es) on the card. Defaults to a `max-h-[90vh]` viewport cap; a
   *  caller that needs a different cap or a fixed height (`h-[85vh]`) passes its own. */
  className?: string
  /** id of the element labelling the dialog (usually the title), for aria-labelledby. */
  labelledBy?: string
  /** When false a backdrop click does not close (e.g. a destructive confirm). Escape still does. */
  closeOnBackdrop?: boolean
}

export default function ModalShell({
  onClose,
  children,
  zIndexClass = 'z-50',
  widthClass = 'max-w-md',
  className = 'max-h-[90vh]',
  labelledBy,
  closeOnBackdrop = true,
}: ModalShellProps) {
  const cardRef = useRef<HTMLDivElement>(null)

  // Lock body scroll for the modal's lifetime.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  // Move focus into the dialog, trap Tab within it, and close on Escape. Capture phase so a
  // stacked modal's handler runs before a lower one's.
  useEffect(() => {
    const card = cardRef.current
    const focusable = (): HTMLElement[] =>
      card
        ? Array.from(
            card.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          ).filter((el) => el.offsetParent !== null)
        : []

    ;(focusable()[0] ?? card)?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
        return
      }
      if (e.key !== 'Tab') return
      const items = focusable()
      if (items.length === 0) {
        e.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center bg-black/60 p-6`}
      onMouseDown={() => closeOnBackdrop && onClose()}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        className={`flex flex-col w-full ${widthClass} bg-surface-card border border-border rounded shadow-lg overflow-hidden focus:outline-hidden ${className}`}
      >
        {children}
      </div>
    </div>,
    document.body
  )
}
