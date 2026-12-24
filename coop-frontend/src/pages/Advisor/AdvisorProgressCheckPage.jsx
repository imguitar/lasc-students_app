import { ModalActions, ModalCancelButton } from '../../components/ModalActions';
import { useEffect, useMemo, useRef, useState } from 'react';
import useAsyncData from '../../hooks/useAsyncData';
import { LoadingBlock, ErrorRetry } from '../../components/common/AsyncStates';
import AttendanceCalendar from '../../components/AttendanceCalendar';
import { ArrowRight, Calendar, CheckCircle2, ListOrdered, PenLine, X } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  IconButton,
  Typography,
} from '@mui/material';
import '../Admin/Dashboard/AdminDashboardPage.css';

const AdvisorProgressCheckPage = () => {
  const navigate = useNavigate();
  const [advisorName, setAdvisorName] = useState('');
  const [advisorDept, setAdvisorDept] = useState('');
  const [requests, setRequests] = useState([]);
  const [checkins, setCheckins] = useState([]);
  const [filters, setFilters] = useState({ status: 'all', search: '' });
  const [historyDialog, setHistoryDialog] = useState({
    open: false,
    studentName: '',
    studentId: '',
    entries: [],
  });
  const [dialogView, setDialogView] = useState('calendar');

  const internshipStatuses = useMemo(() => new Set([
    'ออกฝึกงาน', 'กำลังออกฝึกงาน',
    'อนุมัติแล้ว (รอออกฝึกงาน)', 'สิ้นสุดการฝึกงาน (รอประเมิน)',
    'ประเมินเสร็จแล้ว', 'ประเมินจากสถานประกอบการแล้ว', 'ประเมินจากอาจารย์แล้ว',
    'ฝึกงานเสร็จแล้ว', 'เสร็จสิ้นสมบูรณ์',
    // enum ภาษาอังกฤษที่อาจเจอในฐานข้อมูล
    'INTERNING', 'IN_PROGRESS', 'TRAINING', 'START_INTERNSHIP', 'COMPLETED'
  ]), []);

  const normalize = (value) => String(value || '').trim();
  const normalizeLower = (value) => String(value || '').trim().toLowerCase();
  // ตัดคำนำหน้า "สาขา"/"สาขาวิชา" และช่องว่างออกก่อนเทียบ กันชื่อสาขาไม่ตรงกันเป๊ะ
  const normalizeDept = (value) =>
    String(value || '')
      .replace(/^\s*สาขาวิชา\s*/, '')
      .replace(/^\s*สาขา\s*/, '')
      .replace(/\s+/g, '')
      .trim();

  // ดึงคำร้อง + ประวัติเช็คชื่อของสาขา (signal ใช้ยกเลิกคำขอเมื่อออกจากหน้า)
  const fetchProgress = async (dept, signal) => {
    const [reqRes, checkinRes] = await Promise.all([
      api.get('/requests', { signal }),
      api.get('/checkins', { signal }),
    ]);
    const allRequests = reqRes.data.data || [];
    const allCheckins = checkinRes.data.data || [];

    const deptKey = normalizeDept(dept);
    const departmentRequests = allRequests.filter((request) => {
      const requestDept = request.department || request.details?.student_info?.major || '';
      const sameDept = deptKey ? normalizeDept(requestDept) === deptKey : true;
      return sameDept && internshipStatuses.has(normalize(request.status));
    });
    return { requests: departmentRequests, checkins: allCheckins };
  };

  const advisorUser = (() => {
    try {
      const user = JSON.parse(localStorage.getItem('user') || 'null');
      return user && user.role === 'advisor' ? user : null;
    } catch {
      return null;
    }
  })();
  const advisorDeptKey = advisorUser ? (advisorUser.department || advisorUser.major || '') : '';

  // ลำดับคำขอรีเฟรชเบื้องหลัง: ผลของคำขอเก่าที่ตอบช้ากว่าห้ามเขียนทับผลใหม่
  const refreshSeq = useRef(0);
  const applyProgress = (d) => {
    setRequests(d.requests);
    setCheckins(d.checkins);
  };

  // โหลดครั้งแรก: มีสถานะโหลด/ผิดพลาด/ลองใหม่ ไม่แสดง Empty State ระหว่างรอ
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
    return fetchProgress(user.department || user.major || '', signal);
  }, 'advisor-progress', {
    onSuccess: (d) => {
      if (!d) return;
      refreshSeq.current += 1;
      applyProgress(d);
    },
  });

  useEffect(() => {
    if (!advisorUser) return undefined;
    setAdvisorName(advisorUser.name || advisorUser.full_name || 'อาจารย์ที่ปรึกษา');
    setAdvisorDept(advisorDeptKey);

    // รีเฟรชเบื้องหลังเมื่อกลับมาที่แท็บ/หน้าต่าง (ไม่กระพริบเป็น Skeleton)
    const controller = new AbortController();
    const refresh = async () => {
      const seq = ++refreshSeq.current;
      try {
        const d = await fetchProgress(advisorDeptKey, controller.signal);
        if (seq === refreshSeq.current && !controller.signal.aborted) applyProgress(d);
      } catch (err) {
        if (!controller.signal.aborted && err.code !== 'ERR_CANCELED') console.error('Failed to refresh data:', err);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };

    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      controller.abort();
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [advisorDeptKey, internshipStatuses]);

  const getRequestIdentity = (request) => {
    const ids = [
      request.studentId,
      request.student_code,
      request.username,
      request.email,
      request.details?.student_info?.studentId,
      request.details?.student_info?.email,
    ]
      .map(normalize)
      .filter(Boolean);

    const names = [request.studentName, request.details?.student_info?.name]
      .map(normalizeLower)
      .filter(Boolean);

    return { ids, names };
  };

  const getRequestCheckins = (request) => {
    const { ids, names } = getRequestIdentity(request);
    return checkins
      .filter((entry) => {
        const entryId = normalize(entry.studentId);
        const entryName = normalizeLower(entry.studentName);
        const byId = ids.length > 0 && ids.includes(entryId);
        const byName = names.length > 0 && names.includes(entryName);
        return ids.length === 0 && names.length === 0 ? false : (byId || byName);
      })
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  };

  const rows = requests.map((request) => {
    const requestCheckins = getRequestCheckins(request);
    return {
      ...request,
      checkinCount: requestCheckins.length,
      latestCheckinDate: requestCheckins[0]?.date || '-',
      checkinEntries: requestCheckins,
    };
  });

  const filteredRows = rows.filter((row) => {
    if (filters.status !== 'all' && row.status !== filters.status) {
      return false;
    }
    if (!filters.search) {
      return true;
    }
    const term = normalizeLower(filters.search);
    const values = [
      row.studentName,
      row.studentId,
      row.active_company_name,
      row.company,
      row.companyName,
    ].map(normalizeLower);
    return values.some((value) => value.includes(term));
  });

  const statusLabel = {
    present: 'มา',
    late: 'สาย',
    absent: 'ขาด',
    sick: 'ลาป่วย',
    personal: 'ลากิจ',
    holiday: 'วันหยุด',
    'un-checked': 'ไม่ได้เช็คชื่อ',
  };

  const statusCardCls = {
    present: 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)]',
    late: 'bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border border-[var(--coop-warning-border)]',
    absent: 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)]',
    sick: 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)]',
    personal: 'bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border border-[var(--coop-warning-border)]',
    holiday: 'bg-[var(--coop-info-bg)] text-[var(--coop-info)] border border-[var(--coop-info-border)]',
  };

  const formatThaiDate = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // ตำแหน่งฝึกงาน "ปัจจุบัน" ต่อแถว — ถ้ามี relocation completed ใช้บริษัท/ช่วงวันใหม่ล่าสุด
  const getActivePlacement = (row) => {
    const relocated = Number(row.has_completed_relocation) === 1 && !!row.active_company_name;
    return {
      relocated,
      company: (relocated && row.active_company_name) || row.company || row.companyName || '-',
      previousCompany: relocated ? (row.company || row.companyName || '') : '',
      startDate: (relocated && row.active_start_date) || row.internship_start_date || row.startDate || row.details?.startDate || row.submittedDate || '',
      endDate: (relocated && row.active_end_date) || row.internship_end_date || row.endDate || row.details?.endDate || '',
    };
  };

  const openHistoryDialog = (row) => {
    const sDate = (Number(row.has_completed_relocation) === 1 && row.active_start_date) || row.internship_start_date || (internshipStatuses.has(normalize(row.status)) ? String(row.updated_at || row.submittedDate || '').split('T')[0] : null);
    setHistoryDialog({
      open: true,
      studentName: row.studentName || '-',
      studentId: row.studentId || '-',
      internshipStartDate: sDate,
      entries: row.checkinEntries,
    });
  };

  const closeHistoryDialog = () => {
    setHistoryDialog({
      open: false,
      studentName: '',
      studentId: '',
      internshipStartDate: null,
      entries: [],
    });
  };

  return (
    <>

      <main className="admin-main">
        <PageHeader
          icon={CheckCircle2}
          title="เช็ค Progress นักศึกษา"
          subtitle={`ติดตามประวัติรายงานประจำวัน (ดูอย่างเดียว) • ${advisorName}`}
          pill={`สาขา: ${advisorDept || '-'}`}
        />

        <Paper className="content-section" elevation={0} sx={{ width: '100%' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '220px 1fr' }, gap: 1.5, mb: 2 }}>
            <TextField
              select
              size="small"
              label="สถานะ"
              value={filters.status}
              onChange={(event) => setFilters((prev) => ({ ...prev, status: event.target.value }))}
            >
              <MenuItem value="all">ทั้งหมด</MenuItem>
              <MenuItem value="ออกฝึกงาน">ออกฝึกงาน</MenuItem>
              <MenuItem value="กำลังออกฝึกงาน">กำลังออกฝึกงาน</MenuItem>
              <MenuItem value="สิ้นสุดการฝึกงาน (รอประเมิน)">สิ้นสุดการฝึกงาน (รอประเมิน)</MenuItem>
              <MenuItem value="ประเมินเสร็จแล้ว">ประเมินเสร็จแล้ว</MenuItem>
              <MenuItem value="ฝึกงานเสร็จแล้ว">ฝึกงานเสร็จแล้ว</MenuItem>
            </TextField>
            <TextField
              size="small"
              label="ค้นหา"
              placeholder="ชื่อ, รหัสนักศึกษา, หรือบริษัท"
              value={filters.search}
              onChange={(event) => setFilters((prev) => ({ ...prev, search: event.target.value }))}
            />
          </Box>

          {loading ? (
            <LoadingBlock rows={5} variant="table" label="กำลังโหลดความคืบหน้านักศึกษา..." />
          ) : loadError ? (
            <ErrorRetry message="โหลดข้อมูลความคืบหน้าไม่สำเร็จ" onRetry={reload} />
          ) : (
          <>
          <TableContainer
            component={Box}
            className="compact-table"
            sx={{
              display: { xs: 'none', md: 'block' },
              overflowX: 'hidden',
              '& table': { tableLayout: 'fixed !important', width: '100% !important' },
              '& td, & th': { whiteSpace: 'normal !important', overflow: 'hidden', textOverflow: 'ellipsis' },
            }}
          >
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ width: '20%' }}>นักศึกษา</TableCell>
                  <TableCell sx={{ width: '26%' }}>บริษัท</TableCell>
                  <TableCell sx={{ width: '20%' }}>ช่วงฝึกงาน</TableCell>
                  <TableCell sx={{ width: '11%' }}>จำนวนรายงาน</TableCell>
                  <TableCell sx={{ width: '11%' }}>เช็คล่าสุด</TableCell>
                  <TableCell sx={{ width: '12%' }}>ดูประวัติ</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 3 }}>
                      ไม่พบข้อมูลนักศึกษาที่อยู่ระหว่าง/เสร็จสิ้นการฝึกงานในสาขานี้
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRows.map((row) => {
                    const placement = getActivePlacement(row);
                    return (
                    <TableRow key={row.id} hover>
                      <TableCell>
                        <Stack spacing={0.3}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>{row.studentName || '-'}</Typography>
                          <Typography variant="caption" color="text.secondary">{row.studentId || '-'}</Typography>
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: placement.relocated ? 600 : 400 }}>{placement.company}</Typography>
                        {placement.relocated && placement.previousCompany && (
                          <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.25, fontSize: '11px', color: 'var(--coop-primary)' }}>
                            <ArrowRight size={12} strokeWidth={2.5} />
                            ย้ายมาจาก {placement.previousCompany}
                          </Box>
                        )}
                      </TableCell>
                      <TableCell>
                        {placement.startDate && placement.endDate
                          ? `${formatThaiDate(placement.startDate)} – ${formatThaiDate(placement.endDate)}`
                          : formatThaiDate(placement.startDate) || '-'}
                      </TableCell>
                      <TableCell>{row.checkinCount}</TableCell>
                      <TableCell>{row.latestCheckinDate}</TableCell>
                      <TableCell>
                        <Button size="small" variant="outlined" onClick={() => openHistoryDialog(row)} sx={{ borderColor: 'var(--coop-primary-soft-border)', color: 'var(--coop-primary)', textTransform: 'none', fontWeight: 700, borderRadius: 1.5, '&:hover': { borderColor: 'var(--coop-border-strong)', bgcolor: 'var(--coop-primary-soft)' } }}>
                          ดูรายงานประจำวัน
                        </Button>
                      </TableCell>
                    </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>

          {/* Mobile Card Stack View (<768px) — ตามกฎ Table-to-Card ใน skill section 4 */}
          <Box sx={{ display: { xs: 'flex', md: 'none' }, flexDirection: 'column', gap: 1.5 }}>
            {filteredRows.length === 0 ? (
              <Typography variant="body2" sx={{ py: 4, textAlign: 'center', color: 'var(--coop-muted)' }}>
                ไม่พบข้อมูลนักศึกษาที่อยู่ระหว่าง/เสร็จสิ้นการฝึกงานในสาขานี้
              </Typography>
            ) : (
              filteredRows.map((row) => {
                const placement = getActivePlacement(row);
                return (
                  <Box key={row.id} sx={{ bgcolor: 'var(--coop-surface-nested)', p: 2, borderRadius: '16px', border: '1px solid var(--coop-border)' }}>
                    {/* หัวการ์ด: ชื่อ + รหัส + บริษัทล่าสุด */}
                    <Typography variant="body2" sx={{ fontWeight: 700, color: 'var(--coop-text)', fontSize: '0.875rem' }}>
                      {row.studentName || '-'}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'var(--coop-muted)', display: 'block' }}>
                      {row.studentId || '-'}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: placement.relocated ? 600 : 500, color: 'var(--coop-text-secondary)', fontSize: '0.8125rem', mt: 0.75 }}>
                      {placement.company}
                    </Typography>
                    {placement.relocated && placement.previousCompany && (
                      <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.25, fontSize: '11px', color: 'var(--coop-primary)' }}>
                        <ArrowRight size={12} strokeWidth={2.5} />
                        ย้ายมาจาก {placement.previousCompany}
                      </Box>
                    )}

                    {/* เนื้อหาการ์ด: สรุป grid 2 คอลัมน์ */}
                    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, mt: 1.5, pt: 1.5, borderTop: '1px solid var(--coop-divider)', fontSize: '0.75rem', color: 'var(--coop-text-secondary)' }}>
                      <Box>
                        <Typography variant="caption" sx={{ color: 'var(--coop-muted)', display: 'block', fontSize: '10px' }}>ช่วงฝึกงาน</Typography>
                        {placement.startDate && placement.endDate
                          ? `${formatThaiDate(placement.startDate)} – ${formatThaiDate(placement.endDate)}`
                          : formatThaiDate(placement.startDate) || '-'}
                      </Box>
                      <Box>
                        <Typography variant="caption" sx={{ color: 'var(--coop-muted)', display: 'block', fontSize: '10px' }}>จำนวนรายงาน</Typography>
                        {row.checkinCount} วัน
                      </Box>
                      <Box>
                        <Typography variant="caption" sx={{ color: 'var(--coop-muted)', display: 'block', fontSize: '10px' }}>เช็คล่าสุด</Typography>
                        {row.latestCheckinDate || '-'}
                      </Box>
                    </Box>

                    {/* ปุ่มหลักท้ายการ์ด — full width 44px */}
                    <Button
                      fullWidth
                      variant="contained"
                      onClick={() => openHistoryDialog(row)}
                      sx={{ minHeight: '44px', mt: 1.5, borderRadius: '12px', textTransform: 'none', fontWeight: 700, bgcolor: '#7c3aed', '&:hover': { bgcolor: '#6d28d9' } }}
                    >
                      ดูรายงานประจำวัน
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

      <Dialog 
        open={historyDialog.open} 
        onClose={closeHistoryDialog} 
        fullWidth 
        maxWidth="lg"
        disableScrollLock={true}
        ModalProps={{ disableScrollLock: true }}
        PaperProps={{ sx: { borderRadius: { xs: 2.5, sm: 3 }, p: { xs: 0.5, sm: 1 }, m: { xs: 1, sm: 2 }, width: { xs: 'calc(100% - 16px)', sm: 'auto' } } }}
      >
        <DialogTitle sx={{ pb: 1.5, borderBottom: '1px solid var(--coop-divider)' }}>
          <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h6" sx={{ fontWeight: 700, color: 'var(--coop-text)', fontSize: { xs: '0.9rem', sm: '1.1rem' }, lineHeight: 1.3 }}>
                ประวัติรายงานประจำวัน: {historyDialog.studentName}
              </Typography>
              <Typography variant="caption" sx={{ color: 'var(--coop-muted)' }}>{historyDialog.studentId}</Typography>
            </Box>
            <IconButton
              size="small"
              onClick={closeHistoryDialog}
              aria-label="ปิด"
              sx={{ flexShrink: 0, color: 'var(--coop-muted)', '&:hover': { color: 'var(--coop-text)', bgcolor: 'var(--coop-surface-hover)' } }}
            >
              <X className="w-5 h-5" />
            </IconButton>
          </Box>
          {/* Segmented control — grid-cols-2 ล็อกสัดส่วน 50/50 แน่นอน ไม่เบี้ยวตามความยาว label */}
          <div className="w-full grid grid-cols-2 gap-1 p-1 bg-white/10 rounded-xl border border-white/20 mt-3">
            <button
              type="button"
              onClick={() => setDialogView('calendar')}
              className={`w-full flex items-center justify-center gap-1.5 py-2 text-xs rounded-lg transition-all cursor-pointer border-0 ${
                dialogView === 'calendar'
                  ? 'bg-[var(--coop-primary-solid)] text-white font-semibold shadow-sm'
                  : 'bg-transparent text-[var(--coop-text-secondary)] hover:bg-violet-500/10 font-medium'
              }`}
            >
              <Calendar className={`w-3.5 h-3.5 ${dialogView === 'calendar' ? 'text-white' : 'text-[var(--coop-muted)]'}`} />
              <span>ปฏิทิน</span>
            </button>
            <button
              type="button"
              onClick={() => setDialogView('table')}
              className={`w-full flex items-center justify-center gap-1.5 py-2 text-xs rounded-lg transition-all cursor-pointer border-0 ${
                dialogView === 'table'
                  ? 'bg-[var(--coop-primary-solid)] text-white font-semibold shadow-sm'
                  : 'bg-transparent text-[var(--coop-text-secondary)] hover:bg-violet-500/10 font-medium'
              }`}
            >
              <ListOrdered className={`w-3.5 h-3.5 ${dialogView === 'table' ? 'text-white' : 'text-[var(--coop-muted)]'}`} />
              <span>ตาราง</span>
            </button>
          </div>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 1, sm: 2.5 }, backgroundColor: 'var(--coop-surface-nested)' }}>
          {dialogView === 'calendar' ? (
            <Box sx={{ pt: 1 }}>
              <AttendanceCalendar
                entries={historyDialog.entries}
                studentId={historyDialog.studentId}
                studentName={historyDialog.studentName}
                internshipStartDate={historyDialog.internshipStartDate}
                readOnly
              />
            </Box>
          ) : (
            <TableContainer component={Paper} elevation={0} sx={{ mt: 1, border: '1px solid var(--coop-border)', borderRadius: 2, display: { xs: 'none', md: 'block' } }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>วันที่</TableCell>
                    <TableCell>สถานะ</TableCell>
                    <TableCell>ประสบการณ์ / กิจกรรมที่ทำ</TableCell>
                    <TableCell>ลายเซ็นพี่เลี้ยง</TableCell>
                    <TableCell>หมายเหตุ</TableCell>
                    <TableCell>เวลาบันทึก</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {historyDialog.entries.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} align="center" sx={{ py: 3, color: 'var(--coop-muted)' }}>
                        ยังไม่มีประวัติรายงานประจำวัน
                      </TableCell>
                    </TableRow>
                  ) : (
                    historyDialog.entries.map((entry) => (
                      <TableRow key={`${entry.id}-${entry.date}`} hover>
                        <TableCell sx={{ fontWeight: 600 }}>{entry.date || '-'}</TableCell>
                        <TableCell>{statusLabel[entry.status] || '-'}</TableCell>
                        <TableCell>{entry.work_experience || entry.workExperience || '-'}</TableCell>
                        <TableCell>
                          {entry.supervisor_signature || entry.supervisorSignature ? (
                            <img className="coop-signature-ink"
                              src={entry.supervisor_signature || entry.supervisorSignature}
                              alt="Supervisor Signature"
                              style={{ maxHeight: 32, maxWidth: 100, objectFit: 'contain' }}
                            />
                          ) : (
                            '-'
                          )}
                        </TableCell>
                        <TableCell>{entry.note || '-'}</TableCell>
                        <TableCell>{entry.createdAt ? new Date(entry.createdAt).toLocaleString('th-TH') : '-'}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          )}
          {/* Mobile Card Stack (<768px) — แทนตารางในแท็บ "ตาราง" บนมือถือ */}
          {dialogView === 'table' && (
            <Box sx={{ display: { xs: 'flex', md: 'none' }, flexDirection: 'column', gap: 1.25, mt: 1, maxHeight: '50vh', overflowY: 'auto', pr: 0.5 }}>
              {historyDialog.entries.length === 0 ? (
                <Box sx={{ py: 4, textAlign: 'center', color: 'var(--coop-muted)', fontSize: '0.8125rem' }}>
                  ยังไม่มีประวัติรายงานประจำวัน
                </Box>
              ) : (
                historyDialog.entries.map((entry) => (
                  <Box key={`${entry.id}-${entry.date}`} sx={{ bgcolor: 'var(--coop-surface)', p: 1.5, borderRadius: '12px', border: '1px solid var(--coop-border)' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                      <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: '0.75rem', fontWeight: 600, color: 'var(--coop-text)' }}>
                        <Calendar className="w-3.5 h-3.5 text-[var(--coop-primary)] shrink-0" />
                        {entry.date || '-'}
                      </Box>
                      <Box
                        component="span"
                        className={`text-[11px] px-2 py-0.5 rounded-full font-medium shrink-0 ${statusCardCls[entry.status] || 'bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] border border-[var(--coop-border)]'}`}
                      >
                        {statusLabel[entry.status] || '-'}
                      </Box>
                    </Box>
                    <Box sx={{ fontSize: '0.75rem', color: 'var(--coop-text-secondary)', pl: '20px', mt: 0.75, lineHeight: 1.55 }}>
                      <Box component="span" sx={{ color: 'var(--coop-muted)' }}>กิจกรรม:</Box>{' '}
                      {entry.work_experience || entry.workExperience || 'ไม่มีข้อมูลบันทึก'}
                    </Box>
                    {entry.note && (
                      <Box sx={{ fontSize: '0.75rem', color: 'var(--coop-text-secondary)', pl: '20px', mt: 0.25, lineHeight: 1.55 }}>
                        <Box component="span" sx={{ color: 'var(--coop-muted)' }}>หมายเหตุ:</Box> {entry.note}
                      </Box>
                    )}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: '20px', mt: 0.75, fontSize: '11px', color: 'var(--coop-muted)' }}>
                      <PenLine className="w-3 h-3 shrink-0" />
                      {(entry.supervisor_signature || entry.supervisorSignature) ? 'มีลายเซ็นพี่เลี้ยง' : 'ยังไม่มีลายเซ็น'}
                      {entry.createdAt && ` · ${new Date(entry.createdAt).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}
                    </Box>
                  </Box>
                ))
              )}
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, backgroundColor: 'var(--coop-modal-bg)' }}>
          <ModalActions className="!pt-0 !mt-0 !border-0 w-full">
            <ModalCancelButton onClick={closeHistoryDialog}>ปิด</ModalCancelButton>
          </ModalActions>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default AdvisorProgressCheckPage;