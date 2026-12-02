import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import Button from './ui/Button'
import { useExecutorStore, type OutputLine, type ConsoleContext } from '../stores/executorStore'
import { dispatchCommand, consolePrompt, type DispatchHooks } from '../lib/c2Console'

const EMPTY_OUTPUT: OutputLine[] = []
const EMPTY_HISTORY: string[] = []

interface ConsoleProps {
  ctx: ConsoleContext
  hooks?: DispatchHooks
  // Whether the console can run commands (connection established, session live).
  enabled?: boolean
  placeholder?: string
  emptyHint?: string
}

// Console is one terminal surface bound to a ConsoleContext. It is mounted by the
// Execute page (provider terminals) and by the dashboard console tabs (session
// consoles). All buffer state lives in executorStore keyed by ctx.key, so a console
// survives unmount/remount and can receive output while not visible.
export default function Console({ ctx, hooks, enabled = true, placeholder, emptyHint }: ConsoleProps) {
  const output = useExecutorStore((s) => s.outputByMode[ctx.key] ?? EMPTY_OUTPUT)
  const history = useExecutorStore((s) => s.historyByMode[ctx.key] ?? EMPTY_HISTORY)
  const command = useExecutorStore((s) => s.commandByMode[ctx.key] ?? '')
  // Page-terminal prompts show the live active session/callback name.
  const activeName = useExecutorStore((s) =>
    ctx.sessionId ? '' : ctx.provider === 'sliver' ? s.activeSessionName : ctx.provider === 'mythic' ? s.activeCallbackName : ''
  )
  const { setCommand, appendOutput, popOutput, clearOutput, pushHistory } = useExecutorStore()

  const [running, setRunning] = useState(false)
  const outputRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const historyIdxRef = useRef(-1)

  useEffect(() => {
    outputRef.current?.scrollTo(0, outputRef.current.scrollHeight)
  }, [output])

  // Reset history cursor when switching which console this component shows.
  useEffect(() => { historyIdxRef.current = -1 }, [ctx.key])

  const prompt = consolePrompt(ctx, activeName)

  // upload opens a file picker and uploads to the active session/callback. Only
  // offered on page terminals, where the console's provider IS the active one;
  // a session console is not necessarily the active session, so routing its
  // upload to the active one would hit the wrong target.
  async function handleUpload(remotePath: string) {
    const input = document.createElement('input')
    input.type = 'file'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return
      appendOutput(ctx.key, { type: 'cmd', text: `> upload ${remotePath}` })
      setRunning(true)
      try {
        const res = ctx.provider === 'mythic'
          ? await api.mythicUpload(remotePath, file)
          : await api.sliverUpload(remotePath, file)
        appendOutput(ctx.key, { type: 'out', text: `[*] Uploaded to ${res.path}` })
      } catch (e) {
        appendOutput(ctx.key, { type: 'err', text: String(e) })
      } finally {
        setRunning(false)
      }
    }
    input.click()
  }

  async function run(e: React.FormEvent) {
    e.preventDefault()
    if (!command.trim() || running) return

    pushHistory(ctx.key, command)
    historyIdxRef.current = -1
    appendOutput(ctx.key, { type: 'cmd', text: `${prompt}${command}` })
    setRunning(true)
    const cmd = command
    setCommand(ctx.key, '')

    try {
      const verb = cmd.trim().split(/\s+/)[0]?.toLowerCase()
      if (verb === 'clear') {
        clearOutput(ctx.key)
      } else if (verb === 'upload' && !ctx.sessionId && (ctx.provider === 'sliver' || ctx.provider === 'mythic')) {
        const remotePath = cmd.trim().split(/\s+/)[1]
        if (!remotePath) {
          appendOutput(ctx.key, { type: 'err', text: 'Usage: upload <remote_path>' })
        } else {
          popOutput(ctx.key) // drop the echo; the picker adds its own
          await handleUpload(remotePath)
        }
      } else {
        await dispatchCommand(ctx, cmd, hooks)
      }
    } catch (err) {
      appendOutput(ctx.key, { type: 'err', text: String(err) })
    } finally {
      setRunning(false)
      inputRef.current?.focus()
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (history.length === 0) return
      if (historyIdxRef.current < 0) historyIdxRef.current = history.length - 1
      else if (historyIdxRef.current > 0) historyIdxRef.current--
      setCommand(ctx.key, history[historyIdxRef.current])
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (historyIdxRef.current < 0) return
      if (historyIdxRef.current < history.length - 1) {
        historyIdxRef.current++
        setCommand(ctx.key, history[historyIdxRef.current])
      } else {
        historyIdxRef.current = -1
        setCommand(ctx.key, '')
      }
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-2">
      <div
        ref={outputRef}
        className="flex-1 min-h-0 bg-surface-terminal rounded border border-border p-3 font-mono text-xs overflow-auto"
      >
        {output.length === 0 ? (
          <span className="text-content-muted">{emptyHint ?? "Type 'help' for available commands"}</span>
        ) : (
          output.map((line, i) => (
            <div
              key={i}
              className={line.type === 'cmd' ? 'text-accent' : line.type === 'err' ? 'text-semantic-error' : 'text-semantic-success'}
            >
              <pre className="whitespace-pre-wrap">{line.text}</pre>
            </div>
          ))
        )}
      </div>

      <form onSubmit={run} className="flex gap-2">
        <span className="text-accent self-center font-mono text-xs whitespace-nowrap">{prompt.trimEnd()}</span>
        <input
          ref={inputRef}
          value={command}
          onChange={(e) => setCommand(ctx.key, e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={!enabled}
          placeholder={placeholder ?? 'help'}
          className="flex-1 bg-surface-input text-xs px-3 py-1.5 rounded-sm border border-border disabled:opacity-50 font-mono"
        />
        <Button type="submit" variant="secondary" loading={running} disabled={running || !enabled}>
          {running ? 'Running...' : 'Run'}
        </Button>
      </form>
    </div>
  )
}
