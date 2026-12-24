import React, { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { redirectToLogin } from '../services/api';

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
      <div className="flex items-center justify-center min-h-screen">
        <div role="status" className="text-lg">{loading ? 'กำลังโหลด...' : 'กำลังไปหน้าเข้าสู่ระบบ...'}</div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
};

export default PrivateRoute;
