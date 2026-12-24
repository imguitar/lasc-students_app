import React, { useEffect, useState } from 'react';
import { BASE_PATH } from '../services/api';
import { clearFromThemeFromUrl, getCurrentTheme, readInitialFromTheme } from '../utils/themeTransition';
import './CentralLoginRedirect.css';

/** Self-contained minimalist splash/redirect screen for profile-frontend (cross-fades when from_theme differs). */
export const CentralLoginRedirect = ({ statusText = 'กำลังเข้าสู่ระบบฐานข้อมูลนักศึกษา...' }) => {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [plan] = useState(() => {
    const destTheme = getCurrentTheme();
    const fromTheme = readInitialFromTheme();
    return { destTheme, fromTheme, mismatch: Boolean(fromTheme && fromTheme !== destTheme) };
  });
  const [splashTheme, setSplashTheme] = useState(() => (plan.mismatch && !reduced && plan.fromTheme ? plan.fromTheme : plan.destTheme));
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (plan.fromTheme) clearFromThemeFromUrl();
    if (!plan.mismatch || reduced) return undefined;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setFading(true);
        setSplashTheme(plan.destTheme);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [plan, reduced]);

  return (
    <main
      className="central-login-redirect"
      data-splash-theme={splashTheme}
      data-splash-fading={fading ? 'true' : 'false'}
      aria-busy="true"
    >
      <div className="central-login-center">
        <div className="central-login-emblem" aria-hidden="true">
          <span className="central-login-aura" />
          <svg className="central-login-orbit central-login-orbit-outer" viewBox="0 0 200 200" focusable="false">
            <defs>
              <linearGradient id="pf-arc-outer" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" className="central-login-stop-a" />
                <stop offset="60%" className="central-login-stop-b" />
                <stop offset="100%" className="central-login-stop-c" />
              </linearGradient>
            </defs>
            <circle className="central-login-track" cx="100" cy="100" r="96" />
            <circle className="central-login-arc" cx="100" cy="100" r="96" stroke="url(#pf-arc-outer)" pathLength="100" strokeDasharray="28 72" />
          </svg>
          <svg className="central-login-orbit central-login-orbit-inner" viewBox="0 0 200 200" focusable="false">
            <defs>
              <linearGradient id="pf-arc-inner" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0%" className="central-login-stop-a" />
                <stop offset="60%" className="central-login-stop-b" />
                <stop offset="100%" className="central-login-stop-c" />
              </linearGradient>
            </defs>
            <circle className="central-login-track" cx="100" cy="100" r="74" />
            <circle className="central-login-arc" cx="100" cy="100" r="74" stroke="url(#pf-arc-inner)" pathLength="100" strokeDasharray="18 82" />
          </svg>
          <img className="central-login-logo" src={`${BASE_PATH}/LASC-SSKRU-1.png`} width="64" height="64" alt="" />
        </div>
        <div className="central-login-title">
          <p className="central-login-wordmark">LASC</p>
          <p className="central-login-subtitle">FACULTY OF LIBERAL ARTS AND SCIENCES</p>
        </div>
        <p role="status" className="central-login-text">{statusText}</p>
        <div className="central-login-progress" aria-hidden="true"><span /></div>
      </div>
    </main>
  );
};

export default CentralLoginRedirect;
