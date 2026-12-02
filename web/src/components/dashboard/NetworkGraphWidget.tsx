import C2Graph from '../c2/C2Graph'
import DashboardPanel from '../DashboardPanel'
import { useC2MenuHandlers, useC2Topo } from '../../lib/useC2Actions'

// NetworkGraphWidget adapts the polled dashboard data onto the interactive C2 map.
// Right-click actions on an implant open/drive a session console in the bar's
// Team Chat + consoles widget, so the dashboard map doubles as an execution GUI.
export default function NetworkGraphWidget() {
  const topo = useC2Topo()
  const handlers = useC2MenuHandlers()

  return (
    <DashboardPanel title="Network Graph" bodyClassName="flex-1 min-h-0">
      <C2Graph topo={topo} handlers={handlers} />
    </DashboardPanel>
  )
}
