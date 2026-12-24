import React, { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { redirectToLogin } from '../services/api';
import CentralLoginRedirect from './CentralLoginRedirect';

const PrivateRoute = ({ children, allowedRoles }) => {
  const { isAuthenticated, user, loading, error, reload } = useAuth();
  const mustSignIn = !loading && !error && !isAuthenticated;

  useEffect(() => {
    if (!mustSignIn) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => redirectToLogin(), reduced ? 0 : 2000);
    return () => clearTimeout(timer);
  }, [mustSignIn]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 min-h-screen">
        <p role="alert" className="text-base text-gray-700">{error}</p>
        <button type="button" onClick={reload} className="min-h-[44px] px-5 rounded-xl bg-purple-700 text-white text-sm font-semibold">ลองใหม่</button>
      </div>
    );
  }

  if (loading || mustSignIn) {
    return <CentralLoginRedirect statusText={loading ? 'กำลังโหลดระบบฐานข้อมูลนักศึกษา...' : 'กำลังเข้าสู่ระบบส่วนกลาง...'} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
};

export default PrivateRoute;
