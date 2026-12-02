import { create } from 'zustand'
import type { ExecProviderInfo, PluginProviderStatus } from '../lib/api'

export interface OutputLine {
  type: 'cmd' | 'out' | 'err'
  text: string
}

// A console is one terminal buffer. The Execute-page provider terminals key by the
// bare provider string (sessionId ''), which drives the server-side active session.
// Session-bound consoles (opened from the C2 map) key by `${provider}:${sessionId}`
// and target that session directly, so several can run concurrently.
export interface ConsoleContext {
  key: string
  provider: string // 'webshell' | 'sliver' | 'mythic' | plugin name
  sessionId: string // '' => page terminal (uses server-side active session)
  isBeacon?: boolean // sliver only: targets a beacon rather than a session
  label: string // tab label (session/callback name, or provider label)
}

// consoleKey is the single place the buffer-key convention lives.
export function consoleKey(provider: string, sessionId: string): string {
  return sessionId ? `${provider}:${sessionId}` : provider
}

const MAX_HISTORY = 100

interface ExecutorState {
  execMode: string
  providers: ExecProviderInfo[]
  target: string
  webshell: string
  authKey: string
  configText: string
  sliverConnected: boolean
  activeSessionName: string
  mythicUrl: string
  mythicUsername: string
  mythicPassword: string
  mythicApiToken: string
  mythicConnected: boolean
  activeCallbackName: string
  pluginStatus: Record<string, PluginProviderStatus>
  pluginConfigValues: Record<string, Record<string, string>>
  // Buffers are keyed by console key (see consoleKey): the bare provider for page
  // terminals, `${provider}:${sessionId}` for session consoles.
  outputByMode: Record<string, OutputLine[]>
  historyByMode: Record<string, string[]>
  commandByMode: Record<string, string>
  // Session-bound consoles opened from the C2 map (page provider terminals are not
  // listed here — they are selected by execMode).
  consoles: ConsoleContext[]
  activeConsoleKey: string

  setExecMode: (mode: string) => void
  setProviders: (providers: ExecProviderInfo[]) => void
  setTarget: (v: string) => void
  setWebshell: (v: string) => void
  setAuthKey: (v: string) => void
  setConfigText: (v: string) => void
  setSliverConnected: (v: boolean) => void
  setActiveSessionName: (v: string) => void
  setMythicUrl: (v: string) => void
  setMythicUsername: (v: string) => void
  setMythicPassword: (v: string) => void
  setMythicApiToken: (v: string) => void
  setMythicConnected: (v: boolean) => void
  setActiveCallbackName: (v: string) => void
  setPluginStatus: (name: string, status: PluginProviderStatus) => void
  setPluginConfigValue: (plugin: string, field: string, value: string) => void
  setCommand: (key: string, v: string) => void
  appendOutput: (key: string, line: OutputLine) => void
  popOutput: (key: string) => void
  clearOutput: (key: string) => void
  pushHistory: (key: string, cmd: string) => void
  // Session-console registry (map "Interact" opens one; the bar widget renders them).
  openConsole: (ctx: ConsoleContext) => void
  closeConsole: (key: string) => void
  setActiveConsole: (key: string) => void
}

export const useExecutorStore = create<ExecutorState>((set) => ({
  execMode: 'webshell',
  providers: [],
  target: '',
  webshell: '',
  authKey: '',
  configText: '',
  sliverConnected: false,
  activeSessionName: '',
  mythicUrl: '',
  mythicUsername: '',
  mythicPassword: '',
  mythicApiToken: '',
  mythicConnected: false,
  activeCallbackName: '',
  pluginStatus: {},
  pluginConfigValues: {},
  outputByMode: {},
  historyByMode: {},
  commandByMode: {},
  consoles: [],
  activeConsoleKey: '',

  setExecMode: (execMode) => set({ execMode }),
  setProviders: (providers) => set({ providers }),
  setTarget: (target) => set({ target }),
  setWebshell: (webshell) => set({ webshell }),
  setAuthKey: (authKey) => set({ authKey }),
  setConfigText: (configText) => set({ configText }),
  setSliverConnected: (sliverConnected) => set({ sliverConnected }),
  setActiveSessionName: (activeSessionName) => set({ activeSessionName }),
  setMythicUrl: (mythicUrl) => set({ mythicUrl }),
  setMythicUsername: (mythicUsername) => set({ mythicUsername }),
  setMythicPassword: (mythicPassword) => set({ mythicPassword }),
  setMythicApiToken: (mythicApiToken) => set({ mythicApiToken }),
  setMythicConnected: (mythicConnected) => set({ mythicConnected }),
  setActiveCallbackName: (activeCallbackName) => set({ activeCallbackName }),
  setPluginStatus: (name, status) =>
    set((s) => ({ pluginStatus: { ...s.pluginStatus, [name]: status } })),
  setPluginConfigValue: (plugin, field, value) =>
    set((s) => ({
      pluginConfigValues: {
        ...s.pluginConfigValues,
        [plugin]: { ...(s.pluginConfigValues[plugin] ?? {}), [field]: value },
      },
    })),
  setCommand: (key, command) =>
    set((s) => ({ commandByMode: { ...s.commandByMode, [key]: command } })),
  appendOutput: (key, line) =>
    set((s) => ({
      outputByMode: {
        ...s.outputByMode,
        [key]: [...(s.outputByMode[key] ?? []), line],
      },
    })),
  popOutput: (key) =>
    set((s) => ({
      outputByMode: {
        ...s.outputByMode,
        [key]: (s.outputByMode[key] ?? []).slice(0, -1),
      },
    })),
  clearOutput: (key) =>
    set((s) => ({ outputByMode: { ...s.outputByMode, [key]: [] } })),
  pushHistory: (key, cmd) =>
    set((s) => {
      const next = [...(s.historyByMode[key] ?? []), cmd]
      if (next.length > MAX_HISTORY) next.shift()
      return { historyByMode: { ...s.historyByMode, [key]: next } }
    }),
  openConsole: (ctx) =>
    set((s) => ({
      consoles: s.consoles.some((c) => c.key === ctx.key) ? s.consoles : [...s.consoles, ctx],
      activeConsoleKey: ctx.key,
    })),
  closeConsole: (key) =>
    set((s) => {
      const consoles = s.consoles.filter((c) => c.key !== key)
      // Drop the buffers so closed consoles don't accumulate unbounded.
      const outputByMode = { ...s.outputByMode }; delete outputByMode[key]
      const historyByMode = { ...s.historyByMode }; delete historyByMode[key]
      const commandByMode = { ...s.commandByMode }; delete commandByMode[key]
      const activeConsoleKey = s.activeConsoleKey === key ? (consoles[consoles.length - 1]?.key ?? '') : s.activeConsoleKey
      return { consoles, outputByMode, historyByMode, commandByMode, activeConsoleKey }
    }),
  setActiveConsole: (activeConsoleKey) => set({ activeConsoleKey }),
}))
