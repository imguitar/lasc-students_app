import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import '../Dashboard/AdminDashboardPage.css';
import AnnouncementManager from '../../../components/admin/AnnouncementManager';
import PageHeader from '../../../components/PageHeader';
import { Megaphone } from 'lucide-react';

const AdminAnnouncementsPage = () => {
  const navigate = useNavigate();

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (!userStr) { navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/')); return; }
    const user = JSON.parse(userStr);
    if (user.role !== 'admin') { navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/')); return; }
  }, [navigate]);

  return (
    <>

      <main className="admin-main">
        <PageHeader
          icon={Megaphone}
          title="ข่าวประชาสัมพันธ์"
          subtitle="จัดการข่าวสำหรับแสดงบนหน้าแรก เช่น บริษัท/โรงพยาบาลที่เปิดรับฝึกงาน"
        />

        <AnnouncementManager />
      </main>
    </>
  );
};

export default AdminAnnouncementsPage;
