import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import lascLogo from '../assets/LASC-SSKRU-1.png';
import { getCurrentTheme, readInitialFromTheme } from '../utils/themeTransition';
import '../pages/LoginRedirect.css';

/** Self-contained minimalist Splash / Redirect Screen for coop-frontend (CSS keyframe cross-fade when from_theme differs). */
export function CoopSplashScreen({ statusText = 'กำลังโหลดระบบฝึกประสบการณ์วิชาชีพ...', children }) {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [plan] = useState(() => {
    const destTheme = getCurrentTheme();
    const fromTheme = readInitialFromTheme();
    const mismatch = Boolean(fromTheme && fromTheme !== destTheme);
    const crossfade = mismatch && !reduced ? `${fromTheme}-to-${destTheme}` : 'none';
    return { destTheme, fromTheme, mismatch, crossfade };
  });

  // Only clean up `from_theme` from URL after mount without mutating dataset during StrictMode re-runs.
  useEffect(() => {
    if (!plan.fromTheme || typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has('from_theme')) return;
      url.searchParams.delete('from_theme');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore history API restrictions.
    }
  }, [plan.fromTheme]);

  const node = (
    <main
      className="coop-splash"
      data-splash-theme={plan.destTheme}
      data-crossfade={plan.crossfade}
      aria-busy={!children}
    >
      <div className="coop-splash-center">
        <div className="coop-splash-emblem" aria-hidden="true">
          <span className="coop-splash-aura" />
          <svg className="coop-splash-orbit coop-splash-orbit-outer" viewBox="0 0 200 200" focusable="false">
            <defs>
              <linearGradient id="coop-arc-outer" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" className="coop-splash-stop-a" />
                <stop offset="60%" className="coop-splash-stop-b" />
                <stop offset="100%" className="coop-splash-stop-c" />
              </linearGradient>
            </defs>
            <circle className="coop-splash-track" cx="100" cy="100" r="96" />
            <circle className="coop-splash-arc" cx="100" cy="100" r="96" stroke="url(#coop-arc-outer)" pathLength="100" strokeDasharray="28 72" />
          </svg>
          <svg className="coop-splash-orbit coop-splash-orbit-inner" viewBox="0 0 200 200" focusable="false">
            <defs>
              <linearGradient id="coop-arc-inner" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0%" className="coop-splash-stop-a" />
                <stop offset="60%" className="coop-splash-stop-b" />
                <stop offset="100%" className="coop-splash-stop-c" />
              </linearGradient>
            </defs>
            <circle className="coop-splash-track" cx="100" cy="100" r="74" />
            <circle className="coop-splash-arc" cx="100" cy="100" r="74" stroke="url(#coop-arc-inner)" pathLength="100" strokeDasharray="18 82" />
          </svg>
          <img className="coop-splash-logo" src={lascLogo} width="64" height="64" alt="" />
        </div>
        <div className="coop-splash-title">
          <p className="coop-splash-wordmark">LASC</p>
          <p className="coop-splash-subtitle">FACULTY OF LIBERAL ARTS AND SCIENCES</p>
        </div>
        {children ?? (
          <>
            <p role="status" className="coop-splash-status">{statusText}</p>
            <div className="coop-splash-progress" aria-hidden="true"><span /></div>
          </>
        )}
      </div>
    </main>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}

export default CoopSplashScreen;
