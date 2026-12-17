import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, LogIn, MessageCircle, ShieldCheck } from 'lucide-react';
import { API_BASE } from '../api/axios';
import { redirectToProfileLogin } from '../utils/sso';

const LINE_ERROR_MESSAGES = {
  line_not_linked:
    'บัญชี LINE นี้ยังไม่ได้เชื่อมต่อกับบัญชีในระบบ กรุณาเข้าสู่ระบบด้วยบัญชีมหาวิทยาลัย (SSO) แล้วไปที่เมนู "ตั้งค่าการแจ้งเตือน" เพื่อเชื่อมต่อ LINE ก่อนใช้งาน',
  line_invalid_state:
    'เซสชันการเข้าสู่ระบบด้วย LINE หมดอายุหรือไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง',
  line_auth_cancelled:
    'คุณได้ยกเลิกการเข้าสู่ระบบด้วย LINE',
  line_not_configured:
    'ระบบยังไม่ได้ตั้งค่า LINE Login กรุณาเข้าสู่ระบบด้วยบัญชีมหาวิทยาลัย (SSO)',
  line_account_inactive:
    'บัญชีผู้ใช้งานนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ',
  line_auth_failed:
    'ไม่สามารถเข้าสู่ระบบด้วย LINE ได้ในขณะนี้ กรุณาลองใหม่อีกครั้งหรือใช้บัญชีมหาวิทยาลัย (SSO)',
};

const LoginRedirect = () => {
  const [searchParams] = useSearchParams();
  const errorCode = searchParams.get('error') || '';
  const nextPath = searchParams.get('next') || '';
  const errorMessage = LINE_ERROR_MESSAGES[errorCode] || (errorCode ? LINE_ERROR_MESSAGES.line_auth_failed : '');

  const handleProfileLogin = () => {
    const customRedirect = nextPath
      ? `${window.location.origin}/coop/sso-landing?next=${encodeURIComponent(nextPath)}`
      : undefined;
    redirectToProfileLogin(customRedirect);
  };

  const handleLineLogin = () => {
    const query = nextPath ? `?next=${encodeURIComponent(nextPath)}` : '';
    window.location.href = `${API_BASE}/auth/line${query}`;
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200/80 shadow-xl shadow-purple-950/5 overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-violet-700 via-purple-700 to-indigo-700 px-6 py-6 text-white">
          <div className="inline-flex items-center gap-1.5 bg-white/15 border border-white/20 rounded-full px-3 py-1 text-[11px] font-semibold text-purple-100 mb-3">
            <ShieldCheck className="w-3.5 h-3.5" />
            LASC SSKRU Co-op System
          </div>
          <h1 className="m-0 text-xl font-extrabold tracking-tight text-white">
            เข้าสู่ระบบศูนย์ฝึกประสบการณ์วิชาชีพ
          </h1>
          <p className="m-0 mt-1 text-xs text-purple-100/90">
            คณะศิลปศาสตร์และวิทยาศาสตร์ มหาวิทยาลัยราชภัฏศรีสะเกษ
          </p>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2.5 text-xs text-rose-700 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleProfileLogin}
            className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold px-4 py-3 flex items-center justify-center gap-2 transition border-0 cursor-pointer shadow-sm"
          >
            <LogIn className="w-4 h-4" />
            เข้าสู่ระบบด้วยบัญชีมหาวิทยาลัย (SSO)
          </button>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <div className="h-px flex-1 bg-slate-200" />
            <span>หรือ</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleLineLogin}
            className="w-full min-h-[44px] rounded-xl bg-[#06C755] hover:bg-[#05b34c] text-white text-sm font-bold px-4 py-3 flex items-center justify-center gap-2 transition border-0 cursor-pointer shadow-sm"
          >
            <MessageCircle className="w-4 h-4" />
            เข้าสู่ระบบด้วย LINE
          </button>

          <p className="m-0 text-[11px] text-slate-500 text-center leading-relaxed">
            การเข้าสู่ระบบด้วย LINE ใช้ได้เฉพาะบัญชีที่เชื่อมต่อ LINE ไว้แล้วในหน้าตั้งค่าเท่านั้น
          </p>

          <div className="pt-2 border-t border-slate-100 text-center">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-violet-700 no-underline transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              กลับหน้าหลัก
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginRedirect;
