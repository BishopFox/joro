import { useId } from 'react'
import { AlertTriangle } from 'lucide-react'
import ModalShell from './ui/ModalShell'
import Button from './ui/Button'

type Props = {
  title?: string
  message: string
  confirmLabel?: string
  onClose: () => void
}

/** A centered, single-button warning dialog for surfacing an error the operator
 *  must see — distinct from a transient toast. Sits a tier above a standalone
 *  confirm so it can warn from within one. */
export default function WarningModal({
  title = 'Warning',
  message,
  confirmLabel = 'Dismiss',
  onClose,
}: Props) {
  const titleId = useId()
  // ModalShell focuses the Dismiss button, so Enter and Escape both close.
  return (
    <ModalShell onClose={onClose} zIndexClass="z-[60]" widthClass="max-w-md" labelledBy={titleId}>
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
        <AlertTriangle size={15} strokeWidth={2} className="text-semantic-warning shrink-0" aria-hidden="true" />
        <span id={titleId} className="text-xs font-semibold text-content-primary uppercase tracking-wide">
          {title}
        </span>
      </div>
      <div className="px-4 py-4">
        <p className="text-sm text-content-primary break-words">{message}</p>
      </div>
      <div className="flex justify-end px-4 py-3 border-t border-border">
        <Button variant="ghost" onClick={onClose}>
          {confirmLabel}
        </Button>
      </div>
    </ModalShell>
  )
}
