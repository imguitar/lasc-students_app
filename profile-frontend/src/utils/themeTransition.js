// Self-contained cross-app splash theme transition helpers for profile-frontend.

export const getCurrentTheme = () => {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
};

/** Attach `from_theme=light|dark` while preserving trailing slashes, query params, and hashes. */
export const withFromTheme = (rawUrl, theme = getCurrentTheme()) => {
  try {
    const isRelative = rawUrl.startsWith('/') && !rawUrl.startsWith('//');
    const url = new URL(rawUrl, isRelative ? 'http://local.invalid' : undefined);
    url.searchParams.set('from_theme', theme);
    return isRelative ? `${url.pathname}${url.search}${url.hash}` : url.href;
  } catch {
    return rawUrl;
  }
};

let cachedFromTheme;
/** Read `from_theme` captured before first paint (or from URL on first call). */
export const readInitialFromTheme = () => {
  if (cachedFromTheme !== undefined) return cachedFromTheme;
  if (typeof window === 'undefined') return null;
  const fromDataset = document.documentElement.dataset.fromTheme;
  const fromQuery = new URLSearchParams(window.location.search).get('from_theme');
  const candidate = fromDataset || fromQuery;
  cachedFromTheme = candidate === 'light' || candidate === 'dark' ? candidate : null;
  return cachedFromTheme;
};

/** Remove `from_theme` from the address bar so refreshes don't replay the transition. */
export const clearFromThemeFromUrl = () => {
  if (typeof window === 'undefined') return;
  try {
    delete document.documentElement.dataset.fromTheme;
    const url = new URL(window.location.href);
    if (!url.searchParams.has('from_theme')) return;
    url.searchParams.delete('from_theme');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignore history restrictions.
  }
};
