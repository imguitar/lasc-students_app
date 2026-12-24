import React, { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BASE_PATH, redirectToLogin } from '../services/api';
import './CentralLoginRedirect.css';

const PrivateRoute = ({ children, allowedRoles }) => {
  const { isAuthenticated, user, loading, error, reload } = useAuth();
  const mustSignIn = !loading && !error && !isAuthenticated;

  useEffect(() => {
    if (mustSignIn) redirectToLogin();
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
    return (
      <main className="central-login-redirect">
        <div className="central-login-bg" aria-hidden="true">
          <span className="central-login-glow central-login-glow-a" />
          <span className="central-login-glow central-login-glow-b" />
        </div>
        <div className="central-login-content">
          <div className="central-login-emblem" aria-hidden="true">
            <span className="central-login-halo" />
            <img className="central-login-logo" src={`${BASE_PATH}/LASC-SSKRU-1.png`} width="48" height="48" alt="" />
          </div>
          <p role="status" className="central-login-text">
            {loading ? 'กำลังโหลด...' : 'กำลังไปหน้าเข้าสู่ระบบส่วนกลาง...'}
          </p>
        </div>
      </main>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
};

export default PrivateRoute;
