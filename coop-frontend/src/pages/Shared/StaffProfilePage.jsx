import { ExternalLink, User } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import PageHeader from '../../components/PageHeader';
import { ProfileField, ProfileSectionTitle } from '../../components/profile/ProfileFields';
import '../Admin/Dashboard/AdminDashboardPage.css';

const ROLE_LABELS = { admin: 'ผู้ดูแลระบบ', advisor: 'อาจารย์ที่ปรึกษา / อาจารย์นิเทศ' };

/** โปรไฟล์บุคลากร (อ่านอย่างเดียว): ข้อมูลบุคคลและบัญชีแก้ไขที่ LASC ERP ที่เดียว */
const StaffProfilePage = ({ role }) => {
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  if (!user) return <Navigate to={`/login?next=/${role}-dashboard/profile`} replace />;
  if (user.role !== role) return <Navigate to="/" replace />;

  return (
    <main className="admin-main">
      <div className="unified-card w-full max-w-5xl mx-auto">
        <PageHeader icon={User} title="โปรไฟล์" subtitle="ข้อมูลบุคคลและบัญชีจาก LASC ERP" pill={ROLE_LABELS[role]} />
        <div className="content-wrapper">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3.5">
            <ProfileSectionTitle hint="แก้ไขได้ที่ LASC ERP">ข้อมูลบัญชี</ProfileSectionTitle>
            <ProfileField locked label="ชื่อ-นามสกุล" value={user.name || '-'} />
            <ProfileField locked label="บทบาทในระบบนี้" value={user.isDepartmentHead ? 'ประธานสาขาวิชา' : ROLE_LABELS[role]} />
            <ProfileField locked label="สาขาวิชา" value={user.department || '-'} />
            <ProfileField locked label="อีเมล" value={user.email || '-'} />
          </div>
          <div className="mt-6 pt-5 border-t border-slate-100">
            <a
              href={user.account_url}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium no-underline transition"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" /> จัดการบัญชี รหัสผ่าน และ LINE ใน LASC ERP
            </a>
          </div>
        </div>
      </div>
    </main>
  );
};

export default StaffProfilePage;
