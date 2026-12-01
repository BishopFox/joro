import { useMemo } from 'react'
import { diffLines, diffStat } from '../../lib/diff'

// A side-by-side line diff. Each side keeps its own line-number gutter — the same
// evidence-addressing promise the request/response editors make — and removed vs
// added lines are tinted with the error/success tokens so a change reads at a
// glance. Unified under one horizontal scroll so long lines don't desync the panes.
export default function DiffView({ left, right }: { left: string; right: string }) {
  const rows = useMemo(() => diffLines(left, right), [left, right])
  const stat = useMemo(() => diffStat(rows), [rows])

  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="flex items-center gap-3 px-3 py-1 border-b border-border text-[11px] shrink-0">
        <span className="text-semantic-success">+{stat.added}</span>
        <span className="text-semantic-error">-{stat.removed}</span>
        {stat.added === 0 && stat.removed === 0 && <span className="text-content-muted">Identical</span>}
      </div>
      <div className="flex-1 min-h-0 overflow-auto font-mono text-[12px] leading-[1.5]">
        <table className="w-full border-collapse">
          <tbody>
            {rows.map((r, i) => {
              const bg = r.op === 'add' ? 'bg-semantic-success/10' : r.op === 'del' ? 'bg-semantic-error/10' : ''
              const marker = r.op === 'add' ? '+' : r.op === 'del' ? '-' : ' '
              const markerCls = r.op === 'add' ? 'text-semantic-success' : r.op === 'del' ? 'text-semantic-error' : 'text-content-muted'
              return (
                <tr key={i} className={bg}>
                  <td className="select-none text-right pr-2 pl-2 text-content-muted align-top tabular-nums w-12 border-r border-border-subtle">
                    {r.left ?? ''}
                  </td>
                  <td className="select-none text-right pr-2 text-content-muted align-top tabular-nums w-12 border-r border-border-subtle">
                    {r.right ?? ''}
                  </td>
                  <td className={`select-none text-center align-top w-4 ${markerCls}`}>{marker}</td>
                  <td className="whitespace-pre-wrap break-all pr-3 text-content-primary align-top">{r.text || ' '}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
