import { useMemo } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { EditorView } from '@codemirror/view'
import type { Extension } from '@codemirror/state'
import { cmTheme } from '../../lib/cmTheme'

// The canonical raw request/response/payload editor. One place owns the CodeMirror
// invocation the pages copy verbatim — the theme-aware cmTheme (replacing the hardcoded
// oneDark), the line-number gutter kept on (a hard constraint: operators read by line), fold
// gutter off, and a wrap toggle. Fills its positioned parent; drop it into a
// `relative min-h-0` box. `extensions` passes through so a caller's evidence- or
// fuzz-highlight plugin still attaches, and `onChange`/`readOnly` cover the editable
// surfaces (Intercept, Manipulate) as well as the read-only ones.
export interface RawViewProps {
  value: string
  /** Soft-wrap long lines. Default true. */
  wrap?: boolean
  readOnly?: boolean
  onChange?: (value: string) => void
  /** Extra CodeMirror extensions (highlight plugins, keymaps). */
  extensions?: Extension[]
  /** Merge into basicSetup; lineNumbers stays on unless a caller opts out explicitly. */
  basicSetup?: Record<string, boolean>
  /** Receives the EditorView on mount (e.g. to insert text at the selection). */
  onCreateEditor?: (view: EditorView) => void
  className?: string
}

export default function RawView({
  value,
  wrap = true,
  readOnly = false,
  onChange,
  extensions = [],
  basicSetup = {},
  onCreateEditor,
  className = '',
}: RawViewProps) {
  const ext = useMemo<Extension[]>(
    () => (wrap ? [EditorView.lineWrapping, ...extensions] : [...extensions]),
    [wrap, extensions]
  )
  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`}>
      <CodeMirror
        value={value}
        theme={cmTheme}
        readOnly={readOnly}
        onChange={onChange}
        onCreateEditor={onCreateEditor}
        height="100%"
        extensions={ext}
        basicSetup={{ lineNumbers: true, foldGutter: false, ...basicSetup }}
      />
    </div>
  )
}
