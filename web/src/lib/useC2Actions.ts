import { useMemo } from 'react'
import { useExecutorStore } from '../stores/executorStore'
import { useToastStore } from '../stores/toastStore'
import { useDashboardDataStore } from '../stores/dashboardDataStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useTeamConnectionStore } from '../stores/teamConnectionStore'
import { dispatchCommand, consolePrompt } from './c2Console'
import type { C2MenuHandlers } from './c2Actions'
import type { C2Topology } from './c2Graph'

// useC2Topo builds the C2 map topology from the polled dashboard data, so the
// dashboard widget and the Execute-page map render the same graph from one source.
export function useC2Topo(): C2Topology {
  const localHost = useDashboardDataStore((s) => s.localHost)
  const sliver = useDashboardDataStore((s) => s.sliver)
  const mythic = useDashboardDataStore((s) => s.mythic)
  const listenerUrl = useSettingsStore((s) => s.settings?.listenerUrl)
  const teamConn = useTeamConnectionStore((s) => s.state)

  return useMemo<C2Topology>(
    () => ({
      localHost: localHost || undefined,
      connected: listenerUrl ? teamConn === 'connected' : true,
      teamServer: listenerUrl ? { url: listenerUrl } : undefined,
      sliverServer: sliver.connected ? { lhost: sliver.lhost, lport: sliver.lport } : undefined,
      mythicServer: mythic.connected ? { url: mythic.url } : undefined,
      sessions: sliver.sessions,
      beacons: sliver.beacons,
      callbacks: mythic.callbacks,
      pivots: sliver.pivots,
      mythicEdges: mythic.edges,
    }),
    [localHost, listenerUrl, teamConn, sliver, mythic],
  )
}

// useC2MenuHandlers wires the C2 map's node actions to the console registry: an
// action opens (and focuses) a session console and runs commands into it. Both the
// dashboard map and the Execute-page map use the same handlers, so a right-click
// behaves identically wherever the map is shown.
export function useC2MenuHandlers(): C2MenuHandlers {
  const openConsole = useExecutorStore((s) => s.openConsole)
  const appendOutput = useExecutorStore((s) => s.appendOutput)
  const removeC2Node = useDashboardDataStore((s) => s.removeC2Node)

  return useMemo<C2MenuHandlers>(() => ({
    interact: (ctx) => openConsole(ctx),
    runCommand: (ctx, command) => {
      openConsole(ctx)
      appendOutput(ctx.key, { type: 'cmd', text: `${consolePrompt(ctx, '')}${command}` })
      dispatchCommand(ctx, command).catch((e) => appendOutput(ctx.key, { type: 'err', text: String(e) }))
    },
    copyText: (text) => {
      navigator.clipboard?.writeText(text).then(
        () => useToastStore.getState().addToast('Copied node details', 'info'),
        () => useToastStore.getState().addToast('Clipboard unavailable', 'error'),
      )
    },
    removeNode: (nodeId) => removeC2Node(nodeId),
  }), [openConsole, appendOutput, removeC2Node])
}
