import { useState } from 'react';
import useAsyncData from '../../hooks/useAsyncData';
import { LoadingBlock, ErrorRetry } from '../../components/common/AsyncStates';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import { Box, Button, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField } from '@mui/material';
import { Building2, Eye, GraduationCap, Mail, Search } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import '../Admin/Dashboard/AdminDashboardPage.css'; // Reuse styles
import '../Admin/Dashboard/StudentListPage.css';

const AdvisorStudentListPage = () => {
    const navigate = useNavigate();
    const [students, setStudents] = useState([]);
    const [advisorDept, setAdvisorDept] = useState('');

    // ดึงรายชื่อนักศึกษา: ยกเลิกอัตโนมัติเมื่อออกจากหน้า, ล้มเหลวมีปุ่มลองใหม่, ไม่แสดง Empty State ระหว่างโหลด
    const { loading, error: loadError, reload } = useAsyncData(async (signal) => {
        const userStr = localStorage.getItem('user');
        if (!userStr) {
            navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
            return null;
        }
        const user = JSON.parse(userStr);
        if (user.role !== 'advisor') {
            navigate('/dashboard');
            return null;
        }

        // นักศึกษาที่มีสิทธิ์ฝึกงาน = ชั้นปี 4 ขึ้นไปที่ยังไม่จบ (backend ส่งเฉพาะคนที่กำลังศึกษา) หรือยื่นคำร้องแล้ว
        // รหัสขึ้นต้นด้วยปีเข้า (พ.ศ. 2 หลัก) ปีการศึกษาเริ่มเดือนมิถุนายน เช่น ปีการศึกษา 2569 → รหัส 66 ลงไป
        const now = new Date();
        const internshipCohort = now.getFullYear() + 543 - 2500 - (now.getMonth() < 5 ? 1 : 0) - 3;
        const isEligible = (stu) => {
            const code = String(stu.student_code || stu.studentId || stu.username || '').trim();
            return Number(code.slice(0, 2)) <= internshipCohort || Boolean(stu.latest_request_status);
        };

        let deptName = user.department || user.major || '';
        let deptId = user.department_id;
        if (!deptId) {
            // user ใน localStorage อาจไม่มี department_id — ดึงข้อมูลสดจาก /auth/me
            const meRes = await api.get('/auth/me', { signal });
            const me = meRes.data.user || {};
            deptName = me.department || me.major || deptName;
            deptId = me.department_id;
        }
        const res = await api.get('/users', { params: { role: 'student', department_id: deptId, department: deptName }, signal });
        return { deptName, students: (res.data.data || []).filter(isEligible) };
    }, 'advisor-students', {
        onSuccess: (d) => {
            if (!d) return;
            setAdvisorDept(d.deptName);
            setStudents(d.students);
        },
    });

    // แปลงสถานะคำร้องล่าสุด → badge ขั้นตอนการฝึกงาน (แทนสถานะบัญชี "ใช้งาน")
    const getStepBadge = (stu) => {
        const s = String(stu.latest_request_status || '').trim();
        if (!s) {
            return { label: 'ยังไม่ยื่นคำร้อง', cls: 'bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] border border-[var(--coop-border)]' };
        }
        if (s.includes('ไม่อนุมัติ') || s.includes('ปฏิเสธ') || s.includes('แก้ไข')) {
            return { label: 'ส่งกลับแก้ไข', cls: 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)]' };
        }
        if (s.includes('นิเทศ') || s.includes('ประเมินเสร็จ') || s.includes('ฝึกงานเสร็จ')) {
            return { label: 'นิเทศ / ประเมินเสร็จสิ้น', cls: 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)]' };
        }
        if (s.includes('รอสถานประกอบการ') || s.includes('หนังสือ')) {
            return { label: 'รอสถานประกอบการตอบรับ', cls: 'bg-[var(--coop-info-bg)] text-[var(--coop-info)] border border-[var(--coop-info-border)]' };
        }
        if (s.includes('ออกฝึกงาน') || s.includes('กำลังฝึกงาน') || s.includes('อนุมัติแล้ว') || s.includes('ตอบรับ')) {
            return { label: 'กำลังฝึกงาน', cls: 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]' };
        }
        if (s.includes('รอ')) {
            return { label: 'รออาจารย์ / ผู้ดูแลตรวจสอบ', cls: 'bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border border-[var(--coop-warning-border)]' };
        }
        return { label: s, cls: 'bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] border border-[var(--coop-border)]' };
    };

    // อีเมลทางการ: ใช้อีเมลจริงถ้ามี ไม่ใช่โดเมนเก่า @student.sskru.ac.th
    const displayEmail = (stu) => {
        const code = String(stu.student_code || stu.studentId || stu.username || '').trim();
        const email = String(stu.email || '').trim();
        if (email.includes('@') && !email.includes('@student.sskru.ac.th')) return email;
        return code ? `stu${code}@sskru.ac.th` : '-';
    };

    // Sorting for the table — default เรียงตามรหัสนักศึกษา (ตัวเลขท้าย) น้อย → มาก
    const [sortBy, setSortBy] = useState('student_code');
    const [sortDir, setSortDir] = useState('asc');

    const toggleSort = (key) => {
        if (sortBy === key) {
            setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortBy(key);
            setSortDir('asc');
        }
    };

    const [search, setSearch] = useState('');

    const sortedStudents = [...students].sort((a, b) => {
        if (!sortBy) return 0;
        const va = a[sortBy] ?? '';
        const vb = b[sortBy] ?? '';
        if (sortBy === 'student_code') {
            const na = parseInt(String(va).replace(/[^0-9]/g, ''), 10) || 0;
            const nb = parseInt(String(vb).replace(/[^0-9]/g, ''), 10) || 0;
            return (na - nb) * (sortDir === 'asc' ? 1 : -1);
        }
        return String(va).localeCompare(String(vb), 'th-TH', { numeric: true }) * (sortDir === 'asc' ? 1 : -1);
    });

    const visibleStudents = sortedStudents.filter((stu) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return [
            stu.name || stu.full_name,
            stu.student_code || stu.studentId || stu.username,
            displayEmail(stu),
            stu.active_company_name || stu.company_name,
        ].some((v) => String(v || '').toLowerCase().includes(q));
    });

    return (
        <>

            <main className="admin-main">
                <PageHeader
                    icon={GraduationCap}
                    title="รายชื่อนักศึกษาในที่ปรึกษา"
                    subtitle={`สาขาวิชา: ${advisorDept || 'ไม่ระบุสาขา'} • เฉพาะนักศึกษาที่มีสิทธิ์ฝึกงาน (ชั้นปี 4 ขึ้นไป)`}
                />

                <Paper className="content-section" elevation={0} sx={{ width: '100%', bgcolor: 'var(--coop-surface)', color: 'var(--coop-text)', boxShadow: 'none', borderRadius: 2 }}>
                    <div className="section-header" style={{ background: 'transparent' }}>
                        <h2>นักศึกษาที่มีสิทธิ์ฝึกงาน ({loading ? '...' : students.length})</h2>
                    </div>

                    <Box sx={{ px: 2, pb: 1.5 }}>
                        <TextField
                            fullWidth
                            size="small"
                            placeholder="ค้นหาชื่อ, รหัสนักศึกษา, อีเมล หรือสถานประกอบการ"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            InputProps={{
                                startAdornment: <Search className="w-4 h-4 text-[var(--coop-muted)]" style={{ marginRight: 8, flexShrink: 0 }} />,
                            }}
                            disabled={loading}
                        />
                    </Box>

                    {loading ? (
                        <Box sx={{ px: 2, pb: 2 }}><LoadingBlock rows={5} variant="table" label="กำลังโหลดรายชื่อนักศึกษา..." /></Box>
                    ) : loadError ? (
                        <Box sx={{ px: 2, pb: 2 }}><ErrorRetry message="โหลดรายชื่อนักศึกษาไม่สำเร็จ" onRetry={reload} /></Box>
                    ) : (
                    <>
                    <TableContainer component={Box} className="table-responsive" sx={{ px: 2, pb: 2, overflowX: 'auto', display: { xs: 'none', md: 'block' } }}>
                        <Table size="small" className="data-table" stickyHeader>
                            <TableHead>
                                <TableRow>
                                    <TableCell className="sortable" onClick={() => toggleSort('student_code')}>รหัสนักศึกษา {sortBy === 'student_code' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</TableCell>
                                    <TableCell className="sortable" onClick={() => toggleSort('name')}>ชื่อ-นามสกุล {sortBy === 'name' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</TableCell>
                                    <TableCell className="sortable" onClick={() => toggleSort('email')}>อีเมล {sortBy === 'email' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</TableCell>
                                    <TableCell className="sortable" onClick={() => toggleSort('phone')}>เบอร์โทร {sortBy === 'phone' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</TableCell>
                                    <TableCell>สถานะ / ขั้นตอน</TableCell>
                                    <TableCell></TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {visibleStudents.length > 0 ? (
                                    visibleStudents.map((stu, index) => (
                                        <TableRow key={stu.id || index} hover>
                                            <TableCell>{stu.student_code || stu.studentId || stu.username}</TableCell>
                                            <TableCell>{stu.name || stu.full_name || '-'}</TableCell>
                                            <TableCell>{displayEmail(stu)}</TableCell>
                                            <TableCell>{stu.phone || stu.request_phone || '-'}</TableCell>
                                            <TableCell>
                                                {(() => {
                                                    const badge = getStepBadge(stu);
                                                    return (
                                                        <div className="flex flex-col items-start gap-1">
                                                            <span
                                                                title={stu.latest_request_status || ''}
                                                                className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${badge.cls}`}
                                                            >
                                                                {badge.label}
                                                            </span>
                                                            {stu.company_name && (
                                                                <span className="text-[11px] text-[var(--coop-muted)] truncate max-w-[180px]" title={stu.company_name}>
                                                                    {stu.company_name}
                                                                </span>
                                                            )}
                                                        </div>
                                                    );
                                                })()}
                                            </TableCell>
                                            <TableCell>
                                                <Link to={`/dashboard/student/${stu.student_code || stu.studentId || stu.username}`} className="view-btn">
                                                    ดูรายละเอียด
                                                </Link>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={6} align="center" sx={{ py: 2.5 }}>
                                            {search ? 'ไม่พบข้อมูลที่ตรงกับคำค้นหา' : 'ไม่พบนักศึกษาในสาขานี้'}
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </TableContainer>

                    {/* Mobile Card Stack View (<768px) — ตามกฎ Table-to-Card ใน skill section 4 */}
                    <Box sx={{ display: { xs: 'flex', md: 'none' }, flexDirection: 'column', gap: 1.5, px: 2, pb: 2 }}>
                        {visibleStudents.length === 0 ? (
                            <Box sx={{ py: 4, textAlign: 'center', color: 'var(--coop-muted)', fontSize: '0.875rem' }}>
                                {search ? 'ไม่พบข้อมูลที่ตรงกับคำค้นหา' : 'ไม่พบนักศึกษาในสาขานี้'}
                            </Box>
                        ) : (
                            visibleStudents.map((stu, index) => {
                                const badge = getStepBadge(stu);
                                const code = stu.student_code || stu.studentId || stu.username;
                                const company = stu.active_company_name || stu.company_name;
                                return (
                                    <Box key={stu.id || index} sx={{ bgcolor: 'var(--coop-surface)', p: 2, borderRadius: '16px', border: '1px solid var(--coop-border)' }}>
                                        {/* หัวการ์ด: ชื่อ/รหัส + badge สถานะ */}
                                        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
                                            <Box sx={{ minWidth: 0 }}>
                                                <Box sx={{ fontWeight: 600, color: 'var(--coop-text)', fontSize: '0.875rem' }}>
                                                    {stu.name || stu.full_name || '-'}
                                                </Box>
                                                <Box sx={{ color: 'var(--coop-muted)', fontSize: '0.75rem', fontFamily: 'monospace' }}>{code || '-'}</Box>
                                            </Box>
                                            <Box
                                                component="span"
                                                title={stu.latest_request_status || ''}
                                                className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 ${badge.cls}`}
                                            >
                                                {badge.label}
                                            </Box>
                                        </Box>

                                        {/* เนื้อหาการ์ด: อีเมล + บริษัทล่าสุด */}
                                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, mt: 1.5, pt: 1.5, borderTop: '1px solid var(--coop-divider)', fontSize: '0.75rem', color: 'var(--coop-text-secondary)' }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                                <Mail className="w-3.5 h-3.5 text-[var(--coop-muted)] shrink-0" />
                                                <span className="break-all">{displayEmail(stu)}</span>
                                            </Box>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                                <Building2 className="w-3.5 h-3.5 text-[var(--coop-primary)] shrink-0" />
                                                <span className="break-words">{company || '-'}</span>
                                            </Box>
                                        </Box>

                                        {/* ปุ่มท้ายการ์ด — full width 44px */}
                                        <Button
                                            fullWidth
                                            variant="outlined"
                                            startIcon={<Eye className="w-4 h-4" />}
                                            onClick={() => navigate(`/dashboard/student/${code}`)}
                                            sx={{
                                                minHeight: '44px', mt: 1.5, borderRadius: '12px', textTransform: 'none', fontWeight: 700,
                                                color: 'var(--coop-primary)', borderColor: 'var(--coop-primary-soft-border)', bgcolor: 'var(--coop-primary-soft)',
                                                '&:hover': { bgcolor: 'var(--coop-surface-hover)', borderColor: 'var(--coop-border-strong)' },
                                            }}
                                        >
                                            ดูรายละเอียดคำร้อง
                                        </Button>
                                    </Box>
                                );
                            })
                        )}
                    </Box>
                    </>
                    )}
                </Paper>
            </main>
        </>
    );
};

export default AdvisorStudentListPage;
