// The theme catalog, shared by the Settings appearance picker and the command
// palette. A theme is a CSS file under themes/ that defines every --color-* token
// under its [data-theme] selector; applying one is just swapping that attribute
// and remembering the choice. main.tsx reads the same localStorage key before
// React mounts, so a reload paints the chosen theme on the first frame.

export interface ThemeEntry {
  value: string
  label: string
}

export const THEMES: ThemeEntry[] = [
  { value: 'aomori', label: 'Aomori' },
  { value: 'bishop-fox', label: 'Bishop Fox' },
  { value: 'earth', label: 'Earth' },
  { value: 'fukuoka', label: 'Fukuoka' },
  { value: 'hirosaki', label: 'Hirosaki' },
  { value: 'hotdogstand', label: 'Hot Dog Stand' },
  { value: 'miami', label: 'Miami' },
  { value: 'midori', label: 'Midori' },
  { value: 'mirai', label: 'Mirai' },
  { value: 'morioka', label: 'Morioka' },
  { value: 'nagoya', label: 'Nagoya' },
  { value: 'nambu', label: 'Nambu' },
  { value: 'okinawa', label: 'Okinawa' },
  { value: 'osaka', label: 'Osaka' },
  { value: 'purple', label: 'Purple' },
  { value: 'sendai', label: 'Sendai' },
  { value: 'takara', label: 'Takara' },
  { value: 'tokyo', label: 'Tokyo' },
]

export const THEME_STORAGE_KEY = 'joro-theme'

/** applyTheme swaps the document attribute and remembers the choice. Returns the
 *  name applied so a caller can keep local state in step. */
export function applyTheme(name: string): string {
  document.documentElement.setAttribute('data-theme', name)
  try {
    localStorage.setItem(THEME_STORAGE_KEY, name)
  } catch {
    /* ignore quota / privacy-mode failures */
  }
  return name
}
