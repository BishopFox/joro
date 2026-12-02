import ConsoleTabs from '../ConsoleTabs'
import { TeamChatBody } from './TeamChatWidget'

// TeamConsoleWidget is the bottom-bar widget that pins Team Chat as the leftmost
// tab and lets the operator open C2 session consoles alongside it. Right-click
// actions on the dashboard C2 map open/drive these console tabs, so the map doubles
// as an execution GUI without leaving the dashboard.
export default function TeamConsoleWidget() {
  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col">
      <ConsoleTabs leading={[{ key: 'chat', label: 'Team Chat', content: <TeamChatBody /> }]} />
    </div>
  )
}
