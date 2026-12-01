import { useId, useState } from 'react'
import { Copy, Check, AlertTriangle } from 'lucide-react'
import ModalShell from './ui/ModalShell'
import Button from './ui/Button'
import { Redacted } from './Redacted'
import { useStreamerStore } from '../stores/streamerStore'

type Props = {
  secret: string
  tokenName: string
  endpoint: string
  onClose: () => void
}

/**
 * The one-time secret reveal.
 *
 * This is the only place in the UI a plaintext token appears. The token type has
 * no secret field and no read endpoint returns one, so once this modal is closed
 * the value is unrecoverable and the operator must rotate to get a new one — which
 * is what the warning says, in those words.
 */
export default function AutomationSecretModal({ secret, tokenName, endpoint, onClose }: Props) {
  const titleId = useId()
  const [copied, setCopied] = useState('')
  // This value is shown once and never again, so a barred secret the operator
  // cannot read has to say out loud that copying is the only way to keep it.
  const streamerOn = useStreamerStore((s) => s.enabled)

  const config = JSON.stringify(
    { mcpServers: { joro: { url: endpoint, headers: { Authorization: `Bearer ${secret}` } } } },
    null,
    2
  )

  const copy = (what: string, text: string) => {
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(what)
        setTimeout(() => setCopied(''), 1500)
      },
      () => setCopied('')
    )
  }

  const btn = 'text-[11px] px-2 py-1 rounded-sm border border-border hover:bg-surface-hover inline-flex items-center gap-1.5'

  return (
    <ModalShell onClose={onClose} zIndexClass="z-[70]" widthClass="max-w-[38rem]" closeOnBackdrop={false} labelledBy={titleId}>
      <div className="p-4 space-y-3">
        <h3 id={titleId} className="text-sm font-semibold flex items-center gap-2">
          <AlertTriangle size={15} strokeWidth={2} className="text-semantic-warning" aria-hidden="true" />
          Token for <Redacted value={tokenName} kind="identity" />
        </h3>
        <p className="text-[11px] text-content-muted">
          This is the only time this secret is shown. Joro stores a hash of it, not the value - if you lose it,
          rotate the token to issue a new one.
        </p>
        {streamerOn && (
          <p className="text-[11px] text-semantic-warning">
            Streamer mode is hiding the value. Copy still yields the real secret - copy it before closing, or
            turn streamer mode off to read it.
          </p>
        )}

        <div>
          <label className="block text-[10px] uppercase tracking-wide text-content-muted mb-1">Secret</label>
          <div className="flex gap-2">
            <code className="font-mono text-[11px] bg-surface-input px-2 py-1.5 rounded-sm flex-1 break-all">
              <Redacted value={secret} kind="secret" />
            </code>
            <button onClick={() => copy('secret', secret)} className={btn}>
              {copied === 'secret' ? <Check size={12} strokeWidth={2.2} /> : <Copy size={12} strokeWidth={2} />}
              Copy
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[10px] uppercase tracking-wide text-content-muted mb-1">MCP client config</label>
          <pre className="font-mono text-[10px] bg-surface-input p-2 rounded-sm overflow-x-auto leading-snug">
            <Redacted value={config} kind="secret" />
          </pre>
          <button onClick={() => copy('config', config)} className={`${btn} mt-1.5`}>
            {copied === 'config' ? <Check size={12} strokeWidth={2.2} /> : <Copy size={12} strokeWidth={2} />}
            Copy config with secret
          </button>
        </div>

        <div className="flex justify-end pt-1">
          <Button variant="secondary" size="sm" onClick={onClose}>
            I’ve saved it
          </Button>
        </div>
      </div>
    </ModalShell>
  )
}
