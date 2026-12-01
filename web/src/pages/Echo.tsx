import { useCallback, useEffect, useMemo, useState } from 'react'
import { Play, RefreshCw, ShieldAlert, Square, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import SplitPane from '../components/ui/SplitPane'
import Button from '../components/ui/Button'
import DataTable, { type Column } from '../components/ui/DataTable'
import { useToastStore } from '../stores/toastStore'
import { buildEchoQuery, useEchoStore } from '../stores/echoStore'
import MultiSelectDropdown from '../components/MultiSelectDropdown'
import { EchoSinkPill } from '../components/echo/EchoSinkPill'
import { EchoParamDetail } from '../components/echo/EchoParamDetail'
import type { EchoContext, EchoSource, EchoTransform } from '../lib/echoTypes'
import {
  CONTEXT_LABELS,
  CONTEXT_OPTIONS,
  prettyParamName,
  SOURCE_LABELS,
  SOURCE_OPTIONS,
  TRANSFORM_LABELS,
  TRANSFORM_OPTIONS,
} from '../lib/echoTypes'

function formatTime(ts: string): string {
  if (!ts) return ''
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString()
}

export default function Echo() {
  const store = useEchoStore()
  const addToast = useToastStore((s) => s.addToast)
  const [busy, setBusy] = useState(false)

  const {
    enabled, config, summary, hosts, scan,
    items, total, loading, selected, filter, reloadCounter,
    setItems, setLoading, setSelected, setFilter, invalidate,
  } = store

  const query = useMemo(() => buildEchoQuery(filter), [filter])

  // Server-owned state is re-synced on mount and on reconnect: the hub
  // broadcast is non-blocking with no replay, so events emitted while the
  // socket was down are gone for good.
  const resync = useCallback(async () => {
    try {
      const st = await api.echoState()
      store.setConfig(st.config)
      store.setSummary(st.summary)
      store.setHosts(st.hosts)
      store.setScan(st.scan)
    } catch {
      // Leaves the last known state on screen.
    }
  }, [store])

  useEffect(() => {
    void resync()
    const onReconnect = () => void resync()
    window.addEventListener('joro:ws-reconnected', onReconnect)
    return () => window.removeEventListener('joro:ws-reconnected', onReconnect)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const d = await api.echoListParams({ ...query, limit: 300 })
      setItems(d.items ?? [], d.total ?? 0)
    } catch {
      // A failed load leaves the previous page on screen.
    } finally {
      setLoading(false)
    }
  }, [query, setItems, setLoading])

  useEffect(() => {
    void load()
  }, [load, reloadCounter])

  async function toggleEnabled(next: boolean) {
    setBusy(true)
    try {
      await api.echoSetEnabled(next)
      store.setEnabled(next)
      store.setConfig({ ...config, enabled: next })
      if (next && summary.scanned === 0) {
        addToast('Mapping is on. Run a backfill to map traffic already captured.', 'info')
      }
    } catch (e) {
      addToast(String((e as Error).message ?? e), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function backfill() {
    try {
      await api.echoStartScan({ scope: 'all' })
    } catch (e) {
      addToast(String((e as Error).message ?? e), 'error')
    }
  }

  async function clearMap() {
    try {
      await api.echoClear()
      store.clearAll()
      invalidate()
      void resync()
    } catch (e) {
      addToast(String((e as Error).message ?? e), 'error')
    }
  }

  // Columns for the shared DataTable. The reflection map is a server-side aggregate with no
  // sort endpoint, so columns are unsorted (as before); the table gains the shared sticky
  // header, selection and scroll grammar, and a real flex split replaces the height-percent
  // sizing this page used alone.
  const columns: Column<(typeof items)[number]>[] = [
    {
      key: 'param',
      header: 'Parameter',
      cellClassName: 'max-w-[16rem] truncate text-content-secondary',
      cell: (e) => (
        <span title={`${e.name}${e.exampleUrl ? `\n${e.exampleUrl}` : ''}`}>
          {e.breakouts > 0 && <ShieldAlert size={12} className="mr-1 inline text-semantic-error" />}
          {prettyParamName(e.source, e.name)}
        </span>
      ),
    },
    { key: 'source', header: 'Source', cellClassName: 'text-content-muted', cell: (e) => SOURCE_LABELS[e.source] ?? e.source },
    { key: 'host', header: 'Host', cellClassName: 'max-w-[12rem] truncate text-content-muted', cell: (e) => e.host },
    {
      key: 'example',
      header: 'Example',
      cellClassName: 'max-w-[12rem] truncate font-mono text-content-secondary',
      cell: (e) => (
        <span title={e.exampleValue}>{e.exampleValue || <span className="text-content-muted">&mdash;</span>}</span>
      ),
    },
    {
      key: 'sinks',
      header: 'Lands in',
      cell: (e) => (
        <div className="flex flex-wrap gap-1">
          {e.sinks.slice(0, 4).map((s, i) => (
            <EchoSinkPill key={i} sink={s} />
          ))}
          {e.sinks.length > 4 && <span className="text-[11px] text-content-muted">+{e.sinks.length - 4}</span>}
        </div>
      ),
    },
    { key: 'observations', header: 'Seen', align: 'right', cellClassName: 'text-content-muted', cell: (e) => e.observations },
    { key: 'distinct', header: 'Distinct', align: 'right', cellClassName: 'text-content-muted', cell: (e) => e.distinctValues },
    { key: 'lastSeen', header: 'Last', cellClassName: 'text-content-muted', cell: (e) => formatTime(e.lastSeen) },
  ]

  const echoEmpty = (
    <div className="px-2 py-8 text-center text-xs text-content-muted">
      {!enabled
        ? 'Reflection mapping is off. Switch it on, then browse through the proxy or run a backfill.'
        : summary.params === 0
          ? 'Nothing mapped yet - browse through the proxy, or run a backfill over captured history.'
          : 'No parameters match the current filters.'}
    </div>
  )

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2">
        <label className="flex items-center gap-1.5 text-xs text-content-secondary">
          <input
            type="checkbox"
            className="accent-accent"
            checked={enabled}
            disabled={busy}
            onChange={(e) => void toggleEnabled(e.target.checked)}
          />
          Reflection mapping
        </label>

        <span className="text-xs text-content-muted">
          {summary.params} parameter{summary.params === 1 ? '' : 's'} ·{' '}
          {summary.reflections} reflection{summary.reflections === 1 ? '' : 's'} ·{' '}
          {summary.hosts} host{summary.hosts === 1 ? '' : 's'} ·{' '}
          {summary.scanned} analyzed
        </span>
        {summary.breakouts > 0 && (
          <span className="inline-flex items-center gap-1 text-xs text-semantic-error">
            <ShieldAlert size={13} />
            {summary.breakouts} can leave context
          </span>
        )}

        <div className="ml-auto flex items-center gap-2">
          {scan.running ? (
            <>
              <span className="text-xs text-content-muted">
                mapping {scan.scanned}/{scan.total}
              </span>
              <Button variant="destructive" size="sm" icon={<Square size={12} />} onClick={() => void api.echoCancelScan()}>
                Stop
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              icon={<Play size={12} />}
              disabled={!enabled}
              title={
                enabled
                  ? 'Analyze every captured response'
                  : 'Switch mapping on first'
              }
              onClick={() => void backfill()}
            >
              Backfill
            </Button>
          )}
          <Button variant="ghost" size="sm" icon={<RefreshCw size={12} />} onClick={() => invalidate()}>
            Refresh
          </Button>
          <Button variant="ghost" size="sm" icon={<Trash2 size={12} />} onClick={() => void clearMap()}>
            Clear
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-1.5">
        <input
          className="w-48 rounded bg-surface-input px-2 py-1 text-xs text-content-primary"
          placeholder="Search name or value"
          value={filter.search}
          onChange={(e) => setFilter({ search: e.target.value })}
        />
        <select
          className="rounded bg-surface-input px-2 py-1 text-xs text-content-primary"
          value={filter.host}
          onChange={(e) => setFilter({ host: e.target.value })}
        >
          <option value="">All hosts</option>
          {hosts.map((h) => (
            <option key={h} value={h}>{h}</option>
          ))}
        </select>
        <MultiSelectDropdown
          label="Source"
          options={SOURCE_OPTIONS.map((k) => ({ key: k, label: SOURCE_LABELS[k] }))}
          selected={filter.sources}
          onChange={(next) => setFilter({ sources: next as EchoSource[] })}
        />
        <MultiSelectDropdown
          label="Context"
          options={CONTEXT_OPTIONS.map((k) => ({ key: k, label: CONTEXT_LABELS[k] }))}
          selected={filter.contexts}
          onChange={(next) => setFilter({ contexts: next as EchoContext[] })}
        />
        <MultiSelectDropdown
          label="Transform"
          options={TRANSFORM_OPTIONS.map((k) => ({
            key: k,
            label: TRANSFORM_LABELS[k] ?? k,
          }))}
          selected={filter.transforms}
          onChange={(next) => setFilter({ transforms: next as EchoTransform[] })}
        />
        <label className="flex items-center gap-1.5 text-xs text-content-secondary">
          <input
            type="checkbox"
            checked={filter.breakoutOnly}
            onChange={(e) => setFilter({ breakoutOnly: e.target.checked })}
          />
          Can leave context only
        </label>
        <span className="ml-auto text-xs text-content-muted">
          {items.length} of {total}
        </span>
      </div>

      {/* Table + detail */}
      <SplitPane
        direction="vertical"
        className="flex-1"
        persistId="echo-main"
        defaultFraction={0.55}
        first={
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(e) => e.id}
            selectedKey={selected?.id ?? null}
            onRowClick={setSelected}
            keyboardNav
            loading={loading}
            emptyState={echoEmpty}
            virtual
          />
        }
        secondClassName="border-t border-border"
        second={
          selected ? (
            <EchoParamDetail entry={selected} />
          ) : (
            <div className="px-3 py-6 text-center text-xs text-content-muted">
              Select a parameter to see where its values came back.
            </div>
          )
        }
      />
    </div>
  )
}
