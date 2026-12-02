// c2Graph.ts — the model layer for the C2 attack-path map (mirrors lib/flowGraph.ts
// for the automation canvas). It turns the live C2 topology into React Flow
// nodes/edges with a hand-rolled hierarchical layout. No layout library: the graph
// is a shallow tree (JORO -> servers -> implants -> pivoted implants), so a simple
// tidy-tree pass places it. The C2Graph view derives its nodes from this every
// render and folds drag positions back in, so this stays pure.
//
// Pivots are keyed on peerId (like sliver-gui's normalizePivotTopology and the Go
// decode): a peer and its parent are both identified by peerId, so an edge resolves
// without any cross-message join. A relay that has dropped its session is still
// placed — via its retained session node when one survives, else a synthetic "broken"
// ghost node — so its subtree keeps its real shape instead of snapping to the server.

import type { Node, Edge } from '@xyflow/react'
import type { SliverSession, PivotPeer, CallbackEdge, NodeFreshness } from './c2Types'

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
  // freshness: 'current' is in the latest snapshot; 'stale' is retained-but-gone.
  freshness: NodeFreshness
  // broken: a dropped pivot relay kept alive only because something still pivots
  // through it (a synthetic ghost, no live session to interact with).
  broken: boolean
  // nodeId: this node's graph id, so a right-click action (e.g. remove) can address it.
  nodeId: string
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
  pivots: PivotPeer[]
  mythicEdges: CallbackEdge[]
}

const COL = 240 // horizontal gap between depth levels
const ROW = 96 // vertical gap between sibling leaves

const EDGE_STYLE_ACTIVE = { stroke: 'var(--color-accent-secondary)' }
// A dropped/retained link is dimmed and dashed so it reads as "last known" rather
// than a live route.
const EDGE_STYLE_STALE = { stroke: 'var(--color-content-muted)', strokeDasharray: '4 4' }

// Node-id prefixes. Kept in sync with dashboardDataStore.removeC2Node, which parses
// them to drop a retained node.
const SESSION_PREFIX = 'session-'
const PEER_PREFIX = 'peer-'
const MYTHIC_PREFIX = 'mythic-cb-'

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

  // Sliver sessions + beacons, placed by the peerId-keyed pivot tree. A session that
  // is a pivot child hangs off its parent implant (or a ghost of a dropped relay)
  // instead of the server, so the edge shows the real route.
  if (topo.sliverServer) {
    const peerById = new Map<string, PivotPeer>()
    const sessionByPeer = new Map<string, string>() // peerId -> sessionId
    const peerBySession = new Map<string, string>() // sessionId -> peerId
    const parentOfPeer = new Map<string, string>() // peerId -> parentPeerId
    const referencedParents = new Set<string>()
    for (const p of topo.pivots) {
      peerById.set(p.peerId, p)
      if (p.parentPeerId) {
        parentOfPeer.set(p.peerId, p.parentPeerId)
        referencedParents.add(p.parentPeerId)
      }
      if (p.sessionId) {
        sessionByPeer.set(p.peerId, p.sessionId)
        peerBySession.set(p.sessionId, p.peerId)
      }
    }

    // Session ids with a node on the map (live OR retained-stale — both are drawn).
    const sessionIds = new Set<string>([...topo.sessions, ...topo.beacons].map((s) => s.id))

    // The graph node id a peer resolves to: its (live/retained) session node when one
    // exists, else a ghost node when we still know the peer, else null (root at server).
    const peerNodeId = (peerId: string): string | null => {
      const sid = sessionByPeer.get(peerId)
      if (sid && sessionIds.has(sid)) return `${SESSION_PREFIX}${sid}`
      return peerById.has(peerId) ? `${PEER_PREFIX}${peerId}` : null
    }

    // A session's parent node: through its peer's parent, falling back to the server.
    const parentNodeIdForSession = (sid: string): string => {
      const peerId = peerBySession.get(sid)
      const parentPeer = peerId != null ? parentOfPeer.get(peerId) : undefined
      if (!parentPeer) return 'sliver'
      return peerNodeId(parentPeer) ?? 'sliver'
    }

    const addSliver = (s: SliverSession, kind: ImplantKind) => {
      const id = `${SESSION_PREFIX}${s.id}`
      const parentId = parentNodeIdForSession(s.id)
      nodes.push({
        id,
        type: 'implant',
        position: { x: 0, y: 0 },
        data: {
          session: s,
          kind,
          provider: 'sliver',
          pivoted: parentId !== 'sliver',
          freshness: s.freshness ?? 'current',
          broken: false,
          nodeId: id,
        } satisfies ImplantNodeData,
      })
      addChild(parentId, id)
    }
    for (const s of topo.sessions) addSliver(s, 'session')
    for (const b of topo.beacons) addSliver(b, 'beacon')

    // Ghost nodes for dropped relays: a pivot peer with no session node of its own that
    // is still referenced as a parent. Rendered as a dimmed, broken implant from its
    // last-known name, so its children keep a real parent instead of jumping to root.
    for (const p of topo.pivots) {
      const sid = sessionByPeer.get(p.peerId)
      if (sid && sessionIds.has(sid)) continue // has a (live/retained) session node already
      if (!referencedParents.has(p.peerId)) continue // nothing hangs off it; nothing to show
      const id = `${PEER_PREFIX}${p.peerId}`
      const parentPeer = parentOfPeer.get(p.peerId)
      const parentId = parentPeer ? (peerNodeId(parentPeer) ?? 'sliver') : 'sliver'
      const ghost: SliverSession = {
        id: p.peerId,
        name: p.name || `peer ${p.peerId}`,
        hostname: p.name || '',
        os: '',
        arch: '',
        remoteAddress: '',
        transport: '',
        username: '',
      }
      nodes.push({
        id,
        type: 'implant',
        position: { x: 0, y: 0 },
        data: {
          session: ghost,
          kind: 'session',
          provider: 'sliver',
          pivoted: parentId !== 'sliver',
          freshness: 'stale',
          broken: true,
          nodeId: id,
        } satisfies ImplantNodeData,
      })
      addChild(parentId, id)
    }
  }

  // Mythic callbacks; a callback that is an edge destination hangs off its source.
  if (topo.mythicServer) {
    const edgeParent: Record<string, string> = {} // destDisplayId -> sourceDisplayId (as strings)
    for (const e of topo.mythicEdges) edgeParent[String(e.destDisplayId)] = String(e.sourceDisplayId)

    for (const cb of topo.callbacks) {
      const id = `${MYTHIC_PREFIX}${cb.id}`
      const srcId = edgeParent[cb.id]
      const pivoted = Boolean(srcId)
      nodes.push({
        id,
        type: 'implant',
        position: { x: 0, y: 0 },
        data: {
          session: cb,
          kind: 'callback',
          provider: 'mythic',
          pivoted,
          freshness: cb.freshness ?? 'current',
          broken: false,
          nodeId: id,
        } satisfies ImplantNodeData,
      })
      addChild(pivoted ? `${MYTHIC_PREFIX}${srcId}` : 'mythic', id)
    }
  }

  // Edges follow the parent map. Only emit an edge when both endpoints exist (a
  // pivot parent that is not on the map falls back to its server).
  const nodeIds = new Set(nodes.map((n) => n.id))
  const staleNode = new Map(nodes.map((n) => [n.id, (n.data as { freshness?: NodeFreshness }).freshness === 'stale']))
  for (const n of nodes) {
    let p = parent[n.id]
    if (p && !nodeIds.has(p)) {
      // Parent missing (rolled over with no ghost): reattach to the server so the node
      // still shows rather than vanishing.
      p = n.type === 'implant' ? ((n.data as ImplantNodeData).provider === 'mythic' ? 'mythic' : 'sliver') : p
      if (p && nodeIds.has(p)) { parent[n.id] = p; children[p] = (children[p] ?? []).filter((c) => c !== n.id); children[p].push(n.id) }
    }
    const pp = parent[n.id]
    if (!pp || !nodeIds.has(pp)) continue
    // A link touching a stale/ghost endpoint reads as "last known": dimmed + dashed.
    const stale = staleNode.get(pp) || staleNode.get(n.id)
    edges.push({
      id: `${pp}->${n.id}`,
      source: pp,
      target: n.id,
      animated: !stale,
      style: stale ? EDGE_STYLE_STALE : EDGE_STYLE_ACTIVE,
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
