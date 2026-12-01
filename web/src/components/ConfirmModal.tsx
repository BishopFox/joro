import { useEffect, useRef, useId, type ReactNode } from 'react'
import ModalShell from './ui/ModalShell'
import Button from './ui/Button'

type Props = {
  title?: string
  message: string
  /** Extra detail below the message, for a confirmation that needs more than a line. */
  body?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  /** Must sit above the modal that opened it. Defaults to the standalone tier. */
  zIndexClass?: string
  /** Requires a deliberate click: the confirm button is not focused and Enter does
   *  not confirm. Escape still cancels. */
  deliberate?: boolean
  onConfirm: () => void
  onClose: () => void
}

export default function ConfirmModal({
  title = 'Confirm',
  message,
  body,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  zIndexClass = 'z-50',
  deliberate = false,
  onConfirm,
  onClose,
}: Props) {
  const titleId = useId()
  const confirmRef = useRef<HTMLButtonElement>(null)

  // ModalShell owns Escape, the focus trap and the scroll lock. It focuses the first
  // control (Cancel); for a non-deliberate confirm move focus to Confirm so Enter commits
  // it. This parent effect runs after ModalShell's child effect, so it wins.
  useEffect(() => {
    if (!deliberate) confirmRef.current?.focus()
  }, [deliberate])

  return (
    <ModalShell
      onClose={onClose}
      zIndexClass={zIndexClass}
      widthClass={body ? 'max-w-md' : 'max-w-sm'}
      labelledBy={titleId}
    >
      <div className="px-4 py-3 border-b border-border">
        <span id={titleId} className="text-xs font-semibold text-content-primary uppercase tracking-wide">
          {title}
        </span>
      </div>
      <div className="px-4 py-4 space-y-3">
        <p className="text-sm text-content-primary">{message}</p>
        {body}
      </div>
      <div className="flex justify-end gap-2 px-4 py-3 border-t border-border">
        <Button variant="ghost" onClick={onClose}>
          {cancelLabel}
        </Button>
        <Button ref={confirmRef} variant={danger ? 'destructive' : 'secondary'} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </ModalShell>
  )
}
