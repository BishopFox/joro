// Shared C2 topology types for the network / attack-path map.
//
// Kept in lib (not a component) so the dashboard data store, the polling loop and
// the graph view all depend on it without importing a component. These shapes
// mirror the JSON the Sliver/Mythic API handlers return.

// Freshness mirrors sliver-gui's topology freshness: 'current' is in the latest
// snapshot; 'stale' is a node/peer we have retained from a prior snapshot because
// it dropped out while the feed was still healthy (a lost session, or a pivot relay
// that went down). A stale node is kept on the map, badged, until it returns or the
// operator removes it. Nodes carried straight off the API are 'current' by default.
export type NodeFreshness = 'current' | 'stale'

export interface SliverSession {
  id: string
  name: string
  hostname: string
  os: string
  arch: string
  remoteAddress: string
  transport: string
  username: string
  // Retention metadata, filled by the store's merge (absent on the raw API shape).
  freshness?: NodeFreshness
  lastSeen?: number
}

// PivotPeer is one node of the Sliver pivot (attack-path) graph, keyed on peerId
// exactly like the backend decode and sliver-gui's normalizePivotTopology. The id
// space is self-consistent: a peer and its parent are both identified by peerId, so
// resolving an edge never needs a cross-message join. sessionId is the peer's live
// Session.ID when the server resolves it, and absent when it does not — a dropped
// relay still appears here with its peerId so its subtree keeps a parent to hang on.
export interface PivotPeer {
  // peerId is a decimal string, not a number: a Sliver peer id is a full int64 and
  // would lose precision as a JS number past 2^53 (the backend emits it as a string).
  peerId: string
  // Absent means the peer is rooted at the Sliver server (a direct session).
  parentPeerId?: string
  sessionId?: string
  // name is the entry's display name (or session name) — the label for a relay that
  // has dropped its session and would otherwise render as a bare peer id.
  name?: string
  freshness?: NodeFreshness
}

// CallbackEdge is one active p2p route between two Mythic callbacks, addressed by
// display_id. The graph maps these onto callback nodes whose id is the stringified
// display_id.
export interface CallbackEdge {
  sourceDisplayId: number
  destDisplayId: number
  profile?: string
}
