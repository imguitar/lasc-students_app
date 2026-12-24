import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import lascLogo from '../assets/LASC-SSKRU-1.png';
import { redirectToLogin } from '../utils/sso';

const ROLE_HOME = { admin: '/admin-dashboard', advisor: '/advisor-dashboard', student: '/dashboard' };

const signedInUser = () => {
  try { return JSON.parse(localStorage.getItem('user')); } catch { return null; }
};

/** /login และลิงก์ SSO เดิม: ส่งต่อไปหน้าเข้าสู่ระบบส่วนกลางของ LASC ERP */
const LoginRedirect = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { key } = useLocation();
  const steppedBackFrom = useRef(null);
  const [slow, setSlow] = useState(false);
  const next = searchParams.get('next') || '/';
  const failed = searchParams.get('error') === 'session';

  useEffect(() => {
    if (failed) return;
    const user = signedInUser();
    // เข้าสู่ระบบแล้วแต่หน้าในระบบส่งมาที่นี่ = role ไม่ตรงกับหน้านั้น: ไปหน้าหลักของ role ตนเอง ห้ามส่งกลับ next เพราะจะวนไม่จบ
    if (user && window.history.state?.idx > 0) navigate(ROLE_HOME[user.role] || '/', { replace: true });
    else if (user) window.location.replace(`/coop${/^\/(?![/\\])/.test(next) ? next : '/'}`);
    else if (/^\/login(?:[/?]|$)/.test(next) && window.history.state?.idx > 0) {
      // หน้าต้นทางสั่ง navigate ซ้ำ (StrictMode) จน next กลายเป็น /login: ย้อนไปรายการก่อนหน้าที่ยังเก็บหน้าเดิมไว้
      if (steppedBackFrom.current === key) return;
      steppedBackFrom.current = key;
      navigate(-1);
    } else redirectToLogin(next);
  }, [next, failed, key, navigate]);

  // ยังไม่ออกจากหน้านี้ใน 5 วินาที (เช่น backend ไม่ตอบ): ให้ผู้ใช้กดไปต่อเอง
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <main className="central-login-redirect">
      <div className="central-login-bg" aria-hidden="true">
        <span className="central-login-glow central-login-glow-a" />
        <span className="central-login-glow central-login-glow-b" />
      </div>
      <div className="central-login-content">
        <div className="central-login-emblem" aria-hidden="true">
          <span className="central-login-halo" />
          <img className="central-login-logo" src={lascLogo} width="48" height="48" alt="" />
        </div>
        {failed ? (
          <>
            <p role="alert" className="central-login-text">
              เข้าสู่ระบบแล้วแต่ระบบนี้ไม่ได้รับเซสชัน กรุณาลองใหม่ หากยังไม่ได้ให้แจ้งผู้ดูแลระบบ
            </p>
            <button
              type="button"
              onClick={() => redirectToLogin('/', { force: true })}
              className="central-login-btn"
            >
              เข้าสู่ระบบอีกครั้ง
            </button>
          </>
        ) : (
          <>
            <p role="status" className="central-login-text">
              กำลังไปหน้าเข้าสู่ระบบส่วนกลาง...
            </p>
            {slow && (
              <button
                type="button"
                onClick={() => redirectToLogin(/^\/login(?:[/?]|$)/.test(next) ? '/' : next, { force: true })}
                className="central-login-btn"
              >
                ไปหน้าเข้าสู่ระบบ
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
};

export default LoginRedirect;
