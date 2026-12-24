// amCharts draws on a canvas and cannot read CSS variables, so the theme tokens are resolved here.
const TOKENS = {
  text: '--coop-text-secondary',
  muted: '--coop-muted',
  border: '--coop-border',
  surface: '--coop-surface',
  primary: '--coop-primary-bright',
};
const FALLBACK = {
  light: { text: '#493d5e', muted: '#655a78', border: '#dcd4e9', surface: '#ffffff', primary: '#7c3aed' },
  dark: { text: '#d8ccf0', muted: '#a99bc8', border: '#3a2a63', surface: '#191134', primary: '#a855f7' },
};

export const getChartColors = (isDark) => {
  const fallback = isDark ? FALLBACK.dark : FALLBACK.light;
  // The document switches theme in an effect that runs after layout effects; use the fixed palette until it matches.
  if (document.documentElement.dataset.theme !== (isDark ? 'dark' : 'light')) return fallback;
  const styles = getComputedStyle(document.documentElement);
  return Object.fromEntries(Object.entries(TOKENS).map(([key, token]) => {
    const value = styles.getPropertyValue(token).trim();
    return [key, /^#[0-9a-f]{6}$/i.test(value) ? value : fallback[key]];
  }));
};
