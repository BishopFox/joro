import { useEffect, useState, type ReactNode } from 'react'
import { X, Plus, Terminal } from 'lucide-react'
import Console from './Console'
import ContextMenu, { type MenuItem } from './ContextMenu'
import { useExecutorStore, consoleKey, type ConsoleContext } from '../stores/executorStore'
import { useDashboardDataStore } from '../stores/dashboardDataStore'

export interface LeadingTab {
  key: string
  label: string
  content: ReactNode
}

// ConsoleTabs renders a tab strip of fixed leading tabs (e.g. the provider terminal
// or Team Chat) followed by the session consoles from the executor registry. Opening
// a console from the C2 map focuses its tab here. A "+" opens a console for any live
// session/callback. Used by both the Execute page and the dashboard bar widget.
export default function ConsoleTabs({ leading }: { leading: LeadingTab[] }) {
  const consoles = useExecutorStore((s) => s.consoles)
  const activeConsoleKey = useExecutorStore((s) => s.activeConsoleKey)
  const closeConsole = useExecutorStore((s) => s.closeConsole)
  const setActiveConsole = useExecutorStore((s) => s.setActiveConsole)
  const openConsole = useExecutorStore((s) => s.openConsole)
  const sliverConnected = useExecutorStore((s) => s.sliverConnected)
  const mythicConnected = useExecutorStore((s) => s.mythicConnected)

  const sliver = useDashboardDataStore((s) => s.sliver)
  const mythic = useDashboardDataStore((s) => s.mythic)

  const [active, setActive] = useState<string>(leading[0]?.key ?? '')
  const [picker, setPicker] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)

  // Opening/focusing a console from the map switches this strip to it.
  useEffect(() => {
    if (activeConsoleKey) setActive(activeConsoleKey)
  }, [activeConsoleKey])

  // If the active session console closed, fall back to the first leading tab.
  useEffect(() => {
    const exists = leading.some((t) => t.key === active) || consoles.some((c) => c.key === active)
    if (!exists) setActive(leading[0]?.key ?? consoles[0]?.key ?? '')
  }, [consoles, leading, active])

  function openPicker(e: React.MouseEvent) {
    e.preventDefault()
    const avail = [
      ...sliver.sessions.map((s) => ({ provider: 'sliver' as const, s, isBeacon: false })),
      ...sliver.beacons.map((s) => ({ provider: 'sliver' as const, s, isBeacon: true })),
      ...mythic.callbacks.map((s) => ({ provider: 'mythic' as const, s, isBeacon: false })),
    ]
    const items: MenuItem[] = avail.length === 0
      ? [{ label: 'No live sessions', disabled: true }]
      : avail.map(({ provider, s, isBeacon }) => ({
          label: `${provider}: ${s.name || s.hostname || s.id}`,
          onClick: () => {
            const ctx: ConsoleContext = {
              key: consoleKey(provider, s.id),
              provider,
              sessionId: s.id,
              isBeacon,
              label: s.name || s.hostname || s.id,
            }
            openConsole(ctx)
          },
        }))
    setPicker({ x: e.clientX, y: e.clientY, items })
  }

  const activeCtx = consoles.find((c) => c.key === active)
  const activeLeading = leading.find((t) => t.key === active)

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex items-center gap-0.5 border-b border-border px-1 shrink-0 overflow-x-auto">
        {leading.map((t) => (
          <button
            key={t.key}
            onClick={() => { setActive(t.key); setActiveConsole('') }}
            className={`px-2.5 py-1 text-xs font-semibold rounded-t-sm whitespace-nowrap ${
              active === t.key ? 'bg-surface-input text-content-primary' : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            {t.label}
          </button>
        ))}
        {consoles.map((c) => (
          <div
            key={c.key}
            className={`group flex items-center gap-1 pl-2.5 pr-1 py-1 text-xs font-semibold rounded-t-sm whitespace-nowrap ${
              active === c.key ? 'bg-surface-input text-content-primary' : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <button onClick={() => { setActive(c.key); setActiveConsole(c.key) }} className="flex items-center gap-1">
              <Terminal size={11} />
              {c.label}
            </button>
            <button
              onClick={() => closeConsole(c.key)}
              className="opacity-50 hover:opacity-100 hover:text-semantic-error"
              aria-label="Close console"
            >
              <X size={11} />
            </button>
          </div>
        ))}
        <button
          onClick={openPicker}
          className="px-2 py-1 text-content-muted hover:text-content-primary hover:bg-surface-input rounded-t-sm shrink-0"
          aria-label="Open session console"
          title="Open a session console"
        >
          <Plus size={13} />
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col p-2">
        {activeLeading ? (
          activeLeading.content
        ) : activeCtx ? (
          <Console
            key={activeCtx.key}
            ctx={activeCtx}
            enabled={activeCtx.provider === 'sliver' ? sliverConnected : activeCtx.provider === 'mythic' ? mythicConnected : true}
            placeholder="help"
            emptyHint={`Interacting with ${activeCtx.label}. Type 'help' for commands.`}
          />
        ) : (
          <div className="text-xs text-content-muted p-2">No console selected.</div>
        )}
      </div>

      {picker && <ContextMenu x={picker.x} y={picker.y} items={picker.items} onClose={() => setPicker(null)} />}
    </div>
  )
}
