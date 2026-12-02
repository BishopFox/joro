// Shared C2 topology types for the network / attack-path map.
//
// Kept in lib (not a component) so the dashboard data store, the polling loop and
// the graph view all depend on it without importing a component. These shapes
// mirror the JSON the Sliver/Mythic API handlers return.

export interface SliverSession {
  id: string
  name: string
  hostname: string
  os: string
  arch: string
  remoteAddress: string
  transport: string
  username: string
  // peerId is the Sliver pivot-peer id; 0/absent when the node is not a pivot peer.
  peerId?: number
}

// PivotEdge is one parent->child attack-path edge between two Sliver sessions,
// addressed by session id (matches SliverSession.id).
export interface PivotEdge {
  parentId: string
  childId: string
}

// CallbackEdge is one active p2p route between two Mythic callbacks, addressed by
// display_id. The graph maps these onto callback nodes whose id is the stringified
// display_id.
export interface CallbackEdge {
  sourceDisplayId: number
  destDisplayId: number
  profile?: string
}
