import ModalShell from './ui/ModalShell'
import { SHORTCUTS, formatChord } from '../lib/keymap'

// The `?` cheat sheet. Reads the single shortcut catalog in lib/keymap so the
// overlay cannot claim a binding the app does not have — add a global binding
// there and it shows up here.
export default function ShortcutsOverlay({ onClose }: { onClose: () => void }) {
  const groups = SHORTCUTS.reduce<Record<string, typeof SHORTCUTS>>((acc, s) => {
    ;(acc[s.group] ??= []).push(s)
    return acc
  }, {})

  return (
    <ModalShell onClose={onClose} widthClass="max-w-md" labelledBy="shortcuts-title">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border">
        <h2 id="shortcuts-title" className="text-sm font-semibold text-content-primary">Keyboard shortcuts</h2>
        <span className="text-[10px] text-content-muted">press Esc to close</span>
      </div>
      <div className="overflow-y-auto p-4 space-y-4">
        {Object.entries(groups).map(([group, items]) => (
          <section key={group}>
            <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-content-muted mb-1.5">{group}</h3>
            <div className="divide-y divide-border-subtle">
              {items.map((s) => (
                <div key={s.keys + s.description} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="text-xs text-content-secondary">{s.description}</span>
                  <kbd className="shrink-0 font-mono text-[11px] bg-surface-input text-content-primary px-1.5 py-0.5 rounded-sm border border-border-subtle">
                    {formatChord(s.keys)}
                  </kbd>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </ModalShell>
  )
}
