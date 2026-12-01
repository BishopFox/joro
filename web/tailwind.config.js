/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      borderRadius: {
        sm: '2px',
        DEFAULT: '3px',
        md: '4px',
        lg: '6px',
      },
      fontFamily: {
        // Hybrid typography: proportional sans for chrome, monospace for data. The
        // webfonts (Inter, JetBrains Mono) are self-hosted in the Phase 3 rollout; until
        // then both resolve to the platform fallback, so nothing changes visually yet.
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'SF Mono', 'Menlo', 'Consolas', 'Liberation Mono', 'monospace'],
      },
      // Semantic type scale (rem; root 16px). Each size carries its line-height; weight and
      // tracking are applied per use. 11px floor — nothing smaller. See the modernization plan.
      fontSize: {
        metric: ['1.75rem', { lineHeight: '1' }],
        display: ['1.25rem', { lineHeight: '1.2' }],
        title: ['0.9375rem', { lineHeight: '1.3' }],
        heading: ['0.8125rem', { lineHeight: '1.35' }],
        body: ['0.8125rem', { lineHeight: '1.5' }],
        label: ['0.75rem', { lineHeight: '1.3' }],
        micro: ['0.6875rem', { lineHeight: '1.3' }],
        data: ['0.78rem', { lineHeight: '1.5' }],
        code: ['0.8125rem', { lineHeight: '1.55' }],
      },
      colors: {
        surface: {
          body: 'var(--color-surface-body)',
          card: 'var(--color-surface-card)',
          input: 'var(--color-surface-input)',
          hover: 'var(--color-surface-hover)',
          terminal: 'var(--color-surface-terminal)',
        },
        border: {
          DEFAULT: 'var(--color-border)',
          subtle: 'var(--color-border-subtle)',
        },
        content: {
          primary: 'var(--color-content-primary)',
          secondary: 'var(--color-content-secondary)',
          muted: 'var(--color-content-muted)',
          terminal: 'var(--color-content-terminal, var(--color-content-primary))',
        },
        accent: {
          DEFAULT: 'var(--color-accent)',
          hover: 'var(--color-accent-hover)',
          secondary: 'var(--color-accent-secondary)',
          'secondary-hover': 'var(--color-accent-secondary-hover)',
          tertiary: 'var(--color-accent-tertiary)',
          'tertiary-hover': 'var(--color-accent-tertiary-hover)',
        },
        semantic: {
          success: 'var(--color-semantic-success)',
          error: 'var(--color-semantic-error)',
          'error-bg': 'var(--color-semantic-error-bg)',
          'error-hover': 'var(--color-semantic-error-hover)',
          info: 'var(--color-semantic-info)',
          warning: 'var(--color-semantic-warning)',
          special: 'var(--color-semantic-special)',
        },
      },
    },
  },
  plugins: [],
}
