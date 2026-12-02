import { useEffect } from 'react'
import { api } from './api'
import { onMythicEvent } from './ws'
import type { SliverSession } from './c2Types'
import { useDashboardDataStore } from '../stores/dashboardDataStore'

// c2Poll is a bounded, self-contained poll of the Sliver/Mythic topology for pages
// that show the C2 map but are NOT the dashboard (the Execute tab). It is NOT the
// dashboard's widget-polling loop (useDashboardPolling) — that single loop stays the
// only place dashboard widgets poll. This one runs only while its page is mounted
// and a C2 provider is connected, writing into the same dashboardDataStore the map
// reads, so the two never run at once for the same surface.

const C2_POLL_INTERVAL = 5000

function mapCallback(cb: { display_id: number; payload_type: string; host: string; os: string; architecture: string; ip: string; user: string }): SliverSession {
  return {
    id: String(cb.display_id),
    name: cb.payload_type,
    hostname: cb.host,
    os: cb.os,
    arch: cb.architecture,
    remoteAddress: cb.ip,
    transport: cb.payload_type,
    username: cb.user,
  }
}

async function refreshSliver() {
  const setSliver = useDashboardDataStore.getState().setSliver
  let status: { connected: boolean; lhost?: string; lport?: number }
  try {
    status = await api.sliverStatus()
  } catch {
    return
  }
  if (!status.connected) {
    setSliver({ connected: false, lhost: '', lport: 0, sessions: [], beacons: [], pivots: [] })
    return
  }
  const base = { connected: true, lhost: status.lhost || '', lport: status.lport || 0 }
  try {
    const res = await api.sliverSessions()
    setSliver({ ...base, sessions: res.sessions || [], beacons: res.beacons || [], pivots: res.pivots || [] })
  } catch {
    // Transient blip: leave the retained topology exactly as-is rather than
    // re-submitting it, which would flip stale nodes back to 'current' for a tick.
  }
}

async function refreshMythic() {
  const setMythic = useDashboardDataStore.getState().setMythic
  let status: { connected: boolean; url?: string }
  try {
    status = await api.mythicStatus()
  } catch {
    return
  }
  if (!status.connected) {
    setMythic({ connected: false, url: '', callbacks: [], edges: [] })
    return
  }
  setMythic({ connected: true, url: status.url || '' })
  try {
    const res = await api.mythicCallbacks()
    setMythic({ callbacks: (res.callbacks || []).map(mapCallback), edges: res.edges || [] })
  } catch {
    // keep prior callbacks on a transient failure
  }
}

// useC2Topology polls the C2 topology into dashboardDataStore while enabled.
export function useC2Topology(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let alive = true
    const tick = () => {
      if (!alive) return
      refreshSliver()
      refreshMythic()
    }
    tick()
    const id = setInterval(tick, C2_POLL_INTERVAL)
    const off = onMythicEvent((ev) => {
      if (ev.eventType === 'callback-new') refreshMythic()
    })
    return () => {
      alive = false
      clearInterval(id)
      off()
    }
  }, [enabled])
}
