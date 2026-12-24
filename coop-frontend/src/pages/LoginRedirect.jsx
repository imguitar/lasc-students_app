import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { redirectToLogin } from '../utils/sso';

/** /login และลิงก์ SSO เดิม: ส่งต่อไปหน้าเข้าสู่ระบบของ LASC ERP */
const LoginRedirect = () => {
  const [searchParams] = useSearchParams();
  const next = searchParams.get('next') || '/';
  const failed = searchParams.get('error') === 'session';

  useEffect(() => {
    if (failed) return;
    if (localStorage.getItem('user')) window.location.replace(`/coop${/^\/(?![/\\])/.test(next) ? next : '/'}`);
    else redirectToLogin(next);
  }, [next, failed]);

  if (failed) {
    return (
      <main className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4 p-4 text-center">
        <p role="alert" className="m-0 max-w-sm text-sm text-slate-700">เข้าสู่ระบบแล้วแต่ระบบนี้ไม่ได้รับเซสชัน กรุณาลองใหม่ หากยังไม่ได้ให้แจ้งผู้ดูแลระบบ</p>
        <button type="button" onClick={() => redirectToLogin('/', { force: true })} className="min-h-[44px] px-5 rounded-xl border-0 bg-violet-600 text-white text-sm font-semibold cursor-pointer">เข้าสู่ระบบอีกครั้ง</button>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <p role="status" className="inline-flex items-center gap-2 text-sm text-slate-600">
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> กำลังไปหน้าเข้าสู่ระบบ LASC ERP
      </p>
    </main>
  );
};

export default LoginRedirect;
