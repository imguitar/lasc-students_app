import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import StudentPageHeader from '../../../components/student/StudentPageHeader';
import useAsyncData from '../../../hooks/useAsyncData';
import { LoadingBlock, ErrorRetry } from '../../../components/common/AsyncStates';
import api from '../../../api/axios';
import { openDocumentInNewTab, downloadDocument, downloadFileSmart } from '../../../utils/documentViewer';
import { getUploadUrl } from '../../../utils/fileUrl';
import './DashboardPage.css';
import {
  Card,
  CardContent,
  Chip,
  Typography,
  Box,
  Button,
  Paper,
  Alert,
  Stack,
  LinearProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import './ProcessTracker.css';
import {
  PencilSquareIcon,
  EnvelopeIcon,
  CheckCircleIcon,
  DocumentTextIcon,
  CalendarIcon,
  ExclamationTriangleIcon,
  ClockIcon,
  EyeIcon,
  ArrowDownTrayIcon,
  CheckIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { getEffectiveInternshipStatus } from '../../../utils/internshipStatus';
import StatusBadge from '../../../components/StatusBadge';
import { MessageSquareQuote, Info, ArrowRight, CalendarX, User, Video, MapPin, LayoutDashboard } from 'lucide-react';
import { isOffice } from '../../../utils/roles';

const handleDownloadFile = (dataUrl, fileName = 'หนังสือส่งตัวฝึกงาน.pdf') => {
  downloadFileSmart(dataUrl, fileName);
};

const handleViewDocument = (dataUrl, fileName = 'หนังสือส่งตัวฝึกงาน.pdf') => {
  if (!dataUrl) return;
  // เปิดผ่าน Blob URL ในแท็บใหม่ทั้ง Desktop/Mobile — data: URL ถูกบล็อกบนเบราว์เซอร์มือถือ
  openDocumentInNewTab(dataUrl);
};

const DashboardPage = () => {
  const navigate = useNavigate();
  const [studentName, setStudentName] = useState('');
  const [studentAvatar, setStudentAvatar] = useState(null);
  const [internshipRequests, setInternshipRequests] = useState([]);
  const [relocations, setRelocations] = useState([]);
  // chart refs removed

  // ดึงคำร้อง/รอบย้าย: ยกเลิกอัตโนมัติเมื่อออกจากหน้า, โหลดไม่สำเร็จมีปุ่มลองใหม่
  const { loading, error: loadError, reload } = useAsyncData(async (signal) => {
    const userStr = localStorage.getItem('user');
    if (!userStr) {
      navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
      return null;
    }
    const user = JSON.parse(userStr);
    if (isOffice(user.role)) { navigate('/admin-dashboard'); return null; }
    if (user.role === 'advisor') { navigate('/advisor-dashboard'); return null; }
    if (user.role !== 'student') {
      navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
      return null;
    }

    const studentId = user.student_code || user.studentId || user.username;
    const [requestsRes, relocRes] = await Promise.allSettled([
      api.get(`/requests?studentId=${studentId}`, { signal }),
      // รอบย้ายเสร็จสิ้น → แสดงหนังสือส่งตัวฉบับใหม่ (ล้มเหลวได้โดยไม่ทำให้ทั้งหน้าล้ม)
      api.get('/relocations', { signal }),
    ]);
    signal.throwIfAborted();
    if (requestsRes.status === 'rejected') throw requestsRes.reason;

    const myRequests = (requestsRes.value.data.data || []).map((req) => {
      const effectiveStatus = getEffectiveInternshipStatus(req);
      const dispatchLetter = req.dispatchLetter || req.details?.dispatchLetter;
      return {
        ...req,
        status: effectiveStatus || req.status,
        dispatchLetter,
        companyName: req.active_company_name || req.company || req.companyName,
        has_completed_relocation: req.has_completed_relocation,
      };
    });
    return {
      user,
      myRequests,
      relocations: relocRes.status === 'fulfilled' ? relocRes.value.data?.data || [] : [],
    };
  }, 'student-dashboard', {
    onSuccess: (d) => {
      if (!d) return;
      setStudentName(d.user.full_name || d.user.name);
      setStudentAvatar(d.user.avatar);
      setInternshipRequests(d.myRequests);
      setRelocations(d.relocations);
    },
  });

  const currentRequest = useMemo(() => {
    if (!internshipRequests.length) return null;

    const prioritized = internshipRequests.filter(
      (request) =>
        request.status === 'กำลังออกฝึกงาน' ||
        request.status === 'ออกฝึกงาน' ||
        request.status === 'อนุมัติแล้ว (รอออกฝึกงาน)' ||
        request.status === 'สิ้นสุดการฝึกงาน (รอประเมิน)' ||
        request.status === 'ฝึกงานเสร็จแล้ว'
    );

    if (prioritized.length > 0) {
      return prioritized[0];
    }

    return internshipRequests[0];
  }, [internshipRequests]);

  // Map extended status to steps (0-5)
  const getStepIndex = (status) => {
      if (!status) return 0;
      if (['รออาจารย์ที่ปรึกษาอนุมัติ', 'รอผู้ดูแลระบบตรวจสอบ', 'รอผู้ดูแลระบบอนุมัติ'].includes(status)) return 1;
      if (['รอสถานประกอบการตอบรับ', 'COMPANY_ACCEPTED', 'รอแอดมินออกใบส่งตัว'].includes(status)) return 2;
      if (['รออาจารย์อนุมัติเริ่มฝึกงาน', 'อนุมัติแล้ว', 'อนุมัติแล้ว (รอออกฝึกงาน)', 'กำลังออกฝึกงาน', 'ออกฝึกงาน'].includes(status)) return 3;
      if (['ประเมินเสร็จแล้ว', 'สิ้นสุดการฝึกงาน (รอประเมิน)'].includes(status)) return 4;
      if (['ฝึกงานเสร็จแล้ว'].includes(status)) return 5;
      if (status.includes('ไม่อนุมัติ') || status.includes('ปฏิเสธ')) return 1; 
      return 0;
  };

  const currentStep = getStepIndex(currentRequest?.status);

  const steps = [
    { title: 'ส่งคำร้อง', icon: <PencilSquareIcon style={{width:24, height:24}} /> },
    { title: 'รอตรวจสอบ', icon: <ClockIcon style={{width:24, height:24}} /> },
    { title: 'รอตอบรับ', icon: <EnvelopeIcon style={{width:24, height:24}} /> },
    { title: 'อนุมัติแล้ว', icon: <CheckCircleIcon style={{width:24, height:24}} /> },
    { title: 'ประเมินหลังฝึกงาน', icon: <DocumentTextIcon style={{width:24, height:24}} /> },
    { title: 'เสร็จสิ้น', icon: <CheckCircleIcon style={{width:24, height:24}} /> }
  ];



  const formatThaiDateTime = (dateValue) => {
    if (!dateValue) return { date: '-', time: '-' };
    const dateObj = new Date(dateValue);
    if (Number.isNaN(dateObj.getTime())) return { date: '-', time: '-' };

    const day = String(dateObj.getDate()).padStart(2, '0');
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const year = dateObj.getFullYear() + 543;
    const hours = String(dateObj.getHours()).padStart(2, '0');
    const minutes = String(dateObj.getMinutes()).padStart(2, '0');
    const seconds = String(dateObj.getSeconds()).padStart(2, '0');

    return {
      date: `${day}-${month}-${year}`,
      time: `${hours}:${minutes}:${seconds}`
    };
  };

  const hasActiveRequest = internshipRequests.some(req => 
    !['ไม่อนุมัติ (อาจารย์)', 'ไม่อนุมัติ (Admin)', 'ปฏิเสธ'].includes(req.status)
  );

  const documentDeadlineInfo = useMemo(() => {
    if (!currentRequest) return null;
    const deadlineValue = currentRequest.documentDeadline || currentRequest.startDate || currentRequest.endDate;
    if (!deadlineValue) return null;

    const deadline = new Date(deadlineValue);
    if (Number.isNaN(deadline.getTime())) return null;

    const now = new Date();
    const daysLeft = Math.ceil((deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    return {
      date: deadline.toLocaleDateString('th-TH'),
      daysLeft,
      isUrgent: daysLeft >= 0 && daysLeft <= 7,
      isOverdue: daysLeft < 0,
    };
  }, [currentRequest]);

  // รอบย้ายสถานที่ฝึกงานที่เสร็จสิ้นล่าสุดของคำร้องปัจจุบัน — ใช้เป็น single source ของช่วงฝึกใหม่
  const latestCompletedReloc = useMemo(() => {
    if (!currentRequest) return null;
    return relocations
      .filter((r) => Number(r.internship_request_id) === Number(currentRequest.id) && r.status === 'completed')
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0] || null;
  }, [relocations, currentRequest]);

  const scheduleData = useMemo(() => {
    if (!currentRequest) return null;
    const startDate = latestCompletedReloc?.new_start_date
      || currentRequest.startDate || currentRequest.internship_start_date || currentRequest.details?.startDate;
    const endDate = latestCompletedReloc?.new_end_date
      || currentRequest.endDate || currentRequest.internship_end_date || currentRequest.details?.endDate;
    const documentDeadline = currentRequest.documentDeadline || currentRequest.reportDeadline || currentRequest.details?.documentDeadline;
    const academicYear = currentRequest.internshipTerm || currentRequest.academicYear || currentRequest.academic_year || null;

    if (startDate && endDate) {
      return {
        startDate,
        endDate,
        documentDeadline: documentDeadline || null,
        academicYear,
      };
    }
    return null;
  }, [currentRequest, latestCompletedReloc]);

  const hasSchedule = Boolean(scheduleData?.startDate && scheduleData?.endDate);

  const formatThaiDate = (dateVal) => {
    if (!dateVal) return '-';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return String(dateVal);
    return d.toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const notifications = useMemo(() => {
    const list = [];
    if (internshipRequests.some((request) => ['อนุมัติแล้ว', 'ออกฝึกงาน'].includes(request.status))) {
      list.push('บริษัทตอบรับแล้ว');
    }
    if (internshipRequests.some((request) => request.status === 'ไม่อนุมัติ (อาจารย์)')) {
      list.push('อาจารย์ให้แก้ไขข้อมูล');
    }
    if (internshipRequests.some((request) => request.status === 'ไม่อนุมัติ (Admin)')) {
      list.push('เจ้าหน้าที่ให้แก้ไขข้อมูล');
    }
    if (internshipRequests.some((request) => request.evaluationCompleted || request.status === 'ประเมินเสร็จแล้ว' || request.status === 'ฝึกงานเสร็จแล้ว')) {
      list.push('ประเมินเสร็จแล้ว');
    }
    return list;
  }, [internshipRequests]);

  const handleDownloadTextFile = (filename, content) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadApproval = () => {
    handleDownloadTextFile('approval-letter.txt', `เอกสารใบอนุมัติฝึกงาน\nนักศึกษา: ${studentName}\nสถานะล่าสุด: ${currentRequest?.status || '-'}\n`);
  };

  const handleDownloadAcceptance = () => {
    handleDownloadTextFile('company-acceptance-letter.txt', `หนังสือตอบรับนักศึกษาฝึกงาน\nนักศึกษา: ${studentName}\nสถานประกอบการ: ${currentRequest?.companyName || '-'}\n`);
  };

  const handleDownloadCertificate = () => {
    handleDownloadTextFile('internship-certificate.txt', `ใบรับรองการฝึกงาน\nนักศึกษา: ${studentName}\nช่วงฝึกงาน: ${currentRequest?.startDate || '-'} ถึง ${currentRequest?.endDate || '-'}\n`);
  };

  // Chart rendering removed for Student Dashboard

  return (
    <>

      <main className="dashboard-main">
        <div className="w-full max-w-7xl mx-auto">
        <div className="unified-card">
          <StudentPageHeader icon={LayoutDashboard} title="แดชบอร์ดนักศึกษา" subtitle="ติดตามสถานะคำร้องและกำหนดการฝึกประสบการณ์วิชาชีพของคุณ" />
          <div className="unified-card-body">
        {loading ? (
          <LoadingBlock rows={5} variant="list" label="กำลังโหลดแดชบอร์ด..." />
        ) : loadError ? (
          <ErrorRetry message="โหลดข้อมูลแดชบอร์ดไม่สำเร็จ" onRetry={reload} />
        ) : (
        <>
        {/* Timeline & Important Schedule Card */}
        <div
          className="rounded-[24px] bg-[var(--coop-surface)] border border-[var(--coop-border)] shadow-[var(--coop-shadow)] p-6 mb-6"
        >
          <div className="flex items-center justify-between flex-wrap gap-2.5 mb-5">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-2xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)] flex items-center justify-center shrink-0"
              >
                <CalendarIcon style={{ width: 22, height: 22 }} />
              </div>
              <div>
                <Typography variant="subtitle1" sx={{ fontWeight: 800, color: 'var(--coop-text)', lineHeight: 1.25 }}>
                  กำหนดการสำคัญการฝึกประสบการณ์วิชาชีพ
                </Typography>
                <Typography variant="caption" sx={{ color: 'var(--coop-muted)', mt: 0.5, display: 'block' }}>
                  ข้อมูลและกรอบระยะเวลาสำคัญที่นักศึกษาต้องติดตาม
                </Typography>
              </div>
            </div>
            <span
              className="bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)] rounded-full px-3 py-1 text-xs font-bold inline-block"
            >
              ปีการศึกษา {scheduleData?.academicYear || '2569'}
            </span>
          </div>

          {hasSchedule ? (
            <div
              className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-4 border-t border-dashed border-[var(--coop-divider)]"
            >
              {/* Timeline Item 1 */}
              <div
                className="rounded-2xl border border-[var(--coop-border)] bg-[var(--coop-surface-nested)] p-4 flex items-start gap-3.5"
              >
                <div
                  className="w-9 h-9 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center shrink-0 mt-0.5"
                >
                  <ClockIcon style={{ width: 18, height: 18 }} />
                </div>
                <div>
                  <Typography variant="caption" sx={{ color: 'var(--coop-muted)', fontWeight: 600, display: 'block' }}>
                    ระยะเวลาฝึกงาน
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800, color: 'var(--coop-text)', mt: 0.25 }}>
                    {formatThaiDate(scheduleData.startDate)} – {formatThaiDate(scheduleData.endDate)}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--coop-muted)', display: 'block', mt: 0.5 }}>
                    {latestCompletedReloc?.new_company_name
                      ? `ปฏิบัติงานจริง ณ ${latestCompletedReloc.new_company_name} (ย้ายสถานที่ฝึกงาน)`
                      : 'ปฏิบัติงานจริง ณ สถานประกอบการที่ได้รับการอนุมัติ'}
                  </Typography>
                </div>
              </div>

              {/* Timeline Item 2 */}
              <div
                className="rounded-2xl border border-[var(--coop-border)] bg-[var(--coop-surface-nested)] p-4 flex items-start gap-3.5"
                style={{
                  borderRadius: 16,
                  border: '1px solid var(--coop-border)',
                  backgroundColor: 'var(--coop-surface-nested)',
                  padding: 16,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 14,
                }}
              >
                <div
                  className="w-9 h-9 rounded-xl bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] flex items-center justify-center shrink-0 mt-0.5"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 12,
                    backgroundColor: 'var(--coop-danger-bg)',
                    color: 'var(--coop-danger)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <DocumentTextIcon style={{ width: 18, height: 18 }} />
                </div>
                <div>
                  <Typography variant="caption" sx={{ color: 'var(--coop-muted)', fontWeight: 600, display: 'block' }}>
                    กำหนดส่งเอกสารประเมิน / เล่มรายงาน
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800, color: 'var(--coop-danger)', mt: 0.25 }}>
                    ภายในวันที่ {scheduleData.documentDeadline ? formatThaiDate(scheduleData.documentDeadline) : formatThaiDate(scheduleData.endDate)}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--coop-muted)', display: 'block', mt: 0.5 }}>
                    ส่งแบบประเมินและเล่มรายงานการฝึกงานฉบับสมบูรณ์
                  </Typography>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="rounded-2xl border border-dashed border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] p-8 flex flex-col items-center justify-center text-center gap-2 mt-4"
              style={{
                borderRadius: '16px',
                border: '1px dashed var(--coop-primary-soft-border)',
                backgroundColor: 'var(--coop-primary-soft)',
                padding: '32px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                gap: 8,
              }}
            >
              <CalendarX className="w-8 h-8 text-[var(--coop-primary)]" />
              <div className="text-sm font-bold text-[var(--coop-text-secondary)]">
                ยังไม่มีการประกาศกำหนดการ
              </div>
              <div className="text-xs text-[var(--coop-muted)]">
                ผู้ดูแลระบบยังไม่ได้กำหนดกรอบระยะเวลาการฝึกงานและวันส่งเอกสาร
              </div>
            </div>
          )}
        </div>

        {currentRequest?.supervisionAppointment?.date && (() => {
          const appt = currentRequest.supervisionAppointment;
          const isCompleted = Boolean(currentRequest.supervisionReport || currentRequest.hasAdvisorEval);
          const isOnline = appt.mode === 'Online';
          const dateLabel = new Date(appt.date).toLocaleDateString('th-TH', {
            day: 'numeric', month: 'long', year: 'numeric',
          });
          return (
            <div
              className={`mb-6 bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] border-l-4 shadow-sm hover:shadow-md transition-shadow overflow-hidden ${
                isCompleted ? 'border-l-emerald-500' : 'border-l-violet-600'
              }`}
            >
              <div className="p-4 sm:p-5 bg-gradient-to-br from-[var(--coop-primary-soft)] via-[var(--coop-surface)] to-[var(--coop-primary-soft)]">
                {/* Header: icon + title + badges */}
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      isCompleted ? 'bg-[var(--coop-success-bg)] text-[var(--coop-success)]' : 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)]'
                    }`}
                  >
                    {isCompleted ? <CheckCircleIcon style={{ width: 24, height: 24 }} /> : <CalendarIcon style={{ width: 24, height: 24 }} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base sm:text-lg font-bold text-[var(--coop-text)] m-0">
                        {isCompleted ? 'ผลการนิเทศงาน (นิเทศเสร็จสิ้น)' : 'กำหนดการนิเทศงาน'}
                      </h3>
                      {/* Mode badge */}
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          isOnline
                            ? 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border-[var(--coop-primary-soft-border)]'
                            : 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border-[var(--coop-success-border)]'
                        }`}
                      >
                        {isOnline ? <Video className="w-3 h-3" /> : <MapPin className="w-3 h-3" />}
                        {appt.mode || 'Onsite'}
                      </span>
                      {/* Status badge */}
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          isCompleted
                            ? 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border-[var(--coop-success-border)]'
                            : 'bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border-[var(--coop-warning-border)]'
                        }`}
                      >
                        {isCompleted ? 'นิเทศเรียบร้อยแล้ว' : 'รอนิเทศงาน'}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[var(--coop-muted)] m-0 mt-1">
                      {isCompleted
                        ? 'อาจารย์นิเทศงานได้ดำเนินการนิเทศและประเมินผลการฝึกงานของคุณเรียบร้อยแล้ว'
                        : 'อาจารย์ที่ปรึกษาได้กำหนดวันนิเทศงานของคุณเรียบร้อยแล้ว'}
                    </p>
                  </div>
                </div>

                {/* Appointment info box */}
                <div className="bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl p-3.5 mt-3.5 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--coop-muted)] font-medium">
                      <CalendarIcon style={{ width: 14, height: 14 }} className="text-[var(--coop-primary)]" />
                      วันที่นิเทศ:
                    </span>
                    <span className="text-sm font-bold text-[var(--coop-text)]">{dateLabel}</span>
                  </div>
                  {appt.advisorName && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--coop-muted)] font-medium">
                        <User className="w-3.5 h-3.5 text-[var(--coop-primary)]" />
                        อาจารย์นิเทศ:
                      </span>
                      <span className="text-sm font-semibold text-[var(--coop-text-secondary)]">{appt.advisorName}</span>
                    </div>
                  )}
                  {appt.note && (
                    <div className="flex items-start gap-2">
                      <span className="text-xs text-[var(--coop-muted)] font-medium shrink-0">หมายเหตุ:</span>
                      <span className="text-xs text-[var(--coop-text-secondary)] leading-relaxed">{appt.note}</span>
                    </div>
                  )}
                </div>

                {/* Action link */}
                <div className="mt-3.5 flex justify-end">
                  <Link
                    to="/dashboard/notifications"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--coop-primary)] hover:text-[var(--coop-primary)] transition no-underline"
                  >
                    ดูรายละเอียดในการแจ้งเตือน
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          );
        })()}

        {documentDeadlineInfo && documentDeadlineInfo.isUrgent && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            <span style={{display:'inline-flex', alignItems:'center', gap:'4px'}}><ExclamationTriangleIcon style={{width:20, height:20}}/> ใกล้ครบกำหนดส่งเอกสาร</span> (ภายใน {documentDeadlineInfo.daysLeft} วัน) — กำหนดวันที่ {documentDeadlineInfo.date}
          </Alert>
        )}
        {documentDeadlineInfo && documentDeadlineInfo.isOverdue && (
          <Alert severity="error" sx={{ mb: 2 }}>
            เลยกำหนดส่งเอกสารแล้ว ({documentDeadlineInfo.date}) กรุณาดำเนินการด่วน
          </Alert>
        )}

        <div className="status-tracker-container">
          <h2> สถานะคำร้องปัจจุบัน</h2>
          {currentRequest ? (
            <div className="linear-tracker-wrapper">
              <div className={`linear-progress-line ${(currentRequest.status.includes('ไม่อนุมัติ') || currentRequest.status.includes('ปฏิเสธ')) ? 'rejected' : ''}`}>
                <div
                  className="linear-progress-fill"
                  style={{ width: `${(currentStep / (steps.length - 1)) * 100}%` }}
                ></div>
              </div>

              <div className="linear-steps">
                {steps.map((step, index) => {
                  const status = currentRequest.status;
                  const isRejectStatus = status.includes('ไม่อนุมัติ') || status.includes('ปฏิเสธ');
                  const isCompleted = index < currentStep;
                  const isActive = index === currentStep && !isRejectStatus;
                  const isRejected = index === currentStep && isRejectStatus;

                  return (
                    <div
                      key={index}
                      className={`linear-step-item ${isActive ? 'active' : ''} ${isCompleted ? 'completed' : ''} ${isRejected ? 'rejected' : ''}`}
                      title={step.title}
                    >
                      <div className="linear-step-icon">
                        {isCompleted ? <CheckIcon style={{ width: 24, height: 24 }} /> : isRejected ? <XMarkIcon style={{ width: 24, height: 24 }} /> : step.icon}
                      </div>
                      <span className="linear-step-label">{step.title}</span>
                    </div>
                  );
                })}
              </div>

              <div className="linear-tracker-summary">
                <h3>{currentRequest.status}</h3>
                <p>{currentRequest.companyName}</p>
              </div>
            </div>
          ) : (
             <div className="no-request-tracker">
              <ClockIcon className="no-request-emoji" style={{width:48, height:48, margin:"0 auto", display:"block", color:"var(--coop-muted)"}} />
                <p>คุณยังไม่มีคำร้องที่กำลังดำเนินการ</p>
             </div>
          )}
        </div>

        {/* Charts removed from Student Dashboard per request */}

        <div className="content-section">
          <div className="section-header">
            <h2>คำร้องล่าสุด</h2>
            {/* If active request exists, hide the button or show disabled state */}
            {hasActiveRequest && (
                 <span className="info-text text-muted" style={{ fontSize: '0.9rem', color: 'var(--coop-danger)' }}>
                    *คุณมีคำร้องที่กำลังดำเนินการ (ต้องรอผลการอนุมัติ/ปฏิเสธก่อนยื่นใหม่)
                 </span>
            )}
          </div>

          <div className="requests-list">
            {internshipRequests.length > 0 ? (
              internshipRequests.map((request) => {
                const doneReloc = relocations
                  .filter((r) => Number(r.internship_request_id) === Number(request.id) && r.status === 'completed')
                  .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0] || null;
                return (
                  <div
                    key={request.id}
                    className="rounded-[24px] bg-[var(--coop-surface)] border border-[var(--coop-border)] shadow-[var(--coop-shadow)] p-6 transition-all"
                  >
                    <div className="flex justify-between items-start gap-4 flex-wrap sm:flex-nowrap mb-2">
                      <div>
                        <h3 className="text-lg font-extrabold text-[var(--coop-text)] mb-1 leading-snug">
                          {request.companyName}
                        </h3>
                        <p className="text-sm font-medium text-[var(--coop-muted)] m-0">
                          {request.position}
                        </p>
                      </div>
                      <StatusBadge status={getEffectiveInternshipStatus(request)} />
                    </div>

                    {/* Rejection Comments */}
                    {(request.status === 'ไม่อนุมัติ (Admin)' && request.admin_comment) && (
                      <div className="rounded-xl bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] border-l-4 border-l-rose-500 p-3.5 flex flex-col gap-1 mt-3">
                        <div className="text-xs font-bold text-[var(--coop-danger)] flex items-center gap-2">
                          <Info className="w-4 h-4 text-[var(--coop-danger)] shrink-0" />
                          <span>เหตุผลที่ไม่อนุมัติ (Admin):</span>
                        </div>
                        <p className="text-xs text-[var(--coop-text-secondary)] pl-6 leading-relaxed m-0">
                          {request.admin_comment}
                        </p>
                      </div>
                    )}
                    {(request.status === 'ไม่อนุมัติ (อาจารย์)' && request.advisor_comment) && (
                      <div className="rounded-xl bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] border-l-4 border-l-rose-500 p-3.5 flex flex-col gap-1 mt-3">
                        <div className="text-xs font-bold text-[var(--coop-danger)] flex items-center gap-2">
                          <Info className="w-4 h-4 text-[var(--coop-danger)] shrink-0" />
                          <span>เหตุผลที่ไม่อนุมัติ (อาจารย์):</span>
                        </div>
                        <p className="text-xs text-[var(--coop-text-secondary)] pl-6 leading-relaxed m-0">
                          {request.advisor_comment}
                        </p>
                      </div>
                    )}
                    {(request.status === 'ปฏิเสธ' && request.company_comment) && (
                      <div className="rounded-xl bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] border-l-4 border-l-rose-500 p-3.5 flex flex-col gap-1 mt-3">
                        <div className="text-xs font-bold text-[var(--coop-danger)] flex items-center gap-2">
                          <Info className="w-4 h-4 text-[var(--coop-danger)] shrink-0" />
                          <span>เหตุผลที่ปฏิเสธ (บริษัท):</span>
                        </div>
                        <p className="text-xs text-[var(--coop-text-secondary)] pl-6 leading-relaxed m-0">
                          {request.company_comment}
                        </p>
                      </div>
                    )}

                    {/* Admin / Advisor Comments without emojis */}
                    {request.status !== 'ไม่อนุมัติ (Admin)' && request.status !== 'ไม่อนุมัติ (อาจารย์)' && request.admin_comment && (
                      <div className="rounded-xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] border-l-4 border-l-violet-500 p-3.5 flex flex-col gap-1 mt-3">
                        <div className="text-xs font-bold text-[var(--coop-primary)] flex items-center gap-2">
                          <Info className="w-4 h-4 text-[var(--coop-primary)] shrink-0" />
                          <span>ข้อความ/คำแนะนำจากผู้ดูแลระบบ:</span>
                        </div>
                        <p className="text-xs text-[var(--coop-text-secondary)] pl-6 leading-relaxed m-0">
                          {request.admin_comment}
                        </p>
                      </div>
                    )}
                    {request.status !== 'ไม่อนุมัติ (Admin)' && request.status !== 'ไม่อนุมัติ (อาจารย์)' && request.advisor_comment && (
                      <div className="rounded-xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] border-l-4 border-l-violet-500 p-3.5 flex flex-col gap-1 mt-3">
                        <div className="text-xs font-bold text-[var(--coop-primary)] flex items-center gap-2">
                          <MessageSquareQuote className="w-4 h-4 text-[var(--coop-primary)] shrink-0" />
                          <span>ข้อความ/คำแนะนำจากอาจารย์ที่ปรึกษา:</span>
                        </div>
                        <p className="text-xs text-[var(--coop-text-secondary)] pl-6 leading-relaxed m-0">
                          {request.advisor_comment}
                        </p>
                      </div>
                    )}

                    {/* หนังสือส่งตัวฉบับใหม่จากการย้ายที่อนุมัติแล้ว — แสดงเหนือฉบับเดิม */}
                    {doneReloc?.new_dispatch_letter_file && (
                      <div className="mt-3.5 p-3.5 rounded-2xl border border-[var(--coop-success-border)] bg-[var(--coop-success-bg)] flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[var(--coop-success-bg)] text-[var(--coop-success)] flex items-center justify-center shrink-0">
                            <DocumentTextIcon style={{ width: 20, height: 20 }} />
                          </div>
                          <div>
                            <div className="text-sm font-bold text-[var(--coop-text)]">หนังสือส่งตัวฉบับใหม่ ({doneReloc.new_company_name})</div>
                            <div className="text-xs text-[var(--coop-success)] font-medium">ออกหลังอนุมัติการย้ายสถานที่ฝึกงาน</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <a
                            href={getUploadUrl(doneReloc.new_dispatch_letter_file)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-[var(--coop-success-solid)] hover:bg-[var(--coop-success-solid-hover)] text-white font-semibold text-xs h-11 px-4 rounded-xl shadow-xs transition flex items-center gap-1.5 no-underline"
                          >
                            <EyeIcon style={{ width: 14, height: 14 }} />
                            <span>ดูเอกสาร</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              const url = getUploadUrl(doneReloc.new_dispatch_letter_file);
                              downloadFileSmart(url, `หนังสือส่งตัว_${doneReloc.new_company_name || 'ใหม่'}${(url.match(/\.[a-z]+$/i) || ['.pdf'])[0]}`);
                            }}
                            className="bg-[var(--coop-surface)] hover:bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)] font-semibold text-xs h-11 px-4 rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                          >
                            <ArrowDownTrayIcon style={{ width: 14, height: 14 }} />
                            <span>ดาวน์โหลด</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Dispatch Letter Box — ซ่อนเมื่อมีหนังสือส่งตัวฉบับใหม่จากการย้ายแล้ว */}
                    {request.dispatchLetter && !doneReloc?.new_dispatch_letter_file && (
                      <div className="mt-3.5 p-3.5 rounded-2xl border border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center shrink-0">
                            <DocumentTextIcon style={{ width: 20, height: 20 }} />
                          </div>
                          <div>
                            <div className="text-sm font-bold text-[var(--coop-text)]">
                              เอกสารหนังสือส่งตัวฝึกงาน (Dispatch Letter)
                            </div>
                            <div className="text-xs text-[var(--coop-primary)] font-medium">
                              {request.dispatchLetter.fileName || 'หนังสือส่งตัวจากผู้ดูแลระบบ'}
                            </div>
                          </div>
                        </div>

                        {request.dispatchLetter.dataUrl && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const letter = request.dispatchLetter;
                                handleViewDocument(letter.dataUrl, letter.fileName || 'หนังสือส่งตัวฝึกงาน.pdf');
                              }}
                              className="bg-violet-600 hover:bg-violet-700 text-white font-semibold text-xs h-11 px-4 rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer border-none"
                              style={{ backgroundColor: '#7c3aed', color: '#ffffff', border: 'none' }}
                            >
                              <EyeIcon style={{ width: 14, height: 14 }} />
                              <span>ดูเอกสาร</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const letter = request.dispatchLetter;
                                handleDownloadFile(letter.dataUrl, letter.fileName || 'หนังสือส่งตัวฝึกงาน.pdf');
                              }}
                              className="border border-[var(--coop-primary-soft-border)] text-[var(--coop-primary)] hover:bg-[var(--coop-primary-soft)] font-semibold text-xs h-11 px-4 rounded-xl transition flex items-center gap-1.5 cursor-pointer bg-[var(--coop-surface)]"
                            >
                              <ArrowDownTrayIcon style={{ width: 14, height: 14 }} />
                              <span>ดาวน์โหลด</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Card Footer */}
                    <div className="flex justify-between items-center gap-4 pt-4 mt-4 border-t border-[var(--coop-border)]">
                      <div className="text-xs text-[var(--coop-muted)] flex items-center gap-1.5">
                        <span>ยื่นเมื่อ:</span>
                        <span className="font-medium text-[var(--coop-text-secondary)]">
                          {formatThaiDateTime(request.submittedDate).date} {formatThaiDateTime(request.submittedDate).time}
                        </span>
                      </div>
                      <Link
                        to={`/dashboard/request/${request.id}`}
                        className="text-[var(--coop-primary)] hover:text-[var(--coop-primary)] font-semibold text-xs transition flex items-center gap-1 no-underline group"
                        style={{ color: 'var(--coop-primary)', textDecoration: 'none' }}
                      >
                        <span>ดูรายละเอียด</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </div>
                  </div>
                );
              })

            ) : (
              <div className="empty-state">
                <div className="empty-icon"></div>
                <h3>ยังไม่มีคำร้อง</h3>
                <p>คลิกปุ่มด้านบนเพื่อยื่นคำร้องฝึกงานใหม่</p>
                <Link to="/dashboard/new-request" className="btn-primary">
                  ยื่นคำร้องเลย
                </Link>
              </div>
            )}
          </div>
        </div>
        </>
        )}
          </div>
        </div>
        </div>
      </main>
    </>
  );
};

export default DashboardPage;
