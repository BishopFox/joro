import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { b64DecodeLatin1 as b64Decode } from '../lib/bytes'
import { methodColor } from '../lib/httpColors'
import { useNavigate } from 'react-router'
import { api } from '../lib/api'
import type { SitemapHost, SitemapEndpoint, SitemapVariant, Tech } from '../lib/api'
import { useTechStore } from '../stores/techStore'
import { rawToCurl } from '../lib/httpTransform'
import { RequestDetail } from '../stores/requestStore'
import { useRequestStore } from '../stores/requestStore'
import { ResponseRender, usePrettyJson } from '../components/ResponseRender'
import LensOutput from '../components/LensOutput'
import TabButton from '../components/TabButton'
import { useLenses } from '../lib/lenses'
import ContextMenu from '../components/ContextMenu'
import SplitPane from '../components/ui/SplitPane'
import ReqRespView from '../components/ui/ReqRespView'
import RawView from '../components/ui/RawView'
import type { FilterChip } from '../components/ui/FilterBar'
import { initiateScan, fingerprintHosts } from '../lib/scanMenu'
import { useScanOptionsStore } from '../stores/scanOptionsStore'
import ConfirmModal from '../components/ConfirmModal'
import { Tooltip } from '../components/Tooltip'
import { Filter, ChevronRight, X, WrapText, SlidersHorizontal } from 'lucide-react'
import { EchoRequestPane } from '../components/echo/EchoRequestPane'
import { ParamInventory } from '../components/echo/ParamInventory'
import { RequestParams } from '../components/echo/RequestParams'
import { getSelectionMenuItems } from '../lib/selectionMenu'
import { getHostMenuItems } from '../lib/hostMenu'
import { copyText } from '../lib/clipboard'
import SitemapFilterModal, { emptySitemapFilter, hasModalFilters } from '../components/SitemapFilterModal'
import type { SitemapFilter } from '../components/SitemapFilterModal'
import { buildStatusExpr } from '../lib/requestFilters'


// A sitemap host node's origin is a full origin URL; the host menu wants the bare host.
function hostFromOrigin(origin: string): string {
  try { return new URL(origin).host } catch { return origin }
}

export default function Map() {
  const navigate = useNavigate()
  const [hosts, setHosts] = useState<SitemapHost[]>([])

  // Technology fingerprints, for the per-host badges. Push-driven via ws; load
  // once on mount (the store guards against re-fetching).
  const techHosts = useTechStore((s) => s.hosts)
  useEffect(() => {
    void useTechStore.getState().load()
  }, [])
  // A plain record, not a Map — the page component is itself named Map and
  // shadows the global constructor.
  const techByHost = useMemo(() => {
    const m: Record<string, Tech[]> = {}
    for (const h of techHosts) m[h.host.toLowerCase()] = h.technologies
    return m
  }, [techHosts])
  const techFor = useCallback(
    (origin: string): Tech[] => {
      try {
        return techByHost[new URL(origin).host.toLowerCase()] ?? []
      } catch {
        return []
      }
    },
    [techByHost],
  )

  const [expandedHosts, setExpandedHosts] = useState<Set<string>>(new Set())
  const [expandedEndpoints, setExpandedEndpoints] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)

  // Filter state. content/contentRegex back the inline search box; the rest are
  // edited in the filter modal.
  const [filter, setFilter] = useState<SitemapFilter>(emptySitemapFilter)
  const [showFilters, setShowFilters] = useState(false)
  const patchFilter = useCallback((patch: Partial<SitemapFilter>) => {
    setFilter((prev) => ({ ...prev, ...patch }))
  }, [])

  // Detail panel state.
  const [selectedDetail, setSelectedDetail] = useState<RequestDetail | null>(null)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [wrapReq, setWrapReq] = useState(true)
  const [wrapResp, setWrapResp] = useState(true)
  // The selected node, when the operator asked for its parameters rather than a
  // request. A variant selection and a node selection are exclusive: each clears
  // the other, so the right pane never has to decide which one it is showing.
  // path undefined means the whole host.
  const [selectedNode, setSelectedNode] = useState<{ origin: string; path?: string } | null>(null)
  // 'raw' | 'params'.
  const [reqTab, setReqTab] = useState('raw')
  // 'raw' | 'render' | 'echo' | a lens automation id.
  const [respTab, setRespTab] = useState('raw')
  const respLenses = useLenses('response')
  const activeRespTab =
    respTab === 'raw' || respTab === 'render' || respTab === 'echo' || respLenses.some((l) => l.id === respTab)
      ? respTab
      : 'raw'
  const [prettyJson, setPrettyJson] = usePrettyJson()
  const [detailMenu, setDetailMenu] = useState<{ x: number; y: number } | null>(null)
  const [hostMenu, setHostMenu] = useState<{ x: number; y: number; origin: string } | null>(null)

  // Inline delete on tree rows.
  type DeleteTarget = { kind: 'host' | 'endpoint'; origin: string; path?: string }
  const [confirmDelete, setConfirmDelete] = useState<DeleteTarget | null>(null)

  // Resizable splits.

  // Translate filter state into query params (empty values are dropped by the
  // API client). Content search covers URL + raw request/response bytes.
  const params = useMemo(() => {
    const p: Record<string, string> = {}
    if (filter.host) p.host = filter.host
    if (filter.methods.length) p.method = filter.methods.join(',')
    const statusExpr = buildStatusExpr(filter.statusClasses, filter.statusCodes)
    if (statusExpr) p.status = statusExpr
    if (filter.contentTypes.length) p.contentType = filter.contentTypes.join(',')
    if (filter.scopeOnly) p.scope_only = 'true'
    if (filter.content) {
      p.content = filter.content
      if (filter.contentMode) p.contentMode = filter.contentMode
      if (filter.contentRegex) p.contentRegex = 'true'
    }
    return p
  }, [filter])

  const fetchSitemap = useCallback(async () => {
    try {
      const data = await api.getSitemap(params)
      setHosts(data.hosts ?? [])
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }, [params])

  // Fetch immediately on mount; debounce subsequent fetches driven by filter
  // changes (params) or new captured traffic (total).
  const total = useRequestStore((s) => s.total)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(false)

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true
      fetchSitemap()
      return
    }
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(fetchSitemap, 300)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [total, fetchSitemap])

  const filtersActive = hasModalFilters(filter) || filter.content !== ''

  // The modal-managed filters surface as always-visible chips, so an active filter is never
  // hidden behind the modal's dot. Clearing a chip resets just that field. The inline search
  // (content/contentRegex) has its own always-visible box, so it is not chipped.
  const modalChips: FilterChip[] = []
  if (filter.host) modalChips.push({ key: 'host', label: `Host: ${filter.host}`, onClear: () => patchFilter({ host: '' }) })
  if (filter.methods.length) modalChips.push({ key: 'method', label: `Method: ${filter.methods.join(', ')}`, onClear: () => patchFilter({ methods: [] }) })
  if (filter.statusClasses.length || filter.statusCodes)
    modalChips.push({
      key: 'status',
      label: `Status: ${[...filter.statusClasses, filter.statusCodes].filter(Boolean).join(', ')}`,
      onClear: () => patchFilter({ statusClasses: [], statusCodes: '' }),
    })
  if (filter.contentTypes.length) modalChips.push({ key: 'ctype', label: `Type: ${filter.contentTypes.join(', ')}`, onClear: () => patchFilter({ contentTypes: [] }) })
  if (filter.scopeOnly) modalChips.push({ key: 'scope', label: 'In scope', onClear: () => patchFilter({ scopeOnly: false }) })

  function toggleHost(origin: string) {
    setExpandedHosts((prev) => {
      const next = new Set(prev)
      if (next.has(origin)) next.delete(origin)
      else next.add(origin)
      return next
    })
  }

  function toggleEndpoint(key: string) {
    setExpandedEndpoints((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  // Show a node's parameter inventory. Clears the request selection: the pane it
  // replaces is the request/response split.
  function selectNode(origin: string, path?: string) {
    setSelectedNode({ origin, path })
    setSelectedKey(null)
    setSelectedDetail(null)
    setDetailError(null)
  }

  async function selectVariant(variant: SitemapVariant, key: string) {
    setSelectedNode(null)
    setSelectedKey(key)
    setLoadingDetail(true)
    setDetailError(null)
    try {
      const detail = await api.getRequest(variant.requestId)
      setSelectedDetail(detail as RequestDetail)
    } catch {
      setSelectedDetail(null)
      setDetailError('Request no longer available')
    } finally {
      setLoadingDetail(false)
    }
  }

  function handleEndpointClick(host: SitemapHost, ep: SitemapEndpoint) {
    const epKey = `${host.origin}${ep.path}`
    if (ep.variants.length <= 1) {
      const variant = ep.variants[0]
      if (variant) {
        selectVariant(variant, `${epKey}:0`)
      }
    } else {
      toggleEndpoint(epKey)
    }
  }

  async function performDelete(target: DeleteTarget) {
    const { kind, origin, path } = target
    try {
      await api.deleteSitemapNode(origin, kind === 'endpoint' ? path : undefined)
    } catch {
      // ignore — a failed delete leaves the tree unchanged
    }
    // Clear the detail panel if the selected request belonged to the deleted node.
    // Variant keys are `${origin}${path}:${index}`; the trailing ':' on the
    // endpoint prefix keeps /api from matching /apiv2.
    const prefix = kind === 'endpoint' ? `${origin}${path ?? ''}:` : origin
    if (
      selectedNode &&
      selectedNode.origin === origin &&
      (kind === 'host' || selectedNode.path === path)
    ) {
      setSelectedNode(null)
    }
    if (selectedKey && selectedKey.startsWith(prefix)) {
      setSelectedDetail(null)
      setSelectedKey(null)
      setDetailError(null)
    }
    await fetchSitemap()
    // History shares the underlying store — force it to reload on next view.
    useRequestStore.getState().invalidate()
  }

  const totalEndpoints = hosts.reduce((sum, h) => sum + h.endpoints.length, 0)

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

  function copyRaw(tab: 'request' | 'response') {
    if (!selectedDetail) return
    const raw = tab === 'request' ? selectedDetail.reqRaw : selectedDetail.respRaw
    copyText(b64Decode(raw))
  }

  return (
    <div className="flex flex-1 min-h-0">
      <SplitPane
        direction="horizontal"
        className="flex-1"
        persistId="map-main"
        defaultFraction={0.35}
        first={
          <>
        {/* Top bar */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-surface-card shrink-0">
          <span className="text-xs font-semibold uppercase tracking-wide text-content-muted shrink-0">Site Map</span>
          <input
            className="bg-surface-input text-xs px-2 py-1.5 rounded-sm border border-border flex-1 min-w-0"
            placeholder={filter.contentRegex ? 'Search (regex) - URL, headers, bodies…' : 'Search - URL, headers, bodies…'}
            value={filter.content}
            onChange={(e) => patchFilter({ content: e.target.value })}
          />
          <Tooltip content="Treat the search term as a regular expression">
            <button
              onClick={() => patchFilter({ contentRegex: !filter.contentRegex })}
              className={`px-2 py-1 rounded-sm text-[10px] font-semibold leading-none shrink-0 ${
                filter.contentRegex ? 'bg-accent text-content-primary' : 'bg-surface-input text-content-secondary hover:bg-surface-hover'
              }`}
            >
              .*
            </button>
          </Tooltip>
          <Tooltip content="Filters">
            <button
              onClick={() => setShowFilters(true)}
              className={`relative px-2 py-1 rounded-sm text-xs leading-none shrink-0 ${
                hasModalFilters(filter) ? 'bg-accent text-content-primary' : 'bg-surface-input text-content-secondary hover:bg-surface-hover'
              }`}
            >
              <Filter size={13} strokeWidth={1.8} aria-hidden="true" />
              {hasModalFilters(filter) && (
                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-accent-tertiary" />
              )}
            </button>
          </Tooltip>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1 border-b border-border bg-surface-card shrink-0">
          <span className="text-[10px] text-content-secondary shrink-0">
            {hosts.length} {hosts.length === 1 ? 'host' : 'hosts'} &middot; {totalEndpoints} {totalEndpoints === 1 ? 'endpoint' : 'endpoints'}
          </span>
          {modalChips.map((c) => (
            <span
              key={c.key}
              className="inline-flex items-center gap-1 pl-1.5 pr-1 py-px rounded-sm bg-surface-input text-content-secondary text-[10px] font-medium"
            >
              {c.label}
              <button onClick={c.onClear} aria-label="Clear filter" className="flex items-center text-content-muted hover:text-content-primary">
                <X size={10} />
              </button>
            </span>
          ))}
          {filtersActive && (
            <button
              onClick={() => setFilter(emptySitemapFilter)}
              className="text-[10px] text-content-muted hover:text-content-primary ml-auto shrink-0"
            >
              Clear all
            </button>
          )}
        </div>

        {/* Tree */}
        <div className="flex-1 overflow-auto p-3">
          {loading && hosts.length === 0 && (
            <div className="text-xs text-content-muted">Loading...</div>
          )}
          {!loading && hosts.length === 0 && (
            <div className="text-xs text-content-muted">
              {filtersActive
                ? 'No endpoints match the current filter.'
                : 'No requests captured yet. Browse through the proxy to populate the site map.'}
            </div>
          )}
          <div className="space-y-0.5">
            {hosts.map((host) => {
              const hostExpanded = expandedHosts.has(host.origin)
              return (
                <div key={host.origin}>
                  {/* Host row */}
                  <div
                    className="group flex items-center rounded-sm hover:bg-surface-hover transition-colors"
                    onContextMenu={(e) => {
                      e.preventDefault()
                      setHostMenu({ x: e.clientX, y: e.clientY, origin: host.origin })
                    }}
                  >
                    <button
                      onClick={() => toggleHost(host.origin)}
                      className="flex items-center gap-2 flex-1 min-w-0 text-left px-2 py-1.5"
                    >
                      <span className={`inline-flex items-center text-content-muted transition-transform ${hostExpanded ? 'rotate-90' : ''}`}><ChevronRight size={12} /></span>
                      <span className="text-xs font-semibold text-content-primary">{host.origin}</span>
                      <span className="text-[10px] text-content-muted ml-1">({host.count})</span>
                      {techFor(host.origin).slice(0, 5).map((t) => (
                        <span
                          key={t.name}
                          title={[t.name + (t.version ? ` ${t.version}` : ''), ...(t.categories ?? [])].join(' · ')}
                          className="px-1 py-0.5 rounded text-[9px] font-medium bg-accent-secondary/15 text-accent-secondary shrink-0"
                        >
                          {t.name}
                        </span>
                      ))}
                      <span className="text-[10px] text-content-muted ml-auto">{host.endpoints.length} {host.endpoints.length === 1 ? 'endpoint' : 'endpoints'}</span>
                    </button>
                    <Tooltip content="Parameters">
                      <button
                        onClick={() => selectNode(host.origin)}
                        aria-label="Host parameters"
                        className={`px-2 py-1.5 text-xs leading-none shrink-0 inline-flex items-center ${
                          selectedNode?.origin === host.origin && selectedNode.path === undefined
                            ? 'text-accent-secondary'
                            : 'text-content-muted hover:text-accent-secondary'
                        }`}
                      >
                        <SlidersHorizontal size={13} />
                      </button>
                    </Tooltip>
                    <Tooltip content="Delete host">
                      <button
                        onClick={() => setConfirmDelete({ kind: 'host', origin: host.origin })}
                        aria-label="Delete host"
                        className="px-2 py-1.5 text-content-muted hover:text-semantic-error text-xs leading-none shrink-0 inline-flex items-center"
                      >
                        <X size={13} />
                      </button>
                    </Tooltip>
                  </div>

                  {/* Endpoints */}
                  {hostExpanded && (
                    <div className="ml-5 border-l border-border-subtle">
                      {host.endpoints.map((ep) => {
                        const epKey = `${host.origin}${ep.path}`
                        const epExpanded = expandedEndpoints.has(epKey)
                        const hasMultipleVariants = ep.variants.length > 1
                        const singleVariantSelected = !hasMultipleVariants && ep.variants.length === 1 && selectedKey === `${epKey}:0`
                        return (
                          <div key={ep.path}>
                            <div
                              className={`group flex items-center rounded-sm transition-colors hover:bg-surface-hover ${
                                singleVariantSelected ? 'bg-surface-hover' : ''
                              }`}
                            >
                              <button
                                onClick={() => handleEndpointClick(host, ep)}
                                className="flex items-center gap-2 flex-1 min-w-0 text-left px-2 py-1 cursor-pointer"
                              >
                                {hasMultipleVariants ? (
                                  <span className={`inline-flex items-center text-content-muted transition-transform ${epExpanded ? 'rotate-90' : ''}`}><ChevronRight size={12} /></span>
                                ) : (
                                  <span className="text-[10px] text-content-muted">&bull;</span>
                                )}
                                <span className="text-xs text-content-primary font-mono">{ep.path || '/'}</span>
                                <span className="flex items-center gap-1 ml-1">
                                  {ep.methods.map((m) => (
                                    <span key={m} className={`text-[10px] font-bold ${methodColor(m)}`}>{m}</span>
                                  ))}
                                </span>
                                <span className="text-[10px] text-content-muted ml-auto">({ep.count})</span>
                              </button>
                              <Tooltip content="Parameters">
                                <button
                                  onClick={() => selectNode(host.origin, ep.path)}
                                  aria-label="Endpoint parameters"
                                  className={`px-2 py-1 text-xs leading-none shrink-0 inline-flex items-center ${
                                    selectedNode?.origin === host.origin && selectedNode.path === ep.path
                                      ? 'text-accent-secondary'
                                      : 'text-content-muted hover:text-accent-secondary'
                                  }`}
                                >
                                  <SlidersHorizontal size={13} />
                                </button>
                              </Tooltip>
                              <Tooltip content="Delete endpoint">
                                <button
                                  onClick={() => setConfirmDelete({ kind: 'endpoint', origin: host.origin, path: ep.path })}
                                  aria-label="Delete endpoint"
                                  className="px-2 py-1 text-content-muted hover:text-semantic-error text-xs leading-none shrink-0 inline-flex items-center"
                                >
                                  <X size={13} />
                                </button>
                              </Tooltip>
                            </div>

                            {/* Variants */}
                            {epExpanded && hasMultipleVariants && (
                              <div className="ml-5 border-l border-border-subtle">
                                {ep.variants.map((v, vi) => {
                                  const vKey = `${epKey}:${vi}`
                                  const isSelected = selectedKey === vKey
                                  return (
                                    <button
                                      key={vi}
                                      onClick={() => selectVariant(v, vKey)}
                                      className={`flex items-center gap-2 w-full text-left px-2 py-1 rounded-sm transition-colors hover:bg-surface-hover cursor-pointer ${
                                        isSelected ? 'bg-surface-hover' : ''
                                      }`}
                                    >
                                      <span className="text-[10px] text-content-muted">&bull;</span>
                                      {v.params.length > 0 ? (
                                        <div className="flex flex-wrap gap-1">
                                          {v.params.map((p) => (
                                            <span key={p} className="text-[10px] font-mono text-content-secondary bg-surface-input px-1.5 py-0.5 rounded">{p}</span>
                                          ))}
                                        </div>
                                      ) : (
                                        <span className="text-[10px] text-content-muted italic">(no params)</span>
                                      )}
                                      <span className="text-[10px] text-content-muted ml-auto">({v.count})</span>
                                    </button>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
          </>
        }
        second={
          selectedNode ? (
            <ParamInventory
              key={`${selectedNode.origin}${selectedNode.path ?? ''}`}
              origin={selectedNode.origin}
              path={selectedNode.path}
              filters={params}
            />
          ) : selectedDetail ? (
            <ReqRespView
              className="flex-1"
              persistId="map-detail"
              defaultFraction={0.5}
              onContextMenu={(e) => {
                e.preventDefault()
                setDetailMenu({ x: e.clientX, y: e.clientY })
              }}
              request={{
                title: 'Request',
                tabs: (
                  <>
                    <TabButton active={reqTab === 'raw'} onClick={() => setReqTab('raw')}>Raw</TabButton>
                    <TabButton active={reqTab === 'params'} onClick={() => setReqTab('params')}>Parameters</TabButton>
                  </>
                ),
                actions:
                  reqTab === 'raw' ? (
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
                  reqTab === 'params' ? (
                    <RequestParams requestId={selectedDetail.id} />
                  ) : (
                    <RawView value={b64Decode(selectedDetail.reqRaw)} wrap={wrapReq} readOnly />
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
                    // Before the respRaw guard: a message with no response body still has an
                    // answer, and it is not a blank pane.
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
              {loadingDetail
                ? 'Loading...'
                : detailError
                  ? detailError
                  : 'Select an endpoint for request details, or its sliders icon for parameters'}
            </div>
          )
        }
      />

      {showFilters && (
        <SitemapFilterModal
          filter={filter}
          onChange={patchFilter}
          onClose={() => setShowFilters(false)}
          onClear={() => setFilter(emptySitemapFilter)}
        />
      )}

      {hostMenu && (
        <ContextMenu
          x={hostMenu.x}
          y={hostMenu.y}
          onClose={() => setHostMenu(null)}
          items={[
            {
              label: 'Initiate scan',
              onClick: () => initiateScan({ scope: 'host', origin: hostMenu.origin }),
            },
            {
              label: 'Scan with options…',
              onClick: () =>
                useScanOptionsStore.getState().openScan({
                  scope: 'host',
                  origin: hostMenu.origin,
                  label: hostMenu.origin,
                }),
            },
            {
              label: 'Fingerprint host',
              onClick: () => {
                try {
                  void fingerprintHosts(new URL(hostMenu.origin).host)
                } catch {
                  void fingerprintHosts()
                }
              },
            },
            ...getHostMenuItems(hostFromOrigin(hostMenu.origin)),
          ]}
        />
      )}

      {detailMenu && selectedDetail && (
        <ContextMenu
          x={detailMenu.x}
          y={detailMenu.y}
          onClose={() => setDetailMenu(null)}
          items={[
            ...getSelectionMenuItems(navigate),
            { label: 'Manipulate', onClick: sendToManipulate },
            { label: 'Fuzz', onClick: sendToFuzz },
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
            { label: 'Copy URL', onClick: copyUrl },
            { label: 'Copy as curl', onClick: copyCurl },
            { label: 'Copy Raw Request', onClick: () => copyRaw('request') },
            { label: 'Copy Raw Response', onClick: () => copyRaw('response') },
          ]}
        />
      )}

      {confirmDelete && (
        <ConfirmModal
          title="Delete from site map"
          message={
            confirmDelete.kind === 'host'
              ? `Delete all captured requests for ${confirmDelete.origin}? They will also be removed from History.`
              : `Delete all captured requests for ${confirmDelete.path || '/'} on ${confirmDelete.origin}? They will also be removed from History.`
          }
          confirmLabel="Delete"
          onConfirm={() => {
            const target = confirmDelete
            setConfirmDelete(null)
            performDelete(target)
          }}
          onClose={() => setConfirmDelete(null)}
        />
      )}
    </div>
  )
}
