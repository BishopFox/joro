import { useState, useEffect } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { api } from '../lib/api'
import { onSliverEvent, onMythicEvent, onPluginEvent } from '../lib/ws'
import DynamicConfigForm from '../components/DynamicConfigForm'
import Button from '../components/ui/Button'
import Console from '../components/Console'
import ConsoleTabs from '../components/ConsoleTabs'
import C2Graph from '../components/c2/C2Graph'
import SplitPane from '../components/ui/SplitPane'
import { useExecutorStore, type ConsoleContext } from '../stores/executorStore'
import type { DispatchHooks } from '../lib/c2Console'
import { useC2MenuHandlers, useC2Topo } from '../lib/useC2Actions'
import { useC2Topology } from '../lib/c2Poll'
import { Redacted } from '../components/Redacted'

function shortId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id
}

// Mythic version the GraphQL queries are validated against; surfaced in the
// connection UI so operators know when schema drift may cause errors.
const MYTHIC_SUPPORTED_VERSION = 'Mythic 3.3+'

// Built-in exec sub-tabs, always shown. Plugin providers (from the backend) are
// appended after these.
const BUILTIN_PROVIDERS = [
  { name: 'webshell', label: 'Web Shell', builtin: true, configSchema: [] },
  { name: 'sliver', label: 'Sliver C2', builtin: true, configSchema: [] },
  { name: 'mythic', label: 'Mythic C2', builtin: true, configSchema: [] },
]
const BUILTIN_NAMES = new Set(BUILTIN_PROVIDERS.map((p) => p.name))

export default function Executor() {
  const {
    execMode, providers, target, webshell, authKey,
    configText, sliverConnected, activeSessionName, pluginStatus, pluginConfigValues,
    mythicUrl, mythicUsername, mythicPassword, mythicApiToken, mythicConnected, activeCallbackName,
    setExecMode, setProviders, setTarget, setWebshell, setAuthKey,
    setConfigText, setSliverConnected, setActiveSessionName, setPluginStatus, setPluginConfigValue,
    setMythicUrl, setMythicUsername, setMythicPassword, setMythicApiToken, setMythicConnected, setActiveCallbackName,
    appendOutput,
  } = useExecutorStore()

  // The page terminal is keyed by the bare provider (sessionId ''), which drives
  // the server-side active session — backward compatible with the old buffers.
  const providerLabel = [...BUILTIN_PROVIDERS, ...providers].find((p) => p.name === execMode)?.label ?? execMode
  const pageCtx: ConsoleContext = { key: execMode, provider: execMode, sessionId: '', label: providerLabel }

  // Transient UI flags — intentionally local so they reset on remount
  const [connecting, setConnecting] = useState(false)
  const [pluginConnecting, setPluginConnecting] = useState<Record<string, boolean>>({})
  const [mapOpen, setMapOpen] = useState(true)

  // C2 map: topology + right-click action handlers, shared with the dashboard map.
  // A bounded poll (separate from the dashboard's single loop) feeds the map while
  // the Execute tab is mounted and a C2 provider is connected.
  const c2Topo = useC2Topo()
  const c2Handlers = useC2MenuHandlers()
  useC2Topology(sliverConnected || mythicConnected)

  // Fetch available execution providers on mount.
  useEffect(() => {
    api.listExecProviders().then(setProviders).catch(() => {})
  }, [])

  // Hydrate connection state from backend on mount
  useEffect(() => {
    api.sliverStatus().then((res) => {
      if (res.connected) {
        setSliverConnected(true)
        if (res.sessionName) setActiveSessionName(res.sessionName)
      }
    }).catch(() => {})

    api.mythicStatus().then((res) => {
      if (res.connected) {
        setMythicConnected(true)
        if (res.callbackName) setActiveCallbackName(res.callbackName)
      }
    }).catch(() => {})

    // Hydrate plugin provider statuses.
    api.listExecProviders().then((provs) => {
      for (const p of provs) {
        if (!p.builtin) {
          api.pluginStatus(p.name).then((st) => setPluginStatus(p.name, st)).catch(() => {})
        }
      }
    }).catch(() => {})
  }, [])

  // Listen for Sliver teamserver events (new sessions, beacons, job changes)
  useEffect(() => {
    if (execMode !== 'sliver' || !sliverConnected) return
    return onSliverEvent((ev) => {
      let msg = ''
      switch (ev.eventType) {
        case 'session-connected':
          if (ev.session) msg = `[*] Session ${ev.session.name || shortId(ev.session.id)} opened - ${ev.session.remoteAddress} (${ev.session.hostname}) - ${ev.session.os}/${ev.session.arch} - ${ev.session.transport}`
          break
        case 'session-disconnected':
          if (ev.session) msg = `[!] Lost session ${ev.session.name || shortId(ev.session.id)}`
          break
        case 'beacon-registered':
          if (ev.beacon) msg = `[*] Beacon ${ev.beacon.name || shortId(ev.beacon.id)} registered - ${ev.beacon.remoteAddress} (${ev.beacon.hostname}) - ${ev.beacon.os}/${ev.beacon.arch} - ${ev.beacon.transport}`
          break
        case 'job-stopped':
          msg = `[*] Job ${ev.jobId} (${ev.jobName || 'unknown'}) stopped`
          break
        case 'job-started':
          msg = `[*] Job ${ev.jobId} (${ev.jobName || 'unknown'}) started`
          break
        default:
          break
      }
      if (msg) appendOutput('sliver', { type: 'out', text: msg })
    })
  }, [execMode, sliverConnected, appendOutput])

  // Listen for Mythic callback events (new callbacks checking in).
  useEffect(() => {
    if (execMode !== 'mythic' || !mythicConnected) return
    return onMythicEvent((ev) => {
      if (ev.eventType === 'callback-new' && ev.callback) {
        const cb = ev.callback
        appendOutput('mythic', { type: 'out', text: `[*] New callback ${cb.display_id} (${cb.payload_type}) - ${cb.user}@${cb.host} - ${cb.os}/${cb.architecture} - ${cb.ip}` })
      }
    })
  }, [execMode, mythicConnected, appendOutput])

  // Listen for plugin events when using a plugin provider.
  useEffect(() => {
    const currentProvider = providers.find((p) => p.name === execMode)
    if (!currentProvider || currentProvider.builtin) return
    if (!pluginStatus[execMode]?.connected) return
    return onPluginEvent((ev) => {
      const prefix = `plugin.${execMode}.`
      if (ev.type.startsWith(prefix)) {
        const eventType = ev.type.slice(prefix.length)
        appendOutput(execMode, { type: 'out', text: `[event: ${eventType}] ${JSON.stringify(ev.data)}` })
      }
    })
  }, [execMode, providers, pluginStatus, appendOutput])

  async function connectSliver() {
    setConnecting(true)
    try {
      const cfg = JSON.parse(configText)
      await api.sliverConnect(cfg)
      setSliverConnected(true)
      appendOutput('sliver', { type: 'out', text: '[*] Connected to Sliver teamserver' })
    } catch (e) {
      const msg = String(e)
      if (msg.includes('already connected')) {
        setSliverConnected(true)
        appendOutput('sliver', { type: 'out', text: '[*] Already connected to Sliver teamserver' })
      } else {
        appendOutput('sliver', { type: 'err', text: `Connection failed: ${msg}` })
      }
    } finally {
      setConnecting(false)
    }
  }

  async function disconnectSliver() {
    try { await api.sliverDisconnect() } catch { /* ignore */ }
    setSliverConnected(false)
    setActiveSessionName('')
    appendOutput('sliver', { type: 'out', text: '[*] Disconnected from Sliver teamserver' })
  }

  async function connectMythic() {
    setConnecting(true)
    try {
      await api.mythicConnect({
        url: mythicUrl.trim(),
        username: mythicUsername.trim() || undefined,
        password: mythicPassword || undefined,
        apiToken: mythicApiToken.trim() || undefined,
      })
      setMythicConnected(true)
      appendOutput('mythic', { type: 'out', text: '[*] Connected to Mythic' })
    } catch (e) {
      const msg = String(e)
      if (msg.includes('already connected')) {
        setMythicConnected(true)
        appendOutput('mythic', { type: 'out', text: '[*] Already connected to Mythic' })
      } else {
        appendOutput('mythic', { type: 'err', text: `Connection failed: ${msg}` })
      }
    } finally {
      setConnecting(false)
    }
  }

  async function disconnectMythic() {
    try { await api.mythicDisconnect() } catch { /* ignore */ }
    setMythicConnected(false)
    setActiveCallbackName('')
    appendOutput('mythic', { type: 'out', text: '[*] Disconnected from Mythic' })
  }

  function handleConfigFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setConfigText(reader.result as string)
    reader.readAsText(file)
  }

  const isConfigured = execMode === 'webshell'
    ? !!target && !!webshell && !!authKey
    : execMode === 'sliver'
      ? sliverConnected
      : execMode === 'mythic'
        ? mythicConnected
        : (pluginStatus[execMode]?.connected ?? false)

  const hooks: DispatchHooks = {
    webshell: { target, path: webshell, authKey },
    onSessionChanged: (name) => setActiveSessionName(name),
    onCallbackChanged: (name) => setActiveCallbackName(name),
    onDisconnected: () => {
      if (execMode === 'sliver') { setSliverConnected(false); setActiveSessionName('') }
      else if (execMode === 'mythic') { setMythicConnected(false); setActiveCallbackName('') }
    },
  }

  const emptyHint = execMode === 'webshell'
    ? 'Configure connection above and run commands below'
    : isConfigured ? "Type 'help' for available commands" : 'Connect above to execute commands below'

  // The map header (collapse toggle) is reused whether the map is expanded (as the
  // top pane's header) or collapsed (as a thin bar above the lower split).
  const mapHeaderBtn = (
    <button
      onClick={() => setMapOpen((v) => !v)}
      className="flex items-center gap-1.5 w-full px-3 py-2 text-xs font-semibold text-content-muted uppercase tracking-wide hover:text-content-primary shrink-0"
    >
      {mapOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      Network Graph
      <span className="ml-1 normal-case tracking-normal text-content-muted font-normal">· right-click an implant to interact</span>
    </button>
  )

  // Connection form (middle section) — static, sized to its own content, which varies
  // by provider (web shell vs Sliver vs Mythic). It is NOT a resizable pane: only the
  // graph/command divider moves, so resizing trades space between the network graph and
  // the command window while this form keeps its natural height.
  const connectionSection = (
    <div className="bg-surface-card rounded border border-border p-3">
        <div className="flex items-center gap-3 mb-2">
          <h2 className="text-xs font-semibold text-content-muted uppercase tracking-wide">Connection</h2>
          <div className="flex gap-1 bg-surface-input rounded-sm p-0.5">
            {[...BUILTIN_PROVIDERS, ...providers.filter((p) => !BUILTIN_NAMES.has(p.name))].map((p) => (
              <button
                key={p.name}
                onClick={() => setExecMode(p.name)}
                className={`px-3 py-1 rounded-sm text-xs font-semibold ${
                  execMode === p.name ? 'bg-accent text-content-primary' : 'text-content-secondary hover:text-content-primary'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {execMode === 'webshell' ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-content-muted block mb-1">Target URL</label>
              <input
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="https://example.com"
                className="w-full bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border joro-redact-field"
              />
            </div>
            <div>
              <label className="text-xs text-content-muted block mb-1">Web Shell Path</label>
              <input
                value={webshell}
                onChange={(e) => setWebshell(e.target.value)}
                placeholder="/uploads/joro.php"
                className="w-full bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border joro-redact-field"
              />
            </div>
            <div>
              <label className="text-xs text-content-muted block mb-1">Auth Key</label>
              <input
                value={authKey}
                onChange={(e) => setAuthKey(e.target.value)}
                placeholder="UUID auth key"
                className="w-full bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border joro-redact-field"
              />
            </div>
          </div>
        ) : execMode === 'sliver' ? (
          <div className="space-y-3">
            {!sliverConnected ? (
              <div>
                <label className="text-xs text-content-muted block mb-1">Operator Config (JSON)</label>
                <p className="text-xs text-content-secondary mb-2">
                  Export from Sliver teamserver: <code className="text-accent-secondary">new-player --operator joro --lhost &lt;teamserver-ip&gt; --save /tmp/joro.cfg</code>. Upload the resulting <code className="text-accent-secondary">.cfg</code> file or paste its contents below.
                </p>
                <div className="flex gap-2 items-start">
                  <textarea
                    value={configText}
                    onChange={(e) => setConfigText(e.target.value)}
                    placeholder='Paste operator config JSON or use file upload...'
                    rows={4}
                    className="flex-1 bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border font-mono resize-none joro-redact-field"
                  />
                  <div className="flex flex-col gap-2">
                    <label className="px-3 py-1.5 rounded-sm bg-surface-input border border-border text-xs text-content-secondary hover:bg-surface-hover cursor-pointer text-center">
                      Upload
                      <input type="file" accept=".json,.cfg" onChange={handleConfigFile} className="hidden" />
                    </label>
                    <Button variant="forward" onClick={connectSliver} loading={connecting} disabled={connecting || !configText.trim()}>
                      {connecting ? 'Connecting...' : 'Connect'}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <span className="text-xs text-semantic-success font-semibold">Connected</span>
                {activeSessionName && (
                  <span className="text-xs text-content-secondary">
                    Session: <span className="text-accent-secondary font-semibold"><Redacted value={activeSessionName} kind="host" /></span>
                  </span>
                )}
                <div className="flex-1" />
                <Button variant="destructive" onClick={disconnectSliver}>Disconnect</Button>
              </div>
            )}
          </div>
        ) : execMode === 'mythic' ? (
          <div className="space-y-3">
            {!mythicConnected ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="md:col-span-2">
                    <label className="text-xs text-content-muted block mb-1">Server URL</label>
                    <input
                      value={mythicUrl}
                      onChange={(e) => setMythicUrl(e.target.value)}
                      placeholder="https://10.0.0.5:7443"
                      className="w-full bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border joro-redact-field"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-content-muted block mb-1">Username</label>
                    <input
                      value={mythicUsername}
                      onChange={(e) => setMythicUsername(e.target.value)}
                      placeholder="mythic_admin"
                      className="w-full bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border joro-redact-field"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-content-muted block mb-1">Password</label>
                    <input
                      type="password"
                      value={mythicPassword}
                      onChange={(e) => setMythicPassword(e.target.value)}
                      placeholder="password"
                      className="w-full bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-xs text-content-muted block mb-1">API Token <span className="text-content-muted">(optional - used instead of username/password)</span></label>
                    <input
                      value={mythicApiToken}
                      onChange={(e) => setMythicApiToken(e.target.value)}
                      placeholder="apitoken value from Mythic operator settings"
                      className="w-full bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border font-mono joro-redact-field"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <p className="text-xs text-content-secondary flex-1">
                    Tested against {MYTHIC_SUPPORTED_VERSION}. Older/newer GraphQL schemas may differ.
                  </p>
                  <Button
                    variant="forward"
                    onClick={connectMythic}
                    loading={connecting}
                    disabled={connecting || !mythicUrl.trim() || (!mythicApiToken.trim() && (!mythicUsername.trim() || !mythicPassword))}
                  >
                    {connecting ? 'Connecting...' : 'Connect'}
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-3">
                <span className="text-xs text-semantic-success font-semibold">Connected</span>
                {activeCallbackName && (
                  <span className="text-xs text-content-secondary">
                    Callback: <span className="text-accent-secondary font-semibold"><Redacted value={activeCallbackName} kind="host" /></span>
                  </span>
                )}
                <div className="flex-1" />
                <Button variant="destructive" onClick={disconnectMythic}>Disconnect</Button>
              </div>
            )}
          </div>
        ) : (
          /* Plugin provider — render dynamic config form */
          (() => {
            const provider = providers.find((p) => p.name === execMode)
            if (!provider) return null
            return (
              <DynamicConfigForm
                schema={provider.configSchema}
                values={pluginConfigValues[execMode] ?? {}}
                onValueChange={(name, value) => setPluginConfigValue(execMode, name, value)}
                status={pluginStatus[execMode] ?? null}
                connecting={pluginConnecting[execMode] ?? false}
                onConnect={async () => {
                  const config = pluginConfigValues[execMode] ?? {}
                  setPluginConnecting((prev) => ({ ...prev, [execMode]: true }))
                  try {
                    await api.pluginConnect(execMode, config)
                    setPluginStatus(execMode, { connected: true })
                    appendOutput(execMode, { type: 'out', text: `[*] Connected to ${provider.label}` })
                    api.pluginStatus(execMode).then((st) => setPluginStatus(execMode, st)).catch(() => {})
                  } catch (e) {
                    appendOutput(execMode, { type: 'err', text: `Connection failed: ${String(e)}` })
                  } finally {
                    setPluginConnecting((prev) => ({ ...prev, [execMode]: false }))
                  }
                }}
                onDisconnect={async () => {
                  try { await api.pluginDisconnect(execMode) } catch { /* ignore */ }
                  setPluginStatus(execMode, { connected: false })
                  appendOutput(execMode, { type: 'out', text: `[*] Disconnected from ${provider.label}` })
                }}
              />
            )
          })()
        )}
    </div>
  )

  // Command window (bottom section) — the provider console is the leading tab;
  // session consoles opened from the map appear alongside it.
  const commandWindow = (
    <div className="h-full min-h-0 flex flex-col bg-surface-card rounded border border-border">
      <ConsoleTabs
        leading={[{
          key: 'provider',
          label: providerLabel,
          content: (
            <Console
              ctx={pageCtx}
              hooks={hooks}
              enabled={isConfigured}
              placeholder={execMode === 'sliver' || execMode === 'mythic' ? 'help' : 'whoami'}
              emptyHint={emptyHint}
            />
          ),
        }]}
      />
    </div>
  )

  // The lower area: the static Connection form above the command window. There is no
  // divider between them — the command window simply takes whatever height the form
  // leaves, so dragging the graph divider above grows or shrinks the command window.
  const lowerArea = (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="shrink-0 pb-1.5">{connectionSection}</div>
      <div className="flex-1 min-h-0">{commandWindow}</div>
    </div>
  )

  // The only resizable divider is between the Network Graph (top) and the lower area
  // (the static Connection form above the command window). Dragging it trades space
  // between the graph and the command window; the Connection form keeps its content
  // height. When the map is collapsed it is a thin header bar and nothing resizes.
  return (
    <div className="flex flex-col flex-1 min-h-0 p-3">
      {mapOpen ? (
        <SplitPane
          direction="vertical"
          persistId="executor-map"
          defaultFraction={0.4}
          min={0.15}
          max={0.78}
          className="flex-1 min-h-0"
          secondClassName="pt-1.5"
          first={
            <div className="flex flex-col h-full bg-surface-card rounded border border-border">
              {mapHeaderBtn}
              <div className="flex-1 min-h-0 border-t border-border">
                <C2Graph topo={c2Topo} handlers={c2Handlers} />
              </div>
            </div>
          }
          second={lowerArea}
        />
      ) : (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="bg-surface-card rounded border border-border shrink-0 mb-1.5">{mapHeaderBtn}</div>
          {lowerArea}
        </div>
      )}
    </div>
  )
}
