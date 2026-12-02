import { useEffect, useMemo, useState } from 'react'
import { b64DecodeLatin1 as b64Decode } from '../lib/bytes'
import { useLocation, useNavigate } from 'react-router'
import { Flag, ListFilter, WrapText } from 'lucide-react'
import type { CapturedWSMessage } from '../lib/api'
import { api, type ScriptRun } from '../lib/api'
import { ResponseRender, usePrettyJson } from '../components/ResponseRender'
import LensOutput from '../components/LensOutput'
import TabButton from '../components/TabButton'
import RunOutput from '../components/automation/RunOutput'
import ModalShell from '../components/ui/ModalShell'
import { useLenses } from '../lib/lenses'
import { EchoRequestPane } from '../components/echo/EchoRequestPane'
import { RequestParams } from '../components/echo/RequestParams'
import { useAutomationStore } from '../stores/automationStore'
import { rawToCurl } from '../lib/httpTransform'
import { RequestDetail, RequestSummary, SortColumn, useRequestStore } from '../stores/requestStore'
import { useCompareStore, type Comparable } from '../stores/compareStore'
import { useDeadDropStore } from '../stores/deadDropStore'
import { useWSStore } from '../stores/wsStore'
import ContextMenu from '../components/ContextMenu'
import ConfirmModal from '../components/ConfirmModal'
import { Tooltip } from '../components/Tooltip'
import { getSelectionMenuItems } from '../lib/selectionMenu'
import { getHostMenuItems } from '../lib/hostMenu'
import { initiateScan } from '../lib/scanMenu'
import { useScanOptionsStore } from '../stores/scanOptionsStore'
import { copyText } from '../lib/clipboard'
import { useSettingsStore } from '../stores/settingsStore'
import { useToastStore } from '../stores/toastStore'
import { useChainStore } from '../stores/chainStore'
import { CONTENT_TYPE_OPTIONS } from '../lib/contentTypes'
import { HTTP_METHOD_OPTIONS, buildStatusExpr } from '../lib/requestFilters'
import MultiSelectDropdown from '../components/MultiSelectDropdown'
import StatusFilter from '../components/StatusFilter'
import SplitPane from '../components/ui/SplitPane'
import ReqRespView from '../components/ui/ReqRespView'
import RawView from '../components/ui/RawView'
import DataTable, { type Column } from '../components/ui/DataTable'
import { methodBadge, statusBadge } from '../lib/httpBadges'
import FilterBar, { type FilterChip } from '../components/ui/FilterBar'
import Button from '../components/ui/Button'

const HIGHLIGHT_COLORS: { key: string; label: string; swatch: string; bg: string }[] = [
  { key: 'red', label: 'Red', swatch: '#E53935', bg: 'rgba(229, 57, 53, 0.18)' },
  { key: 'orange', label: 'Orange', swatch: '#FB8C00', bg: 'rgba(251, 140, 0, 0.18)' },
  { key: 'yellow', label: 'Yellow', swatch: '#FDD835', bg: 'rgba(253, 216, 53, 0.12)' },
  { key: 'green', label: 'Green', swatch: '#43A047', bg: 'rgba(67, 160, 71, 0.18)' },
  { key: 'cyan', label: 'Cyan', swatch: '#00ACC1', bg: 'rgba(0, 172, 193, 0.18)' },
  { key: 'blue', label: 'Blue', swatch: '#1E88E5', bg: 'rgba(30, 136, 229, 0.18)' },
  { key: 'purple', label: 'Purple', swatch: '#8E24AA', bg: 'rgba(142, 36, 170, 0.18)' },
  { key: 'pink', label: 'Pink', swatch: '#D81B60', bg: 'rgba(216, 27, 96, 0.18)' },
  { key: 'gray', label: 'Gray', swatch: '#757575', bg: 'rgba(117, 117, 117, 0.18)' },
]

const HIGHLIGHT_BG_MAP: Record<string, string> = Object.fromEntries(
  HIGHLIGHT_COLORS.map((c) => [c.key, c.bg])
)

function protocolBadge(proto?: string) {
  if (!proto || proto === 'HTTP/1.1') return null
  const label = proto.replace('HTTP/', 'h')
  return (
    <span className="inline-block mr-1.5 px-1 py-px rounded-sm bg-surface-input text-accent-secondary text-[10px] font-semibold uppercase tracking-wide align-middle">
      {label}
    </span>
  )
}




function formatSize(bytes: number): string {
  if (bytes === 0) return '0'
  if (bytes < 1024) return `${bytes}`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}k`
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`
}

function shortenContentType(ct: string): string {
  if (!ct) return ''
  const semi = ct.indexOf(';')
  return semi >= 0 ? ct.substring(0, semi).trim() : ct.trim()
}


type HistoryTab = 'http' | 'ws'

export default function History() {
  const [historyTab, setHistoryTab] = useState<HistoryTab>('http')

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Sub-tab bar */}
      <div className="flex items-center gap-0.5 px-2 py-1 bg-surface-card border-b border-border shrink-0">
        <button
          onClick={() => setHistoryTab('http')}
          className={`px-3 py-1 rounded-sm text-xs font-semibold transition-colors ${
            historyTab === 'http'
              ? 'bg-accent text-content-primary'
              : 'text-content-secondary hover:text-content-primary hover:bg-surface-input'
          }`}
        >
          HTTP
        </button>
        <button
          onClick={() => setHistoryTab('ws')}
          className={`px-3 py-1 rounded-sm text-xs font-semibold transition-colors ${
            historyTab === 'ws'
              ? 'bg-accent text-content-primary'
              : 'text-content-secondary hover:text-content-primary hover:bg-surface-input'
          }`}
        >
          WebSocket
        </button>
      </div>

      {historyTab === 'http' ? <HTTPHistory /> : <WSHistory />}
    </div>
  )
}

function WSHistory() {
  const { items, total, loading, selectedConnectionId, selectedMessage, setItems, setSelectedConnectionId, setSelectedMessage, setLoading, clear } = useWSStore()
  const [hostFilter, setHostFilter] = useState('')
  const [msgMenu, setMsgMenu] = useState<{ x: number; y: number; msg: CapturedWSMessage } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const navigate = useNavigate()

  function sendWSToManipulate(msg: CapturedWSMessage) {
    // Infer scheme from the stored host (":443" → wss, else ws).
    const port = msg.host.includes(':') ? msg.host.split(':').pop() : ''
    const scheme: 'ws' | 'wss' = port === '80' ? 'ws' : 'wss'
    const bareHost = msg.host.replace(/:(80|443)$/, '')
    const path = msg.url || '/'
    const fullURL = `${scheme}://${msg.host}${path.startsWith('/') ? path : '/' + path}`
    const origin = (scheme === 'wss' ? 'https://' : 'http://') + bareHost
    const rawUpgrade =
      `GET ${path} HTTP/1.1\r\n` +
      `Host: ${bareHost}\r\n` +
      `Upgrade: websocket\r\n` +
      `Connection: Upgrade\r\n` +
      `Sec-WebSocket-Version: 13\r\n` +
      `Origin: ${origin}\r\n` +
      `User-Agent: Joro/1.0\r\n` +
      `\r\n`
    // Text messages use their stored payload verbatim; binary messages are
    // stored hex-encoded so they drop straight into the hex input.
    const sendOpcode = msg.isText ? 'text' : 'binary'
    const sendPayload = msg.isText ? msg.payload : msg.payload.replace(/(..)/g, '$1 ').trim()
    navigate('/manipulate', {
      state: {
        subTab: 'ws',
        url: fullURL,
        scheme,
        host: msg.host,
        rawUpgrade,
        sendOpcode,
        sendPayload,
      },
    })
  }

  async function load() {
    setLoading(true)
    try {
      const data = await api.listWSMessages({
        offset: 0,
        limit: 200,
        ...(hostFilter && { host: hostFilter }),
      })
      setItems(data.items, data.total)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [hostFilter]) // eslint-disable-line

  // Group messages by connectionId for connection list
  const connections = useMemo(() => {
    const map = new Map<string, { connectionId: string; host: string; url: string; count: number; firstTime: string }>()
    for (const m of items) {
      const existing = map.get(m.connectionId)
      if (existing) {
        existing.count++
      } else {
        map.set(m.connectionId, {
          connectionId: m.connectionId,
          host: m.host,
          url: m.url,
          count: 1,
          firstTime: m.timestamp,
        })
      }
    }
    return Array.from(map.values())
  }, [items])

  const filteredMessages = useMemo(() => {
    if (!selectedConnectionId) return []
    return items.filter((m) => m.connectionId === selectedConnectionId)
  }, [items, selectedConnectionId])

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <SplitPane
        direction="vertical"
        className="flex-1"
        persistId="ws-history"
        defaultFraction={0.4}
        first={
          <>
        <div className="flex items-center gap-3 px-2 py-1.5 border-b border-border bg-surface-card shrink-0">
          <label className="flex items-center gap-1.5">
            <span className="text-xs text-content-muted">Host</span>
            <input
              className="bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border w-40"
              value={hostFilter}
              onChange={(e) => setHostFilter(e.target.value)}
            />
          </label>
          <Button variant="destructive" size="sm" className="shrink-0" onClick={() => setConfirmClear(true)}>
            Clear
          </Button>
          <span className="text-content-muted text-xs ml-auto">
            {connections.length} connections, {total} messages
          </span>
        </div>

        <div className="flex-1 overflow-auto min-h-0">
          {loading && <div className="text-content-muted text-sm p-4">Loading...</div>}
          <table className="w-full text-xs font-mono">
            <thead className="sticky top-0 bg-surface-card text-content-muted uppercase">
              <tr>
                <th className="px-2 py-1 text-left">Host</th>
                <th className="px-2 py-1 text-left">URL</th>
                <th className="px-2 py-1 text-right w-20">Messages</th>
                <th className="px-2 py-1 text-left w-20">Time</th>
              </tr>
            </thead>
            <tbody>
              {connections.map((conn) => (
                <tr
                  key={conn.connectionId}
                  className={`border-b border-border-subtle cursor-pointer hover:bg-surface-hover ${
                    selectedConnectionId === conn.connectionId ? 'bg-surface-hover' : ''
                  }`}
                  onClick={() => setSelectedConnectionId(conn.connectionId)}
                >
                  <td className="px-2 py-1 text-content-secondary">{conn.host}</td>
                  <td className="px-2 py-1 truncate max-w-xs text-content-secondary">{conn.url}</td>
                  <td className="px-2 py-1 text-right text-content-muted">{conn.count}</td>
                  <td className="px-2 py-1 text-content-muted">{conn.firstTime ? new Date(conn.firstTime).toISOString().slice(11, 19) + ' UTC' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          </>
        }
        second={
          <>
        {selectedConnectionId ? (
          <>
            <div className="px-2 py-1.5 border-b border-border bg-surface-card shrink-0">
              <span className="text-xs font-semibold text-content-primary">Messages</span>
            </div>
            <div className="flex flex-1 min-h-0">
              <div className="flex-1 overflow-auto min-h-0">
                <table className="w-full text-xs font-mono">
                  <thead className="sticky top-0 bg-surface-card text-content-muted uppercase">
                    <tr>
                      <th className="px-2 py-1 text-left w-8">Dir</th>
                      <th className="px-2 py-1 text-left w-20">Time</th>
                      <th className="px-2 py-1 text-right w-16">Size</th>
                      <th className="px-2 py-1 text-left">Preview</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMessages.map((msg) => (
                      <tr
                        key={msg.id}
                        className={`border-b border-border-subtle cursor-pointer hover:bg-surface-hover ${
                          selectedMessage?.id === msg.id ? 'bg-surface-hover' : ''
                        }`}
                        onClick={() => setSelectedMessage(msg)}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          setMsgMenu({ x: e.clientX, y: e.clientY, msg })
                        }}
                      >
                        <td className="px-2 py-1">
                          <span className={msg.direction === 'client_to_server' ? 'text-semantic-info' : 'text-semantic-warning'}>
                            {msg.direction === 'client_to_server' ? '\u2192' : '\u2190'}
                          </span>
                        </td>
                        <td className="px-2 py-1 text-content-muted">{msg.timestamp ? new Date(msg.timestamp).toISOString().slice(11, 19) + ' UTC' : ''}</td>
                        <td className="px-2 py-1 text-right text-content-muted">{msg.payloadLength}</td>
                        <td className="px-2 py-1 truncate max-w-md text-content-secondary font-mono">
                          {msg.isText ? msg.payload.slice(0, 120) : `[binary ${msg.payloadLength}B]`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {selectedMessage && (
                <div className="w-1/2 border-l border-border flex flex-col min-h-0">
                  <div className="px-2 py-1.5 border-b border-border bg-surface-card shrink-0 flex items-center gap-2">
                    <span className={`text-xs font-semibold ${selectedMessage.direction === 'client_to_server' ? 'text-semantic-info' : 'text-semantic-warning'}`}>
                      {selectedMessage.direction === 'client_to_server' ? 'Client \u2192 Server' : 'Server \u2192 Client'}
                    </span>
                    <span className="text-xs text-content-muted">{selectedMessage.payloadLength}B</span>
                  </div>
                  <div className="flex-1 relative min-h-0">
                    <RawView value={selectedMessage.payload} readOnly wrap />
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-content-muted text-sm">
            Select a connection to view messages
          </div>
        )}
          </>
        }
      />

      {msgMenu && (
        <ContextMenu
          x={msgMenu.x}
          y={msgMenu.y}
          onClose={() => setMsgMenu(null)}
          items={[
            { label: 'Manipulate', onClick: () => sendWSToManipulate(msgMenu.msg) },
            {
              label: 'Copy Payload',
              onClick: () => copyText(msgMenu.msg.payload),
            },
          ]}
        />
      )}
      {confirmClear && (
        <ConfirmModal
          title="Clear WebSocket history"
          message="Are you sure you want to delete all WebSocket history? This cannot be undone."
          confirmLabel="Clear"
          onConfirm={async () => {
            setConfirmClear(false)
            await api.clearWSMessages()
            clear()
          }}
          onClose={() => setConfirmClear(false)}
        />
      )}
    </div>
  )
}

function HTTPHistory() {
  const { items, total, filter, loading, selectedDetail, highlights, reloadCounter, sortColumn, sortDir, setSort, setFilter, setItems, setSelectedDetail, setLoading, clear, loadHighlights, setHighlight, removeHighlight } =
    useRequestStore()
  const navigate = useNavigate()
  const [confirmClearAll, setConfirmClearAll] = useState(false)

  const toggleSort = (col: SortColumn) => {
    if (sortColumn === col) {
      setSort(col, sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSort(col, 'asc')
    }
  }

  const sortedItems = useMemo(() => {
    const sorted = [...items]
    sorted.sort((a, b) => {
      let cmp = 0
      switch (sortColumn) {
        case 'seq': cmp = a.seq - b.seq; break
        case 'statusCode': cmp = a.statusCode - b.statusCode; break
        case 'method': cmp = a.method.localeCompare(b.method); break
        case 'contentType': cmp = (a.contentType || '').localeCompare(b.contentType || ''); break
        case 'url': cmp = a.url.localeCompare(b.url); break
        case 'timestamp': cmp = (a.timestamp || '').localeCompare(b.timestamp || ''); break
        case 'responseSize': cmp = a.responseSize - b.responseSize; break
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
    return sorted
  }, [items, sortColumn, sortDir])

  const [wrapReq, setWrapReq] = useState(true)
  const [wrapResp, setWrapResp] = useState(true)
  // 'raw' | 'render' | a lens automation id.
  const [reqTab, setReqTab] = useState('raw')
  const [respTab, setRespTab] = useState('raw')
  const [prettyJson, setPrettyJson] = usePrettyJson()
  const [menuRun, setMenuRun] = useState<ScriptRun | null>(null)
  const [rowMenu, setRowMenu] = useState<{ x: number; y: number; itemId: string } | null>(null)
  const [detailMenu, setDetailMenu] = useState<{ x: number; y: number } | null>(null)
  // Multi-select: a Set of request ids, with a bulk context menu when 2+ are selected.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkMenu, setBulkMenu] = useState<{ x: number; y: number } | null>(null)

  const settings = useSettingsStore((s) => s.settings)
  const teamMode = !!(settings?.listenerUrl && settings?.teamToken && settings?.teamNickname)
  const addToast = useToastStore((s) => s.addToast)

  const reqLenses = useLenses('request')
  const respLenses = useLenses('response')
  const scripts = useAutomationStore((s) => s.scripts)

  // Automations the operator can point at one captured request. Enabled only: running a
  // draft is the editor's job.
  const selectable = useMemo(
    () => scripts.filter((s) => s.enabled && s.triggers.includes('request.selected')),
    [scripts]
  )

  const runOnRequest = async (scriptId: string, item: RequestSummary) => {
    try {
      setMenuRun(
        await api.runScript({
          scriptId,
          trigger: 'request.selected',
          input: { seq: item.seq, method: item.method, url: item.url, host: item.host },
        })
      )
    } catch (e) {
      addToast(String(e instanceof Error ? e.message : e), 'error')
    }
  }

  const runMenuItems = (item: RequestSummary | null) =>
    item && selectable.length > 0
      ? [
          {
            label: 'Run automation',
            children: selectable.map((s) => ({
              label: s.name,
              onClick: () => runOnRequest(s.id, item),
            })),
          },
        ]
      : []

  // A tab whose lens was hidden or uninstalled falls back rather than rendering nothing.
  const tabOr = (tab: string, lenses: { id: string }[], base: string[]) =>
    base.includes(tab) || lenses.some((l) => l.id === tab) ? tab : 'raw'
  const activeRespTab = tabOr(respTab, respLenses, ['raw', 'render', 'echo'])
  const activeReqTab = tabOr(reqTab, reqLenses, ['raw', 'params'])

  // Load highlights on mount.
  useEffect(() => { loadHighlights() }, []) // eslint-disable-line

  function sendToManipulate() {
    if (!selectedDetail) return
    let scheme = 'https'
    let host = ''
    try {
      const u = new URL(selectedDetail.url)
      scheme = u.protocol.replace(':', '')
      host = u.host
    } catch {
      host = selectedDetail.host ?? ''
    }
    navigate('/manipulate', { state: { scheme, host, rawReq: selectedDetail.reqRaw } })
  }

  // The response body is the document, so SJ is handed the request id and
  // fetches the bytes itself — a multi-megabyte document passed through
  // location.state would ride in history.pushState's structured clone on every
  // later navigation.
  function sendToSJ() {
    if (!selectedDetail) return
    navigate('/sj', {
      state: {
        source: 'history',
        requestId: selectedDetail.id,
        url: selectedDetail.url,
        name: specNameFromURL(selectedDetail.url),
      },
    })
  }

  // A chain is built one step at a time, because History selects one row at a
  // time. The seq goes over, never the bytes: the server still holds the capture,
  // and it appends and re-correlates server-side so the new step is wired to
  // values the earlier ones already produce.
  //
  // The seq is a parameter rather than read off some object in here, because the
  // two context menus have different things in hand — the row menu has a
  // RequestSummary, the detail menu a RequestDetail — and having each reach for
  // its own handle is how this shipped broken the first time.
  async function sendSeqsToChain(seqs: number[]) {
    if (seqs.length === 0) return
    const { active: open, activeDirty } = useChainStore.getState()
    // The append runs server-side against the saved chain and comes back whole,
    // so accepting it would silently discard unsaved inspector edits.
    if (open && activeDirty) {
      addToast('Save the open chain first - appending a step reloads it and would discard your unsaved edits', 'error')
      return
    }
    try {
      const chain = await api.chainFromHistory(seqs, open ? undefined : 'chain', open?.id)
      useChainStore.getState().setActive(chain)
      navigate('/chain')
    } catch (e) {
      addToast(String((e as Error).message ?? e), 'error')
    }
  }
  // The single-row menus add one step; the bulk menu adds the whole selection at once.
  const sendToChain = (seq: number) => sendSeqsToChain([seq])

  async function flagToTeam() {
    if (!selectedDetail) return
    try {
      await api.flagRequest({
        host: selectedDetail.host,
        method: selectedDetail.method,
        url: selectedDetail.url,
        status: selectedDetail.statusCode,
        reqRaw: selectedDetail.reqRaw,
        respRaw: selectedDetail.respRaw,
      })
      addToast('Flagged to team', 'info')
    } catch {
      addToast('Failed to flag request')
    }
  }

  function stageDetailForDeadDrop(d: RequestDetail) {
    useDeadDropStore.getState().add({
      id: d.id,
      host: d.host,
      method: d.method,
      url: d.url,
      status: d.statusCode,
      reqRaw: d.reqRaw,
      respRaw: d.respRaw,
      truncated: false,
      note: '',
    })
    addToast('Staged for Dead Drop', 'info')
  }

  // Row menu carries only the request id, so fetch the raw bytes on demand.
  async function stageForDeadDrop(id: string) {
    try {
      const d = (await api.getRequest(id)) as RequestDetail
      stageDetailForDeadDrop(d)
    } catch {
      addToast('Failed to stage request')
    }
  }

  function sendToFuzz() {
    if (!selectedDetail) return
    let scheme = 'https'
    let host = ''
    try {
      const u = new URL(selectedDetail.url)
      scheme = u.protocol.replace(':', '')
      host = u.host
    } catch {
      host = selectedDetail.host ?? ''
    }
    navigate('/fuzz', { state: { scheme, host, rawReq: selectedDetail.reqRaw } })
  }

  function copyUrl() {
    if (!selectedDetail) return
    copyText(selectedDetail.url)
  }

  function copyCurl() {
    if (!selectedDetail) return
    const raw = b64Decode(selectedDetail.reqRaw)
    copyText(rawToCurl(raw, selectedDetail.url))
  }

  // Row menu carries only the summary, so fetch the raw bytes to build the curl command.
  async function copyCurlRow(id: string) {
    try {
      const d = (await api.getRequest(id)) as RequestDetail
      copyText(rawToCurl(b64Decode(d.reqRaw), d.url))
    } catch {
      addToast('Failed to copy curl')
    }
  }

  function copyRaw(tab: 'request' | 'response') {
    if (!selectedDetail) return
    const raw = tab === 'request' ? selectedDetail.reqRaw : selectedDetail.respRaw
    copyText(b64Decode(raw))
  }

  async function load() {
    setLoading(true)
    const statusExpr = buildStatusExpr(filter.statusClasses, filter.statusCodes)
    try {
      const data = await api.listRequests({
        offset: filter.offset,
        limit: filter.limit,
        ...(filter.host && { host: filter.host }),
        ...(filter.methods.length > 0 && { method: filter.methods.join(',') }),
        ...(filter.search && { search: filter.search }),
        ...(statusExpr && { status: statusExpr }),
        ...(filter.exclude && filter.extMode && { exclude: filter.exclude }),
        ...(filter.exclude && filter.extMode && { extMode: filter.extMode }),
        ...(filter.content && filter.contentMode && { content: filter.content }),
        ...(filter.content && filter.contentMode && { contentMode: filter.contentMode }),
        ...(filter.content && filter.contentMode && filter.contentRegex && { contentRegex: 'true' }),
        ...(filter.contentTypes.length > 0 && { contentType: filter.contentTypes.join(',') }),
        ...(filter.scopeOnly && { scope_only: 'true' }),
      })
      setItems(data.items as RequestSummary[], data.total)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [filter, reloadCounter]) // eslint-disable-line

  // Inbound deep-link: SJ, and anything else holding a request id, can open a
  // capture directly. Detail-only on purpose — it must not disturb the
  // operator's filters or page, and the row is frequently thousands of captures
  // back where no amount of scrolling would reach it.
  const deepLinkLocation = useLocation()
  useEffect(() => {
    const st = deepLinkLocation.state as { focusRequestId?: string } | null
    if (!st?.focusRequestId) return
    api
      .getRequest(st.focusRequestId)
      .then((d) => setSelectedDetail(d as RequestDetail))
      .catch(() => addToast('Request no longer in history', 'error'))
    navigate('/history', { replace: true })
  }, [deepLinkLocation.state]) // eslint-disable-line

  // Keep the multi-selection in step with the loaded rows: drop ids no longer present
  // (a filter change, or ring-buffer eviction), so every bulk action works on rows in
  // hand. Live-streamed appends keep existing selections — their ids are still present.
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev
      const present = new Set<string>()
      for (const i of items) if (prev.has(i.id)) present.add(i.id)
      return present.size === prev.size ? prev : present
    })
  }, [items])

  // Escape clears the selection — but only when nothing else owns Escape (a menu, a
  // modal, or a focused field), so it never fights closing an overlay.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || selectedIds.size === 0) return
      if (rowMenu || bulkMenu || detailMenu || menuRun || confirmClearAll) return
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      setSelectedIds(new Set())
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selectedIds, rowMenu, bulkMenu, detailMenu, menuRun, confirmClearAll])

  async function selectRequest(item: RequestSummary) {
    const detail = await api.getRequest(item.id)
    setSelectedDetail(detail as RequestDetail)
  }

  // Pin a row into the compare tray (or un-pin it). The bytes are fetched lazily,
  // only when the diff is actually opened, so pinning a row never loads it.
  function pinForCompare(id: string, summary?: RequestSummary) {
    useCompareStore.getState().toggle({
      id,
      label: summary ? `#${summary.seq} ${summary.method} ${summary.url}` : id,
      resolve: async () => {
        const d = (await api.getRequest(id)) as RequestDetail
        return { request: b64Decode(d.reqRaw), response: b64Decode(d.respRaw ?? '') }
      },
    })
  }

  function clearAll() {
    setConfirmClearAll(true)
  }

  // --- Bulk actions over the current multi-selection -------------------------------------
  // selectedIds is pruned to loaded rows (above), so the selected summaries are in hand.
  const selectedSummaries = () => sortedItems.filter((i) => selectedIds.has(i.id))
  const clearSelection = () => {
    setSelectedIds(new Set())
    setBulkMenu(null)
  }

  const bulkHighlight = (color: string) => {
    for (const id of selectedIds) setHighlight(id, color)
  }
  const bulkClearHighlight = () => {
    for (const id of selectedIds) removeHighlight(id)
  }
  const bulkAddToChain = () => sendSeqsToChain(selectedSummaries().map((i) => i.seq))

  async function bulkStageDeadDrop() {
    const ids = selectedSummaries().map((i) => i.id)
    let staged = 0
    for (const id of ids) {
      try {
        stageDetailForDeadDrop((await api.getRequest(id)) as RequestDetail)
        staged++
      } catch {
        /* skip the ones that fail; report the rest */
      }
    }
    addToast(`Staged ${staged} for Dead Drop`, staged ? 'info' : 'error')
  }

  async function bulkFlag() {
    const ids = selectedSummaries().map((i) => i.id)
    let flagged = 0
    for (const id of ids) {
      try {
        const d = (await api.getRequest(id)) as RequestDetail
        await api.flagRequest({ host: d.host, method: d.method, url: d.url, status: d.statusCode, reqRaw: d.reqRaw, respRaw: d.respRaw })
        flagged++
      } catch {
        /* skip failures */
      }
    }
    addToast(`Flagged ${flagged} to team`, flagged ? 'info' : 'error')
  }

  const bulkCopyUrls = () => copyText(selectedSummaries().map((i) => i.url).join('\n'))

  async function bulkCopyCurl() {
    const ids = selectedSummaries().map((i) => i.id)
    const curls: string[] = []
    for (const id of ids) {
      try {
        const d = (await api.getRequest(id)) as RequestDetail
        curls.push(rawToCurl(b64Decode(d.reqRaw), d.url))
      } catch {
        /* skip failures */
      }
    }
    if (curls.length) copyText(curls.join('\n\n'))
  }

  // Compare is a 2-way byte diff, so this is offered only at exactly two selected: it
  // replaces the compare tray with the pair and opens the diff directly.
  function bulkCompare() {
    const picked = selectedSummaries()
    if (picked.length !== 2) return
    const toComparable = (s: RequestSummary): Comparable => ({
      id: s.id,
      label: `#${s.seq} ${s.method} ${s.url}`,
      resolve: async () => {
        const d = (await api.getRequest(s.id)) as RequestDetail
        return { request: b64Decode(d.reqRaw), response: b64Decode(d.respRaw ?? '') }
      },
    })
    useCompareStore.getState().showPair(toComparable(picked[0]), toComparable(picked[1]))
  }

  // The right-clicked row's capture sequence. Taken from the summary the table
  // already holds rather than from the loaded detail, because the row menu can
  // open on a row that is not the selected one.
  const rowSummary = rowMenu ? sortedItems.find((i) => i.id === rowMenu.itemId) : undefined
  const rowSeq = rowSummary?.seq

  // Column definitions for the shared DataTable. Keys match SortColumn so a header click
  // round-trips through toggleSort; cells keep the original badges and the protocol mark.
  const columns: Column<RequestSummary>[] = [
    { key: 'seq', header: '#', width: 'w-12', align: 'right', sortable: true, cellClassName: 'text-content-muted', cell: (i) => i.seq },
    { key: 'method', header: 'Method', width: 'w-16', sortable: true, cell: (i) => methodBadge(i.method) },
    { key: 'statusCode', header: 'Status', width: 'w-16', sortable: true, cell: (i) => statusBadge(i.statusCode) },
    { key: 'contentType', header: 'Type', width: 'w-32', sortable: true, cellClassName: 'truncate max-w-[8rem] text-content-muted', cell: (i) => shortenContentType(i.contentType) },
    { key: 'url', header: 'URL', sortable: true, cellClassName: 'truncate max-w-xs text-content-secondary', cell: (i) => <>{protocolBadge(i.protocol)}{i.url}</> },
    { key: 'timestamp', header: 'Time', width: 'w-20', sortable: true, cellClassName: 'text-content-muted', cell: (i) => (i.timestamp ? new Date(i.timestamp).toISOString().slice(11, 19) + ' UTC' : '') },
    { key: 'responseSize', header: 'Size', width: 'w-16', align: 'right', sortable: true, cellClassName: 'text-content-muted', cell: (i) => formatSize(i.responseSize) },
    { key: 'ms', header: 'ms', width: 'w-16', align: 'right', cellClassName: 'text-content-muted', cell: (i) => i.durationMs },
  ]

  // Every active filter surfaces as a chip in the always-visible bar, so the control panel
  // (opened by "Add filter") can stay closed without hiding that a filter is narrowing the
  // view. The common filters come first; clearing a chip disables that filter, leaving the
  // persisted ones' typed value (and localStorage) in place to re-enable.
  const advChips: FilterChip[] = []
  if (filter.host)
    advChips.push({ key: 'host', label: `Host: ${filter.host}`, onClear: () => setFilter({ host: '' }) })
  if (filter.methods.length > 0)
    advChips.push({
      key: 'method',
      label: `Method: ${filter.methods.join(', ')}`,
      onClear: () => setFilter({ methods: [] }),
    })
  if (filter.statusClasses.length > 0 || filter.statusCodes)
    advChips.push({
      key: 'status',
      label: `Status: ${[...filter.statusClasses, filter.statusCodes].filter(Boolean).join(', ')}`,
      onClear: () => setFilter({ statusClasses: [], statusCodes: '' }),
    })
  if (filter.scopeOnly)
    advChips.push({ key: 'scope', label: 'In scope', onClear: () => setFilter({ scopeOnly: false }) })
  if (filter.contentTypes.length > 0)
    advChips.push({
      key: 'ctype',
      label: `Type: ${filter.contentTypes.map((k) => CONTENT_TYPE_OPTIONS.find((o) => o.key === k)?.label ?? k).join(', ')}`,
      onClear: () => setFilter({ contentTypes: [] }),
    })
  if (filter.extMode)
    advChips.push({
      key: 'ext',
      label: `${filter.extMode === 'exclude' ? 'Exclude' : 'Include'} ext`,
      onClear: () => { setFilter({ extMode: '' }); localStorage.setItem('joro-history-extMode', '') },
    })
  if (filter.contentMode)
    advChips.push({
      key: 'content',
      label: `${filter.contentMode === 'exclude' ? 'Exclude' : 'Include'} content${filter.contentRegex ? ' (regex)' : ''}`,
      onClear: () => { setFilter({ contentMode: '' }); localStorage.setItem('joro-history-contentMode', '') },
    })
  const advCount = advChips.length

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <SplitPane
        direction="vertical"
        className="flex-1"
        persistId="history-main"
        defaultFraction={0.5}
        first={
          <>
            <FilterBar
              advancedLabel="Add filter"
              advancedIcon={<ListFilter size={12} />}
              advancedActiveCount={advCount}
              chips={advChips}
              info={
                <>
                  {selectedIds.size > 1 && (
                    <span className="flex items-center gap-1.5 text-accent-secondary font-medium">
                      {selectedIds.size} selected
                      <button
                        onClick={clearSelection}
                        className="text-content-muted hover:text-content-primary underline-offset-2 hover:underline"
                      >
                        Clear
                      </button>
                      <span className="w-px h-3.5 bg-border mx-0.5" />
                    </span>
                  )}
                  <span>Showing {items.length} of {total}</span>
                  <label className="flex items-center gap-1.5 ml-auto">
                    <span>Limit</span>
                    <select
                      className="bg-surface-input text-xs px-1.5 py-0.5 rounded-sm border border-border text-content-primary"
                      value={filter.limit}
                      onChange={(e) => setFilter({ limit: Number(e.target.value) })}
                    >
                      <option value={0}>All</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                      <option value={200}>200</option>
                      <option value={500}>500</option>
                      <option value={1000}>1000</option>
                    </select>
                  </label>
                  <Tooltip content="Delete all captured requests">
                    <Button variant="danger" size="sm" onClick={clearAll}>Clear</Button>
                  </Tooltip>
                </>
              }
              primary={
                <label className="flex items-center gap-1.5 flex-1 min-w-0">
                  <span className="text-xs text-content-muted">Search</span>
                  <Tooltip content="Search within request URLs">
                    <input
                      placeholder="Filter requests by URL…"
                      className="bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border flex-1 min-w-24"
                      value={filter.search}
                      onChange={(e) => setFilter({ search: e.target.value })}
                    />
                  </Tooltip>
                </label>
              }
              advanced={
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 lg:gap-3">
                    <label className="flex items-center gap-1.5">
                      <span className="text-xs text-content-muted">Host</span>
                      <Tooltip content="Filter by hostname (substring match)">
                        <input
                          className="bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border w-32 lg:w-40"
                          value={filter.host}
                          onChange={(e) => setFilter({ host: e.target.value })}
                        />
                      </Tooltip>
                    </label>
                    <MultiSelectDropdown
                      label="Method"
                      options={HTTP_METHOD_OPTIONS}
                      selected={filter.methods}
                      onChange={(methods) => setFilter({ methods })}
                      tooltip="Filter by HTTP method - select any number"
                    />
                    <StatusFilter
                      classes={filter.statusClasses}
                      codes={filter.statusCodes}
                      onChange={setFilter}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 lg:gap-3">
            <Tooltip content="Show only responses matching selected content types"><span className="text-xs text-content-muted shrink-0">Response Type</span></Tooltip>
            <div className="flex flex-wrap items-center gap-2">
              {CONTENT_TYPE_OPTIONS.map((opt) => (
                <label key={opt.key} className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-accent"
                    checked={filter.contentTypes.includes(opt.key)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...filter.contentTypes, opt.key]
                        : filter.contentTypes.filter((k) => k !== opt.key)
                      setFilter({ contentTypes: next })
                    }}
                  />
                  <span className="text-xs text-content-secondary">{opt.label}</span>
                </label>
              ))}
            </div>
            <div className="w-px h-5 bg-border mx-1 shrink-0" />
            <Tooltip content="Filter requests by file extension"><span className="text-xs text-content-muted shrink-0">Extensions</span></Tooltip>
            <Tooltip content="Hide requests matching these extensions">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={filter.extMode === 'exclude'}
                  onChange={(e) => {
                    const next = e.target.checked ? 'exclude' : ''
                    setFilter({ extMode: next })
                    localStorage.setItem('joro-history-extMode', next)
                  }}
                />
                <span className="text-xs text-content-secondary">Exclude</span>
              </label>
            </Tooltip>
            <Tooltip content="Show only requests matching these extensions">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={filter.extMode === 'include'}
                  onChange={(e) => {
                    const next = e.target.checked ? 'include' : ''
                    setFilter({ extMode: next })
                    localStorage.setItem('joro-history-extMode', next)
                  }}
                />
                <span className="text-xs text-content-secondary">Include</span>
              </label>
            </Tooltip>
            <Tooltip content="Comma-separated extensions (e.g. .css,.png,.jpg)">
              <input
                className="bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border w-40 lg:w-56"
                placeholder=".css,.png,.jpg,.jpeg,.gif,.svg,.ico"
                value={filter.exclude}
                onChange={(e) => {
                  const v = e.target.value
                  setFilter({ exclude: v })
                  localStorage.setItem('joro-history-exclude', v)
                }}
              />
            </Tooltip>
            <div className="w-px h-5 bg-border mx-1 shrink-0" />
            <Tooltip content="Show only requests matching active scope rules">
              <label className="flex items-center gap-1 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={filter.scopeOnly}
                  onChange={(e) => setFilter({ scopeOnly: e.target.checked })}
                />
                <span className="text-xs text-content-secondary">In Scope</span>
              </label>
            </Tooltip>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 lg:gap-3">
            <Tooltip content="Match a string or regex against the raw request and response bytes"><span className="text-xs text-content-muted shrink-0">Content</span></Tooltip>
            <Tooltip content="Hide requests whose request/response contains this">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={filter.contentMode === 'exclude'}
                  onChange={(e) => {
                    const next = e.target.checked ? 'exclude' : ''
                    setFilter({ contentMode: next })
                    localStorage.setItem('joro-history-contentMode', next)
                  }}
                />
                <span className="text-xs text-content-secondary">Exclude</span>
              </label>
            </Tooltip>
            <Tooltip content="Show only requests whose request/response contains this">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={filter.contentMode === 'include'}
                  onChange={(e) => {
                    const next = e.target.checked ? 'include' : ''
                    setFilter({ contentMode: next })
                    localStorage.setItem('joro-history-contentMode', next)
                  }}
                />
                <span className="text-xs text-content-secondary">Include</span>
              </label>
            </Tooltip>
            <Tooltip content="Treat the search term as a regular expression">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={filter.contentRegex}
                  onChange={(e) => {
                    setFilter({ contentRegex: e.target.checked })
                    localStorage.setItem('joro-history-contentRegex', String(e.target.checked))
                  }}
                />
                <span className="text-xs text-content-secondary">Regex</span>
              </label>
            </Tooltip>
            <Tooltip content="Search string (case-insensitive) or regex; matched against raw request + response">
              <input
                className="bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border flex-1 min-w-24"
                placeholder={filter.contentRegex ? 'e.g. (password|token)=\\w+' : 'e.g. Set-Cookie, admin, error'}
                value={filter.content}
                onChange={(e) => {
                  setFilter({ content: e.target.value })
                  localStorage.setItem('joro-history-content', e.target.value)
                }}
              />
            </Tooltip>
                  </div>
                </div>
              }
            />
            <DataTable
              columns={columns}
              rows={sortedItems}
              rowKey={(i) => i.id}
              selectedKey={selectedDetail?.id ?? null}
              onRowClick={selectRequest}
              selectable
              selectedKeys={selectedIds}
              onSelectionChange={setSelectedIds}
              onRowContextMenu={(e, item) => {
                e.preventDefault()
                setDetailMenu(null)
                // Right-clicking inside a multi-selection acts on the whole set; otherwise
                // the single-row menu acts on the clicked row and leaves the selection alone.
                if (selectedIds.size > 1 && selectedIds.has(item.id)) {
                  setRowMenu(null)
                  setBulkMenu({ x: e.clientX, y: e.clientY })
                } else {
                  setBulkMenu(null)
                  setRowMenu({ x: e.clientX, y: e.clientY, itemId: item.id })
                }
              }}
              // Backgrounds that must win over the zebra stripe are set inline: an explicit
              // highlight tint first, else the accent (burgundy) wash on the detail-selected row.
              rowStyle={(i) => {
                if (highlights[i.id]) return { backgroundColor: HIGHLIGHT_BG_MAP[highlights[i.id]] }
                if (selectedDetail?.id === i.id)
                  return { backgroundColor: 'color-mix(in srgb, var(--color-accent) 22%, transparent)' }
                return undefined
              }}
              sortColumn={sortColumn}
              sortDir={sortDir}
              onToggleSort={(key) => toggleSort(key as SortColumn)}
              keyboardNav
              loading={loading}
              virtual
            />
          </>
        }
        second={
          selectedDetail ? (
            <ReqRespView
              className="flex-1"
              persistId="history-detail"
              defaultFraction={0.5}
              onContextMenu={(e) => {
                e.preventDefault()
                setRowMenu(null)
                setDetailMenu({ x: e.clientX, y: e.clientY })
              }}
              request={{
                title: 'Request',
                tabs: (
                  <>
                    <TabButton active={activeReqTab === 'raw'} onClick={() => setReqTab('raw')}>Raw</TabButton>
                    <TabButton active={activeReqTab === 'params'} onClick={() => setReqTab('params')}>Parameters</TabButton>
                    {reqLenses.map((l) => (
                      <TabButton key={l.id} active={activeReqTab === l.id} onClick={() => setReqTab(l.id)}>
                        {l.lens!.label}
                      </TabButton>
                    ))}
                  </>
                ),
                actions:
                  activeReqTab === 'raw' ? (
                    <Tooltip content="Line wrapping">
                      <button
                        onClick={() => setWrapReq((w) => !w)}
                        className={`w-6 h-5 flex items-center justify-center rounded-sm leading-none ${
                          wrapReq ? 'bg-accent text-content-primary' : 'bg-surface-input text-content-secondary hover:bg-surface-hover'
                        }`}
                      >
                        <WrapText size={12} />
                      </button>
                    </Tooltip>
                  ) : null,
                body:
                  activeReqTab === 'raw' ? (
                    <RawView value={b64Decode(selectedDetail.reqRaw)} wrap={wrapReq} readOnly />
                  ) : activeReqTab === 'params' ? (
                    <RequestParams requestId={selectedDetail.id} />
                  ) : (
                    <LensOutput
                      scriptId={activeReqTab}
                      part="request"
                      raw={b64Decode(selectedDetail.reqRaw)}
                      meta={{ host: selectedDetail.host, url: selectedDetail.url }}
                    />
                  ),
              }}
              response={{
                title: 'Response',
                tabs: (
                  <>
                    <TabButton active={activeRespTab === 'raw'} onClick={() => setRespTab('raw')}>Raw</TabButton>
                    <TabButton active={activeRespTab === 'render'} onClick={() => setRespTab('render')}>Render</TabButton>
                    <TabButton active={activeRespTab === 'echo'} onClick={() => setRespTab('echo')}>Reflections</TabButton>
                    {respLenses.map((l) => (
                      <TabButton key={l.id} active={activeRespTab === l.id} onClick={() => setRespTab(l.id)}>
                        {l.lens!.label}
                      </TabButton>
                    ))}
                  </>
                ),
                actions:
                  activeRespTab === 'raw' ? (
                    <Tooltip content="Line wrapping">
                      <button
                        onClick={() => setWrapResp((w) => !w)}
                        className={`w-6 h-5 flex items-center justify-center rounded-sm leading-none ${
                          wrapResp ? 'bg-accent text-content-primary' : 'bg-surface-input text-content-secondary hover:bg-surface-hover'
                        }`}
                      >
                        <WrapText size={12} />
                      </button>
                    </Tooltip>
                  ) : activeRespTab === 'render' ? (
                    <Tooltip content="Pretty-print JSON">
                      <button
                        onClick={() => setPrettyJson(!prettyJson)}
                        className={`w-6 h-5 flex items-center justify-center text-[10px] rounded-sm font-semibold leading-none ${
                          prettyJson ? 'bg-accent text-content-primary' : 'bg-surface-input text-content-secondary hover:bg-surface-hover'
                        }`}
                      >
                        {'{ }'}
                      </button>
                    </Tooltip>
                  ) : null,
                body:
                  activeRespTab === 'raw' ? (
                    <RawView value={b64Decode(selectedDetail.respRaw)} wrap={wrapResp} readOnly />
                  ) : activeRespTab === 'echo' ? (
                    <EchoRequestPane requestId={selectedDetail.id} />
                  ) : !selectedDetail.respRaw ? null : activeRespTab === 'render' ? (
                    <ResponseRender raw={b64Decode(selectedDetail.respRaw)} prettyJson={prettyJson} />
                  ) : (
                    <LensOutput
                      scriptId={activeRespTab}
                      part="response"
                      raw={b64Decode(selectedDetail.respRaw)}
                      meta={{
                        host: selectedDetail.host,
                        url: selectedDetail.url,
                        status: selectedDetail.statusCode,
                        contentType: selectedDetail.contentType,
                      }}
                    />
                  ),
              }}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center text-content-muted text-sm">
              Select a request to view details
            </div>
          )
        }
      />

      {/* Row context menu — highlight colors */}
      {rowMenu && (
        <ContextMenu
          x={rowMenu.x}
          y={rowMenu.y}
          onClose={() => setRowMenu(null)}
          items={[
            {
              label: 'Highlight',
              children: HIGHLIGHT_COLORS.map((c) => ({
                label: c.label,
                checked: highlights[rowMenu.itemId] === c.key,
                onClick: () => setHighlight(rowMenu.itemId, c.key),
              })),
            },
            ...(highlights[rowMenu.itemId]
              ? [{ label: 'Clear Highlight', onClick: () => removeHighlight(rowMenu.itemId) }]
              : []),
            ...runMenuItems(sortedItems.find((i) => i.id === rowMenu.itemId) ?? null),
            ...(rowSeq !== undefined
              ? [{ label: 'Add to Chain', onClick: () => sendToChain(rowSeq) }]
              : []),
            { label: 'Initiate scan', onClick: () => initiateScan({ scope: 'request', requestId: rowMenu.itemId }) },
            {
              label: 'Scan with options…',
              onClick: () =>
                useScanOptionsStore.getState().openScan({
                  scope: 'request',
                  requestId: rowMenu.itemId,
                  label: 'Selected request',
                }),
            },
            { label: 'Stage for Dead Drop', onClick: () => stageForDeadDrop(rowMenu.itemId) },
            {
              label: useCompareStore.getState().has(rowMenu.itemId) ? 'Unpin from compare' : 'Pin to compare',
              onClick: () => pinForCompare(rowMenu.itemId, rowSummary),
            },
            ...(rowSummary ? getHostMenuItems(rowSummary.host, { url: rowSummary.url }) : []),
            ...(rowSummary
              ? [
                  { label: 'Copy URL', onClick: () => copyText(rowSummary.url) },
                  { label: 'Copy as curl', onClick: () => copyCurlRow(rowSummary.id) },
                ]
              : []),
          ]}
        />
      )}

      {/* Bulk context menu — actions over the whole multi-selection */}
      {bulkMenu && (
        <ContextMenu
          x={bulkMenu.x}
          y={bulkMenu.y}
          onClose={() => setBulkMenu(null)}
          items={[
            {
              label: `Highlight ${selectedIds.size} requests`,
              children: HIGHLIGHT_COLORS.map((c) => ({
                label: c.label,
                onClick: () => bulkHighlight(c.key),
              })),
            },
            ...([...selectedIds].some((id) => highlights[id])
              ? [{ label: 'Clear highlight', onClick: bulkClearHighlight }]
              : []),
            { label: `Add ${selectedIds.size} to Chain`, onClick: bulkAddToChain },
            { label: `Stage ${selectedIds.size} for Dead Drop`, onClick: () => void bulkStageDeadDrop() },
            ...(teamMode
              ? [{ label: `Flag ${selectedIds.size} to team`, icon: <Flag size={13} />, onClick: () => void bulkFlag() }]
              : []),
            ...(selectedIds.size === 2 ? [{ label: 'Compare selected', onClick: bulkCompare }] : []),
            { label: `Copy ${selectedIds.size} URLs`, onClick: bulkCopyUrls },
            { label: `Copy ${selectedIds.size} as curl`, onClick: () => void bulkCopyCurl() },
            { label: 'Clear selection', onClick: clearSelection },
          ]}
        />
      )}

      {/* Detail panel context menu — actions */}
      {detailMenu && selectedDetail && (
        <ContextMenu
          x={detailMenu.x}
          y={detailMenu.y}
          onClose={() => setDetailMenu(null)}
          items={[
            ...getSelectionMenuItems(navigate),
            ...runMenuItems(selectedDetail),
            { label: 'Manipulate', onClick: sendToManipulate },
            { label: 'Fuzz', onClick: sendToFuzz },
            { label: 'SJ', onClick: sendToSJ },
            { label: 'Add to Chain', onClick: () => sendToChain(selectedDetail.seq) },
            { label: 'Initiate scan', onClick: () => initiateScan({ scope: 'request', requestId: selectedDetail.id }) },
            {
              label: 'Scan with options…',
              onClick: () =>
                useScanOptionsStore.getState().openScan({
                  scope: 'request',
                  requestId: selectedDetail.id,
                  label: `${selectedDetail.method} ${selectedDetail.url}`,
                }),
            },
            { label: 'Stage for Dead Drop', onClick: () => stageDetailForDeadDrop(selectedDetail) },
            ...(teamMode ? [{ label: 'Flag to team', icon: <Flag size={13} />, onClick: flagToTeam }] : []),
            { label: 'Copy URL', onClick: copyUrl },
            { label: 'Copy as curl', onClick: copyCurl },
            { label: 'Copy Raw Request', onClick: () => copyRaw('request') },
            { label: 'Copy Raw Response', onClick: () => copyRaw('response') },
          ]}
        />
      )}
      {/* The result of an automation run from a context menu. */}
      {menuRun && (
        <ModalShell onClose={() => setMenuRun(null)} widthClass="max-w-[36rem]">
          <RunOutput run={menuRun} onClose={() => setMenuRun(null)} />
        </ModalShell>
      )}
      {confirmClearAll && (
        <ConfirmModal
          title="Clear request history"
          message="Are you sure you want to delete all request history? This cannot be undone."
          confirmLabel="Clear"
          onConfirm={async () => {
            setConfirmClearAll(false)
            await api.clearRequests()
            clear()
            setSelectedIds(new Set())
          }}
          onClose={() => setConfirmClearAll(false)}
        />
      )}
    </div>
  )
}

/** specNameFromURL names an SJ tab after the document's own path. */
function specNameFromURL(raw: string): string {
  try {
    const parts = new URL(raw).pathname.split('/').filter(Boolean)
    return parts[parts.length - 1] || new URL(raw).host
  } catch {
    return 'document'
  }
}
