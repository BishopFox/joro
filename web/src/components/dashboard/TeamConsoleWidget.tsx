import ConsoleTabs from '../ConsoleTabs'
import { useSlotChrome } from '../DashboardPanel'
import { TeamChatBody } from './TeamChatWidget'

// TeamConsoleWidget pins Team Chat as the leftmost tab and lets the operator open C2
// session consoles alongside it. Right-click actions on the dashboard C2 map open/drive
// these console tabs, so the map doubles as an execution GUI without leaving the page.
//
// Unlike most widgets it supplies its own outer element rather than DashboardPanel (it
// has no title bar — the console tabs are its header), so it applies the slot chrome
// itself: a bordered card in a grid pane, a bare flex child in the bottom bar.
export default function TeamConsoleWidget() {
  const chrome = useSlotChrome()
  return (
    <div className={chrome.outer}>
      <ConsoleTabs leading={[{ key: 'chat', label: 'Team Chat', content: <TeamChatBody /> }]} />
    </div>
  )
}
