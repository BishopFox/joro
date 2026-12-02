import { useEffect, useMemo, useState } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Server, Monitor } from 'lucide-react'
import { OsIcon } from '../../lib/osIcon'
import ContextMenu, { type MenuItem } from '../ContextMenu'
import { redactValue } from '../../lib/redact'
import { useStreamerStore } from '../../stores/streamerStore'
import { buildC2Graph, type C2Topology, type JoroNodeData, type ServerNodeData, type ImplantNodeData } from '../../lib/c2Graph'
import { buildImplantMenu, type C2MenuHandlers } from '../../lib/c2Actions'

// Hidden handles: edges anchor to them but the Armitage-style map shows no ports.
const HANDLE_STYLE = { opacity: 0, width: 1, height: 1, border: 'none', background: 'transparent' } as const

function useHide(): (v: string) => string {
  const on = useStreamerStore((s) => s.enabled)
  return (v: string) => (on ? redactValue(v, 'host') : v)
}

function stripPort(addr: string): string {
  if (!addr) return ''
  const b = addr.lastIndexOf(']')
  if (b !== -1) {
    const c = addr.indexOf(':', b)
    return c !== -1 ? addr.slice(0, c) : addr
  }
  const last = addr.lastIndexOf(':')
  if (last !== -1 && last === addr.indexOf(':')) return addr.slice(0, last)
  return addr
}

function JoroNode({ data }: NodeProps) {
  const d = data as unknown as JoroNodeData
  const hide = useHide()
  const tone = d.connected ? 'border-accent text-accent' : 'border-content-muted text-content-muted'
  return (
    <div className={`bg-surface-input rounded-full border-2 ${tone} w-28 h-28 flex flex-col items-center justify-center gap-0.5`}>
      <Handle type="target" position={Position.Left} style={HANDLE_STYLE} />
      <Handle type="source" position={Position.Right} style={HANDLE_STYLE} />
      <Monitor size={22} />
      <span className="text-xs font-bold">JORO</span>
      {d.localHost && <span className="text-[9px] text-content-secondary truncate max-w-[92px]">{hide(d.localHost.hostname)}</span>}
      {d.localHost && <span className="text-[9px] text-content-muted truncate max-w-[92px]">{hide(d.localHost.ip)}</span>}
    </div>
  )
}

function ServerNode({ data }: NodeProps) {
  const d = data as unknown as ServerNodeData
  const hide = useHide()
  const tone = d.server === 'team' ? 'border-accent text-accent' : d.server === 'mythic' ? 'border-semantic-special text-semantic-special' : 'border-accent-secondary text-accent-secondary'
  return (
    <div className={`bg-surface-input rounded border-2 ${tone} px-2.5 py-1.5 w-40`}>
      <Handle type="target" position={Position.Left} style={HANDLE_STYLE} />
      <Handle type="source" position={Position.Right} style={HANDLE_STYLE} />
      <div className="flex items-center gap-1.5">
        <Server size={14} />
        <span className="text-xs font-bold tracking-wide">{d.label}</span>
      </div>
      <div className="text-[10px] text-content-muted truncate mt-0.5">{hide(d.sub)}</div>
    </div>
  )
}

// relAge renders a terse "last seen" age from an epoch-ms timestamp.
function relAge(ts?: number): string {
  if (!ts) return 'last known'
  const secs = Math.max(0, Math.round((Date.now() - ts) / 1000))
  if (secs < 60) return `last seen ${secs}s ago`
  const mins = Math.round(secs / 60)
  if (mins < 60) return `last seen ${mins}m ago`
  return `last seen ${Math.round(mins / 60)}h ago`
}

function ImplantNode({ data }: NodeProps) {
  const d = data as unknown as ImplantNodeData
  const hide = useHide()
  const s = d.session
  const stale = d.freshness === 'stale'
  const liveTone = d.kind === 'beacon' ? 'border-semantic-warning' : d.provider === 'mythic' ? 'border-semantic-special' : 'border-accent-secondary'
  // A dropped relay / retained node is drawn dimmed with a dashed muted border so it
  // reads as "last known" rather than a live implant.
  const tone = stale ? 'border-content-muted border-dashed' : liveTone
  const badge = d.broken ? 'DOWN' : d.kind === 'beacon' ? 'BCN' : d.kind === 'callback' ? 'AGT' : 'SES'
  const badgeTone = stale ? 'text-content-muted' : d.kind === 'beacon' ? 'text-semantic-warning' : d.provider === 'mythic' ? 'text-semantic-special' : 'text-accent-secondary'
  return (
    <div
      className={`bg-surface-input rounded border-2 ${tone} px-2 py-1.5 w-44 ${stale ? 'opacity-60' : ''}`}
      data-status={d.broken ? 'broken' : d.freshness}
    >
      <Handle type="target" position={Position.Left} style={HANDLE_STYLE} />
      <Handle type="source" position={Position.Right} style={HANDLE_STYLE} />
      <div className="flex items-center gap-1.5">
        <span className="text-content-primary shrink-0"><OsIcon os={s.os} size={14} /></span>
        <span className="text-xs font-semibold text-content-primary truncate">{hide(s.name || s.hostname)}</span>
        <span className={`ml-auto text-[9px] font-bold shrink-0 ${badgeTone}`}>{badge}</span>
      </div>
      {d.broken ? (
        <div className="text-[10px] text-content-muted truncate mt-0.5">Dropped relay · subtree still routed</div>
      ) : (
        <>
          <div className="text-[10px] text-content-secondary truncate mt-0.5">{hide(s.hostname)}</div>
          <div className="text-[10px] text-content-muted truncate">
            {stale ? relAge(s.lastSeen) : `${hide(stripPort(s.remoteAddress))} · ${s.os}/${s.arch}`}
          </div>
        </>
      )}
    </div>
  )
}

const NODE_TYPES = { joro: JoroNode, server: ServerNode, implant: ImplantNode }

interface C2GraphProps {
  topo: C2Topology
  handlers: C2MenuHandlers
}

// C2Graph renders the live C2 topology as an interactive React Flow canvas. It
// derives nodes/edges from the model (lib/c2Graph) each time the topology changes,
// preserving any positions the operator has dragged. Right-clicking an implant node
// opens the shared ContextMenu with the action set from lib/c2Actions.
export default function C2Graph({ topo, handlers }: C2GraphProps) {
  const model = useMemo(() => buildC2Graph(topo), [topo])
  const [nodes, setNodes, onNodesChange] = useNodesState(model.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(model.edges)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)

  // Re-seed on topology change, keeping dragged positions for nodes that persist.
  useEffect(() => {
    setNodes((cur) => {
      const prev = new Map(cur.map((n) => [n.id, n.position]))
      return model.nodes.map((n) => {
        const p = prev.get(n.id)
        return p ? { ...n, position: p } : n
      })
    })
    setEdges(model.edges)
  }, [model, setNodes, setEdges])

  return (
    <div className="joro-flow w-full h-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeContextMenu={(e, node) => {
          e.preventDefault()
          let items: MenuItem[]
          if (node.type === 'implant') {
            items = buildImplantMenu(node.data as unknown as ImplantNodeData, handlers)
          } else if (node.type === 'server') {
            const d = node.data as unknown as ServerNodeData
            items = [{ label: `Copy ${d.label.toLowerCase()} address`, onClick: () => handlers.copyText(d.sub) }]
          } else {
            const d = node.data as unknown as JoroNodeData
            const host = d.localHost ? `${d.localHost.hostname} ${d.localHost.ip}`.trim() : 'JORO'
            items = [{ label: 'Copy host', onClick: () => handlers.copyText(host) }]
          }
          setMenu({ x: e.clientX, y: e.clientY, items })
        }}
        onPaneContextMenu={(e) => { e.preventDefault(); setMenu(null) }}
        onPaneClick={() => setMenu(null)}
        fitView
        // Center the cluster with generous breathing room and never zoom past ~0.9
        // on load, so the default view reads as a map rather than a close-up.
        fitViewOptions={{ padding: 0.3, maxZoom: 0.9, minZoom: 0.2 }}
        minZoom={0.2}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
        nodesConnectable={false}
        deleteKeyCode={null}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  )
}
