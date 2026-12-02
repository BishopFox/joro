import { Terminal, Play, Radar, Camera, Skull, Copy, Trash2 } from 'lucide-react'
import type { MenuItem } from '../components/ContextMenu'
import type { ImplantNodeData } from './c2Graph'
import { consoleKey, type ConsoleContext } from '../stores/executorStore'

// implantConsoleContext builds the console a node's actions target. Sliver sessions
// key by their id; Mythic callbacks key by display_id (the id the poller assigns).
export function implantConsoleContext(data: ImplantNodeData): ConsoleContext {
  const s = data.session
  return {
    key: consoleKey(data.provider, s.id),
    provider: data.provider,
    sessionId: s.id,
    isBeacon: data.kind === 'beacon',
    label: s.name || s.hostname || s.id,
  }
}

// Handlers are injected by the host (the dashboard widget or the Execute page) so
// each routes a node action's output to its own console surface.
export interface C2MenuHandlers {
  // Interact: open/focus a console bound to the node.
  interact: (ctx: ConsoleContext) => void
  // Run a one-off command against the node, output to its console.
  runCommand: (ctx: ConsoleContext, command: string) => void
  // Copy node metadata to the clipboard.
  copyText: (text: string) => void
  // Remove a retained (stale/broken) node from the map by its graph node id.
  removeNode: (nodeId: string) => void
}

// buildImplantMenu returns the right-click menu for a session/beacon/callback node.
// Verbs map to the existing REPL commands (Sliver names on Sliver, equivalents on
// Mythic); screenshot/kill differ by agent capability, so they are best-effort.
//
// A broken node (a dropped pivot relay kept only as a last-known ghost) has no live
// session to drive, so it offers only "Remove from map". A retained-but-real node
// (stale, could still return) keeps the full action set plus a remove option.
export function buildImplantMenu(data: ImplantNodeData, h: C2MenuHandlers): MenuItem[] {
  const ctx = implantConsoleContext(data)
  const s = data.session
  const isMythic = data.provider === 'mythic'

  const removeItem: MenuItem = {
    label: 'Remove from map',
    icon: <Trash2 size={13} />,
    onClick: () => h.removeNode(data.nodeId),
  }

  if (data.broken) {
    return [
      { label: 'Copy details', icon: <Copy size={13} />, onClick: () => h.copyText(`${s.name || ''} (dropped relay)`.trim()) },
      removeItem,
    ]
  }

  const items: MenuItem[] = [
    { label: 'Interact / open console', icon: <Terminal size={13} />, onClick: () => h.interact(ctx) },
    {
      label: 'Run command…',
      icon: <Play size={13} />,
      onClick: () => {
        const cmd = window.prompt(`Command for ${s.name || s.hostname || ctx.sessionId}:`)
        if (cmd && cmd.trim()) h.runCommand(ctx, cmd.trim())
      },
    },
    {
      label: 'Quick recon',
      icon: <Radar size={13} />,
      children: [
        { label: 'Processes (ps)', onClick: () => h.runCommand(ctx, 'ps') },
        { label: 'Current user (whoami)', onClick: () => h.runCommand(ctx, 'whoami') },
        { label: 'Interfaces (ifconfig)', onClick: () => h.runCommand(ctx, 'ifconfig') },
        { label: 'Connections (netstat)', onClick: () => h.runCommand(ctx, 'netstat') },
      ],
    },
    { label: 'Screenshot', icon: <Camera size={13} />, onClick: () => h.runCommand(ctx, 'screenshot') },
    { label: isMythic ? 'Kill (exit)' : 'Kill session', icon: <Skull size={13} />, onClick: () => h.runCommand(ctx, isMythic ? 'exit' : 'kill') },
    {
      label: 'Copy details',
      icon: <Copy size={13} />,
      onClick: () => h.copyText(`${s.name || ''} ${s.hostname} (${s.os}/${s.arch}) ${s.username} ${s.remoteAddress}`.trim()),
    },
  ]
  // A stale node may still return on its own; let the operator clear it manually too.
  if (data.freshness === 'stale') items.push(removeItem)
  return items
}
