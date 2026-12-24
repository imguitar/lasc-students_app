import { useEffect, useState } from 'react';
import { BrowserRouter as Router } from 'react-router-dom';
import AppRoutes from './AppRoutes';
import { loadHolidaysFromServer } from './utils/thaiHolidays';
import { loadSessionUser } from './utils/sso';
import { CoopSplashScreen } from './components/CoopSplashScreen';
import './App.css';

// หน้าสำหรับสถานประกอบการใช้ลิงก์เฉพาะ ไม่ต้องมีบัญชี
const isPublicPage = () => window.location.pathname.startsWith('/coop/public/');

function App() {
  const [ready, setReady] = useState(isPublicPage);
  const [failed, setFailed] = useState(false);

  // หน้าต่าง ๆ อ่านผู้ใช้จาก localStorage ตั้งแต่ render แรก จึงรอผลเซสชันก่อน
  useEffect(() => {
    if (isPublicPage()) return;
    loadSessionUser().then(() => setReady(true)).catch(() => setFailed(true));
  }, []);

  // วันหยุดนักขัตฤกษ์จากฐานข้อมูล (ใช้ทั้งปฏิทินและการคำนวณวันทำการ)
  useEffect(() => {
    loadHolidaysFromServer();
  }, []);

  if (failed) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-4">
        <p role="alert" className="m-0 text-sm text-slate-700">เชื่อมต่อระบบไม่สำเร็จ</p>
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
