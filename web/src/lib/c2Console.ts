// c2Console.ts — the provider-aware command dispatch shared by every console
// surface (the Execute page terminal and the session consoles opened from the C2
// map). It writes output into the executor store buffer for a given console key,
// so the same logic serves a page terminal and a map-spawned session console.
//
// Client-side verbs (clear, upload) are handled by the Console component, which
// owns the file picker and the running flag; everything else flows through here.

import { api } from './api'
import { useExecutorStore, type OutputLine, type ConsoleContext } from '../stores/executorStore'
import { redactNow } from '../stores/streamerStore'

// Hooks let the Execute-page provider terminal react to connection/session changes
// and supply its webshell config. Session consoles pass none (they target directly).
export interface DispatchHooks {
  onSessionChanged?: (name: string) => void
  onCallbackChanged?: (name: string) => void
  onDisconnected?: () => void
  webshell?: { target: string; path: string; authKey: string }
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename || 'download'
  a.click()
}

// prompt renders the shell prompt for a console. Session consoles always show their
// label; page terminals show the live active session/callback name.
export function consolePrompt(ctx: ConsoleContext, activeName: string): string {
  if (ctx.sessionId) {
    return `${ctx.provider} (${redactNow(ctx.label, 'host')}) > `
  }
  if (ctx.provider === 'webshell') return '$ '
  if (ctx.provider === 'sliver') return activeName ? `sliver (${redactNow(activeName, 'host')}) > ` : 'sliver > '
  if (ctx.provider === 'mythic') return activeName ? `mythic (${redactNow(activeName, 'host')}) > ` : 'mythic > '
  return `${ctx.provider} > `
}

// dispatchCommand runs one backend command for a console and appends its output.
// `clear`/`upload` are handled by the caller before this is reached.
export async function dispatchCommand(ctx: ConsoleContext, input: string, hooks: DispatchHooks = {}): Promise<void> {
  const store = useExecutorStore.getState()
  const append = (line: OutputLine) => store.appendOutput(ctx.key, line)
  const clear = () => store.clearOutput(ctx.key)
  const trimmed = input.trim()

  if (ctx.provider === 'sliver') {
    const res = await api.sliverCommand(trimmed, ctx.sessionId ? { sessionId: ctx.sessionId, isBeacon: ctx.isBeacon } : undefined)
    if (res.sessionChanged) hooks.onSessionChanged?.(res.sessionName || '')
    if (res.disconnected) hooks.onDisconnected?.()
    if (res.output === '__clear__') { clear(); return }
    if (res.downloadId) triggerDownload(`/api/v1/sliver/download/${res.downloadId}`, res.filename || 'download')
    emit(append, res.output, res.error)
    return
  }

  if (ctx.provider === 'mythic') {
    const res = await api.mythicCommand(trimmed, ctx.sessionId ? Number(ctx.sessionId) : undefined)
    if (res.callbackChanged) hooks.onCallbackChanged?.(res.callbackName || '')
    if (res.disconnected) hooks.onDisconnected?.()
    if (res.downloadId) triggerDownload(`/api/v1/mythic/download/${res.downloadId}`, res.filename || 'download')
    emit(append, res.output, res.error)
    return
  }

  if (ctx.provider === 'webshell') {
    const ws = hooks.webshell
    if (!ws) { append({ type: 'err', text: 'web shell not configured' }); return }
    const res = await api.execute(ws.target, ws.path, ws.authKey, trimmed)
    if (res.error) append({ type: 'err', text: res.error })
    else append({ type: 'out', text: res.output })
    return
  }

  // Plugin provider.
  const res = await api.pluginCommand(ctx.provider, trimmed)
  if (res.clear) { clear(); return }
  if (res.downloadId) triggerDownload(`/api/v1/plugin/${ctx.provider}/download/${res.downloadId}`, res.filename || 'download')
  emit(append, res.output, res.error)
}

function emit(append: (l: OutputLine) => void, output?: string, error?: string) {
  if (error) append({ type: 'err', text: error })
  if (output) append({ type: 'out', text: output })
  if (!output && !error) append({ type: 'out', text: '[no output]' })
}
