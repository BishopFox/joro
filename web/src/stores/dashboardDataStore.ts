import { create } from 'zustand'
import type { CallbackInteraction, CallbackToken } from './callbackStore'
import type { XSSFire, XSSProbe } from './xssHunterStore'
import type { SliverSession, PivotPeer, CallbackEdge } from '../lib/c2Types'
import { mergeNodes, mergePeers } from '../lib/c2Retention'
import type { AutomationAudit } from '../lib/api'

// dashboardDataStore holds the data polled by useDashboardPolling on behalf of
// the dashboard widgets. It is a store rather than a React context so widgets
// subscribe with narrow selectors — a context value would re-render every
// widget (including the C2 map) on each 5s tick.
//
// Data already owned elsewhere is NOT duplicated here: flagged requests live in
// teamFlaggedStore (WS-fed), findings live in detectStore.

export interface HealthInfo {
  proxyPort: number
  uiPort: number
  bindAddr: string
  caPresent: boolean
  browserAvailable: boolean
  browserName: string
  requestCount: number
  activeProject: string
}

export interface SliverInfo {
  connected: boolean
  lhost: string
  lport: number
  sessions: SliverSession[]
  beacons: SliverSession[]
  // pivots are the attack-path peers between sessions/beacons, keyed on peerId.
  pivots: PivotPeer[]
}

export interface MythicInfo {
  connected: boolean
  url: string
  callbacks: SliverSession[]
  // edges are active p2p routes between callbacks (attack-path edges).
  edges: CallbackEdge[]
}

interface CallbackData {
  interactions: CallbackInteraction[]
  tokens: CallbackToken[]
  fires: XSSFire[]
  probes: XSSProbe[]
}

interface DashboardDataState extends CallbackData {
  mode: string
  localHost: { hostname: string; ip: string } | null
  sliver: SliverInfo
  mythic: MythicInfo
  health: HealthInfo | null
  // 'unavailable' means automation is off for this run, which the widget states
  // rather than sitting on a spinner. null is the distinct "not fetched yet".
  automationActivity: AutomationAudit | 'unavailable' | null

  setMode: (mode: string) => void
  setLocalHost: (h: { hostname: string; ip: string } | null) => void
  setCallbackData: (patch: Partial<CallbackData>) => void
  setSliver: (s: SliverInfo) => void
  setMythic: (m: Partial<MythicInfo>) => void
  setHealth: (h: HealthInfo) => void
  setAutomationActivity: (a: AutomationAudit | 'unavailable') => void
  /** Drops one retained (stale) node from the map by its graph node id. */
  removeC2Node: (nodeId: string) => void
}

const emptySliver: SliverInfo = {
  connected: false,
  lhost: '',
  lport: 0,
  sessions: [],
  beacons: [],
  pivots: [],
}

const emptyMythic: MythicInfo = { connected: false, url: '', callbacks: [], edges: [] }

export const useDashboardDataStore = create<DashboardDataState>((set) => ({
  mode: 'proxy',
  localHost: null,
  interactions: [],
  tokens: [],
  fires: [],
  probes: [],
  sliver: emptySliver,
  mythic: emptyMythic,
  health: null,
  automationActivity: null,

  setMode: (mode) => set({ mode }),
  setLocalHost: (localHost) => set({ localHost }),
  setCallbackData: (patch) => set(patch),
  // A healthy snapshot is merged over the retained topology so a session/beacon or
  // pivot relay that just dropped is kept 'stale' rather than vanishing (see
  // c2Retention). A disconnect clears the subtree outright — that whole-feed-down
  // case is not what retention is for.
  setSliver: (incoming) =>
    set((s) => {
      if (!incoming.connected) return { sliver: incoming }
      const now = Date.now()
      return {
        sliver: {
          ...incoming,
          sessions: mergeNodes(s.sliver.sessions, incoming.sessions, now),
          beacons: mergeNodes(s.sliver.beacons, incoming.beacons, now),
          pivots: mergePeers(s.sliver.pivots, incoming.pivots),
        },
      }
    }),
  setMythic: (m) =>
    set((s) => {
      if (m.connected === false) return { mythic: { ...s.mythic, ...m, callbacks: [], edges: [] } }
      const next = { ...s.mythic, ...m }
      if (m.callbacks) next.callbacks = mergeNodes(s.mythic.callbacks, m.callbacks, Date.now())
      return { mythic: next }
    }),
  setHealth: (health) => set({ health }),
  setAutomationActivity: (automationActivity) => set({ automationActivity }),
  // Node-id prefixes are kept in sync with c2Graph.ts's id scheme.
  removeC2Node: (nodeId) =>
    set((s) => {
      if (nodeId.startsWith('session-')) {
        const id = nodeId.slice('session-'.length)
        return {
          sliver: {
            ...s.sliver,
            sessions: s.sliver.sessions.filter((n) => n.id !== id),
            beacons: s.sliver.beacons.filter((n) => n.id !== id),
            pivots: s.sliver.pivots.filter((p) => p.sessionId !== id),
          },
        }
      }
      if (nodeId.startsWith('peer-')) {
        const peerId = nodeId.slice('peer-'.length)
        return { sliver: { ...s.sliver, pivots: s.sliver.pivots.filter((p) => p.peerId !== peerId) } }
      }
      if (nodeId.startsWith('mythic-cb-')) {
        const id = nodeId.slice('mythic-cb-'.length)
        return { mythic: { ...s.mythic, callbacks: s.mythic.callbacks.filter((n) => n.id !== id) } }
      }
      return {}
    }),
}))
