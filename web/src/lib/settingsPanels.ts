// The Settings panels, by id. Settings.tsx renders the left rail (with icons) and
// the URL carries the chosen panel as ?panel=<id>, so a panel is deep-linkable and
// back-button-safe and the command palette can jump straight to one. This list is
// the id/label source both sides share.

export type SettingsPanel =
  | 'general'
  | 'appearance'
  | 'project'
  | 'testing'
  | 'plugins'
  | 'automation'
  | 'webhooks'
  | 'feeds'

export const SETTINGS_PANELS: { id: SettingsPanel; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'project', label: 'Project' },
  { id: 'testing', label: 'Testing Browser' },
  { id: 'plugins', label: 'Plugins' },
  { id: 'automation', label: 'Automation' },
  { id: 'webhooks', label: 'Webhooks' },
  { id: 'feeds', label: 'Threat Feeds' },
]

const VALID = new Set(SETTINGS_PANELS.map((p) => p.id))

/** Narrows an arbitrary ?panel= value to a known panel, or undefined. */
export function asSettingsPanel(raw: string | null | undefined): SettingsPanel | undefined {
  return raw && VALID.has(raw as SettingsPanel) ? (raw as SettingsPanel) : undefined
}
