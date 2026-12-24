import { useEffect, useState } from 'react';
import { BrowserRouter as Router } from 'react-router-dom';
import AppRoutes from './AppRoutes';
import { loadHolidaysFromServer } from './utils/thaiHolidays';
import { loadSessionUser } from './utils/sso';
import { clearFromThemeFromUrl } from './utils/themeTransition';
import { CoopSplashScreen } from './components/CoopSplashScreen';
import './App.css';

// หน้าสำหรับสถานประกอบการใช้ลิงก์เฉพาะ ไม่ต้องมีบัญชี
const isPublicPage = () => window.location.pathname.startsWith('/coop/public/');

function App() {
  const [ready, setReady] = useState(isPublicPage);
  const [failed, setFailed] = useState(false);

  // หน้าต่าง ๆ อ่านผู้ใช้จาก localStorage ตั้งแต่ render แรก จึงรอผลเซสชันก่อน
  // หากข้ามระบบด้วยธีมที่ต่างกัน (from_theme != data-theme) ให้รอแอนิเมชัน cross-fade (650ms) จบก่อนเข้าหน้าแอป
  useEffect(() => {
    if (isPublicPage()) return undefined;
    let active = true;
    const started = performance.now();
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const fromTheme = document.documentElement.dataset.fromTheme;
    const hasMismatch = (fromTheme === 'light' || fromTheme === 'dark') && fromTheme !== document.documentElement.dataset.theme;
    const minWait = hasMismatch && !reduced ? 700 : 0;
    let timer = null;
    let settled = false;
    const finish = () => {
      if (!active || settled) return;
      settled = true;
      if (timer) window.clearTimeout(timer);
      clearFromThemeFromUrl();
      setReady(true);
    };
    // กันหน้าจอค้าง spinner ตลอดไปหากคำขอเช็กเซสชันช้าหรือเกิดข้อผิดพลาด
    const safetyTimer = window.setTimeout(finish, 6500);
    loadSessionUser()
      .catch(() => {
        if (!active) return;
        localStorage.removeItem('user');
        // หน้า /login หรือหน้าสาธารณะต้องเปิดต่อได้ ไม่ค้าง spinner
        if (!window.location.pathname.startsWith('/coop/login')) {
          setFailed(true);
        }
      })
      .finally(() => {
        if (!active) return;
        const wait = Math.max(0, minWait - (performance.now() - started));
        if (wait > 0) timer = window.setTimeout(finish, wait);
        else finish();
      });
    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
      window.clearTimeout(safetyTimer);
    };
  }, []);

  // วันหยุดนักขัตฤกษ์จากฐานข้อมูล (ใช้ทั้งปฏิทินและการคำนวณวันทำการ)
  useEffect(() => {
    loadHolidaysFromServer();
  }, []);

  if (failed) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-4">
        <p role="alert" className="m-0 text-sm text-[var(--coop-text-secondary)]">เชื่อมต่อระบบไม่สำเร็จ</p>
        <button type="button" onClick={() => window.location.reload()} className="min-h-[44px] px-5 rounded-xl border-0 bg-violet-600 text-white text-sm font-semibold cursor-pointer">ลองใหม่</button>
      </main>
    );
  }
  if (!ready) return <CoopSplashScreen statusText="กำลังโหลดระบบฝึกประสบการณ์วิชาชีพ..." />;

  return (
    <Router basename="/coop">
      <AppRoutes />
    </Router>
  );
}

export default App;
