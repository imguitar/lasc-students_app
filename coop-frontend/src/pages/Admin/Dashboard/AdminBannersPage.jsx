import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import '../Dashboard/AdminDashboardPage.css';
import BannerManager from '../../../components/admin/BannerManager';
import PageHeader from '../../../components/PageHeader';
import { LayoutTemplate } from 'lucide-react';

const AdminBannersPage = () => {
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
          icon={LayoutTemplate}
          title="แบนเนอร์หน้าแรก"
          subtitle="จัดการสไลด์แบนเนอร์ประชาสัมพันธ์บนหน้าแรก แนบลิงก์ภายนอก เช่น Facebook / Google Form"
        />
        <BannerManager />
      </main>
    </>
  );
};

export default AdminBannersPage;
