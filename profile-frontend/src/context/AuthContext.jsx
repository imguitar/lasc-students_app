import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import { authService } from '../services';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadUser = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setUser(await authService.getSessionUser());
    } catch (failure) {
      setError(failure.response?.data?.message || 'เชื่อมต่อระบบไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // ข้อมูลเข้าสู่ระบบแบบเดิมที่ค้างในเครื่อง
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    loadUser();
  }, [loadUser]);

  const logout = async () => {
    await authService.logout();
    window.location.assign('/login');
  };

  const updateUser = (updatedUserData) => setUser((prev) => ({ ...prev, ...updatedUserData }));

  const value = { user, setUser, updateUser, logout, loading, error, reload: loadUser, isAuthenticated: !!user };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
