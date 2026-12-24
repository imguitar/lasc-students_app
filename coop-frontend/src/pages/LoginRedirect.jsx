import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { CoopSplashScreen } from '../components/CoopSplashScreen';
import { redirectToLogin } from '../utils/sso';

const ROLE_HOME = { admin: '/admin-dashboard', advisor: '/advisor-dashboard', student: '/dashboard' };

const signedInUser = () => {
  try { return JSON.parse(localStorage.getItem('user')); } catch { return null; }
};

/** /login และลิงก์ SSO เดิม: ส่งต่อไปหน้าเข้าสู่ระบบส่วนกลางของ LASC ERP หรือกลับเข้าสู่ระบบฝึกประสบการณ์ */
const LoginRedirect = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { key } = useLocation();
  const steppedBackFrom = useRef(null);
  const [slow, setSlow] = useState(false);
  const next = searchParams.get('next') || '/';
  const failed = searchParams.get('error') === 'session';
  const hasUser = Boolean(signedInUser());

  useEffect(() => {
    if (failed) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const delay = reduced ? 0 : 2000;
    const user = signedInUser();
    const timer = setTimeout(() => {
      if (user && window.history.state?.idx > 0) navigate(ROLE_HOME[user.role] || '/', { replace: true });
      else if (user) window.location.replace(`/coop${/^\/(?![/\\])/.test(next) ? next : '/'}`);
      else if (/^\/login(?:[/?]|$)/.test(next) && window.history.state?.idx > 0) {
        if (steppedBackFrom.current === key) return;
        steppedBackFrom.current = key;
        navigate(-1);
      } else redirectToLogin(next);
    }, delay);
    return () => clearTimeout(timer);
  }, [next, failed, key, navigate]);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);

  const statusText = hasUser
    ? 'กำลังเข้าสู่ระบบฝึกประสบการณ์วิชาชีพ...'
    : 'กำลังเข้าสู่ระบบส่วนกลาง...';

  if (failed) {
    return (
      <CoopSplashScreen>
        <p role="alert" className="coop-splash-status">
          เข้าสู่ระบบแล้วแต่ระบบนี้ไม่ได้รับเซสชัน กรุณาลองใหม่ หากยังไม่ได้ให้แจ้งผู้ดูแลระบบ
        </p>
        <button
          type="button"
          onClick={() => redirectToLogin('/', { force: true })}
          className="coop-splash-btn"
        >
          เข้าสู่ระบบอีกครั้ง
        </button>
      </CoopSplashScreen>
    );
  }

  return (
    <CoopSplashScreen statusText={statusText}>
      <p role="status" className="coop-splash-status">{statusText}</p>
      <div className="coop-splash-progress" aria-hidden="true"><span /></div>
      {slow && (
        <button
          type="button"
          onClick={() => redirectToLogin(/^\/login(?:[/?]|$)/.test(next) ? '/' : next, { force: true })}
          className="coop-splash-btn"
        >
          ไปหน้าเข้าสู่ระบบ
        </button>
      )}
    </CoopSplashScreen>
  );
};

export default LoginRedirect;
