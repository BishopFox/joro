import { EditorView } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'
import type { Extension } from '@codemirror/state'

// The theme-aware CodeMirror theme, a drop-in for the hardcoded `oneDark`. Same shape as
// oneDark (a base theme plus a syntax HighlightStyle), so a call site swaps one token.
//
// Every color is a `var(--color-*)` reference rather than a resolved value, so the editor
// re-tints with the active `[data-theme]` exactly like the rest of the UI — no listener, no
// rebuild on theme change, no computed-style read. oneDark instead pinned a dark foreground
// and palette, which read as low-contrast on the light themes (hotdogstand).
//
// The editor *chrome* — background, gutters (and their line numbers), cursor, selection,
// active line — is already pinned to tokens with !important by the `.cm-*` rules in
// index.css, which therefore win over anything set here; this fills the gap those cannot
// reach: the content foreground and the syntax token palette. The gutter styling is owned
// there, so the line-number column is preserved unchanged.
//
// The palette is deliberately small: Joro exposes a limited set of semantic tokens (three
// accents plus five semantic hues), so related tags share a token rather than inventing
// colors. Most editors render raw HTTP with no language extension, where the HighlightStyle
// is inert and only the foreground matters; the JS editor (ScriptEditor) is where the token
// mapping shows.
const theme = EditorView.theme(
  {
    '&': {
      color: 'var(--color-content-primary)',
      backgroundColor: 'transparent',
    },
    '.cm-content': {
      caretColor: 'var(--color-accent)',
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--color-surface-card)',
      border: '1px solid var(--color-border)',
      color: 'var(--color-content-primary)',
    },
    '.cm-tooltip-autocomplete ul li[aria-selected]': {
      backgroundColor: 'var(--color-surface-hover)',
      color: 'var(--color-content-primary)',
    },
    '.cm-panels': {
      backgroundColor: 'var(--color-surface-card)',
      color: 'var(--color-content-primary)',
    },
    '.cm-searchMatch': {
      backgroundColor: 'color-mix(in srgb, var(--color-accent-secondary) 30%, transparent)',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'color-mix(in srgb, var(--color-accent) 45%, transparent)',
    },
  },
  { dark: true }
)

const highlightStyle = HighlightStyle.define([
  { tag: t.comment, color: 'var(--color-content-muted)', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier], color: 'var(--color-accent)' },
  { tag: [t.string, t.special(t.string), t.regexp], color: 'var(--color-semantic-success)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--color-accent-secondary)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--color-semantic-info)' },
  { tag: [t.typeName, t.className, t.namespace], color: 'var(--color-semantic-warning)' },
  { tag: [t.definition(t.variableName), t.definition(t.propertyName)], color: 'var(--color-accent-tertiary)' },
  { tag: [t.propertyName, t.variableName], color: 'var(--color-content-primary)' },
  { tag: [t.punctuation, t.bracket, t.separator], color: 'var(--color-content-secondary)' },
  { tag: [t.tagName], color: 'var(--color-accent)' },
  { tag: [t.attributeName], color: 'var(--color-semantic-warning)' },
  { tag: [t.heading], color: 'var(--color-accent)', fontWeight: 'bold' },
  { tag: [t.link, t.url], color: 'var(--color-semantic-info)', textDecoration: 'underline' },
  { tag: [t.meta], color: 'var(--color-content-muted)' },
  { tag: [t.invalid], color: 'var(--color-semantic-error)' },
])

// The exported extension. Import and pass as the editor `theme` prop in place of oneDark.
export const cmTheme: Extension = [theme, syntaxHighlighting(highlightStyle)]
