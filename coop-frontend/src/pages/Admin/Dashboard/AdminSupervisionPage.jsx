import { useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import api from '../../../api/axios';
import { ErrorRetry } from '../../../components/common/AsyncStates';
import PageHeader from '../../../components/PageHeader';
import SupervisionVisits from '../../../components/SupervisionVisits';
import useAsyncData from '../../../hooks/useAsyncData';
import { SUPERVISABLE_STATUSES } from '../../../utils/supervision';
import './AdminDashboardPage.css';

/** ตารางนิเทศทุกสาขา: กำหนดนัดกลุ่ม แก้เวลา และยืนยันชั่วโมง */
const AdminSupervisionPage = () => {
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  const isAdmin = user?.role === 'admin';
  const [options, setOptions] = useState({ students: [], advisors: [] });
  const { error, reload } = useAsyncData(async (signal) => {
    const [requests, users] = await Promise.all([api.get('/requests', { signal }), api.get('/users', { params: { role: 'advisor' }, signal })]);
    return { students: requests.data.data.filter((request) => SUPERVISABLE_STATUSES.includes(request.status)), advisors: users.data.data };
  }, 'supervision-options', { enabled: isAdmin, onSuccess: setOptions });

  if (!user) return <Navigate to="/login?next=/admin-dashboard/supervision" replace />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return (
    <main className="admin-main">
      <div className="unified-card w-full max-w-7xl mx-auto">
        <PageHeader icon={CalendarCheck} title="ตารางนิเทศงาน" subtitle="กำหนดเวลาและยืนยันชั่วโมงนิเทศของอาจารย์" />
        <div className="content-wrapper">
          {error && <ErrorRetry message="โหลดรายชื่อสำหรับนัดกลุ่มไม่สำเร็จ" onRetry={reload} />}
          <SupervisionVisits students={options.students} advisors={options.advisors} />
        </div>
      </div>
    </main>
  );
};

export default AdminSupervisionPage;
