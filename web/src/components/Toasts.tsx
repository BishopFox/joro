import { useEffect } from 'react'
import { CheckCircle2, Info, AlertTriangle, XCircle, X, type LucideIcon } from 'lucide-react'
import { useToastStore, type Toast } from '../stores/toastStore'

// Per-type presentation. The store carries the type; the renderer honors it, so a success
// no longer renders in error-red. Border, icon and icon color are the only things that vary.
const STYLE: Record<Toast['type'], { border: string; iconColor: string; Icon: LucideIcon }> = {
  success: { border: 'border-l-semantic-success', iconColor: 'text-semantic-success', Icon: CheckCircle2 },
  info: { border: 'border-l-semantic-info', iconColor: 'text-semantic-info', Icon: Info },
  warning: { border: 'border-l-semantic-warning', iconColor: 'text-semantic-warning', Icon: AlertTriangle },
  error: { border: 'border-l-accent', iconColor: 'text-accent', Icon: XCircle },
}

export default function Toasts() {
  const toasts = useToastStore((s) => s.toasts)
  const removeToast = useToastStore((s) => s.removeToast)

  return (
    <div
      className="fixed top-12 right-3 z-50 flex flex-col gap-2 max-w-sm"
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onDismiss={removeToast} />
      ))}
    </div>
  )
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), 6000)
    return () => clearTimeout(timer)
  }, [toast.id, onDismiss])

  const s = STYLE[toast.type] ?? STYLE.error
  const { Icon } = s

  return (
    <div
      className={`flex items-start gap-2.5 px-3 py-2 rounded bg-surface-card text-content-primary border border-border border-l-[3px] ${s.border} shadow-lg`}
    >
      <Icon size={15} className={`mt-0.5 shrink-0 ${s.iconColor}`} aria-hidden="true" />
      <span className="flex-1 text-xs leading-snug break-words">{toast.message}</span>
      <button
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss"
        className="shrink-0 -mr-0.5 p-0.5 rounded text-content-muted hover:text-content-primary hover:bg-surface-hover"
      >
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  )
}
