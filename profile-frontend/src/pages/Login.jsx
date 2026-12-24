import React from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BASE_PATH, redirectToLogin } from '../services/api';
import { Button } from '../components/ui/button';

/** บัญชีและรหัสผ่านอยู่ที่ LASC ERP ที่เดียว หน้านี้เป็นทางเข้าเท่านั้น */
const Login = () => {
  const { isAuthenticated, loading } = useAuth();
  const [params] = useSearchParams();
  if (!loading && isAuthenticated) return <Navigate to="/" replace />;

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-800 bg-cover bg-center p-4" style={{ backgroundImage: `linear-gradient(rgb(15 23 42 / .5), rgb(15 23 42 / .5)), url("${BASE_PATH}/login-bg.jpg")` }}>
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-8 text-center">
        <img src={`${BASE_PATH}/logo.png`} alt="" className="mx-auto h-24 w-auto object-contain" />
        <h1 className="mt-3 text-xl font-bold text-gray-900">ระบบฐานข้อมูลนักศึกษา</h1>
        <p className="mt-1 text-sm text-gray-600">คณะศิลปศาสตร์และวิทยาศาสตร์</p>
        {params.get('error') === 'session' && (
          <p role="alert" className="mt-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800 text-left">
            เข้าสู่ระบบแล้วแต่ระบบนี้ไม่ได้รับเซสชัน กรุณาลองใหม่ หากยังไม่ได้ให้แจ้งผู้ดูแลระบบ
          </p>
        )}
        <Button onClick={() => redirectToLogin('/', { force: true })} className="mt-6 w-full h-11 bg-purple-700 hover:bg-purple-800 text-white rounded-xl">
          <LogIn className="mr-2 h-4 w-4" aria-hidden="true" /> เข้าสู่ระบบด้วยบัญชี LASC ERP
        </Button>
        <p className="mt-3 text-xs text-gray-600">ใช้ LINE, Google ของมหาวิทยาลัย หรือรหัสผ่านที่ตั้งใน LASC ERP</p>
      </div>
    </main>
  );
};

export default Login;
