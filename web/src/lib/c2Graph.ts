// c2Graph.ts — the model layer for the C2 attack-path map (mirrors lib/flowGraph.ts
// for the automation canvas). It turns the live C2 topology into React Flow
// nodes/edges with a hand-rolled hierarchical layout. No layout library: the graph
// is a shallow tree (JORO -> servers -> implants -> pivoted implants), so a simple
// tidy-tree pass places it. The C2Graph view derives its nodes from this every
// render and folds drag positions back in, so this stays pure.

import type { Node, Edge } from '@xyflow/react'
import type { SliverSession, PivotEdge, CallbackEdge } from './c2Types'

export type ImplantKind = 'session' | 'beacon' | 'callback'
export type C2Provider = 'sliver' | 'mythic'

export interface JoroNodeData {
  localHost?: { hostname: string; ip: string }
  connected: boolean
  [key: string]: unknown
}

export interface ServerNodeData {
  server: 'team' | 'sliver' | 'mythic'
  label: string
  sub: string
  [key: string]: unknown
}

export interface ImplantNodeData {
  session: SliverSession
  kind: ImplantKind
  provider: C2Provider
  pivoted: boolean
  [key: string]: unknown
}

export interface C2Topology {
  localHost?: { hostname: string; ip: string }
  connected: boolean
  teamServer?: { url: string }
  sliverServer?: { lhost: string; lport: number }
  mythicServer?: { url: string }
  sessions: SliverSession[]
  beacons: SliverSession[]
  callbacks: SliverSession[]
  pivots: PivotEdge[]
  mythicEdges: CallbackEdge[]
}

const COL = 240 // horizontal gap between depth levels
const ROW = 96 // vertical gap between sibling leaves

const EDGE_STYLE_ACTIVE = { stroke: 'var(--color-accent-secondary)' }

function stripScheme(url: string): string {
  return url.replace(/^https?:\/\//, '')
}

// buildC2Graph is the single entry point: topology in, React Flow model out.
export function buildC2Graph(topo: C2Topology): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = []
  const edges: Edge[] = []

  // Parent map (node id -> parent node id) drives both edges and layout.
  const parent: Record<string, string> = {}
  const children: Record<string, string[]> = {}
  const addChild = (p: string, c: string) => {
    parent[c] = p
    ;(children[p] ??= []).push(c)
  }

  // JORO root + servers.
  nodes.push({ id: 'joro', type: 'joro', position: { x: 0, y: 0 }, data: { localHost: topo.localHost, connected: topo.connected } satisfies JoroNodeData })

  if (topo.teamServer) {
    nodes.push({ id: 'team', type: 'server', position: { x: 0, y: 0 }, data: { server: 'team', label: 'TEAMSERVER', sub: stripScheme(topo.teamServer.url) } satisfies ServerNodeData })
    addChild('joro', 'team')
  }
  if (topo.sliverServer) {
    nodes.push({ id: 'sliver', type: 'server', position: { x: 0, y: 0 }, data: { server: 'sliver', label: 'SLIVER', sub: `${topo.sliverServer.lhost}:${topo.sliverServer.lport}` } satisfies ServerNodeData })
    addChild('joro', 'sliver')
  }
  if (topo.mythicServer) {
    nodes.push({ id: 'mythic', type: 'server', position: { x: 0, y: 0 }, data: { server: 'mythic', label: 'MYTHIC', sub: stripScheme(topo.mythicServer.url) } satisfies ServerNodeData })
    addChild('joro', 'mythic')
  }

  // Sliver sessions + beacons. A session that is a pivot child hangs off its parent
  // implant instead of the server, so the edge shows the real route.
  if (topo.sliverServer) {
    const pivotParent: Record<string, string> = {} // childSessionId -> parentSessionId
    for (const e of topo.pivots) pivotParent[e.childId] = e.parentId

    const addSliver = (s: SliverSession, kind: ImplantKind) => {
      const id = `session-${s.id}`
      const parentSessionId = pivotParent[s.id]
      const pivoted = Boolean(parentSessionId)
      nodes.push({ id, type: 'implant', position: { x: 0, y: 0 }, data: { session: s, kind, provider: 'sliver', pivoted } satisfies ImplantNodeData })
      addChild(pivoted ? `session-${parentSessionId}` : 'sliver', id)
    }
    for (const s of topo.sessions) addSliver(s, 'session')
    for (const b of topo.beacons) addSliver(b, 'beacon')
  }

  // Mythic callbacks; a callback that is an edge destination hangs off its source.
  if (topo.mythicServer) {
    const edgeParent: Record<string, string> = {} // destDisplayId -> sourceDisplayId (as strings)
    for (const e of topo.mythicEdges) edgeParent[String(e.destDisplayId)] = String(e.sourceDisplayId)

    for (const cb of topo.callbacks) {
      const id = `mythic-cb-${cb.id}`
      const srcId = edgeParent[cb.id]
      const pivoted = Boolean(srcId)
      nodes.push({ id, type: 'implant', position: { x: 0, y: 0 }, data: { session: cb, kind: 'callback', provider: 'mythic', pivoted } satisfies ImplantNodeData })
      addChild(pivoted ? `mythic-cb-${srcId}` : 'mythic', id)
    }
  }

  // Edges follow the parent map. Only emit an edge when both endpoints exist (a
  // pivot parent that is not in the current session list falls back to its server).
  const nodeIds = new Set(nodes.map((n) => n.id))
  for (const n of nodes) {
    let p = parent[n.id]
    if (p && !nodeIds.has(p)) {
      // Parent session missing (rolled over): reattach to the server so the node
      // still shows rather than vanishing.
      p = n.type === 'implant' ? ((n.data as ImplantNodeData).provider === 'mythic' ? 'mythic' : 'sliver') : p
      if (p && nodeIds.has(p)) { parent[n.id] = p; children[p] = (children[p] ?? []).filter((c) => c !== n.id); children[p].push(n.id) }
    }
    const pp = parent[n.id]
    if (!pp || !nodeIds.has(pp)) continue
    edges.push({
      id: `${pp}->${n.id}`,
      source: pp,
      target: n.id,
      animated: true,
      style: EDGE_STYLE_ACTIVE,
    })
  }

  // Tidy-tree layout: x by depth, y by leaf order with parents centered on children.
  let nextLeaf = 0
  const place = (id: string, depth: number): number => {
    const kids = children[id] ?? []
    const x = depth * COL
    let y: number
    if (kids.length === 0) {
      y = nextLeaf * ROW
      nextLeaf++
    } else {
      const ys = kids.map((k) => place(k, depth + 1))
      y = (ys[0] + ys[ys.length - 1]) / 2
    }
    const node = nodes.find((n) => n.id === id)
    if (node) node.position = { x, y }
    return y
  }
  place('joro', 0)

  return { nodes, edges }
}
