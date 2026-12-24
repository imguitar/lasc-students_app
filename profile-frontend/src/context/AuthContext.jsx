import React, { createContext, useState, useContext, useEffect, useCallback, useRef } from 'react';
import { authService } from '../services';
import { BASE_PATH } from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const version = useRef(0);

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
    loadUser();
  }, [loadUser]);

  // ตรวจเซสชันซ้ำเงียบ ๆ (ไม่ขึ้นหน้าโหลด) เช่น เข้าหรือออกจากระบบในแท็บอื่น; เครือข่ายขัดข้องให้คงสถานะเดิม
  const refreshUser = useCallback(async () => {
    const mine = ++version.current;
    try {
      const next = await authService.getSessionUser();
      if (mine !== version.current) return; // มีการตรวจใหม่กว่าหรือออกจากระบบไปแล้ว
      setUser((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      setError('');
    } catch { /* คงสถานะเดิม */ }
  }, []);

  /** stay: อยู่หน้าเดิมแล้วล้างผู้ใช้ออกจาก state แทนการกลับหน้า Home (ใช้ replace กันกด Back กลับเข้าแดชบอร์ด) */
  const logout = async ({ stay = false } = {}) => {
    await authService.logout();
    version.current += 1;
    setUser(null);
    if (!stay) window.location.replace(`${BASE_PATH}/`);
  };

  const updateUser = (updatedUserData) => setUser((prev) => ({ ...prev, ...updatedUserData }));

  const value = { user, setUser, updateUser, logout, loading, error, reload: loadUser, refreshUser, isAuthenticated: !!user };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
