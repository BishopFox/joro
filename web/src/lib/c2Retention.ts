// c2Retention — the "last known" layer for the C2 map, modeled on sliver-gui's
// topology freshness. Each poll returns only what the C2 server currently reports;
// a node that drops out while the feed is still healthy would otherwise just vanish
// (or, for a pivot relay, its subtree would silently re-root to the server). These
// pure merges carry such nodes forward tagged 'stale' so the map keeps showing them
// — badged, until they return (back to 'current') or the operator removes them.
//
// Retention is applied only while connected: a full disconnect is handled by the
// caller clearing the snapshot, not by marking every node stale (that whole-feed
// case is the caller's concern; here we only bridge individual drops).

import type { SliverSession, PivotPeer } from './c2Types'

// A safety cap so a churny engagement can't grow the stale set without bound. The
// oldest-seen stale nodes are dropped first; live nodes are never capped.
const MAX_STALE_NODES = 64

// mergeNodes folds a fresh snapshot of id-keyed nodes (sessions, beacons, callbacks)
// over the retained set: everything in `next` is 'current'; anything retained but no
// longer present stays, tagged 'stale', keeping its last-known data and lastSeen.
export function mergeNodes(prev: SliverSession[], next: SliverSession[], now: number): SliverSession[] {
  const nextIds = new Set(next.map((n) => n.id))
  const current: SliverSession[] = next.map((n) => ({ ...n, freshness: 'current', lastSeen: now }))

  const retained = prev
    .filter((p) => !nextIds.has(p.id))
    .map((p): SliverSession => ({ ...p, freshness: 'stale' }))
    // Oldest last-seen first, so the cap below drops the stalest.
    .sort((a, b) => (a.lastSeen ?? 0) - (b.lastSeen ?? 0))

  const capped = retained.length > MAX_STALE_NODES ? retained.slice(retained.length - MAX_STALE_NODES) : retained
  return [...current, ...capped]
}

// mergePeers folds a fresh pivot-graph snapshot over the retained peers. A peer that
// has dropped out is kept ONLY while something in the new snapshot still pivots
// through it (its peerId is still some live peer's parent) — so a dead relay lingers
// exactly as long as it has a visible child, then falls away on its own. The stale
// peer KEEPS its last-known sessionId, so the graph can still rejoin it to a retained
// (also-stale) session node; the staleness itself is carried on freshness.
export function mergePeers(prev: PivotPeer[], next: PivotPeer[]): PivotPeer[] {
  const nextIds = new Set(next.map((p) => p.peerId))
  const current: PivotPeer[] = next.map((p) => ({ ...p, freshness: 'current' }))

  const referencedParents = new Set(
    next.map((p) => p.parentPeerId).filter((id): id is string => !!id),
  )
  const retained: PivotPeer[] = prev
    .filter((p) => !nextIds.has(p.peerId) && referencedParents.has(p.peerId))
    .map((p) => ({ ...p, freshness: 'stale' }))

  return [...current, ...retained]
}
