import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App'
import './index.css'

const THEME_RENAMES: Record<string, string> = {
  'bf-dark': 'bishop-fox',
  'bf-light': 'bishop-fox',
  'miami-dark': 'miami',
  'miami-light': 'miami',
  'purple-dark': 'purple',
  'purple-light': 'purple',
}
const savedTheme = localStorage.getItem('joro-theme')
if (savedTheme) {
  const theme = THEME_RENAMES[savedTheme] ?? savedTheme
  if (theme !== savedTheme) localStorage.setItem('joro-theme', theme)
  document.documentElement.setAttribute('data-theme', theme)
}

// Interface density, applied before first paint so the page doesn't reflow a frame
// in. Kept in step with stores/densityStore.ts: compact is the default, so only an
// explicit 'comfortable' choice stays at the 16px baseline — anything else (nothing
// stored, or a parse failure, where the store also falls back to compact) tightens.
try {
  const rawDensity = localStorage.getItem('joro-density')
  const density = rawDensity ? JSON.parse(rawDensity)?.density : null
  if (density !== 'comfortable') {
    document.documentElement.style.setProperty('--font-scale', '0.92')
  }
} catch {
  document.documentElement.style.setProperty('--font-scale', '0.92')
}

// Streamer mode, applied before the first paint for the same reason as the theme:
// the CSS-painted fields must already be black when the page renders. Kept in step
// with applyAttr in stores/streamerStore.ts, which owns the attribute thereafter.
try {
  const rawStreamer = localStorage.getItem('joro-streamer')
  if (rawStreamer && JSON.parse(rawStreamer)?.enabled === true) {
    document.documentElement.setAttribute('data-streamer', 'on')
  }
} catch {
  /* ignore parse / privacy-mode failures */
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
)
