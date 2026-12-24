export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  corePlugins: { preflight: false },
  theme: {
    extend: {
      fontFamily: {
        sans: ['Prompt', 'Noto Sans Thai', 'Kanit', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      colors: {
        lasc: {
          bg: 'var(--coop-bg)',
          surface: 'var(--coop-surface)',
          nested: 'var(--coop-surface-nested)',
          border: 'var(--coop-border)',
          primary: 'var(--coop-primary)',
          text: 'var(--coop-text)',
          muted: 'var(--coop-muted)',
        },
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
        card: 'var(--coop-shadow)',
      },
    },
  },
  plugins: [],
};
