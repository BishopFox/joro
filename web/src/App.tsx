import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import Toasts from './components/Toasts'
import ActiveScanIndicator from './components/ActiveScanIndicator'
import ScanOptionsModal from './components/ScanOptionsModal'
import UpdateBanner from './components/UpdateBanner'
import PluginBanner from './components/PluginBanner'
import ErrorBoundary from './components/ErrorBoundary'
import { Navigate, NavLink, Route, Routes } from 'react-router'
import ContextMenu from './components/ContextMenu'
import CommandPalette from './components/CommandPalette'
import ShortcutsOverlay from './components/ShortcutsOverlay'
import CompareBar from './components/CompareBar'
import { useKeyboardShortcuts } from './lib/useKeyboardShortcuts'
import { getSelectionMenuItems } from './lib/selectionMenu'
import { api, type PluginInfo } from './lib/api'
import { connectWS } from './lib/ws'
import { Settings, isTeamMode, useSettingsStore } from './stores/settingsStore'
import { useTeamConnectionStore, type RelayState } from './stores/teamConnectionStore'
import { useHiddenTabsStore } from './stores/hiddenTabsStore'
import { useDeadDropStore } from './stores/deadDropStore'
import { layoutIncludes, useDashboardLayoutStore } from './stores/dashboardLayoutStore'
import { NAV } from './lib/nav'
import { currentTheme } from './lib/theme'
import Callbacks from './pages/Callbacks'
import History from './pages/History'
import Detect from './pages/Detect'
import Echo from './pages/Echo'
import Intercept from './pages/Intercept'
import Manipulate from './pages/Manipulate'
import Fuzz from './pages/Fuzz'
import SJ from './pages/SJ'
import Chain from './pages/Chain'
import DeadDrop from './pages/DeadDrop'
import Generator from './pages/Generator'
import Executor from './pages/Executor'
import Transform from './pages/Transform'
import Dashboard from './pages/Dashboard'
import Map from './pages/Map'
import Login from './pages/Login'
import Notes from './pages/Notes'
import Setup from './pages/Setup'
import PluginTabPage from './pages/PluginTabPage'
import SettingsPage from './pages/Settings'
import ProjectSwitcher from './components/ProjectSwitcher'
import TestingBrowserButton from './components/TestingBrowserButton'
import { useProjectStore } from './stores/projectStore'
import { useAutomationStore } from './stores/automationStore'
import { useStreamerStore } from './stores/streamerStore'
import { Redacted } from './components/Redacted'
import { EyeOff, Search } from 'lucide-react'

// relayDot maps the team relay connection state to the header status dot's color
// and tooltip.
function relayDot(state: RelayState): { cls: string; label: string } {
  switch (state) {
    case 'connected':
      return { cls: 'bg-semantic-success', label: 'Team server connected' }
    case 'connecting':
      return { cls: 'bg-semantic-warning', label: 'Connecting to team server…' }
    case 'disconnected':
      return { cls: 'bg-semantic-error', label: 'Team server disconnected' }
    default:
      return { cls: 'bg-content-muted', label: 'Team server idle' }
  }
}

export default function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const { settings, setSettings } = useSettingsStore()
  const teamConn = useTeamConnectionStore((s) => s.state)
  const [setupMode, setSetupMode] = useState<string | null>(
    () => localStorage.getItem('joro-setup-mode')
  )
  const [teamMode, setTeamMode] = useState(false)
  const [needsAuth, setNeedsAuth] = useState(false)
  const [pluginTabs, setPluginTabs] = useState<Array<{ to: string; label: string }>>([])
  const [dashboardPlugin, setDashboardPlugin] = useState<string | null>(null)
  const [failedPlugins, setFailedPlugins] = useState<PluginInfo[]>([])
  const hiddenTabs = useHiddenTabsStore((s) => s.hiddenTabs)
  const stagedCount = useDeadDropStore((s) => s.staged.length)
  const activeProject = useProjectStore((s) => s.active)
  const dashboardLayout = useDashboardLayoutStore((s) => s.layout)

  const checkTeamMode = useCallback(async () => {
    // Detect backend restart: if the session ID changed, clear setup state
    // so the user goes through the setup flow again.
    try {
      const { sessionId } = await api.getMode()
      const storedSession = localStorage.getItem('joro-session-id')
      if (storedSession !== sessionId) {
        localStorage.removeItem('joro-setup-mode')
        localStorage.setItem('joro-session-id', sessionId)
      }
    } catch {
      // Backend not reachable yet — leave setup state as-is.
    }

    const mode = localStorage.getItem('joro-setup-mode')
    setSetupMode(mode)
    if (!mode) return

    try {
      const s = await api.getSettings() as Settings
      setSettings(s)
      if (s.listenerUrl) {
        if (isTeamMode(s)) {
          setTeamMode(true)
          setNeedsAuth(false)
        } else {
          // Listener URL is configured but no credentials — prompt for login.
          setNeedsAuth(true)
        }
      } else {
        setTeamMode(false)
        setNeedsAuth(false)
      }
    } catch {
      // ignore
    }
  }, [setSettings])

  useEffect(() => {
    connectWS()
    checkTeamMode()
    useProjectStore.getState().refresh()
    // Installed automations, for the lens tabs every request viewer offers and for
    // History's run-on-a-request menu. Loaded here so a viewer never has to fetch it.
    useAutomationStore.getState().refreshScripts()

    // Load plugin tabs.
    api.listPlugins().then((plugs) => {
      setPluginTabs(
        plugs
          .filter((e) => e.type === 'tab' && e.status === 'loaded')
          .map((e) => ({ to: `/plugin/${e.name}`, label: e.tabLabel || e.name }))
      )
      const dash = plugs.find((e) => e.type === 'dashboard' && e.status === 'loaded')
      if (dash) setDashboardPlugin(dash.name)
      // A plugin that would not load has no tab to show, so the banner is the
      // only place an operator who never opens Settings would hear about it.
      setFailedPlugins(plugs.filter((e) => e.status === 'error'))
    }).catch(() => {})
  }, [checkTeamMode])

  // A project switch (header dropdown or Projects page) may change team settings,
  // so re-evaluate team mode when live state is rehydrated.
  useEffect(() => {
    const handler = () => checkTeamMode()
    window.addEventListener('joro:project-changed', handler)
    return () => window.removeEventListener('joro:project-changed', handler)
  }, [checkTeamMode])

  // Presence is tied to the Team Chat widget: an operator who doesn't keep chat
  // on their dashboard isn't participating, so they announce 'offline' and the
  // team server omits them from the roster entirely (ActiveUsersDetailed drops
  // appear-offline users). "Displayed" means "in the active layout", not
  // "currently mounted" — otherwise simply navigating to another tab would flip
  // the operator offline.
  //
  // Pushed from App, not from a widget, so it fires on every page and survives
  // a layout that has no team widgets at all. No relay reconnect involved.
  const chatInLayout = layoutIncludes(dashboardLayout, teamMode ? 'team' : 'local', 'team-console')
  useEffect(() => {
    if (!teamMode) return
    const project = settings?.shareProjectName ? activeProject : ''
    const status = chatInLayout ? settings?.teamStatus || 'online' : 'offline'
    api.updatePresence({ status, project }).catch(() => {})
  }, [teamMode, chatInLayout, settings?.teamStatus, settings?.shareProjectName, activeProject])

  // Streamer mode's shortcut. Ctrl/Cmd+Shift+Period is bound on `code` so the
  // shifted glyph does not matter, and skipped while a field or an editor has
  // focus so it never eats a keystroke meant for the document being typed.
  const streamerOn = useStreamerStore((s) => s.enabled)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.code !== 'Period' || !e.shiftKey || !(e.ctrlKey || e.metaKey)) return
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, select, [contenteditable="true"], .cm-editor')) return
      e.preventDefault()
      useStreamerStore.getState().toggle()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // Command palette (Ctrl/Cmd+K) and the `?` shortcuts overlay. Ctrl+K works even
  // while a field has focus (its modifier keeps it clear of typing); `?` stands
  // down inside fields and while either overlay is already open.
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  useKeyboardShortcuts([
    { keys: 'mod+k', allowInEditable: true, handler: () => setPaletteOpen((o) => !o) },
    { keys: '?', enabled: !paletteOpen && !shortcutsOpen, handler: () => setShortcutsOpen(true) },
  ])

  const [globalCtxMenu, setGlobalCtxMenu] = useState<{ x: number; y: number } | null>(null)

  function handleGlobalContextMenu(e: React.MouseEvent) {
    if (e.defaultPrevented) return
    const items = getSelectionMenuItems(navigate)
    if (items.length === 0) return
    e.preventDefault()
    setGlobalCtxMenu({ x: e.clientX, y: e.clientY })
  }

  if (setupMode === null) {
    return <Setup onSetupComplete={(mode) => {
      localStorage.setItem('joro-setup-mode', mode)
      setSetupMode(mode)
      checkTeamMode()
    }} />
  }

  if (needsAuth) {
    return <Login onAuthenticated={() => { setNeedsAuth(false); setTeamMode(true); checkTeamMode() }} />
  }

  // Insert plugin top-level tabs immediately before Settings.
  const filteredNav = (() => {
    const nav = [...NAV]
    if (pluginTabs.length > 0) {
      const settingsIdx = nav.findIndex((n) => n.to === '/settings')
      if (settingsIdx !== -1) {
        nav.splice(settingsIdx, 0, ...pluginTabs)
      }
    }
    return nav.filter((n) => n.to === '/settings' || !hiddenTabs.includes(n.to))
  })()

  return (
    <div className="flex flex-col h-screen">
      <Toasts />
      <ActiveScanIndicator />
      <ScanOptionsModal />
      <UpdateBanner />
      <PluginBanner failed={failedPlugins} />
      {/* Top nav */}
      <header className="flex items-center gap-0.5 px-2 lg:px-3 h-10 bg-surface-card border-b border-border shrink-0 overflow-x-auto">
        <span className="text-accent font-sans text-sm font-bold uppercase tracking-wider mr-3 lg:mr-6 shrink-0">Joro</span>
        {filteredNav.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `px-2 lg:px-3 py-1.5 rounded-sm font-sans text-label tracking-wide transition-colors shrink-0 ${
                isActive
                  ? 'bg-accent text-content-primary'
                  : 'text-content-secondary hover:text-content-primary hover:bg-surface-input'
              }`
            }
          >
            {label}
          </NavLink>
        ))}
        <div className="ml-auto flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            title="Command palette (Ctrl/Cmd+K)"
            aria-label="Open command palette"
            className="hidden sm:flex items-center gap-2 pl-2 pr-1.5 py-1 rounded-sm bg-surface-input text-content-muted hover:text-content-primary transition-colors"
          >
            <Search size={13} strokeWidth={1.8} />
            <kbd className="text-[10px] font-mono tracking-wide border border-border-subtle rounded-sm px-1 leading-tight">⌘K</kbd>
          </button>
          {setupMode && <ProjectSwitcher />}
          {setupMode && <TestingBrowserButton />}
          {/* Dead Drop: low-profile icon access point (not a named tab). */}
          <NavLink
            to="/deaddrop"
            title="Dead Drop"
            className={({ isActive }) =>
              `deaddrop-link relative flex items-center p-1.5 rounded-sm transition-colors ${
                isActive ? 'is-active text-accent' : 'text-content-muted hover:text-content-primary'
              } ${stagedCount > 0 ? 'has-staged' : ''}`
            }
          >
            {/* Jorōgumo — hand-drawn spider mascot (kept custom; no lucide equivalent) */}
            <svg
              className="deaddrop-glyph"
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <ellipse cx="12" cy="10" rx="1.8" ry="1.7" fill="currentColor" stroke="none" />
              <ellipse cx="12" cy="14.4" rx="3.5" ry="3.9" fill="currentColor" stroke="none" />
              <path d="M10.6 10 C 9 8.2, 7.4 7.6, 5.6 7" />
              <path d="M10.1 11 C 8.2 10.4, 6.6 10, 5 9.6" />
              <path d="M10.1 12.4 C 8.2 12.8, 6.6 13.2, 5 13.8" />
              <path d="M10.6 13.4 C 9 14.8, 7.6 15.6, 6 16.6" />
              <path d="M13.4 10 C 15 8.2, 16.6 7.6, 18.4 7" />
              <path d="M13.9 11 C 15.8 10.4, 17.4 10, 19 9.6" />
              <path d="M13.9 12.4 C 15.8 12.8, 17.4 13.2, 19 13.8" />
              <path d="M13.4 13.4 C 15 14.8, 16.4 15.6, 18 16.6" />
            </svg>
            {stagedCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 flex items-center justify-center rounded-full bg-accent-secondary text-black text-[9px] font-bold leading-none">
                {stagedCount}
              </span>
            )}
          </NavLink>
          {teamMode && settings?.teamNickname && (
            <span
              className="flex items-center gap-1.5 text-xs text-content-secondary"
              title={relayDot(teamConn).label}
            >
              <span className={`w-2 h-2 rounded-full ${relayDot(teamConn).cls}`} />
              <Redacted value={settings.teamNickname} kind="identity" />
            </span>
          )}
          {/* Doubles as the indicator: an operator has to be able to see whether
              the mode is armed before going live, so it is visible in both states. */}
          <button
            type="button"
            role="switch"
            aria-checked={streamerOn}
            aria-label="Streamer mode"
            onClick={() => useStreamerStore.getState().toggle()}
            title={
              streamerOn
                ? 'Streamer mode on - infrastructure and chrome are hidden. Captured traffic is not. (Ctrl/Cmd+Shift+.)'
                : 'Streamer mode off (Ctrl/Cmd+Shift+.)'
            }
            className={`w-6 h-6 flex items-center justify-center rounded-sm hover:bg-surface-hover ${
              streamerOn ? 'text-accent' : 'text-content-muted'
            }`}
          >
            <EyeOff size={14} strokeWidth={1.8} />
          </button>
        </div>
      </header>

      {/* Page content */}
      <main className="flex-1 min-h-0 overflow-hidden flex flex-col" onContextMenu={handleGlobalContextMenu}>
        <ErrorBoundary key={location.pathname}>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={
            dashboardPlugin
              ? <iframe src={`/plugin/${dashboardPlugin}/?theme=${currentTheme()}`} className="w-full h-full border-0" sandbox="allow-scripts allow-forms allow-same-origin" title="Dashboard" />
              : <Dashboard teamMode={teamMode} />
          } />
          <Route path="/map" element={<Map />} />
          <Route path="/history" element={<History />} />
          <Route path="/detect" element={<Detect />} />
          <Route path="/echo" element={<Echo />} />
          <Route path="/intercept" element={<Intercept />} />
          <Route path="/manipulate" element={<Manipulate />} />
          <Route path="/fuzz" element={<Fuzz />} />
          <Route path="/sj" element={<SJ />} />
          <Route path="/chain" element={<Chain />} />
          <Route path="/deaddrop" element={<DeadDrop />} />
          <Route path="/generator" element={<Generator />} />
          <Route path="/executor" element={<Executor />} />
          <Route path="/callbacks" element={<Callbacks />} />
          <Route path="/notes" element={<Notes teamMode={teamMode} />} />
          <Route path="/transform" element={<Transform />} />
          {/* Plugin management lives in Settings → Plugins; there is no /plugins route. */}
          <Route path="/plugin/:extName/*" element={<PluginTabPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
        </ErrorBoundary>
      </main>

      {globalCtxMenu && (() => {
        const items = getSelectionMenuItems(navigate)
        return items.length > 0 ? (
          <ContextMenu
            x={globalCtxMenu.x}
            y={globalCtxMenu.y}
            onClose={() => setGlobalCtxMenu(null)}
            items={items}
          />
        ) : null
      })()}

      {paletteOpen && <CommandPalette navEntries={filteredNav} onClose={() => setPaletteOpen(false)} />}
      {shortcutsOpen && <ShortcutsOverlay onClose={() => setShortcutsOpen(false)} />}
      <CompareBar />
    </div>
  )
}
