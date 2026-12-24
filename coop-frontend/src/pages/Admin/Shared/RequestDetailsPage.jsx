import { ModalActions, ModalCancelButton, ModalConfirmButton } from '../../../components/ModalActions';
import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Box, Button, CircularProgress, Dialog, DialogTitle, DialogContent, DialogActions, TextField, Typography, Snackbar, Alert as MuiAlert, Alert, InputAdornment, IconButton } from '@mui/material';
import { QRCodeCanvas } from 'qrcode.react';
import { useReactToPrint } from 'react-to-print';
import api from '../../../api/axios';
import './RequestDetailsPage.css';
import PrintableEvaluationForm from '../../../components/PrintableEvaluationForm';
import { ChartBarIcon, PrinterIcon, ArrowDownTrayIcon, DocumentTextIcon, QrCodeIcon } from '@heroicons/react/24/outline';
import { Pencil, CalendarDays, Check, X, Copy, ExternalLink, FileText, UploadCloud, ArrowLeft } from 'lucide-react';
import InternshipRequestDetailView from '../../../components/InternshipRequestDetailView';
import { getUploadUrl } from '../../../utils/fileUrl';
import { isStudentEditableStatus } from '../../Student/Dashboard/MyRequestsPage';
import { getEffectiveInternshipStatus } from '../../../utils/internshipStatus';
import { isOffice } from '../../../utils/roles';

const RequestDetailsPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [userRole, setUserRole] = useState('student');
  const [request, setRequest] = useState(null);
  const [evaluation, setEvaluation] = useState(null);
  const [advisorEvaluation, setAdvisorEvaluation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [rejectModal, setRejectModal] = useState({ open: false, reason: '' });
  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });
  const [qrModal, setQrModal] = useState({ open: false, link: '', loading: false, error: '', navigateOnClose: false, copied: false, expiresAt: '' });
  const [editEvalEmailModal, setEditEvalEmailModal] = useState({ open: false, email: '', submitting: false, error: '' });
  const [dispatchModal, setDispatchModal] = useState({ open: false, file: null, comment: '', startDate: '', endDate: '', submitting: false, error: '' });
  const [scheduleModal, setScheduleModal] = useState({
    open: false,
    startDate: '',
    endDate: '',
    internshipTerm: '',
    note: '',
    submitting: false,
    error: ''
  });
  const [internshipRounds, setInternshipRounds] = useState([]);
  const [relocations, setRelocations] = useState([]);
  const [imageModal, setImageModal] = useState(false);
  const dispatchFileInputRef = useRef(null);
  const printRef = useRef(null);
  const qrCanvasRef = useRef(null);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Evaluation_${request?.studentId || 'Report'}`,
  });

  useEffect(() => {
    // 1. Get User Role
    const userStr = localStorage.getItem('user');
    if (!userStr) {
      navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
      return;
    }
    const user = JSON.parse(userStr);
    const normalizedRole = String(user.role || '').toLowerCase();
    setUserRole(normalizedRole);

    // 2. Load Request and Evaluation Details from API
    Promise.all([
      api.get(`/requests/${id}`),
      api.get(`/evaluations/request/${id}`).catch(() => ({ data: { data: null } })),
      api.get(`/advisor-evaluations/request/${id}`).catch(() => ({ data: { data: null } })),
      api.get('/internship-rounds').catch(() => ({ data: { data: [] } })),
      api.get('/relocations').catch(() => ({ data: { data: [] } }))
    ]).then(([reqRes, evalRes, advisorEvalRes, roundsRes, relocRes]) => {
      setInternshipRounds(roundsRes.data?.data || []);
      // ประวัติย้ายสถานที่ของคำร้องนี้เท่านั้น — เรียงเก่า→ใหม่ ให้ "ครั้งที่ 1" คือคำร้องแรก
      const relocs = (relocRes.data?.data || [])
        .filter((r) => String(r.internship_request_id) === String(id))
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      setRelocations(relocs);
      if (reqRes.data.data) {
        setRequest(reqRes.data.data);
        setEvaluation(evalRes.data.data);
        setAdvisorEvaluation(advisorEvalRes.data.data);
      } else {
        setToast({ open: true, message: 'ไม่พบข้อมูลคำร้อง', severity: 'error' });
        navigate(-1);
      }
      setLoading(false);
    }).catch(err => {
      console.error('Failed to load data:', err);
      setToast({ open: true, message: 'ไม่พบข้อมูลคำร้อง', severity: 'error' });
      setLoading(false);
      navigate(-1);
    });
  }, [id, navigate]);

  // Lightbox: ล็อก scroll หน้าหลักและรองรับปิดด้วยปุ่ม Esc
  useEffect(() => {
    if (!imageModal) return;
    const handleEsc = (event) => {
      if (event.key === 'Escape') setImageModal(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleEsc);
    };
  }, [imageModal]);

  // หา "รอบปฏิทินฝึกงาน" (admin ประกาศจากแดชบอร์ด) ที่ตรงเทอมของคำร้องนี้ — ใช้เติมวันอัตโนมัติใน modal
  const matchingRound = (() => {
    const term = String(request?.details?.internshipTerm || '');
    if (!term || !internshipRounds.length) return null;
    const sem = (term === 'term1' || term === 'ภาคการศึกษาที่ 1' || term === '1') ? '1'
      : (term === 'term2' || term === 'ภาคการศึกษาที่ 2' || term === '2') ? '2'
        : (term === 'summer' || term === 'ภาคฤดูร้อน') ? 'summer'
          : null;
    if (!sem) return null;
    return internshipRounds.find((r) => r.isActive && String(r.semester) === sem) || null;
  })();
  const roundDateStart = matchingRound?.startDate ? String(matchingRound.startDate).slice(0, 10) : '';
  const roundDateEnd = matchingRound?.endDate ? String(matchingRound.endDate).slice(0, 10) : '';

  const fileToDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
    reader.readAsDataURL(file);
  });

  const handleApprove = async () => {
    if (userRole === 'advisor') {
      try {
        await api.patch(`/requests/${id}/status`, { status: 'รอผู้ดูแลระบบตรวจสอบ' });
        setRequest({ ...request, status: 'รอผู้ดูแลระบบตรวจสอบ' });
        setToast({ open: true, message: 'อนุมัติคำร้องเรียบร้อยแล้ว', severity: 'success' });
        navigate(-1);
      } catch (err) {
        setToast({ open: true, message: 'อัปเดตล้มเหลว: ' + (err.response?.data?.message || err.message), severity: 'error' });
      }
      return;
    }

    if (isOffice(userRole)) {
      handleOpenDispatchModal();
    }
  };

  const handleOpenScheduleModal = () => {
    const currentStart = request?.internship_start_date || request?.details?.startDate || '';
    const currentEnd = request?.internship_end_date || request?.details?.endDate || '';
    const currentTerm = request?.details?.internshipTerm === 'term1' 
      ? 'ภาคการศึกษาที่ 1' 
      : request?.details?.internshipTerm === 'term2' 
        ? 'ภาคการศึกษาที่ 2' 
        : (request?.details?.internshipTerm || '');
    const currentNote = request?.details?.internshipDateNote || '';

    setScheduleModal({
      open: true,
      // ยังไม่มีวันทางการ → เติมจากรอบปฏิทินที่ตรงเทอม (แก้ไขได้)
      startDate: currentStart ? String(currentStart).slice(0, 10) : roundDateStart,
      endDate: currentEnd ? String(currentEnd).slice(0, 10) : roundDateEnd,
      internshipTerm: currentTerm,
      note: currentNote,
      submitting: false,
      error: ''
    });
  };

  const handleScheduleSubmit = async () => {
    if (!scheduleModal.startDate || !scheduleModal.endDate) {
      setScheduleModal((prev) => ({ ...prev, error: 'กรุณาระบุทั้งวันเริ่มต้นและวันสิ้นสุดการฝึกงาน' }));
      return;
    }
    if (new Date(scheduleModal.endDate) < new Date(scheduleModal.startDate)) {
      setScheduleModal((prev) => ({ ...prev, error: 'วันสิ้นสุดต้องอยู่หลังวันเริ่มต้นฝึกงาน' }));
      return;
    }

    setScheduleModal((prev) => ({ ...prev, submitting: true, error: '' }));
    try {
      const payload = {
        startDate: scheduleModal.startDate,
        endDate: scheduleModal.endDate,
        internshipTerm: scheduleModal.internshipTerm,
        note: scheduleModal.note
      };

      await api.patch(`/requests/${id}/internship-period`, payload);

      setRequest((prev) => ({
        ...prev,
        internship_start_date: scheduleModal.startDate,
        internship_end_date: scheduleModal.endDate,
        details: {
          ...(prev?.details || {}),
          startDate: scheduleModal.startDate,
          endDate: scheduleModal.endDate,
          internshipTerm: scheduleModal.internshipTerm,
          internshipDateNote: scheduleModal.note
        }
      }));

      setScheduleModal((prev) => ({ ...prev, open: false, submitting: false }));
      setToast({ open: true, message: 'บันทึกกำหนดวันฝึกงานเรียบร้อยแล้ว', severity: 'success' });
    } catch (err) {
      setScheduleModal((prev) => ({
        ...prev,
        submitting: false,
        error: err.response?.data?.message || err.message || 'บันทึกวันฝึกงานล้มเหลว'
      }));
    }
  };

  const handleOpenDispatchModal = () => {
    if (dispatchFileInputRef.current) {
      dispatchFileInputRef.current.value = '';
    }
    const currentStart = request?.internship_start_date || request?.details?.startDate || '';
    const currentEnd = request?.internship_end_date || request?.details?.endDate || '';
    setDispatchModal({
      open: true,
      file: null,
      comment: '',
      // ยังไม่มีวันทางการ → เติมจากรอบปฏิทินที่ตรงเทอม (แก้ไขได้)
      startDate: currentStart ? String(currentStart).slice(0, 10) : roundDateStart,
      endDate: currentEnd ? String(currentEnd).slice(0, 10) : roundDateEnd,
      submitting: false,
      error: ''
    });
  };

  const handleDispatchModalClose = () => {
    if (dispatchFileInputRef.current) {
      dispatchFileInputRef.current.value = '';
    }
    setDispatchModal({ open: false, file: null, comment: '', startDate: '', endDate: '', submitting: false, error: '' });
  };

  const handleDispatchFileChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
    if (!allowedTypes.includes(file.type)) {
      setDispatchModal((prev) => ({ ...prev, error: 'รองรับเฉพาะไฟล์ PDF, JPG หรือ PNG เท่านั้น', file: null }));
      event.target.value = '';
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setDispatchModal((prev) => ({ ...prev, error: 'ขนาดไฟล์ต้องไม่เกิน 20MB', file: null }));
      event.target.value = '';
      return;
    }
    setDispatchModal((prev) => ({ ...prev, file, error: '' }));
  };

  const handleDispatchSubmit = async () => {
    if (!dispatchModal.file) {
      setDispatchModal((prev) => ({ ...prev, error: 'กรุณาเลือกไฟล์หนังสือขอแหล่งฝึกงานก่อนอนุมัติ' }));
      return;
    }
    setDispatchModal((prev) => ({ ...prev, submitting: true, error: '' }));
    try {
      const dataUrl = await fileToDataUrl(dispatchModal.file);
      const currentStatus = String(request?.status || '');
      // บริษัทตอบรับแล้ว = ขั้นออกใบส่งตัว (ห้ามย้อนไป 'รอสถานประกอบการตอบรับ')
      const isPostCompanyAccepted = currentStatus.includes('ตอบรับแล้ว') || currentStatus.includes('ส่งตัว');
      const isStartInternshipWaiting = isPostCompanyAccepted
        || ['รออาจารย์อนุมัติเริ่มฝึกงาน', 'รอแอดมินอนุมัติเริ่มฝึกงาน', 'อนุมัติแล้ว'].includes(request?.status);
      // วันเริ่มผ่านมาแล้ว → 'ออกฝึกงาน' ทันที (เช็คชื่อ/เซ็นย้อนหลังได้เลย) ไม่เช่นนั้นรอ auto-update ตามวันจริง
      const effectiveStart = dispatchModal.startDate || request?.internship_start_date || request?.details?.startDate || '';
      const alreadyStarted = isStartInternshipWaiting
        && effectiveStart && String(effectiveStart).slice(0, 10) <= new Date().toLocaleDateString('en-CA');
      const newStatus = !isStartInternshipWaiting
        ? 'รอสถานประกอบการตอบรับ'
        : alreadyStarted ? 'ออกฝึกงาน' : 'อนุมัติแล้ว (รอออกฝึกงาน)';

      const payload = {
        status: newStatus,
        admin_comment: dispatchModal.comment?.trim() || null,
        dispatchLetter: {
          fileName: dispatchModal.file.name,
          mimeType: dispatchModal.file.type,
          dataUrl,
          uploadedAt: new Date().toISOString(),
        },
      };

      if (dispatchModal.startDate) payload.startDate = dispatchModal.startDate;
      if (dispatchModal.endDate) payload.endDate = dispatchModal.endDate;

      await api.patch(`/requests/${id}/status`, payload);
      const updated = {
        ...request,
        status: newStatus,
        admin_comment: dispatchModal.comment?.trim() || null,
        dispatchLetter: payload.dispatchLetter,
        internship_start_date: dispatchModal.startDate || request.internship_start_date,
        internship_end_date: dispatchModal.endDate || request.internship_end_date,
        details: {
          ...(request.details || {}),
          startDate: dispatchModal.startDate || request.details?.startDate,
          endDate: dispatchModal.endDate || request.details?.endDate,
        }
      };
      setRequest(updated);
      setToast({
        open: true,
        message: !isStartInternshipWaiting
          ? 'ตรวจสอบและส่งคำขอไปยังสถานประกอบการเรียบร้อยแล้ว'
          : alreadyStarted
            ? 'ออกหนังสือส่งตัวและเปลี่ยนสถานะเป็น "ออกฝึกงาน" แล้ว — เช็คชื่อย้อนหลังได้ทันที'
            : 'อนุมัติการออกฝึกงานและแนบหนังสือส่งตัวเรียบร้อยแล้ว',
        severity: 'success'
      });
      handleDispatchModalClose();

      if (!isStartInternshipWaiting) {
        await handleOpenResponseQr(true);
      } else {
        navigate(-1);
      }
    } catch (err) {
      setDispatchModal((prev) => ({ ...prev, submitting: false, error: err.response?.data?.message || err.message || 'อัปเดตล้มเหลว' }));
    }
  };

  const handleOpenResponseQr = async (navigateOnClose = false) => {
    setQrModal({ open: true, link: '', loading: true, error: '', navigateOnClose, copied: false, expiresAt: '' });
    try {
      const res = await api.post(`/requests/${id}/response-qr`);
      const responseUrl = res.data?.data?.responseUrl;
      if (!responseUrl) throw new Error('ไม่พบ URL สำหรับตอบรับ');
      const link = /^https?:\/\//i.test(responseUrl)
        ? responseUrl
        : new URL(responseUrl, window.location.origin).href;
      setQrModal({ open: true, link, loading: false, error: '', navigateOnClose, copied: false, expiresAt: res.data?.data?.expiresAt || '' });
    } catch (err) {
      setQrModal({
        open: true,
        link: '',
        loading: false,
        error: err.response?.data?.message || err.message || 'ไม่สามารถสร้าง QR Code ได้',
        navigateOnClose,
        copied: false,
        expiresAt: ''
      });
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(qrModal.link);
      setQrModal((prev) => ({ ...prev, copied: true }));
      setToast({ open: true, message: 'คัดลอกลิงก์แล้ว', severity: 'success' });
      setTimeout(() => setQrModal((prev) => ({ ...prev, copied: false })), 2500);
    } catch {
      setToast({ open: true, message: 'ไม่สามารถคัดลอกลิงก์ได้', severity: 'error' });
    }
  };

  const handleTestOpenLink = () => {
    if (qrModal.link) window.open(qrModal.link, '_blank', 'noopener,noreferrer');
  };

  const handleDownloadQr = () => {
    const canvas = qrCanvasRef.current;
    if (!canvas) {
      setToast({ open: true, message: 'ไม่สามารถดาวน์โหลด QR Code ได้', severity: 'error' });
      return;
    }
    const link = document.createElement('a');
    link.download = `company-response-qr-${id}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    setToast({ open: true, message: 'ดาวน์โหลด QR Code แล้ว', severity: 'success' });
  };

  // อีเมลผู้ประเมินจากสถานประกอบการ — backend อนุญาตเฉพาะ admin/advisor
  const handleSaveEvalEmail = async () => {
    const email = editEvalEmailModal.email.trim();
    if (!email) {
      setEditEvalEmailModal(prev => ({ ...prev, error: 'กรุณาระบุอีเมลผู้ประเมิน' }));
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setEditEvalEmailModal(prev => ({ ...prev, error: 'รูปแบบอีเมลไม่ถูกต้อง' }));
      return;
    }

    try {
      setEditEvalEmailModal(prev => ({ ...prev, submitting: true, error: '' }));
      const res = await api.patch(`/requests/${id}/status`, { status: request.status, evaluatorEmail: email });
      if (res.data?.data) {
        setRequest(res.data.data);
      } else {
        setRequest(prev => ({
          ...prev,
          evaluator_email: email,
          details: { ...(prev.details || {}), evaluatorEmail: email }
        }));
      }
      setToast({ open: true, message: 'บันทึกอีเมลผู้ประเมินเรียบร้อยแล้ว', severity: 'success' });
      setEditEvalEmailModal({ open: false, email: '', submitting: false, error: '' });
    } catch (err) {
      setEditEvalEmailModal(prev => ({
        ...prev,
        submitting: false,
        error: err.response?.data?.message || err.message || 'บันทึกอีเมลไม่สำเร็จ'
      }));
    }
  };

  const handleCloseQrModal = () => {
    const shouldNavigate = qrModal.navigateOnClose;
    setQrModal({ open: false, link: '', loading: false, error: '', navigateOnClose: false, copied: false, expiresAt: '' });
    if (shouldNavigate) navigate(-1);
  };

  const handleReject = () => {
    setRejectModal({ open: true, reason: '' });
  };

  const handleRejectConfirm = async () => {
    if (!rejectModal.reason.trim()) {
      setToast({ open: true, message: 'กรุณาระบุเหตุผลที่ไม่อนุมัติ/ปฏิเสธ', severity: 'warning' });
      return;
    }

    let newStatus = '';
    if (userRole === 'advisor') {
      newStatus = 'ไม่อนุมัติ (อาจารย์)';
    } else if (isOffice(userRole)) {
      newStatus = 'ไม่อนุมัติ (Admin)';
    }

    if (newStatus) {
      const reason = rejectModal.reason.trim();
      try {
        const commentField = userRole === 'advisor' ? 'advisor_comment' : 'admin_comment';
        await api.patch(`/requests/${id}/status`, { status: newStatus, [commentField]: reason });
        setRequest({ ...request, status: newStatus, rejectReason: reason });
        setToast({ open: true, message: 'บันทึกผลการไม่อนุมัติ/ปฏิเสธเรียบร้อย', severity: 'info' });
        setRejectModal({ open: false, reason: '' });
        navigate(-1);
      } catch (err) {
        setToast({ open: true, message: 'อัปเดตล้มเหลว: ' + (err.response?.data?.message || err.message), severity: 'error' });
      }
    }
  };

  const handleRejectClose = () => {
    setRejectModal({ open: false, reason: '' });
  };

  const getStatusBadge = (status) => {
    const statusStyles = {
      'รออาจารย์ที่ปรึกษาอนุมัติ': { bg: 'var(--coop-warning-bg)', color: 'var(--coop-warning)' },
      'รอผู้ดูแลระบบตรวจสอบ': { bg: 'var(--coop-info-bg)', color: 'var(--coop-primary)' },
      'รอสถานประกอบการตอบรับ': { bg: 'var(--coop-surface-hover)', color: 'var(--coop-text-secondary)' },
      'สถานประกอบการตอบรับแล้ว (รอผู้ดูแลระบบกำหนดวัน)': { bg: 'var(--coop-info-bg)', color: 'var(--coop-primary)', label: 'รอแอดมินออกใบส่งตัว' },
      'COMPANY_ACCEPTED': { bg: 'var(--coop-info-bg)', color: 'var(--coop-primary)', label: 'รอแอดมินออกใบส่งตัว' },
      'รอแอดมินออกใบส่งตัว': { bg: 'var(--coop-info-bg)', color: 'var(--coop-primary)', label: 'รอแอดมินออกใบส่งตัว' },
      'ตอบรับแล้ว': { bg: 'var(--coop-info-bg)', color: 'var(--coop-primary)', label: 'รอแอดมินออกใบส่งตัว' },
      'รออาจารย์อนุมัติเริ่มฝึกงาน': { bg: 'var(--coop-success-bg)', color: 'var(--coop-success)', label: 'รอแอดมินอนุมัติการออกฝึกงาน' },
      'รอแอดมินอนุมัติเริ่มฝึกงาน': { bg: 'var(--coop-success-bg)', color: 'var(--coop-success)', label: 'รอแอดมินอนุมัติการออกฝึกงาน' },
      'อนุมัติแล้ว': { bg: 'var(--coop-success-bg)', color: 'var(--coop-success)', label: 'รอแอดมินอนุมัติการออกฝึกงาน' },
      'ออกฝึกงาน': { bg: 'var(--coop-info-bg)', color: 'var(--coop-info)' },
      'กำลังออกฝึกงาน': { bg: 'var(--coop-info-bg)', color: 'var(--coop-info)' },
      'อนุมัติแล้ว (รอออกฝึกงาน)': { bg: 'var(--coop-success-bg)', color: 'var(--coop-success)' },
      'สิ้นสุดการฝึกงาน (รอประเมิน)': { bg: 'var(--coop-primary-soft)', color: 'var(--coop-primary)' },
      'ประเมินเสร็จแล้ว': { bg: 'var(--coop-primary-soft)', color: 'var(--coop-primary)' },
      'ฝึกงานเสร็จแล้ว': { bg: 'var(--coop-danger-bg)', color: 'var(--coop-danger)' },
      'ไม่อนุมัติ (อาจารย์)': { bg: 'var(--coop-danger-bg)', color: 'var(--coop-danger)' },
      'ไม่อนุมัติ (Admin)': { bg: 'var(--coop-danger-bg)', color: 'var(--coop-danger)' },
      'ปฏิเสธ': { bg: 'var(--coop-danger-bg)', color: 'var(--coop-danger)' }
    };
    const style = statusStyles[status] || { bg: 'var(--coop-surface-hover)', color: 'var(--coop-text-secondary)' };
    return { ...style, label: style.label || status };
  };


  if (loading || !request) return <div className="loading">กำลังโหลดข้อมูล...</div>;

  const normalizedStatus = String(request.status || '').trim();
  const effectiveStatusBadge = getEffectiveInternshipStatus(request) || normalizedStatus;
  const statusInfo = getStatusBadge(effectiveStatusBadge);
  const details = request.details || {}; // Fields from NewRequestPage payload
  const studentPhotoSrc = details.studentPhoto?.dataUrl || details.studentPhoto || request.studentPhotoUrl || request.photo || '';
  const effectiveStatus = effectiveStatusBadge;
  const isInterning = effectiveStatus.includes('ออกฝึกงาน') || effectiveStatus.includes('สิ้นสุด') || effectiveStatus.includes('เสร็จ');
  // บริษัทตอบรับแล้วหรือออกฝึกงานแล้ว → ไม่ต้องมี QR ตอบรับล่วงหน้า
  const hideQrButton = isInterning || effectiveStatus.includes('ตอบรับแล้ว') || effectiveStatus.includes('อนุมัติแล้ว');
  // มีประวัติย้าย + ออกฝึกงานแล้ว → ห้ามแก้วันฝึกย้อนหลัง
  const hideScheduleButton = relocations.length > 0 && isInterning;
  const isPostApproval = isInterning || effectiveStatus.includes('อนุมัติแล้ว') || effectiveStatus.includes('ตอบรับแล้ว');

  // Determine if current user can execute actions
  const isAdvisorPending = normalizedStatus === 'รออาจารย์ที่ปรึกษาอนุมัติ' || normalizedStatus === 'รออนุมัติ';
  const isAdminPending = normalizedStatus === 'รอผู้ดูแลระบบตรวจสอบ'
    || normalizedStatus === 'รอผู้ดูแลระบบอนุมัติ'
    || normalizedStatus === 'รออนุมัติ';
  const canApprove = (userRole === 'advisor' && isAdvisorPending) || (isOffice(userRole) && isAdminPending);

  return (
    <div className="request-details-container">
      <div className="details-card">
        <header className="details-header">
          <div className="details-header-text">
            <h2>รายละเอียดคำร้องฝึกงาน</h2>
            <p>เลขที่คำร้อง: {request.id} (ยื่นเมื่อ: {new Date(request.submittedDate).toLocaleDateString('th-TH')})</p>
            <span className="status-badge-lg" style={{ backgroundColor: statusInfo.bg, color: statusInfo.color }}>
              {statusInfo.label}
            </span>
          </div>
          {studentPhotoSrc && (
            <div
              className="student-photo-btn"
              onClick={() => setImageModal(true)}
              title="คลิกเพื่อดูรูปขยาย"
            >
              <img
                src={studentPhotoSrc}
                alt="รูปนักศึกษา"
                className="w-24 h-32 object-cover rounded-2xl border border-solid border-[var(--coop-border)] bg-[var(--coop-primary-soft)]"
              />
            </div>
          )}
        </header>

        <InternshipRequestDetailView
          request={request}
          relocations={relocations}
          evaluatorEmailAction={isOffice(userRole) && (
            <Button
              size="small"
              variant="outlined"
              onClick={() => setEditEvalEmailModal({
                open: true,
                email: request.evaluator_email || details.evaluatorEmail || '',
                submitting: false,
                error: ''
              })}
              sx={{ fontSize: '0.78rem', py: 0.2, px: 1.2, borderRadius: 1.5 }}
            >
              แก้ไขอีเมลผู้ประเมิน
            </Button>
          )}
          datesHeaderAction={isOffice(userRole) && !hideScheduleButton && (
            <Button
              variant="contained"
              size="small"
              onClick={handleOpenScheduleModal}
              sx={{
                bgcolor: '#4f46e5',
                '&:hover': { bgcolor: '#4338ca' },
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '0.82rem',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <CalendarDays size={15} /> กำหนด / แก้ไขวันฝึกงาน
            </Button>
          )}
        />




        {(request.supervisionAppointment || isPostApproval) && (
          <section className="detail-section">
            <h3 style={{ color: 'var(--coop-info)' }}>อาจารย์นิเทศก์และกำหนดการนิเทศ</h3>
            <div className="detail-grid">
              <div className="detail-item" style={{ gridColumn: '1 / -1' }}>
                <span className="detail-label">อาจารย์นิเทศก์</span>
                {request.supervisionAppointment?.advisorName ? (
                  <span className="detail-value" style={{ fontWeight: 'bold' }}>
                    {request.supervisionAppointment.advisorName}
                    {request.supervisionAppointment.advisorPhone ? ` — ${request.supervisionAppointment.advisorPhone}` : ''}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border border-[var(--coop-warning-border)]">
                    รอประธานสาขามอบหมายอาจารย์นิเทศก์
                  </span>
                )}
              </div>
              {request.supervisionAppointment && (
                <>
              <div className="detail-item">
                <span className="detail-label">วันที่นิเทศ</span>
                <span className="detail-value" style={{ fontWeight: 'bold' }}>{request.supervisionAppointment.date ? new Date(request.supervisionAppointment.date).toLocaleDateString('th-TH') : '-'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">รูปแบบ</span>
                <span className="detail-value">{request.supervisionAppointment.mode || '-'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">สถานะการประเมิน</span>
                <span className="detail-value" style={{ 
                  fontWeight: 'bold', 
                  color: (request.supervisionReport || request.hasAdvisorEval) ? 'var(--coop-success)' : 'var(--coop-warning)' 
                }}>
                  {(request.supervisionReport || request.hasAdvisorEval) ? 'นิเทศเสร็จแล้ว' : 'รอนิเทศงาน'}
                </span>
              </div>
              {request.supervisionAppointment.note && (
                <div className="detail-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="detail-label">หมายเหตุ</span>
                  <span className="detail-value">{request.supervisionAppointment.note}</span>
                </div>
              )}
              {Array.isArray(request.supervisionAppointment.documents) && request.supervisionAppointment.documents.length > 0 && (
                <div className="detail-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="detail-label">เอกสารนิเทศที่แนบ</span>
                  <div className="flex items-center gap-2 flex-wrap mt-1">
                    {request.supervisionAppointment.documents.map((doc) => (
                      <a
                        key={doc.id || doc.url}
                        href={getUploadUrl(doc.url)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)] hover:bg-[var(--coop-primary-soft)] transition no-underline"
                      >
                        <FileText style={{ width: 14, height: 14 }} />
                        <span>{doc.name || 'เอกสารนิเทศ'}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
                </>
              )}
            </div>
          </section>
        )}

        {request.rejectReason && (
             <section className="detail-section" style={{ backgroundColor: 'var(--coop-danger-bg)', padding: '15px', borderRadius: '8px', border: '1px solid var(--coop-danger-border)' }}>
               <h3 style={{ color: 'var(--coop-danger)', borderLeftColor: 'var(--coop-danger)' }}>เหตุผลที่ไม่อนุมัติ</h3>
                <p className="detail-value" style={{ color: 'var(--coop-danger)' }}>{request.rejectReason}</p>
         </section>
        )}

        {/* ข้อมูลการตอบรับจากสถานประกอบการ (ลายเซ็น/เอกสารแนบ) — admin/advisor ตรวจดูได้ */}
        {(isOffice(userRole) || userRole === 'advisor')
          && (details.signature || details.signerName || details.studentPreparation || details.acceptanceDocument?.url) && (
          <section className="detail-section" style={{ marginTop: '30px', padding: '24px', backgroundColor: 'var(--coop-primary-soft)', borderRadius: '12px', border: '1px solid var(--coop-primary-soft-border)' }}>
            <h3 style={{ color: 'var(--coop-primary)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.1rem', fontWeight: 700, margin: '0 0 16px' }}>
              <FileText size={20} /> ข้อมูลการตอบรับจากสถานประกอบการ
            </h3>
            <div className="detail-grid">
              {(details.signerName || details.signerPosition) && (
                <div className="detail-item">
                  <span className="detail-label">ผู้ลงนาม / ตำแหน่ง</span>
                  <span className="detail-value">
                    {details.signerName || '-'}{details.signerPosition ? ` (${details.signerPosition})` : ''}
                  </span>
                </div>
              )}
              {details.studentPreparation && (
                <div className="detail-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="detail-label">สิ่งที่ให้นักศึกษาเตรียมตัว</span>
                  <span className="detail-value" style={{ whiteSpace: 'pre-wrap' }}>{details.studentPreparation}</span>
                </div>
              )}
              {details.signature && (
                <div className="detail-item">
                  <span className="detail-label">ลายมือชื่อ</span>
                  <img className="coop-signature-ink" src={details.signature} alt="ลายมือชื่อผู้ลงนาม" style={{ maxHeight: 72, display: 'block', marginTop: 6, borderRadius: 8, border: '1px solid var(--coop-primary-soft-border)', padding: 6 }} />
                </div>
              )}
              {details.acceptanceDocument?.url && (
                <div className="detail-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="detail-label">เอกสารยืนยันการตอบรับ</span>
                  <a
                    href={getUploadUrl(details.acceptanceDocument.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 6, padding: '8px 14px', borderRadius: 10, background: 'var(--coop-surface)', border: '1px solid var(--coop-primary-soft-border)', color: 'var(--coop-primary)', fontSize: '0.85rem', fontWeight: 600, textDecoration: 'none' }}
                  >
                    <DocumentTextIcon style={{ width: 16, height: 16 }} />
                    {details.acceptanceDocument.fileName || 'เปิดดูเอกสารแนบ'}
                  </a>
                </div>
              )}
            </div>
          </section>
        )}

        {evaluation && (userRole === 'admin' || userRole === 'advisor') && (
          <section className="detail-section" style={{ marginTop: '30px', padding: '24px', backgroundColor: 'var(--coop-surface-nested)', borderRadius: '12px', border: '1px solid var(--coop-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
               <h3 style={{ color: 'var(--coop-text)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>
                 <span style={{display: 'flex', alignItems: 'center', gap: '8px'}}><ChartBarIcon style={{width: 20, height: 20}}/> ผลการประเมินจากสถานประกอบการ</span>
               </h3>
               <Button variant="outlined" sx={{ borderColor: 'var(--coop-border)', color: 'var(--coop-text-secondary)', '&:hover': { bgcolor: 'var(--coop-surface-hover)' } }} onClick={() => handlePrint()}>
                 <span style={{display: 'flex', alignItems: 'center', gap: '8px'}}><PrinterIcon style={{width: 20, height: 20}}/> พิมพ์เอกสาร (PDF)</span>
               </Button>
            </div>
            
            {(() => {
              let score = 0;
              let answered = 0;
              for (let i = 1; i <= 20; i++) {
                if (evaluation[`q${i}`] !== null && evaluation[`q${i}`] !== undefined) {
                   score += parseInt(evaluation[`q${i}`]);
                   answered++;
                }
              }
              const maxScore = answered * 5;
              const percent = maxScore > 0 ? ((score / maxScore) * 100).toFixed(2) : 0;
              let gradeColor = '#10b981';
              if (percent < 50) gradeColor = '#ef4444';
              else if (percent < 70) gradeColor = '#f59e0b';
              else if (percent < 80) gradeColor = '#3b82f6';

              return (
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', alignItems: 'flex-end' }}>
                    <span style={{ fontWeight: '600', color: 'var(--coop-text-secondary)', fontSize: '1rem' }}>คะแนนรวม (Automated Grading)</span>
                    <span style={{ fontWeight: '800', color: gradeColor, fontSize: '1.5rem' }}>{score} <span style={{ fontSize: '1rem', color: 'var(--coop-muted)' }}>/ {maxScore}</span> ({percent}%)</span>
                  </div>
                  <div style={{ height: '12px', backgroundColor: 'var(--coop-divider)', borderRadius: '6px', overflow: 'hidden' }}>
                     <div style={{ height: '100%', width: `${percent}%`, backgroundColor: gradeColor, transition: 'width 1s ease-in-out' }}></div>
                  </div>
                </div>
              );
            })()}
            
            <div className="detail-grid" style={{ gridTemplateColumns: '1fr', gap: '16px' }}>
               <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-border)' }}>
                  <span className="detail-label" style={{ color: 'var(--coop-muted)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>จุดเด่นของนักศึกษา</span>
                  <span className="detail-value" style={{ display: 'block', lineHeight: 1.5, color: 'var(--coop-text)' }}>{evaluation.strengths || '-'}</span>
               </div>
               <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-border)' }}>
                  <span className="detail-label" style={{ color: 'var(--coop-muted)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ข้อควรปรับปรุง</span>
                  <span className="detail-value" style={{ display: 'block', lineHeight: 1.5, color: 'var(--coop-text)' }}>{evaluation.improvements || '-'}</span>
               </div>
               <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                 <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-border)' }}>
                    <span className="detail-label" style={{ color: 'var(--coop-muted)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ความสนใจรับเข้าทำงานต่อ</span>
                    <span className="detail-value" style={{ display: 'block', fontWeight: '700', color: evaluation.hireFuture === 'รับ' ? '#10b981' : (evaluation.hireFuture === 'ไม่รับ' ? '#ef4444' : '#f59e0b') }}>
                       {evaluation.hireFuture || '-'}
                    </span>
                 </div>
                 <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-border)' }}>
                    <span className="detail-label" style={{ color: 'var(--coop-muted)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ภาพรวมคุณภาพ</span>
                    <span className="detail-value" style={{ display: 'block', fontWeight: '600', color: 'var(--coop-text)' }}>{evaluation.overallScore || '-'}</span>
                 </div>
               </div>
            </div>
          </section>
        )}

        {/* นักศึกษาเห็นเฉพาะสถานะนิเทศ + ข้อเสนอแนะ — ซ่อนคะแนนรวมทั้งหมด */}
        {advisorEvaluation && userRole === 'student' && (
          <section className="detail-section" style={{ marginTop: '30px', padding: '24px', backgroundColor: 'var(--coop-success-bg)', borderRadius: '12px', border: '1px solid var(--coop-success-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: advisorEvaluation.studentComments ? '16px' : 0 }}>
              <h3 style={{ color: 'var(--coop-success)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                <ChartBarIcon style={{ width: 20, height: 20 }} /> ผลการนิเทศและประเมิน (โดยอาจารย์ที่ปรึกษา)
              </h3>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 14px', borderRadius: '999px', backgroundColor: 'var(--coop-surface)', border: '1px solid var(--coop-success-border)', color: 'var(--coop-success)', fontSize: '0.85rem', fontWeight: 600 }}>
                <Check size={15} /> นิเทศเสร็จแล้ว
              </span>
            </div>
            {advisorEvaluation.studentComments && (
              <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-success-border)' }}>
                <span className="detail-label" style={{ color: 'var(--coop-success)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ข้อเสนอแนะจากอาจารย์ที่ปรึกษา</span>
                <span className="detail-value" style={{ display: 'block', lineHeight: 1.6, color: 'var(--coop-text)' }}>{advisorEvaluation.studentComments}</span>
              </div>
            )}
          </section>
        )}

        {advisorEvaluation && (userRole === 'admin' || userRole === 'advisor') && (
          <section className="detail-section" style={{ marginTop: '30px', padding: '24px', backgroundColor: 'var(--coop-success-bg)', borderRadius: '12px', border: '1px solid var(--coop-success-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ color: 'var(--coop-success)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <ChartBarIcon style={{ width: 20, height: 20 }} /> ผลการนิเทศและประเมิน (โดยอาจารย์ที่ปรึกษา)
                </span>
              </h3>
              <span style={{ fontSize: '0.85rem', color: 'var(--coop-success)', fontWeight: 600, backgroundColor: 'var(--coop-surface)', border: '1px solid var(--coop-success-border)', padding: '4px 12px', borderRadius: '999px' }}>
                ผู้ประเมิน: {advisorEvaluation.advisorName || 'อาจารย์ที่ปรึกษา'}
              </span>
            </div>

            {(() => {
              let cScore = 0, cCount = 0;
              let sScore = 0, sCount = 0;
              for (let i = 1; i <= 17; i++) {
                const val = parseInt(advisorEvaluation[`c${i}`]);
                if (!isNaN(val)) { cScore += val; cCount++; }
              }
              for (let i = 1; i <= 20; i++) {
                const val = parseInt(advisorEvaluation[`s${i}`]);
                if (!isNaN(val)) { sScore += val; sCount++; }
              }

              const totalScore = cScore + sScore;
              const maxTotal = (cCount * 5) + (sCount * 5);
              const percent = maxTotal > 0 ? ((totalScore / maxTotal) * 100).toFixed(2) : 0;

              let gradeColor = '#10b981';
              if (percent < 50) gradeColor = '#ef4444';
              else if (percent < 70) gradeColor = '#f59e0b';
              else if (percent < 80) gradeColor = '#3b82f6';

              return (
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', alignItems: 'flex-end' }}>
                    <span style={{ fontWeight: '600', color: 'var(--coop-success)', fontSize: '1rem' }}>คะแนนรวมการนิเทศงาน (Advisor Supervision Grading)</span>
                    <span style={{ fontWeight: '800', color: gradeColor, fontSize: '1.5rem' }}>
                      {totalScore} <span style={{ fontSize: '1rem', color: 'var(--coop-muted)' }}>/ {maxTotal}</span> ({percent}%)
                    </span>
                  </div>
                  <div style={{ height: '12px', backgroundColor: 'var(--coop-divider)', borderRadius: '6px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${percent}%`, backgroundColor: gradeColor, transition: 'width 1s ease-in-out' }}></div>
                  </div>
                </div>
              );
            })()}

            <div className="detail-grid" style={{ gridTemplateColumns: '1fr', gap: '16px' }}>
              {advisorEvaluation.companyComments && (
                <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-success-border)' }}>
                  <span className="detail-label" style={{ color: 'var(--coop-success)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ความคิดเห็นต่อสถานประกอบการ</span>
                  <span className="detail-value" style={{ display: 'block', lineHeight: 1.5, color: 'var(--coop-text)' }}>{advisorEvaluation.companyComments}</span>
                </div>
              )}
              {advisorEvaluation.studentComments && (
                <div className="detail-item" style={{ backgroundColor: 'var(--coop-surface)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--coop-success-border)' }}>
                  <span className="detail-label" style={{ color: 'var(--coop-success)', fontSize: '0.9rem', marginBottom: '4px', display: 'block' }}>ข้อเสนอแนะต่อนักศึกษา</span>
                  <span className="detail-value" style={{ display: 'block', lineHeight: 1.5, color: 'var(--coop-text)' }}>{advisorEvaluation.studentComments}</span>
                </div>
              )}
            </div>
          </section>
        )}

        {Boolean(evaluation || request?.hasCompanyEval) && userRole === 'student' && (
          <section className="detail-section">
            <h3 style={{ color: 'var(--coop-success)' }}>การประเมินผลจากสถานประกอบการ</h3>
            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">สถานประกอบการ</span>
                <span className="detail-value" style={{ fontWeight: 'bold' }}>{request.company || evaluation?.evaluatorName || '-'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">ผู้ประเมิน</span>
                <span className="detail-value">{evaluation?.evaluatorName ? `${evaluation.evaluatorName} (${evaluation.evaluatorPosition || 'ตัวแทนบริษัท'})` : 'ตัวแทนสถานประกอบการ'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">สถานะการประเมิน</span>
                <span
                  className="detail-value"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 14px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--coop-success-bg)',
                    border: '1px solid var(--coop-success-border)',
                    color: 'var(--coop-success)',
                    fontWeight: 600,
                    fontSize: '0.9rem',
                  }}
                >
                  <Check size={15} /> สถานประกอบการบันทึกผลการประเมินเรียบร้อยแล้ว
                </span>
              </div>
            </div>
          </section>
        )}

        <footer className="actions-footer">
          <Button variant="outlined" className="btn-back" startIcon={<ArrowLeft size={16} />} onClick={() => navigate(-1)}>
            ย้อนกลับ
          </Button>
          
          {isOffice(userRole) && !hideQrButton && (
            <Button
              variant="contained"
              startIcon={<QrCodeIcon style={{ width: 19, height: 19 }} />}
              sx={{ bgcolor: '#7c3aed', '&:hover': { bgcolor: '#6d28d9' }, color: 'white' }}
              onClick={() => handleOpenResponseQr(false)}
            >
              ดู QR Code ตอบรับล่วงหน้า
            </Button>
          )}
          
          {canApprove && (
            <>
              <Button variant="contained" color="error" className="btn-reject-lg" startIcon={<X size={17} />} onClick={handleReject}>
                ไม่อนุมัติ
              </Button>
              <Button variant="contained" color="success" className="btn-approve-lg" startIcon={<Check size={17} />} onClick={handleApprove}>
                อนุมัติคำร้อง
              </Button>
            </>
          )}
          {userRole === 'student' && isStudentEditableStatus(request?.status) && (
            <Button
              variant="contained"
              startIcon={<Pencil size={18} />}
              sx={{
                bgcolor: '#7c3aed',
                '&:hover': { bgcolor: '#6d28d9' },
                color: 'white',
                borderRadius: 2,
                px: 2.5
              }}
              onClick={() => navigate(`/dashboard/edit-request/${request.id}`)}
            >
              แก้ไขคำร้อง
            </Button>
          )}
          {userRole === 'student' && !isStudentEditableStatus(request?.status) && (
            <Button
              variant="outlined"
              disabled
              sx={{
                borderColor: 'var(--coop-border) !important',
                color: 'var(--coop-muted) !important',
                borderRadius: 2,
                px: 2.5
              }}
            >
              โหมดอ่านอย่างเดียว (อนุมัติแล้ว)
            </Button>
          )}
        </footer>
      </div>

      {/* แก้ไขอีเมลผู้ประเมินจากสถานประกอบการ */}
      <Dialog
        open={editEvalEmailModal.open}
        onClose={() => !editEvalEmailModal.submitting && setEditEvalEmailModal(prev => ({ ...prev, open: false }))}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle sx={{ fontWeight: 700 }}>แก้ไขอีเมลผู้ประเมินจากสถานประกอบการ</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2, color: 'text.secondary' }}>
            ระบุอีเมลสำหรับให้ระบบจัดส่งแบบประเมินผลการฝึกงานโดยอัตโนมัติหลังอาจารย์บันทึกผลการนิเทศ
            (เฉพาะ Admin และอาจารย์เท่านั้นที่แก้ไขได้)
          </Typography>
          {editEvalEmailModal.error && (
            <Alert severity="error" sx={{ mb: 2 }}>{editEvalEmailModal.error}</Alert>
          )}
          <TextField
            fullWidth
            type="email"
            label="อีเมลผู้ประเมิน"
            value={editEvalEmailModal.email}
            onChange={(e) => setEditEvalEmailModal(prev => ({ ...prev, email: e.target.value, error: '' }))}
            placeholder="evaluator@company.com"
            disabled={editEvalEmailModal.submitting}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <ModalActions className="!pt-0 !mt-0 !border-0 w-full">
            <ModalCancelButton onClick={() => setEditEvalEmailModal(prev => ({ ...prev, open: false }))} disabled={editEvalEmailModal.submitting}>
              ยกเลิก
            </ModalCancelButton>
            <ModalConfirmButton tone="confirm" onClick={handleSaveEvalEmail} loading={editEvalEmailModal.submitting}>
              {editEvalEmailModal.submitting ? 'กำลังบันทึก...' : 'บันทึกอีเมล'}
            </ModalConfirmButton>
          </ModalActions>
        </DialogActions>
      </Dialog>

      <Dialog open={rejectModal.open} onClose={handleRejectClose} fullWidth maxWidth="sm">
        <DialogTitle>ระบุเหตุผลที่ไม่อนุมัติ/ปฏิเสธ</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            multiline
            rows={4}
            margin="dense"
            label="เหตุผล"
            value={rejectModal.reason}
            onChange={(event) => setRejectModal(prev => ({ ...prev, reason: event.target.value }))}
            placeholder="กรอกเหตุผลที่ไม่อนุมัติ/ปฏิเสธ"
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={handleRejectClose}>ยกเลิก</Button>
          <Button variant="contained" color="error" onClick={handleRejectConfirm}>ยืนยัน</Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={toast.open}
        autoHideDuration={2600}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <MuiAlert
          elevation={6}
          variant="filled"
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
          severity={toast.severity}
          sx={{ width: '100%' }}
        >
          {toast.message}
        </MuiAlert>
      </Snackbar>

      <Dialog
        open={dispatchModal.open}
        onClose={handleDispatchModalClose}
        fullWidth
        maxWidth="sm"
        PaperProps={{
          sx: {
            borderRadius: '28px',
            border: '1px solid var(--coop-primary-soft-border)',
            boxShadow: '0 20px 60px rgba(124,58,237,0.12)',
            m: 2,
          },
        }}
      >
        <div className="bg-[var(--coop-surface)] rounded-[28px] p-6 sm:p-7 w-full">
          {/* Header */}
          <div className="flex items-start gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[var(--coop-primary)]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[var(--coop-text)] m-0">
                {['รออาจารย์อนุมัติเริ่มฝึกงาน', 'รอแอดมินอนุมัติเริ่มฝึกงาน', 'อนุมัติแล้ว'].includes(request?.status)
                  ? 'หนังสือส่งตัวนักศึกษาฝึกงาน'
                  : 'หนังสือขอความอนุเคราะห์ขอฝึกประสบการณ์'}
              </h3>
              <p className="text-[11px] text-[var(--coop-muted)] mt-1 leading-relaxed m-0">
                กรุณาอัปโหลดไฟล์หนังสือขอความอนุเคราะห์ (PDF, JPG หรือ PNG) และสามารถระบุข้อความ/หมายเหตุเพิ่มเติมถึงนักศึกษาได้
              </p>
            </div>
          </div>

          {/* หมายเหตุ */}
          <label className="text-xs font-medium text-[var(--coop-text-secondary)] mb-1.5 block">
            ข้อความเพิ่มเติม / หมายเหตุถึงนักศึกษา (ถ้ามี)
          </label>
          <textarea
            value={dispatchModal.comment || ''}
            onChange={(e) => setDispatchModal((prev) => ({ ...prev, comment: e.target.value }))}
            placeholder="เช่น ให้นักศึกษานำรูปถ่าย 2 นิ้ว 2 ใบมาเพิ่ม หรือรายละเอียดวันเวลารับเอกสารเพิ่มเติม"
            className="w-full box-border rounded-2xl border border-[var(--coop-border)] p-3 text-xs placeholder:text-[var(--coop-muted)] focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 resize-none h-20 text-[var(--coop-text)] bg-[var(--coop-surface)] mb-4"
          />

          {/* กำหนดวันฝึกงานจริง (เฉพาะเคสเริ่มฝึกงาน) */}
          {['รออาจารย์อนุมัติเริ่มฝึกงาน', 'รอแอดมินอนุมัติเริ่มฝึกงาน', 'อนุมัติแล้ว'].includes(request?.status) && (
            <div className="mb-4 p-3.5 rounded-2xl bg-[var(--coop-success-bg)] border border-[var(--coop-success-border)]">
              <div className="text-xs font-semibold text-[var(--coop-success)] mb-2 flex items-center gap-1.5">
                <CalendarDays size={14} /> ตรวจสอบ / กำหนดวันฝึกงานจริง
              </div>
              {matchingRound && !request?.internship_start_date && (
                <p className="text-[10px] text-[var(--coop-success)] m-0 mb-2">
                  เติมอัตโนมัติจากรอบ "{matchingRound.title}" — แก้ไขได้
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-[var(--coop-text-secondary)] mb-1 block">วันเริ่มต้นฝึกงาน</label>
                  <input
                    type="date"
                    value={dispatchModal.startDate || ''}
                    onChange={(e) => setDispatchModal(prev => ({ ...prev, startDate: e.target.value }))}
                    className="w-full box-border rounded-xl border border-[var(--coop-border)] px-3 py-2 text-xs text-[var(--coop-text)] bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[var(--coop-text-secondary)] mb-1 block">วันสิ้นสุดฝึกงาน</label>
                  <input
                    type="date"
                    value={dispatchModal.endDate || ''}
                    onChange={(e) => setDispatchModal(prev => ({ ...prev, endDate: e.target.value }))}
                    className="w-full box-border rounded-xl border border-[var(--coop-border)] px-3 py-2 text-xs text-[var(--coop-text)] bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Dropzone */}
          <input
            ref={dispatchFileInputRef}
            type="file"
            hidden
            accept="application/pdf,image/jpeg,image/png,image/jpg"
            onChange={handleDispatchFileChange}
          />
          <button
            type="button"
            onClick={() => dispatchFileInputRef.current?.click()}
            disabled={dispatchModal.submitting}
            className="w-full border-2 border-dashed border-[var(--coop-primary-soft-border)] hover:border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] hover:bg-[var(--coop-primary-soft)] rounded-2xl py-4 px-4 flex items-center justify-center gap-2 cursor-pointer transition"
          >
            <UploadCloud className="w-4 h-4 text-[var(--coop-primary)]" />
            <span className="text-xs font-semibold text-[var(--coop-primary)]">เลือกไฟล์หนังสือขอความอนุเคราะห์</span>
          </button>
          <p className="text-[10px] text-[var(--coop-muted)] mt-1.5 mb-0 text-center">รองรับไฟล์ PDF, JPG หรือ PNG (ขนาดไม่เกิน 20MB)</p>

          {dispatchModal.file && (
            <div className="mt-2.5 text-xs text-[var(--coop-success)] font-semibold flex items-center gap-1.5 break-all">
              <Check size={14} className="shrink-0" />
              <span>ไฟล์ที่เลือก: {dispatchModal.file.name}</span>
            </div>
          )}
          {dispatchModal.error && (
            <div className="mt-2.5 text-xs text-[var(--coop-danger)] bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] rounded-xl px-3 py-2">
              {dispatchModal.error}
            </div>
          )}

          {/* Footer Actions */}
          <div className="mt-5">
            <button
              type="button"
              onClick={handleDispatchSubmit}
              disabled={dispatchModal.submitting}
              className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shadow-[0_4px_14px_rgba(124,58,237,0.3)] transition cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ backgroundColor: '#7c3aed', color: '#ffffff' }}
            >
              {dispatchModal.submitting ? 'กำลังอัปโหลด...' : 'แนบไฟล์และอนุมัติ'}
            </button>
            <button
              type="button"
              onClick={handleDispatchModalClose}
              disabled={dispatchModal.submitting}
              className="w-full py-2 text-xs font-medium text-[var(--coop-muted)] hover:text-[var(--coop-text-secondary)] transition cursor-pointer text-center mt-1 border-none bg-transparent"
            >
              ยกเลิก
            </button>
          </div>
        </div>
      </Dialog>

      {/* Schedule Internship Dates Modal */}
      <Dialog 
        open={scheduleModal.open} 
        onClose={() => !scheduleModal.submitting && setScheduleModal(prev => ({ ...prev, open: false }))} 
        maxWidth="sm" 
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          <CalendarDays size={20} /> กำหนดวันฝึกงาน (สำหรับ Admin)
        </DialogTitle>
        <DialogContent sx={{ py: 2 }}>
          <Box sx={{ mb: 2.5, p: 2, bgcolor: 'var(--coop-surface-nested)', borderRadius: 2, border: '1px solid var(--coop-border)' }}>
            <Typography variant="body2" sx={{ fontWeight: 600, color: 'var(--coop-text)' }}>
              นักศึกษา: {request?.studentName} ({request?.studentId})
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--coop-muted)' }}>
              สถานประกอบการ: {request?.company}
            </Typography>
          </Box>

          <Box sx={{ mb: 2 }}>
            <Typography variant="caption" sx={{ color: 'var(--coop-muted)', mb: 1, display: 'block', fontWeight: 600 }}>
              ปุ่มลัดเลือกช่วงเวลา (Presets):
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant="outlined"
                onClick={() => {
                  const y = new Date().getFullYear();
                  setScheduleModal(prev => ({
                    ...prev,
                    internshipTerm: 'ภาคการศึกษาที่ 1',
                    startDate: `${y}-06-01`,
                    endDate: `${y}-10-31`
                  }));
                }}
                sx={{ textTransform: 'none', fontSize: '0.8rem' }}
              >
                เทอม 1 (1 มิ.ย. - 31 ต.ค.)
              </Button>
              <Button
                size="small"
                variant="outlined"
                onClick={() => {
                  const y = new Date().getFullYear();
                  setScheduleModal(prev => ({
                    ...prev,
                    internshipTerm: 'ภาคการศึกษาที่ 2',
                    startDate: `${y}-11-01`,
                    endDate: `${y + 1}-03-31`
                  }));
                }}
                sx={{ textTransform: 'none', fontSize: '0.8rem' }}
              >
                เทอม 2 (1 พ.ย. - 31 มี.ค.)
              </Button>
              <Button
                size="small"
                variant="outlined"
                onClick={() => {
                  const y = new Date().getFullYear();
                  setScheduleModal(prev => ({
                    ...prev,
                    internshipTerm: 'ภาคฤดูร้อน',
                    startDate: `${y}-04-01`,
                    endDate: `${y}-05-31`
                  }));
                }}
                sx={{ textTransform: 'none', fontSize: '0.8rem' }}
              >
                ภาคฤดูร้อน (1 เม.ย. - 31 พ.ค.)
              </Button>
            </Box>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, mb: 2 }}>
            <TextField
              fullWidth
              size="small"
              type="date"
              label="วันเริ่มต้นฝึกงาน *"
              value={scheduleModal.startDate || ''}
              onChange={(e) => setScheduleModal(prev => ({ ...prev, startDate: e.target.value }))}
              InputLabelProps={{ shrink: true }}
              required
            />
            <TextField
              fullWidth
              size="small"
              type="date"
              label="วันสิ้นสุดการฝึกงาน *"
              value={scheduleModal.endDate || ''}
              onChange={(e) => setScheduleModal(prev => ({ ...prev, endDate: e.target.value }))}
              InputLabelProps={{ shrink: true }}
              required
            />
          </Box>

          <TextField
            fullWidth
            size="small"
            label="ภาคการศึกษา / ช่วงฝึกงาน"
            placeholder="เช่น ภาคการศึกษาที่ 1/2569 หรือ เทอม 1"
            value={scheduleModal.internshipTerm || ''}
            onChange={(e) => setScheduleModal(prev => ({ ...prev, internshipTerm: e.target.value }))}
            sx={{ mb: 2 }}
          />

          <TextField
            fullWidth
            multiline
            minRows={2}
            size="small"
            label="หมายเหตุเพิ่มเติม (ถ้ามี)"
            placeholder="เช่น เงื่อนไขการนับชั่วโมงฝึกงาน หรือหมายเหตุเกี่ยวกับวันฝึก"
            value={scheduleModal.note || ''}
            onChange={(e) => setScheduleModal(prev => ({ ...prev, note: e.target.value }))}
          />

          {scheduleModal.error && (
            <Typography variant="body2" color="error" sx={{ mt: 1.5 }}>
              {scheduleModal.error}
            </Typography>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button 
            onClick={() => setScheduleModal(prev => ({ ...prev, open: false }))} 
            disabled={scheduleModal.submitting}
          >
            ยกเลิก
          </Button>
          <Button
            variant="contained"
            onClick={handleScheduleSubmit}
            disabled={scheduleModal.submitting}
            sx={{ bgcolor: '#4f46e5', '&:hover': { bgcolor: '#4338ca' } }}
          >
            {scheduleModal.submitting ? 'กำลังบันทึก...' : 'บันทึกวันฝึกงาน'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* QR Code Modal */}
      <Dialog open={qrModal.open} onClose={handleCloseQrModal} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ textAlign: 'center', fontWeight: 700 }}>QR Code แบบตอบรับสถานประกอบการ</DialogTitle>
        <DialogContent sx={{ textAlign: 'center', px: { xs: 2, sm: 4 }, py: 3 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            ใช้ QR Code หรือลิงก์นี้ในเอกสารขอความอนุเคราะห์ เพื่อให้สถานประกอบการตอบรับหรือปฏิเสธนักศึกษา
          </Typography>
          {qrModal.loading && (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 7 }}>
              <CircularProgress />
            </Box>
          )}
          {qrModal.error && <Alert severity="error">{qrModal.error}</Alert>}
          {!qrModal.loading && !qrModal.error && qrModal.link && (
            <>
              <Box sx={{ display: 'flex', justifyContent: 'center', mb: 3 }}>
                <Box sx={{ p: 2, bgcolor: 'var(--coop-surface)', border: '1px solid var(--coop-border)', borderRadius: 2, boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)' }}>
                  <QRCodeCanvas ref={qrCanvasRef} value={qrModal.link} size={170} level="H" marginSize={1} />
                </Box>
              </Box>
              <TextField
                fullWidth
                size="small"
                label="ลิงก์ตอบรับสำหรับสถานประกอบการ"
                value={`${window.location.origin}/coop/public/response/${id}`}
                onFocus={(e) => e.target.select()}
                InputProps={{
                  readOnly: true,
                  sx: { fontFamily: 'monospace', fontSize: '0.75rem', bgcolor: 'var(--coop-surface-input)' },
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        onClick={handleCopyLink}
                        title="คัดลอกลิงก์"
                        sx={{ color: qrModal.copied ? 'var(--coop-success)' : 'var(--coop-primary)' }}
                      >
                        {qrModal.copied ? <Check size={16} /> : <Copy size={16} />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
                sx={{ mb: 1.5 }}
              />
              <Box sx={{ display: 'flex', gap: 1, flexDirection: { xs: 'column', sm: 'row' } }}>
                <Button
                  variant="contained"
                  fullWidth
                  startIcon={qrModal.copied ? <Check size={16} /> : <Copy size={16} />}
                  onClick={handleCopyLink}
                  sx={{
                    bgcolor: qrModal.copied ? '#10b981' : '#7c3aed',
                    '&:hover': { bgcolor: qrModal.copied ? '#059669' : '#6d28d9' },
                    fontWeight: 700
                  }}
                >
                  {qrModal.copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
                </Button>
                <Button
                  variant="outlined"
                  fullWidth
                  startIcon={<ExternalLink size={16} />}
                  onClick={handleTestOpenLink}
                  sx={{ borderColor: 'var(--coop-border)', color: 'var(--coop-text-secondary)', fontWeight: 600 }}
                >
                  ทดสอบเปิดลิงก์
                </Button>
              </Box>
              <Alert severity="warning" sx={{ mt: 2, textAlign: 'left', alignItems: 'flex-start' }}>
                <Typography variant="caption" sx={{ fontWeight: 700, display: 'block', lineHeight: 1.5 }}>
                  ผู้ที่ถือลิงก์นี้สามารถตอบรับคำร้องได้ ส่งให้เฉพาะสถานประกอบการเท่านั้น
                </Typography>
                <Typography variant="caption" sx={{ display: 'block', lineHeight: 1.5, mt: 0.25 }}>
                  ลิงก์ใช้งานได้ครั้งเดียว{qrModal.expiresAt ? ` และหมดอายุ ${new Date(qrModal.expiresAt).toLocaleString('th-TH')}` : ''}
                </Typography>
              </Alert>
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 4 }, pb: 3, justifyContent: 'center', flexWrap: 'wrap', gap: 1 }}>
          <Button
            variant="contained"
            startIcon={<ArrowDownTrayIcon style={{ width: 18, height: 18 }} />}
            onClick={handleDownloadQr}
            disabled={qrModal.loading || Boolean(qrModal.error) || !qrModal.link}
            sx={{ bgcolor: '#0284c7', '&:hover': { bgcolor: '#0369a1' } }}
          >
            ดาวน์โหลด QR Code
          </Button>
          <Button variant="outlined" onClick={handleCloseQrModal}>ปิด</Button>
        </DialogActions>
      </Dialog>

      {/* Full-screen Minimal Lightbox */}
      {imageModal && studentPhotoSrc && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
          onClick={() => setImageModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label={`รูปถ่ายนักศึกษา ${request?.studentName || ''}`}
        >
          <button
            type="button"
            onClick={() => setImageModal(false)}
            className="absolute top-5 right-5 sm:top-7 sm:right-7 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer border-none outline-none"
            aria-label="ปิด"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={studentPhotoSrc}
            alt={`รูปถ่ายนักศึกษา ${request?.studentName || ''}`}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] w-auto h-auto object-contain rounded-2xl shadow-2xl ring-1 ring-white/10"
          />
        </div>
      )}

      {(userRole === 'admin' || userRole === 'advisor') && (
        <div style={{ display: 'none' }}>
           <PrintableEvaluationForm ref={printRef} request={request} evaluation={evaluation} />
        </div>
      )}
    </div>
  );
};

export default RequestDetailsPage;
