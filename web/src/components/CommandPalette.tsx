import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Search, CornerDownLeft, ArrowRight, Palette, EyeOff, SlidersHorizontal } from 'lucide-react'
import ModalShell from './ui/ModalShell'
import { SETTINGS_PANELS } from '../lib/settingsPanels'
import { THEMES, applyTheme } from '../lib/themes'
import { currentTheme } from '../lib/theme'
import { useStreamerStore } from '../stores/streamerStore'

export interface PaletteCommand {
  id: string
  label: string
  group: string
  icon?: ReactNode
  /** Right-aligned hint, e.g. the current theme marker. */
  hint?: string
  /** Extra words to match against beyond the label. */
  keywords?: string
  run: () => void
}

// The command palette (Ctrl/Cmd+K). A single keyboard-first index of everywhere
// you can go and the handful of global toggles, so the mouse is optional and the
// surface doubles as discovery for an operator who has not found a tab yet. It
// composes the nav the header is actually showing (passed in, so hidden tabs and
// plugin tabs match exactly) with the Settings panels and the appearance/streamer
// toggles it can resolve on its own.
export default function CommandPalette({
  navEntries,
  onClose,
}: {
  navEntries: { to: string; label: string }[]
  onClose: () => void
}) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const theme = currentTheme()

  const commands = useMemo<PaletteCommand[]>(() => {
    const go = (to: string): PaletteCommand['run'] => () => {
      navigate(to)
      onClose()
    }
    const navCmds: PaletteCommand[] = navEntries.map((n) => ({
      id: `nav:${n.to}`,
      label: n.label,
      group: 'Go to',
      icon: <ArrowRight size={13} className="text-content-muted" />,
      keywords: n.to,
      run: go(n.to),
    }))
    const settingsCmds: PaletteCommand[] = SETTINGS_PANELS.map((p) => ({
      id: `settings:${p.id}`,
      label: p.label,
      group: 'Settings',
      icon: <SlidersHorizontal size={13} className="text-content-muted" />,
      keywords: `settings ${p.id}`,
      run: go(`/settings?panel=${p.id}`),
    }))
    const streamerCmd: PaletteCommand = {
      id: 'toggle:streamer',
      label: 'Toggle streamer mode',
      group: 'Toggles',
      icon: <EyeOff size={13} className="text-content-muted" />,
      keywords: 'hide redact privacy stream',
      run: () => {
        useStreamerStore.getState().toggle()
        onClose()
      },
    }
    const themeCmds: PaletteCommand[] = THEMES.map((t) => ({
      id: `theme:${t.value}`,
      label: t.label,
      group: 'Theme',
      icon: <Palette size={13} className="text-content-muted" />,
      hint: t.value === theme ? 'Current' : undefined,
      keywords: `theme appearance ${t.value}`,
      run: () => {
        applyTheme(t.value)
        onClose()
      },
    }))
    return [...navCmds, ...settingsCmds, streamerCmd, ...themeCmds]
  }, [navEntries, navigate, onClose, theme])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    // Every whitespace-separated term must appear somewhere in the label or its
    // keywords — so "set app" finds the Appearance settings panel.
    const terms = q.split(/\s+/)
    return commands.filter((c) => {
      const hay = `${c.label} ${c.group} ${c.keywords ?? ''}`.toLowerCase()
      return terms.every((t) => hay.includes(t))
    })
  }, [commands, query])

  // Clamp the active index into the current results and keep it visible.
  const clampedActive = filtered.length === 0 ? -1 : Math.min(active, filtered.length - 1)

  function move(delta: number) {
    if (filtered.length === 0) return
    const next = (clampedActive + delta + filtered.length) % filtered.length
    setActive(next)
    requestAnimationFrame(() => {
      listRef.current?.querySelector(`[data-idx="${next}"]`)?.scrollIntoView({ block: 'nearest' })
    })
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      move(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      move(-1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      filtered[clampedActive]?.run()
    }
  }

  // Render the flat filtered list but print a group heading whenever the group changes.
  let lastGroup = ''

  return (
    <ModalShell onClose={onClose} widthClass="max-w-xl" className="self-start mt-[10vh] max-h-[70vh]" labelledBy="cmdk-label">
      <span id="cmdk-label" className="sr-only">Command palette</span>
      <div className="flex items-center gap-2 px-3 border-b border-border">
        <Search size={15} className="text-content-muted shrink-0" />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          placeholder="Jump to a tab, a setting, a theme…"
          className="flex-1 bg-transparent py-2.5 text-sm text-content-primary placeholder:text-content-muted focus:outline-hidden"
        />
      </div>

      <div ref={listRef} className="overflow-y-auto py-1">
        {filtered.length === 0 && (
          <div className="px-3 py-6 text-center text-xs text-content-muted">No matches</div>
        )}
        {filtered.map((c, i) => {
          const header = c.group !== lastGroup ? c.group : null
          lastGroup = c.group
          const selected = i === clampedActive
          return (
            <div key={c.id}>
              {header && (
                <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-content-muted">
                  {header}
                </div>
              )}
              <button
                type="button"
                data-idx={i}
                onMouseMove={() => setActive(i)}
                onClick={() => c.run()}
                className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-sm ${
                  selected ? 'bg-surface-hover text-content-primary' : 'text-content-secondary'
                }`}
              >
                <span className="shrink-0">{c.icon}</span>
                <span className="flex-1 truncate">{c.label}</span>
                {c.hint && <span className="shrink-0 text-[10px] text-accent-secondary">{c.hint}</span>}
                {selected && <CornerDownLeft size={12} className="shrink-0 text-content-muted" />}
              </button>
            </div>
          )
        })}
      </div>
    </ModalShell>
  )
}
