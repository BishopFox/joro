import { Monitor } from 'lucide-react'

// OsIcon renders a small platform mark for an implant. These are hand-drawn SVG
// paths (the sanctioned icon exception for OS marks — see CLAUDE.md), wrapped in a
// standalone <svg> so they embed in HTML nodes as well as inside an SVG canvas.
// Fill is currentColor so a semantic text class tints the icon.
export function OsIcon({ os, size = 14 }: { os: string; size?: number }) {
  const lower = (os || '').toLowerCase()

  if (lower.includes('windows') || lower.includes('win')) {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M0 2.2L6.5 1.4V7.5H0V2.2Z" />
        <path d="M7.3 1.3L16 0V7.5H7.3V1.3Z" />
        <path d="M0 8.5H6.5V14.6L0 13.8V8.5Z" />
        <path d="M7.3 8.5H16V16L7.3 14.7V8.5Z" />
      </svg>
    )
  }

  if (lower.includes('linux')) {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <ellipse cx="8" cy="4" rx="3.5" ry="3.5" />
        <circle cx="6.5" cy="3.2" r="0.8" fill="var(--color-surface-card)" />
        <circle cx="9.5" cy="3.2" r="0.8" fill="var(--color-surface-card)" />
        <path d="M5 7C5 7 3 10 3 12C3 14 5 16 8 16C11 16 13 14 13 12C13 10 11 7 11 7Z" />
      </svg>
    )
  }

  if (lower.includes('darwin') || lower.includes('mac') || lower.includes('osx')) {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M12.2 8.4C12.1 6.2 14 5.1 14.1 5C13 3.4 11.2 3.2 10.6 3.1C9.1 3 7.7 4 7 4C6.2 4 5 3.2 3.8 3.2C2.2 3.2 0.7 4.2 0 5.8C-1.2 9 0.3 13.9 1.8 16C2.5 17 3.4 18.1 4.5 18.1C5.6 18 6 17.4 7.3 17.4C8.6 17.4 9 18.1 10.1 18C11.2 18 12 17 12.7 16C13.5 14.8 13.8 13.7 13.8 13.6C13.8 13.6 12.3 13 12.2 8.4Z" transform="translate(1,-2) scale(0.85)" />
      </svg>
    )
  }

  return <Monitor size={size} />
}
