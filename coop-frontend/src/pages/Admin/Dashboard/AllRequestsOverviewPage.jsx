import { useEffect, useMemo, useRef, useState } from 'react';
import useAsyncData from '../../../hooks/useAsyncData';
import { ErrorRetry } from '../../../components/common/AsyncStates';
import BackButton from '../../../components/BackButton';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../../api/axios';
import { Search, MoreVertical, Eye, Loader2, CalendarDays, ChevronRight, ChevronDown, CheckCircle2, XCircle, FileText, FileUp, UserCheck, Send, QrCode, Pencil, Trash2, Calendar, Copy, Check, ExternalLink, Download, X, ClipboardCheck, Mail } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { IconButton, ToggleButton, ToggleButtonGroup } from '@mui/material';
import Breadcrumb from '../../../components/Breadcrumb';
import PageHeader from '../../../components/PageHeader';
import StatusBadge from '../../../components/StatusBadge';
import { getEffectiveInternshipStatus } from '../../../utils/internshipStatus';
import './AdminDashboardPage.css';
import { isOffice, readRole, roleOf } from '../../../utils/roles';

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'สถานะทั้งหมด' },
  { value: 'รอผู้ดูแลระบบตรวจสอบ', label: 'รอผู้ดูแลระบบตรวจสอบ' },
  { value: 'รอสถานประกอบการตอบรับ', label: 'รอสถานประกอบการตอบรับ' },
  { value: 'สถานประกอบการตอบรับแล้ว', label: 'สถานประกอบการตอบรับแล้ว' },
  { value: 'อนุมัติแล้ว', label: 'อนุมัติแล้ว' },
  { value: 'ไม่อนุมัติ', label: 'ไม่อนุมัติ' },
];

const DEPARTMENT_MAP = {
  1: 'สาขาวิชาวิทยาการคอมพิวเตอร์',
  2: 'สาขาวิชาเทคโนโลยีคอมพิวเตอร์และดิจิทัล',
  3: 'สาขาวิชาสาธารณสุขชุมชน',
  4: 'สาขาวิชาวิทยาศาสตร์การกีฬา',
  5: 'สาขาวิชาเทคโนโลยีการเกษตร',
  6: 'สาขาวิชาเทคโนโลยีและนวัตกรรมอาหาร',
  7: 'สาขาวิชาอาชีวอนามัยและความปลอดภัย',
  8: 'สาขาวิชาวิศวกรรมซอฟต์แวร์และปัญญาประดิษฐ์',
  9: 'สาขาวิชาวิศวกรรมโลจิสติกส์',
  10: 'สาขาวิชาวิศวกรรมการจัดการอุตสาหกรรมและสิ่งแวดล้อม',
  11: 'สาขาวิชาการออกแบบผลิตภัณฑ์และนวัตกรรมวัสดุ',
  12: 'สาขาวิชาเทคโนโลยีโยธาและสถาปัตยกรรม',
};

const DEPARTMENT_OPTIONS = Object.values(DEPARTMENT_MAP);

const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

const matchStatus = (effectiveStatus, filterValue) => {
  const s = String(effectiveStatus || '');
  if (filterValue === 'all') return true;
  if (filterValue === 'ไม่อนุมัติ') {
    return s.includes('ไม่อนุมัติ') || s.includes('ปฏิเสธ') || s.includes('ยกเลิก');
  }
  return s.includes(filterValue);
};

const matchDepartment = (department, filterValue) => {
  if (filterValue === 'all') return true;
  const dept = String(department || '').replace(/^สาขา/, '');
  const target = filterValue.replace(/^สาขา/, '');
  return dept.includes(target) || target.includes(dept);
};

const AllRequestsOverviewPage = () => {
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [quickTab, setQuickTab] = useState('all');
  const [relocations, setRelocations] = useState([]);
  const [actionMenu, setActionMenu] = useState({ id: null, top: 0, left: 0 });
  const menuPanelRef = useRef(null);
  const [approveModal, setApproveModal] = useState({ open: false, request: null, file: null, comment: '', submitting: false, error: '' });
  const approveFileRef = useRef(null);
  const [rejectModal, setRejectModal] = useState({ open: false, request: null, reason: '', submitting: false, error: '' });
  const [assignModal, setAssignModal] = useState({ open: false, request: null, advisors: [], advisorId: '', date: '', loading: false, submitting: false, error: '' });
  const [qrModal, setQrModal] = useState({ open: false, request: null, link: '', loading: false, error: '', copied: false, expiresAt: '' });
  const EVAL_LINK_INITIAL = { open: false, request: null, link: '', recipientEmail: '', emailInput: '', evaluated: false, endDate: '', roundMessage: '', lastEmailSentAt: '', loading: false, resending: false, error: '', copied: false };
  const [evalLinkModal, setEvalLinkModal] = useState(EVAL_LINK_INITIAL);
  const [scheduleModal, setScheduleModal] = useState({ open: false, request: null, startDate: '', endDate: '', note: '', submitting: false, error: '', continueToDispatch: false });
  const [dispatchModal, setDispatchModal] = useState({ open: false, request: null, file: null, comment: '', submitting: false, error: '' });
  const dispatchFileRef = useRef(null);
  const [deleteModal, setDeleteModal] = useState({ open: false, request: null, submitting: false, error: '' });
  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });
  // จัดการแบบกลุ่ม
  const [selectedIds, setSelectedIds] = useState([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchRejectModal, setBatchRejectModal] = useState({ open: false, reason: '', submitting: false, error: '' });
  const [batchScheduleModal, setBatchScheduleModal] = useState({ open: false, startDate: '', endDate: '', submitting: false, error: '' });
  // Sequential Approval Wizard — วนคิวแนบหนังสือขอความอนุเคราะห์ทีละคน
  const [approveWizard, setApproveWizard] = useState({ open: false, queue: [], index: 0, file: null, submitting: false, error: '', done: 0 });
  const wizardFileRef = useRef(null);

  // ดึงคำร้องทั้งหมด + คำร้องย้ายที่ฝึกงาน: ยกเลิกอัตโนมัติเมื่อออกจากหน้า, ล้มเหลวมีปุ่มลองใหม่
  const { loading, error: loadError, reload } = useAsyncData(async (signal) => {
    const userStr = localStorage.getItem('user');
    if (!userStr) {
      navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
      return null;
    }
    const user = JSON.parse(userStr);
    if (!isOffice(roleOf(user))) {
      navigate('/dashboard');
      return null;
    }
    const [reqRes, relocRes] = await Promise.allSettled([
      api.get('/requests', { signal }),
      api.get('/relocations', { signal }),
    ]);
    signal.throwIfAborted();
    if (reqRes.status === 'rejected') throw reqRes.reason;
    return {
      requests: reqRes.value.data.data || [],
      relocations: relocRes.status === 'fulfilled' ? relocRes.value.data.data || [] : [],
    };
  }, 'admin-all-requests', {
    onSuccess: (d) => {
      if (!d) return;
      setRequests(d.requests);
      setRelocations(d.relocations);
    },
  });

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (event.target?.closest?.('.action-menu-trigger')) return;
      if (menuPanelRef.current && !menuPanelRef.current.contains(event.target)) {
        setActionMenu({ id: null, top: 0, left: 0 });
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!toast.open) return undefined;
    const timer = setTimeout(() => setToast({ open: false, message: '', severity: 'success' }), 4000);
    return () => clearTimeout(timer);
  }, [toast.open]);

  useEffect(() => {
    if (!actionMenu.id) return undefined;
    const closeMenu = () => setActionMenu({ id: null, top: 0, left: 0 });
    const onKeyDown = (e) => { if (e.key === 'Escape') closeMenu(); };
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [actionMenu.id]);

  const handleToggleActionMenu = (e, menuId) => {
    e.preventDefault();
    e.stopPropagation();
    if (actionMenu.id === menuId) {
      setActionMenu({ id: null, top: 0, left: 0 });
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const MENU_WIDTH = 240;
    const MENU_HEIGHT = 360;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < MENU_HEIGHT + 12 && rect.top > MENU_HEIGHT + 12;
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
    setActionMenu({
      id: menuId,
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left,
      openUp
    });
  };

  // id คำร้องที่เคยยื่นขอเปลี่ยนสถานที่ฝึกงาน
  const relocatedRequestIds = useMemo(
    () => new Set(relocations.map((r) => Number(r.internship_request_id))),
    [relocations]
  );

  const matchQuickTab = (r, tab) => {
    const s = String(getEffectiveInternshipStatus(r) || '');
    if (tab === 'pending') return s.includes('รอ') || s === 'ยื่นคำร้องแล้ว';
    if (tab === 'interning') return s === 'กำลังออกฝึกงาน' || s === 'ออกฝึกงาน';
    if (tab === 'reloc') return relocatedRequestIds.has(Number(r.id));
    if (tab === 'done') return s.includes('เสร็จ') || s.includes('สิ้นสุด') || s.includes('ไม่อนุมัติ') || s.includes('ปฏิเสธ') || s.includes('ยกเลิก');
    return true;
  };

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      const effectiveStatus = getEffectiveInternshipStatus(r);
      if (!matchQuickTab(r, quickTab)) return false;
      if (!matchStatus(effectiveStatus, statusFilter)) return false;
      if (!matchDepartment(r.department, departmentFilter)) return false;
      if (!q) return true;
      return [r.studentName, r.studentId, r.active_company_name || r.company, r.department]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q));
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requests, searchQuery, statusFilter, departmentFilter, quickTab, relocatedRequestIds]);

  const formatDateThai = (dateStr) => {
    if (!dateStr) return '-';
    try {
      return new Date(dateStr).toLocaleDateString('th-TH');
    } catch {
      return '-';
    }
  };

  // Export ตารางที่กรองอยู่เป็น CSV (BOM + quoting ให้ Excel อ่านภาษาไทยถูก)
  const handleExportReport = () => {
    const rows = filteredRequests;
    if (rows.length === 0) {
      setToast({ open: true, message: 'ไม่มีข้อมูลให้ส่งออกตามตัวกรองปัจจุบัน', severity: 'warning' });
      return;
    }
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['รหัสนักศึกษา', 'ชื่อ-นามสกุล', 'สาขาวิชา', 'บริษัท/หน่วยงาน', 'วันที่เริ่มฝึก', 'วันที่สิ้นสุด', 'อาจารย์นิเทศก์', 'สถานะปัจจุบัน'];
    const lines = rows.map((r) => [
      r.studentId,
      r.studentName,
      r.department,
      r.company,
      formatDateThai(r.internship_start_date || r.startDate || r.details?.startDate),
      formatDateThai(r.internship_end_date || r.endDate || r.details?.endDate),
      r.supervisionAppointment?.advisorName || '',
      getEffectiveInternshipStatus(r) || r.status || '',
    ].map(esc).join(','));
    const csv = '﻿' + header.map(esc).join(',') + '\n' + lines.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `requests-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setToast({ open: true, message: `ส่งออกรายงาน ${rows.length} รายการเรียบร้อยแล้ว`, severity: 'success' });
  };

  const activeMenuRequest = actionMenu.id
    ? requests.find((r) => String(r.id) === String(actionMenu.id))
    : null;

  const closeActionMenu = () => setActionMenu({ id: null, top: 0, left: 0 });

  // ---- จัดการแบบกลุ่ม (Batch Actions) ----
  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };
  const filteredIds = filteredRequests.map((r) => r.id);
  const allFilteredSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedIds.includes(id));
  const toggleSelectAll = () => {
    setSelectedIds(allFilteredSelected ? [] : [...new Set([...selectedIds, ...filteredIds])]);
  };

  // Bulk Actions Validation — เช็คสถานะจริง (effective) ของรายการที่ถูกติ๊ก
  const selectedRequests = requests.filter((r) => selectedIds.includes(r.id));
  // มีรายการที่ออกฝึกงานแล้ว/จบแล้ว ปนอยู่ในการเลือกหรือไม่
  const hasActiveOrCompleted = selectedRequests.some((r) => {
    const s = String(getEffectiveInternshipStatus(r) || '');
    return s.includes('ออกฝึกงาน') || s.includes('สิ้นสุด') || s.includes('เสร็จ');
  });
  // อนุมัติ/ตีกลับได้เฉพาะรายการที่ยังรอแอดมินตรวจสอบทั้งหมด
  const canApproveOrReject = selectedRequests.length > 0 && selectedRequests.every((r) => {
    const s = String(getEffectiveInternshipStatus(r) || '');
    return s === 'รอตรวจสอบ' || s.includes('รอผู้ดูแลระบบ') || s === 'รออนุมัติ';
  });
  // กำหนดวันฝึกงานได้เฉพาะกลุ่มที่ยังไม่มีใครออกฝึกงาน/จบแล้ว
  const canSetDates = selectedRequests.length > 0 && !hasActiveOrCompleted;

  const runBatchApprove = () => {
    if (selectedIds.length === 0 || batchBusy) return;
    // เปิด Sequential Wizard — แนบหนังสือขอความอนุเคราะห์ทีละคน
    setApproveWizard({ open: true, queue: [...selectedIds], index: 0, file: null, submitting: false, error: '', done: 0 });
  };

  const wizardCurrent = approveWizard.open
    ? requests.find((r) => String(r.id) === String(approveWizard.queue[approveWizard.index])) || null
    : null;

  const closeApproveWizard = () => {
    if (approveWizard.submitting) return;
    const done = approveWizard.done;
    setApproveWizard({ open: false, queue: [], index: 0, file: null, submitting: false, error: '', done: 0 });
    if (done > 0) {
      setToast({ open: true, message: `อนุมัติและแนบเอกสารครบแล้ว ${done} รายการ`, severity: 'success' });
      setSelectedIds([]);
    }
  };

  const handleWizardSubmit = async () => {
    const currentId = approveWizard.queue[approveWizard.index];
    if (currentId === undefined || approveWizard.submitting) return;
    if (!approveWizard.file) {
      setApproveWizard((p) => ({ ...p, error: 'กรุณาแนบไฟล์หนังสือขอความอนุเคราะห์ของนักศึกษาคนนี้ก่อน' }));
      return;
    }
    setApproveWizard((p) => ({ ...p, submitting: true, error: '' }));
    try {
      const dataUrl = await fileToDataUrl(approveWizard.file);
      await api.patch(`/requests/${currentId}/status`, {
        status: 'รอสถานประกอบการตอบรับ',
        dispatchLetter: { fileName: approveWizard.file.name, mimeType: approveWizard.file.type, dataUrl }
      });
      const fileName = approveWizard.file.name;
      setRequests((prev) => prev.map((r) => (
        String(r.id) === String(currentId)
          ? { ...r, status: 'รอสถานประกอบการตอบรับ', dispatchLetter: { fileName, dataUrl } }
          : r
      )));

      const isLast = approveWizard.index + 1 >= approveWizard.queue.length;
      const total = approveWizard.queue.length;
      if (wizardFileRef.current) wizardFileRef.current.value = '';

      if (isLast) {
        setApproveWizard({ open: false, queue: [], index: 0, file: null, submitting: false, error: '', done: 0 });
        setToast({ open: true, message: `อนุมัติและแนบเอกสารครบทั้ง ${total} รายการเรียบร้อยแล้ว`, severity: 'success' });
        setSelectedIds([]);
      } else {
        setApproveWizard((p) => ({ ...p, index: p.index + 1, file: null, submitting: false, error: '', done: p.done + 1 }));
      }
    } catch (err) {
      setApproveWizard((p) => ({
        ...p,
        submitting: false,
        error: err.response?.data?.message || err.message || 'บันทึกคำร้องล้มเหลว'
      }));
    }
  };

  const handleWizardSkip = () => {
    if (approveWizard.submitting) return;
    const isLast = approveWizard.index + 1 >= approveWizard.queue.length;
    if (isLast) { closeApproveWizard(); return; }
    setApproveWizard((p) => ({ ...p, index: p.index + 1, file: null, error: '' }));
    if (wizardFileRef.current) wizardFileRef.current.value = '';
  };

  const submitBatchReject = async () => {
    if (!batchRejectModal.reason.trim()) {
      setBatchRejectModal((p) => ({ ...p, error: 'กรุณาระบุเหตุผล' }));
      return;
    }
    setBatchRejectModal((p) => ({ ...p, submitting: true, error: '' }));
    try {
      // วนรายตัวเพื่อเก็บ admin_comment ของแต่ละคำร้อง (batch/status ไม่รองรับ comment)
      await Promise.all(selectedIds.map((id) =>
        api.patch(`/requests/${id}/status`, { status: 'ไม่อนุมัติ (Admin)', admin_comment: batchRejectModal.reason.trim() })
      ));
      setRequests((prev) => prev.map((r) => (selectedIds.includes(r.id) ? { ...r, status: 'ไม่อนุมัติ (Admin)' } : r)));
      setToast({ open: true, message: `ตีกลับคำร้อง ${selectedIds.length} รายการแล้ว`, severity: 'success' });
      setBatchRejectModal({ open: false, reason: '', submitting: false, error: '' });
      setSelectedIds([]);
    } catch (err) {
      setBatchRejectModal((p) => ({ ...p, submitting: false, error: err.response?.data?.message || 'ตีกลับแบบกลุ่มไม่สำเร็จ' }));
    }
  };

  const submitBatchSchedule = async () => {
    if (!batchScheduleModal.startDate || !batchScheduleModal.endDate) {
      setBatchScheduleModal((p) => ({ ...p, error: 'กรุณาระบุวันเริ่มและสิ้นสุด' }));
      return;
    }
    setBatchScheduleModal((p) => ({ ...p, submitting: true, error: '' }));
    try {
      await api.patch('/requests/batch/internship-period', {
        ids: selectedIds,
        startDate: batchScheduleModal.startDate,
        endDate: batchScheduleModal.endDate
      });
      setRequests((prev) => prev.map((r) => (selectedIds.includes(r.id)
        ? { ...r, internship_start_date: batchScheduleModal.startDate, internship_end_date: batchScheduleModal.endDate }
        : r)));
      setToast({ open: true, message: `กำหนดวันฝึกงานให้ ${selectedIds.length} รายการแล้ว`, severity: 'success' });
      setBatchScheduleModal({ open: false, startDate: '', endDate: '', submitting: false, error: '' });
      setSelectedIds([]);
    } catch (err) {
      setBatchScheduleModal((p) => ({ ...p, submitting: false, error: err.response?.data?.message || 'กำหนดวันฝึกงานแบบกลุ่มไม่สำเร็จ' }));
    }
  };

  const updateRequestInList = (requestId, patch) => {
    setRequests((prev) => prev.map((r) => (String(r.id) === String(requestId) ? { ...r, ...patch } : r)));
  };

  // อนุมัติคำร้อง = แนบหนังสือขอความอนุเคราะห์ + ส่งให้สถานประกอบการตอบรับ (flow เดียวกับหน้ารายละเอียดคำร้อง)
  const handleConfirmApprove = async () => {
    const request = approveModal.request;
    if (!request) return;
    if (!approveModal.file) {
      setApproveModal((prev) => ({ ...prev, error: 'กรุณาแนบไฟล์หนังสือขอความอนุเคราะห์ก่อนอนุมัติ' }));
      return;
    }
    setApproveModal((prev) => ({ ...prev, submitting: true, error: '' }));
    try {
      const dataUrl = await fileToDataUrl(approveModal.file);
      const dispatchLetter = {
        fileName: approveModal.file.name,
        mimeType: approveModal.file.type,
        dataUrl,
        uploadedAt: new Date().toISOString(),
      };
      await api.patch(`/requests/${request.id}/status`, {
        status: 'รอสถานประกอบการตอบรับ',
        admin_comment: approveModal.comment?.trim() || null,
        dispatchLetter,
      });
      updateRequestInList(request.id, { status: 'รอสถานประกอบการตอบรับ', admin_comment: approveModal.comment?.trim() || null, dispatchLetter });
      setApproveModal({ open: false, request: null, file: null, comment: '', submitting: false, error: '' });
      setToast({ open: true, message: `อนุมัติและแนบหนังสือขอความอนุเคราะห์ของ ${request.studentName || request.studentId} เรียบร้อยแล้ว`, severity: 'success' });
      handleOpenResponseQr(request);
    } catch (err) {
      setApproveModal((prev) => ({ ...prev, submitting: false, error: err.response?.data?.message || 'อัปเดตสถานะไม่สำเร็จ' }));
    }
  };

  const handleApproveFileChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
    if (!allowedTypes.includes(file.type)) {
      setApproveModal((prev) => ({ ...prev, error: 'รองรับเฉพาะไฟล์ PDF, JPG หรือ PNG เท่านั้น', file: null }));
      event.target.value = '';
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setApproveModal((prev) => ({ ...prev, error: 'ขนาดไฟล์ต้องไม่เกิน 20MB', file: null }));
      event.target.value = '';
      return;
    }
    setApproveModal((prev) => ({ ...prev, file, error: '' }));
  };

  const handleConfirmReject = async () => {
    const request = rejectModal.request;
    if (!request) return;
    if (!rejectModal.reason.trim()) {
      setRejectModal((prev) => ({ ...prev, error: 'กรุณาระบุเหตุผลที่ไม่อนุมัติ/ส่งกลับแก้ไข' }));
      return;
    }
    setRejectModal((prev) => ({ ...prev, submitting: true, error: '' }));
    try {
      await api.patch(`/requests/${request.id}/status`, {
        status: 'ไม่อนุมัติ (Admin)',
        admin_comment: rejectModal.reason.trim(),
      });
      updateRequestInList(request.id, { status: 'ไม่อนุมัติ (Admin)', admin_comment: rejectModal.reason.trim() });
      setRejectModal({ open: false, request: null, reason: '', submitting: false, error: '' });
      setToast({ open: true, message: `ส่งกลับคำร้องของ ${request.studentName || request.studentId} ให้แก้ไขแล้ว`, severity: 'info' });
    } catch (err) {
      setRejectModal((prev) => ({ ...prev, submitting: false, error: err.response?.data?.message || 'อัปเดตสถานะไม่สำเร็จ' }));
    }
  };

  const handleOpenAssignModal = async (request) => {
    setAssignModal({ open: true, request, advisors: [], advisorId: request.supervisionAppointment?.advisorId || '', date: request.supervisionAppointment?.date || '', loading: true, submitting: false, error: '' });
    try {
      const res = await api.get('/users', { params: { role: 'advisor' } });
      setAssignModal((prev) => ({ ...prev, advisors: res.data.data || [], loading: false }));
    } catch (err) {
      setAssignModal((prev) => ({ ...prev, loading: false, error: err.response?.data?.message || 'โหลดรายชื่ออาจารย์ไม่สำเร็จ' }));
    }
  };

  const handleConfirmAssign = async () => {
    const request = assignModal.request;
    const advisor = assignModal.advisors.find((a) => String(a.id) === String(assignModal.advisorId));
    if (!request || !advisor) {
      setAssignModal((prev) => ({ ...prev, error: 'กรุณาเลือกอาจารย์นิเทศ' }));
      return;
    }
    if (!assignModal.date) {
      setAssignModal((prev) => ({ ...prev, error: 'กรุณาเลือกวันที่นิเทศ' }));
      return;
    }
    setAssignModal((prev) => ({ ...prev, submitting: true, error: '' }));
    try {
      const advisorName = advisor.name || advisor.username;
      await api.patch(`/requests/${request.id}/appointment`, { advisorId: advisor.id, date: assignModal.date });
      updateRequestInList(request.id, {
        supervisionAppointment: { ...(request.supervisionAppointment || {}), advisorId: advisor.id, advisorName, date: assignModal.date },
      });
      setAssignModal({ open: false, request: null, advisors: [], advisorId: '', date: '', loading: false, submitting: false, error: '' });
      setToast({ open: true, message: `มอบหมาย ${advisorName} เป็นอาจารย์นิเทศเรียบร้อยแล้ว`, severity: 'success' });
    } catch (err) {
      setAssignModal((prev) => ({ ...prev, submitting: false, error: err.response?.data?.message || 'มอบหมายอาจารย์นิเทศไม่สำเร็จ' }));
    }
  };

  const handleOpenResponseQr = async (request) => {
    setQrModal({ open: true, request, link: '', loading: true, error: '', copied: false, expiresAt: '' });
    try {
      const res = await api.post(`/requests/${request.id}/response-qr`);
      const responseUrl = res.data?.data?.responseUrl;
      if (!responseUrl) throw new Error('ไม่พบ URL สำหรับตอบรับ');
      const link = /^https?:\/\//i.test(responseUrl)
        ? responseUrl
        : new URL(responseUrl, window.location.origin).href;
      setQrModal((prev) => ({ ...prev, link, loading: false, expiresAt: res.data?.data?.expiresAt || '' }));
    } catch (err) {
      setQrModal((prev) => ({
        ...prev,
        loading: false,
        error: err.response?.data?.message || err.message || 'ไม่สามารถโหลด QR Code ได้',
      }));
    }
  };

  const handleOpenEvalLink = async (request) => {
    setEvalLinkModal({ ...EVAL_LINK_INITIAL, open: true, request, loading: true });
    try {
      const res = await api.get(`/admin/requests/${request.id}/evaluation-link`);
      const d = res.data?.data || {};
      // ใช้ origin ของหน้าที่ Admin เปิดอยู่ เพื่อให้ลิงก์ที่คัดลอกเปิดได้จริงเสมอ (ไม่พึ่งค่า env ฝั่งเซิร์ฟเวอร์)
      const base = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/+$/, '')}`;
      setEvalLinkModal((prev) => ({
        ...prev,
        loading: false,
        link: d.url ? `${base}/public/evaluate/${request.id}${new URL(d.url).search}` : '',
        recipientEmail: d.recipientEmail || '',
        evaluated: Boolean(d.evaluated),
        endDate: d.internshipEndDate || '',
        roundMessage: d.roundClosed ? d.roundMessage || '' : '',
        lastEmailSentAt: d.lastEmailSentAt || '',
      }));
    } catch (err) {
      setEvalLinkModal((prev) => ({
        ...prev,
        loading: false,
        error: err.response?.data?.message || err.message || 'ไม่สามารถโหลดลิงก์แบบประเมินได้',
      }));
    }
  };

  const handleCopyEvalLink = async () => {
    try {
      await navigator.clipboard.writeText(evalLinkModal.link);
      setEvalLinkModal((prev) => ({ ...prev, copied: true }));
      setToast({ open: true, message: 'คัดลอกลิงก์แบบประเมินแล้ว', severity: 'success' });
      setTimeout(() => setEvalLinkModal((prev) => ({ ...prev, copied: false })), 2500);
    } catch {
      setToast({ open: true, message: 'ไม่สามารถคัดลอกลิงก์ได้', severity: 'error' });
    }
  };

  const handleResendEvalEmail = async () => {
    if (evalLinkModal.resending || !evalLinkModal.request) return;
    const email = evalLinkModal.recipientEmail || evalLinkModal.emailInput.trim();
    if (!email) {
      setEvalLinkModal((prev) => ({ ...prev, error: 'กรุณาระบุอีเมลผู้ประเมินของสถานประกอบการ' }));
      return;
    }
    setEvalLinkModal((prev) => ({ ...prev, resending: true, error: '' }));
    try {
      const res = await api.post(`/admin/requests/${evalLinkModal.request.id}/evaluation-link/resend`, {
        email: evalLinkModal.recipientEmail ? undefined : email,
      });
      setToast({ open: true, message: res.data?.message || 'ส่งอีเมลแบบประเมินเรียบร้อยแล้ว', severity: 'success' });
      setEvalLinkModal((prev) => ({ ...prev, resending: false, lastEmailSentAt: new Date().toISOString() }));
    } catch (err) {
      setEvalLinkModal((prev) => ({
        ...prev,
        resending: false,
        error: err.response?.data?.message || 'ส่งอีเมลไม่สำเร็จ',
      }));
    }
  };

  const handleCopyQrLink = async () => {
    try {
      await navigator.clipboard.writeText(qrModal.link);
      setQrModal((prev) => ({ ...prev, copied: true }));
      setTimeout(() => setQrModal((prev) => ({ ...prev, copied: false })), 2500);
    } catch {
      setToast({ open: true, message: 'ไม่สามารถคัดลอกลิงก์ได้', severity: 'error' });
    }
  };

  const handleOpenScheduleModal = (request) => {
    setScheduleModal({
      open: true,
      request,
      startDate: request.internship_start_date || request.details?.startDate || '',
      endDate: request.internship_end_date || request.details?.endDate || '',
      note: request.details?.internshipDateNote || '',
      submitting: false,
      error: '',
      continueToDispatch: false,
    });
  };

  // Flow ออกใบส่งตัว: ยังไม่มีวันฝึก → เปิดกำหนดวันก่อน (step 1) แล้วค่อยเด้ง modal แนบใบส่งตัว (step 2)
  const openDispatchModal = (request) => {
    if (dispatchFileRef.current) dispatchFileRef.current.value = '';
    setDispatchModal({ open: true, request, file: null, comment: '', submitting: false, error: '' });
  };

  const handleOpenDispatchFlow = (request) => {
    const start = request.internship_start_date || request.details?.startDate || '';
    const end = request.internship_end_date || request.details?.endDate || '';
    if (start && end) {
      openDispatchModal(request);
      return;
    }
    setScheduleModal({
      open: true,
      request,
      startDate: start,
      endDate: end,
      note: request.details?.internshipDateNote || '',
      submitting: false,
      error: '',
      continueToDispatch: true,
    });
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
    const request = dispatchModal.request;
    if (!request) return;
    if (!dispatchModal.file) {
      setDispatchModal((prev) => ({ ...prev, error: 'กรุณาแนบไฟล์หนังสือส่งตัวนักศึกษาก่อนยืนยัน' }));
      return;
    }
    setDispatchModal((prev) => ({ ...prev, submitting: true, error: '' }));
    try {
      const dataUrl = await fileToDataUrl(dispatchModal.file);
      const dispatchLetter = {
        fileName: dispatchModal.file.name,
        mimeType: dispatchModal.file.type,
        dataUrl,
        uploadedAt: new Date().toISOString(),
      };
      const startDate = request.internship_start_date || request.details?.startDate || '';
      const endDate = request.internship_end_date || request.details?.endDate || '';
      // ถ้าวันเริ่มฝึกผ่านมาแล้ว → ตัดเป็น "ออกฝึกงาน" ทันที (ไม่ต้องรอ cron เที่ยงคืน) เพื่อให้เช็คชื่อ/เซ็นย้อนหลังได้เลย
      const todayStr = new Date().toLocaleDateString('en-CA');
      const alreadyStarted = startDate && String(startDate).slice(0, 10) <= todayStr;
      const newStatus = alreadyStarted ? 'ออกฝึกงาน' : 'อนุมัติแล้ว (รอออกฝึกงาน)';
      await api.patch(`/requests/${request.id}/status`, {
        status: newStatus,
        admin_comment: dispatchModal.comment?.trim() || null,
        dispatchLetter,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      updateRequestInList(request.id, {
        status: newStatus,
        admin_comment: dispatchModal.comment?.trim() || null,
        dispatchLetter,
        internship_start_date: startDate || request.internship_start_date,
        internship_end_date: endDate || request.internship_end_date,
      });
      setDispatchModal({ open: false, request: null, file: null, comment: '', submitting: false, error: '' });
      setToast({
        open: true,
        message: alreadyStarted
          ? `ออกหนังสือส่งตัวและเปลี่ยนเป็น "ออกฝึกงาน" แล้ว — ${request.studentName || request.studentId} เช็คชื่อ/ให้พี่เลี้ยงเซ็นย้อนหลังได้ทันที`
          : `ออกหนังสือส่งตัวให้ ${request.studentName || request.studentId} เรียบร้อย — ระบบจะเปลี่ยนเป็น "ออกฝึกงาน" อัตโนมัติเมื่อถึงวันเริ่ม`,
        severity: 'success',
      });
    } catch (err) {
      setDispatchModal((prev) => ({ ...prev, submitting: false, error: err.response?.data?.message || err.message || 'ออกหนังสือส่งตัวไม่สำเร็จ' }));
    }
  };

  const handleScheduleSubmit = async () => {
    const request = scheduleModal.request;
    if (!request) return;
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
      await api.patch(`/requests/${request.id}/internship-period`, {
        startDate: scheduleModal.startDate,
        endDate: scheduleModal.endDate,
        note: scheduleModal.note,
      });
      updateRequestInList(request.id, {
        internship_start_date: scheduleModal.startDate,
        internship_end_date: scheduleModal.endDate,
        details: {
          ...(request.details || {}),
          startDate: scheduleModal.startDate,
          endDate: scheduleModal.endDate,
          internshipDateNote: scheduleModal.note,
        },
      });
      const continueToDispatch = scheduleModal.continueToDispatch;
      setScheduleModal({ open: false, request: null, startDate: '', endDate: '', note: '', submitting: false, error: '', continueToDispatch: false });
      setToast({ open: true, message: `กำหนดวันฝึกงานให้ ${request.studentName || request.studentId} เรียบร้อยแล้ว`, severity: 'success' });
      // step 1 เสร็จ → เด้ง step 2 แนบหนังสือส่งตัวต่อทันที
      if (continueToDispatch) {
        openDispatchModal({
          ...request,
          internship_start_date: scheduleModal.startDate,
          internship_end_date: scheduleModal.endDate,
        });
      }
    } catch (err) {
      setScheduleModal((prev) => ({ ...prev, submitting: false, error: err.response?.data?.message || err.message || 'บันทึกวันฝึกงานล้มเหลว' }));
    }
  };

  const handleConfirmDelete = async () => {
    const request = deleteModal.request;
    if (!request) return;
    setDeleteModal((prev) => ({ ...prev, submitting: true, error: '' }));
    try {
      await api.delete(`/requests/${request.id}`);
      setRequests((prev) => prev.filter((r) => String(r.id) !== String(request.id)));
      setDeleteModal({ open: false, request: null, submitting: false, error: '' });
      setToast({ open: true, message: `ลบคำร้องของ ${request.studentName || request.studentId} เรียบร้อยแล้ว`, severity: 'success' });
    } catch (err) {
      setDeleteModal((prev) => ({ ...prev, submitting: false, error: err.response?.data?.message || err.message || 'ลบคำร้องล้มเหลว' }));
    }
  };

  return (
    <>
      <Breadcrumb />

      <main className="admin-main max-w-full overflow-x-hidden">
        <div className="content-section px-3 sm:px-6">
          {/* Header */}
          <PageHeader
            icon={ClipboardCheck}
            title="สถานะคำร้องนักศึกษาทั้งหมด"
            subtitle="ตรวจสอบและติดตามสถานะคำร้องฝึกงานของนักศึกษาทุกคนในระบบ"
            right={
              <>
                <span className="text-xs font-semibold text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] px-2.5 py-1 rounded-lg">
                  {filteredRequests.length} รายการ
                </span>
                <BackButton onClick={() => navigate('/admin-dashboard')} />
              </>
            }
          />

          {/* Card */}
          <div className="w-full min-w-0">
            {/* Quick Filter Tabs */}
            <ToggleButtonGroup
              value={quickTab}
              exclusive
              onChange={(_, v) => { if (v) { setQuickTab(v); setStatusFilter('all'); setSelectedIds([]); setActionMenu({ id: null, top: 0, left: 0 }); } }}
              size="small"
              sx={{
                display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2,
                '& .MuiToggleButton-root': {
                  border: '1px solid var(--coop-border)', borderRadius: '12px !important',
                  px: 2, py: 0.9, fontSize: '0.78rem', fontWeight: 600, color: 'var(--coop-text-secondary)',
                  textTransform: 'none', bgcolor: 'var(--coop-surface)',
                  '&:hover': { bgcolor: 'var(--coop-primary-soft)', color: 'var(--coop-primary)', borderColor: 'var(--coop-primary-soft-border)' },
                  '&.Mui-selected': {
                    bgcolor: '#7c3aed', color: '#fff', borderColor: 'var(--coop-primary-bright)', fontWeight: 700,
                    '&:hover': { bgcolor: '#6d28d9' },
                  },
                },
              }}
            >
              <ToggleButton value="all">ทั้งหมด</ToggleButton>
              <ToggleButton value="pending">รอตรวจสอบ / รอดำเนินการ</ToggleButton>
              <ToggleButton value="interning">กำลังออกฝึกงาน</ToggleButton>
            </ToggleButtonGroup>

            {/* Filter Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
              <div className="relative w-full sm:grow sm:max-w-md">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Search className="w-4 h-4 text-[var(--coop-muted)]" />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหาชื่อ, รหัสนักศึกษา หรือบริษัท..."
                  className="w-full box-border pl-10 pr-3 py-2.5 text-xs text-[var(--coop-text-secondary)] bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-500 transition placeholder:text-[var(--coop-muted)]"
                />
              </div>

              <div className="relative w-full sm:w-auto">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full sm:w-auto appearance-none rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] text-xs text-[var(--coop-text-secondary)] py-2.5 pl-3.5 pr-9 focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-500 transition cursor-pointer"
                >
                  {STATUS_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[var(--coop-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="relative w-full sm:w-auto">
                <select
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="w-full sm:w-auto appearance-none rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] text-xs text-[var(--coop-text-secondary)] py-2.5 pl-3.5 pr-9 focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-500 transition cursor-pointer"
                >
                  <option value="all">ทุกสาขาวิชา</option>
                  {DEPARTMENT_OPTIONS.map((dept) => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[var(--coop-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <button
                type="button"
                onClick={handleExportReport}
                className="w-full sm:w-auto sm:ml-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--coop-success-bg)] hover:bg-[var(--coop-success-bg)] text-[var(--coop-success)] text-xs font-bold border border-[var(--coop-success-border)] cursor-pointer transition"
              >
                <Download className="w-4 h-4" /> ส่งออกรายงาน
              </button>
            </div>

            {/* Batch Action Bar — จัดการคำร้องแบบกลุ่ม */}
            {/* Floating Batch Dock — แคปซูลลอยกลางจอด้านล่างเมื่อมีการเลือกรายการ */}
            <div
              className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 transition-all duration-300 ease-out max-w-[calc(100vw-2rem)] ${selectedIds.length > 0 ? 'translate-y-0 opacity-100' : 'translate-y-16 opacity-0 pointer-events-none'}`}
            >
              <div className="flex items-center gap-3 whitespace-nowrap rounded-full px-5 py-2.5 bg-[#231142] text-white backdrop-blur-md border border-[#5b2e9e] shadow-2xl shadow-slate-950/30 overflow-x-auto">
                <span className="bg-purple-600 text-white text-xs px-2.5 py-1 rounded-full font-semibold inline-flex items-center gap-1">
                  {selectedIds.length} รายการ
                </span>
                <button
                  type="button" onClick={() => setSelectedIds([])}
                  className="h-8 px-2.5 text-slate-200 hover:text-white hover:bg-white/10 rounded-full text-xs font-medium inline-flex items-center gap-1 border-0 bg-transparent cursor-pointer transition-all"
                >
                  <X className="w-3.5 h-3.5" /> ยกเลิก
                </button>
                <div className="h-4 w-[1px] bg-white/20 shrink-0" />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button" onClick={runBatchApprove} disabled={batchBusy || !canApproveOrReject}
                    title={!canApproveOrReject ? 'อนุมัติได้เฉพาะคำร้องที่ยังรอตรวจสอบทั้งหมด' : ''}
                    className="h-8 px-3 bg-[var(--coop-success-solid)] hover:bg-[var(--coop-success-solid-hover)] text-white text-xs font-medium rounded-full shadow-sm inline-flex items-center gap-1.5 border-0 cursor-pointer transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> อนุมัติ
                  </button>
                  <button
                    type="button" onClick={() => setBatchScheduleModal({ open: true, startDate: '', endDate: '', submitting: false, error: '' })} disabled={batchBusy || !canSetDates}
                    title={!canSetDates ? 'ไม่สามารถกำหนดวันให้คำร้องที่ออกฝึกงานแล้ว' : ''}
                    className="h-8 px-3 bg-purple-600 hover:bg-purple-700 text-white text-xs font-medium rounded-full shadow-sm inline-flex items-center gap-1.5 border-0 cursor-pointer transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <CalendarDays className="w-3.5 h-3.5" /> กำหนดวันฝึกงาน
                  </button>
                  <button
                    type="button" onClick={() => setBatchRejectModal({ open: true, reason: '', submitting: false, error: '' })} disabled={batchBusy || !canApproveOrReject}
                    title={!canApproveOrReject ? 'ตีกลับได้เฉพาะคำร้องที่ยังรอตรวจสอบทั้งหมด' : ''}
                    className="h-8 px-3 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 text-xs font-medium rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <XCircle className="w-3.5 h-3.5" /> ตีกลับ
                  </button>
                </div>
              </div>
            </div>

            {/* Table (Tablet / Desktop) */}
            {loadError ? (
              <ErrorRetry message="โหลดรายการคำร้องไม่สำเร็จ" onRetry={reload} />
            ) : loading ? (
              <div className="flex flex-col items-center justify-center py-20 w-full">
                <Loader2 className="w-8 h-8 text-[var(--coop-primary)] animate-spin stroke-[2.2]" />
                <p className="text-xs font-medium text-[var(--coop-muted)] mt-3 m-0">กำลังโหลดข้อมูลคำร้อง...</p>
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-hidden rounded-xl border border-[var(--coop-border)]">
                  {/* border-separate จำเป็น — sticky <td> หลุด/ไม่แสดงผลในบางแถวเมื่อ border-collapse: collapse (bug ของ Chrome/Safari) */}
                  <table className="w-full min-w-[860px] text-left border-separate border-spacing-0 table-auto">
                  <thead>
                    <tr className="bg-[var(--coop-surface-nested)]">
                      <th className="px-3 py-2.5 border-b border-[var(--coop-border)] w-9">
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          onChange={toggleSelectAll}
                          className="w-4 h-4 rounded accent-[var(--coop-primary-bright)] cursor-pointer align-middle"
                          aria-label="เลือกทั้งหมด"
                        />
                      </th>
                      <th className="text-[var(--coop-muted)] text-xs font-semibold uppercase tracking-wider px-3 py-2.5 border-b border-[var(--coop-border)] whitespace-nowrap">วันที่ยื่น</th>
                      <th className="text-[var(--coop-muted)] text-xs font-semibold uppercase tracking-wider px-3 py-2.5 border-b border-[var(--coop-border)]">นักศึกษา</th>
                      <th className="text-[var(--coop-muted)] text-xs font-semibold uppercase tracking-wider px-3 py-2.5 border-b border-[var(--coop-border)]">สาขา</th>
                      <th className="text-[var(--coop-muted)] text-xs font-semibold uppercase tracking-wider px-3 py-2.5 border-b border-[var(--coop-border)]">บริษัท</th>
                      <th className="text-[var(--coop-muted)] text-xs font-semibold uppercase tracking-wider px-3 py-2.5 border-b border-[var(--coop-border)] sticky right-[68px] bg-[var(--coop-surface-nested)] shadow-[-6px_0_8px_-4px_rgba(0,0,0,0.08)]">สถานะ</th>
                      <th className="text-[var(--coop-muted)] text-xs font-semibold uppercase tracking-wider px-3 py-2.5 border-b border-[var(--coop-border)] text-center sticky right-0 w-[68px] bg-[var(--coop-surface-nested)]">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRequests.map((request) => (
                      <tr key={request.id} className={`group hover:bg-[var(--coop-surface-hover)] transition-colors ${selectedIds.includes(request.id) ? 'bg-[var(--coop-primary-soft)]' : ''}`}>
                        <td className="px-3 py-2.5 border-b border-[var(--coop-border)] w-9">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(request.id)}
                            onChange={() => toggleSelect(request.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="w-4 h-4 rounded accent-[var(--coop-primary-bright)] cursor-pointer align-middle"
                            aria-label={`เลือกคำร้อง ${request.studentId}`}
                          />
                        </td>
                        <td className="text-xs sm:text-sm text-[var(--coop-text-secondary)] px-3 py-2.5 border-b border-[var(--coop-border)] whitespace-nowrap">
                          {formatDateThai(request.submittedDate)}
                        </td>
                        <td className="px-3 py-2.5 border-b border-[var(--coop-border)] min-w-[150px]">
                          <div className="text-xs sm:text-sm font-medium text-[var(--coop-text)] break-words">{request.studentName}</div>
                          <div className="text-xs text-[var(--coop-muted)] font-mono mt-0.5">{request.studentId}</div>
                        </td>
                        <td className="text-xs sm:text-sm text-[var(--coop-text-secondary)] px-3 py-2.5 border-b border-[var(--coop-border)] max-w-[160px] truncate" title={request.department || ''}>{request.department || '-'}</td>
                        <td className="text-xs sm:text-sm text-[var(--coop-text-secondary)] px-3 py-2.5 border-b border-[var(--coop-border)] min-w-[140px]">
                          <div className="font-medium text-[var(--coop-text)] break-words">
                            {request.active_company_name || request.company || '-'}
                            {request.active_company_name && <span className="block text-[10px] text-[var(--coop-muted)] font-normal">ย้ายจาก {request.company}</span>}
                          </div>
                          {(request.internship_start_date || request.details?.startDate) ? (
                            <div className="text-[0.72rem] text-[var(--coop-primary)] font-medium mt-1 flex items-center gap-1">
                              <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                              <span className="whitespace-nowrap">{formatDateThai(request.internship_start_date || request.details?.startDate)} - {formatDateThai(request.internship_end_date || request.details?.endDate)}</span>
                            </div>
                          ) : (
                            <div className="text-[0.72rem] text-[var(--coop-muted)] mt-1">ยังไม่กำหนดวันฝึก</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 border-b border-[var(--coop-border)] sticky right-[68px] bg-[var(--coop-surface)] group-hover:bg-[var(--coop-surface-hover)] shadow-[-6px_0_8px_-4px_rgba(0,0,0,0.08)]">
                          <StatusBadge status={getEffectiveInternshipStatus(request)} />
                        </td>
                        <td className="px-3 py-2.5 border-b border-[var(--coop-border)] text-center sticky right-0 w-[68px] bg-[var(--coop-surface)] group-hover:bg-[var(--coop-surface-hover)]">
                          <IconButton
                            size="small"
                            className="action-menu-trigger"
                            onClick={(e) => handleToggleActionMenu(e, request.id)}
                            aria-label="เมนูจัดการคำร้อง"
                            sx={{ p: 0.75, color: 'var(--coop-muted)', '&:hover': { bgcolor: 'var(--coop-surface-hover)', color: 'var(--coop-text-secondary)' }, '&:active': { bgcolor: 'var(--coop-surface-hover)' } }}
                          >
                            <MoreVertical className="w-4 h-4 stroke-[2]" />
                          </IconButton>
                        </td>
                      </tr>
                    ))}
                    {filteredRequests.length === 0 && (
                      <tr>
                        <td colSpan={7} className="text-center py-10 text-[var(--coop-muted)] text-sm">ไม่พบข้อมูลคำร้อง</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                </div>

                {/* Mobile Card View */}
                <div className="block md:hidden">
                  {filteredRequests.map((request) => (
                    <div key={`card-${request.id}`} className="bg-[var(--coop-surface)] rounded-2xl p-4 border border-[var(--coop-border)] shadow-2xs mb-3 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(request.id)}
                            onChange={() => toggleSelect(request.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="w-4 h-4 rounded accent-[var(--coop-primary-bright)] cursor-pointer"
                            aria-label={`เลือกคำร้อง ${request.studentId}`}
                          />
                          <span className="font-mono text-xs font-bold text-[var(--coop-text)]">{request.studentId}</span>
                        </label>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <StatusBadge status={getEffectiveInternshipStatus(request)} />
                          <button
                            type="button"
                            className="action-menu-trigger p-1.5 rounded-lg text-[var(--coop-muted)] hover:text-[var(--coop-text-secondary)] hover:bg-[var(--coop-primary-soft)] transition active:scale-95 cursor-pointer border-none bg-transparent"
                            onClick={(e) => handleToggleActionMenu(e, request.id)}
                            aria-label="ตัวเลือกการจัดการ"
                          >
                            <MoreVertical className="w-5 h-5 stroke-[2]" />
                          </button>
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[var(--coop-text)] break-words">{request.studentName}</div>
                        <div className="text-xs text-[var(--coop-muted)] mt-0.5 break-words">{request.department || '-'}</div>
                      </div>
                      <div className="bg-[var(--coop-surface-nested)] p-2.5 rounded-xl text-xs text-[var(--coop-text-secondary)] font-medium break-words">
                        {request.active_company_name || request.company || '-'}
                        {request.active_company_name && <span className="block text-[10px] text-[var(--coop-muted)] font-normal mt-0.5">ย้ายจาก {request.company}</span>}
                        {(request.internship_start_date || request.details?.startDate) && (
                          <div className="text-[0.7rem] text-[var(--coop-primary)] font-medium mt-1 flex items-center gap-1">
                            <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                            <span>{formatDateThai(request.internship_start_date || request.details?.startDate)} - {formatDateThai(request.internship_end_date || request.details?.endDate)}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--coop-border)]">
                        <span className="text-[11px] text-[var(--coop-muted)]">ยื่นเมื่อ: {formatDateThai(request.submittedDate)}</span>
                        <button
                          type="button"
                          onClick={() => navigate(`/dashboard/request/${request.id}`)}
                          className="flex items-center gap-0.5 text-xs font-semibold text-[var(--coop-primary)] hover:text-[var(--coop-primary)] transition cursor-pointer border-none bg-transparent py-1 shrink-0"
                        >
                          ดูรายละเอียด
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {filteredRequests.length === 0 && (
                    <div className="text-center py-10 text-[var(--coop-muted)] text-sm">ไม่พบข้อมูลคำร้อง</div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      {/* Action Dropdown Portal */}
      {actionMenu.id && activeMenuRequest && (() => {
        const s = String(getEffectiveInternshipStatus(activeMenuRequest) || '');
        const isRejected = s.includes('ไม่อนุมัติ') || s.includes('ปฏิเสธ') || s.includes('ยกเลิก');
        const isDispatchWaiting = s.includes('ส่งตัว') || s.includes('ตอบรับแล้ว');
        // 'ตอบรับแล้ว (รอผู้ดูแลระบบกำหนดวัน)' มี 'รอผู้ดูแลระบบ' ปนอยู่ — ต้องตัดสถานะที่บริษัทตอบรับแล้วออกก่อน
        const isPendingAdmin = !isDispatchWaiting && (s.includes('รอผู้ดูแลระบบ') || s === 'รอตรวจสอบ');
        const isApproved = !isPendingAdmin && !isRejected && !isDispatchWaiting
          && !s.includes('รอสถานประกอบการ') && s !== 'ร่าง' && s !== '';
        const isInterning = s === 'กำลังออกฝึกงาน' || s === 'ออกฝึกงาน';
        // ลบคำร้องและลิงก์แบบประเมินเป็นสิทธิ์ของผู้ดูแลระบบเท่านั้น
        const isAdmin = readRole() === 'admin';
        const menuItemClass = 'w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-[var(--coop-text-secondary)] hover:text-[var(--coop-primary)] hover:bg-[var(--coop-primary-soft)] transition cursor-pointer border-none bg-transparent text-left';
        const goDetail = () => {
          closeActionMenu();
          navigate(`/dashboard/request/${activeMenuRequest.id}`);
        };
        return createPortal(
          <div
            ref={menuPanelRef}
            className="fixed z-[99] w-[240px] bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] shadow-xl py-1.5"
            style={{ top: actionMenu.top, left: actionMenu.left, transform: actionMenu.openUp ? 'translateY(-100%)' : 'none' }}
          >
            <button type="button" onClick={(e) => { e.stopPropagation(); goDetail(); }} className={menuItemClass}>
              <Eye className="w-4 h-4 shrink-0" />
              ดูรายละเอียดคำร้อง
            </button>
            {!isDispatchWaiting && !isInterning && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenResponseQr(activeMenuRequest);
                  closeActionMenu();
                }}
                className={menuItemClass}
              >
                <QrCode className="w-4 h-4 shrink-0 text-[var(--coop-muted)]" />
                ดู QR ตอบรับล่วงหน้า
              </button>
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); goDetail(); }}
              className={`${menuItemClass} hover:text-[var(--coop-primary)]`}
            >
              <Pencil className="w-4 h-4 shrink-0 text-[var(--coop-primary)]" />
              {isInterning ? 'แก้ไขข้อมูลติดต่อสถานประกอบการ' : 'แก้ไขคำร้อง'}
            </button>
            {isPendingAdmin && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setApproveModal({ open: true, request: activeMenuRequest, file: null, comment: '', submitting: false, error: '' });
                    if (approveFileRef.current) approveFileRef.current.value = '';
                    closeActionMenu();
                  }}
                  className={`${menuItemClass} hover:text-[var(--coop-success)] hover:bg-[var(--coop-success-bg)]`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--coop-success)]" />
                  อนุมัติคำร้อง
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRejectModal({ open: true, request: activeMenuRequest, reason: '', submitting: false, error: '' });
                    closeActionMenu();
                  }}
                  className={`${menuItemClass} hover:text-[var(--coop-danger)] hover:bg-[var(--coop-danger-bg)]`}
                >
                  <XCircle className="w-4 h-4 shrink-0 text-red-400" />
                  ไม่อนุมัติ / ส่งกลับแก้ไข
                </button>
              </>
            )}
            {isApproved && !isInterning && (
              <button type="button" onClick={(e) => { e.stopPropagation(); goDetail(); }} className={menuItemClass}>
                <FileText className="w-4 h-4 shrink-0" />
                พิมพ์/ออกหนังสือขอความอนุเคราะห์
              </button>
            )}
            {isInterning && (
              <button type="button" onClick={(e) => { e.stopPropagation(); goDetail(); }} className={menuItemClass}>
                <FileText className="w-4 h-4 shrink-0" />
                พิมพ์/ดาวน์โหลดหนังสือส่งตัว (PDF)
              </button>
            )}
            {isAdmin && isApproved && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenEvalLink(activeMenuRequest);
                  closeActionMenu();
                }}
                className={`${menuItemClass} min-h-[44px]`}
              >
                <ClipboardCheck className="w-4 h-4 shrink-0 text-[var(--coop-primary)]" />
                สร้าง/คัดลอกลิงก์แบบประเมิน
              </button>
            )}
            {isDispatchWaiting && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenDispatchFlow(activeMenuRequest);
                  closeActionMenu();
                }}
                className={menuItemClass}
              >
                <Send className="w-4 h-4 shrink-0" />
                ออกหนังสือส่งตัวนักศึกษา
              </button>
            )}
            {!isInterning && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenScheduleModal(activeMenuRequest);
                  closeActionMenu();
                }}
                className={`${menuItemClass} hover:text-[var(--coop-primary)] hover:bg-[var(--coop-primary-soft)]`}
              >
                <Calendar className="w-4 h-4 shrink-0 text-[var(--coop-primary)]" />
                กำหนดวันฝึกงาน
              </button>
            )}
            {isAdmin && !isInterning && (
              <>
                <div className="my-1 border-t border-[var(--coop-border)]" />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteModal({ open: true, request: activeMenuRequest, submitting: false, error: '' });
                    closeActionMenu();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-[var(--coop-danger)] hover:bg-[var(--coop-danger-bg)] transition cursor-pointer border-none bg-transparent text-left"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  ลบคำร้อง
                </button>
              </>
            )}
          </div>,
          document.body
        );
      })()}

      {/* Approve Confirm Modal */}
      {approveModal.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[var(--coop-overlay)] backdrop-blur-sm" onMouseDown={() => !approveModal.submitting && setApproveModal({ open: false, request: null, file: null, comment: '', submitting: false, error: '' })}>
          <div className="bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-sm p-6" onMouseDown={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-2xl bg-[var(--coop-success-bg)] flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-6 h-6 text-[var(--coop-success)]" />
            </div>
            <h3 className="text-base font-bold text-[var(--coop-text)] text-center m-0">อนุมัติและแนบหนังสือขอความอนุเคราะห์</h3>
            <p className="text-sm text-[var(--coop-muted)] text-center mt-2 mb-0">
              คำร้องของ <span className="font-semibold text-[var(--coop-text-secondary)]">{approveModal.request?.studentName || approveModal.request?.studentId}</span> จะถูกส่งให้สถานประกอบการตอบรับ
            </p>

            <textarea
              value={approveModal.comment || ''}
              onChange={(e) => setApproveModal((prev) => ({ ...prev, comment: e.target.value }))}
              placeholder="หมายเหตุถึงสถานประกอบการ (ถ้ามี)"
              className="w-full box-border rounded-2xl border border-[var(--coop-border)] p-3 text-xs placeholder:text-[var(--coop-muted)] focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 resize-none h-20 text-[var(--coop-text)] bg-[var(--coop-surface)] mt-4"
            />

            {/* แนบหนังสือขอความอนุเคราะห์ (บังคับ) */}
            <input
              ref={approveFileRef}
              type="file"
              hidden
              accept="application/pdf,image/jpeg,image/png,image/jpg"
              onChange={handleApproveFileChange}
            />
            <button
              type="button"
              onClick={() => approveFileRef.current?.click()}
              disabled={approveModal.submitting}
              className="w-full mt-3 border-2 border-dashed border-[var(--coop-primary-soft-border)] hover:border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] hover:bg-[var(--coop-primary-soft)] rounded-2xl py-4 px-4 flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <FileUp className="w-4 h-4 text-[var(--coop-primary)]" />
              <span className="text-xs font-semibold text-[var(--coop-primary)]">เลือกไฟล์หนังสือขอความอนุเคราะห์ *</span>
            </button>
            <p className="text-[10px] text-[var(--coop-muted)] mt-1.5 mb-0 text-center">รองรับไฟล์ PDF, JPG หรือ PNG (ขนาดไม่เกิน 20MB)</p>

            {approveModal.file && (
              <div className="mt-2.5 text-xs text-[var(--coop-success)] font-semibold flex items-center gap-1.5 break-all">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>ไฟล์ที่เลือก: {approveModal.file.name}</span>
              </div>
            )}

            {approveModal.error && <p className="text-xs text-[var(--coop-danger)] text-center mt-3 mb-0">{approveModal.error}</p>}
            <div className="flex gap-2.5 mt-5">
              <button
                type="button"
                disabled={approveModal.submitting}
                onClick={() => setApproveModal({ open: false, request: null, file: null, comment: '', submitting: false, error: '' })}
                className="flex-1 py-2.5 rounded-xl border border-[var(--coop-border)] text-sm font-semibold text-[var(--coop-text-secondary)] hover:bg-[var(--coop-surface-hover)] transition cursor-pointer bg-[var(--coop-surface)]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={approveModal.submitting}
                onClick={handleConfirmApprove}
                className="flex-1 py-2.5 rounded-xl border-none text-sm font-semibold text-white bg-emerald-500 hover:bg-[var(--coop-success-solid-hover)] transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {approveModal.submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                ยืนยันอนุมัติ
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Reject Modal */}
      {rejectModal.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[var(--coop-overlay)] backdrop-blur-sm" onMouseDown={() => !rejectModal.submitting && setRejectModal({ open: false, request: null, reason: '', submitting: false, error: '' })}>
          <div className="bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-sm p-6" onMouseDown={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-2xl bg-[var(--coop-danger-bg)] flex items-center justify-center mx-auto mb-4">
              <XCircle className="w-6 h-6 text-red-400" />
            </div>
            <h3 className="text-base font-bold text-[var(--coop-text)] text-center m-0">ไม่อนุมัติ / ส่งกลับแก้ไข</h3>
            <p className="text-sm text-[var(--coop-muted)] text-center mt-2 mb-4">
              คำร้องของ <span className="font-semibold text-[var(--coop-text-secondary)]">{rejectModal.request?.studentName || rejectModal.request?.studentId}</span>
            </p>
            <textarea
              value={rejectModal.reason}
              onChange={(e) => setRejectModal((prev) => ({ ...prev, reason: e.target.value, error: '' }))}
              rows={3}
              placeholder="ระบุเหตุผล/สิ่งที่ต้องแก้ไข เพื่อแจ้งกลับไปยังนักศึกษา..."
              className="w-full box-border rounded-xl border border-[var(--coop-border)] px-3.5 py-2.5 text-sm text-[var(--coop-text-secondary)] focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 resize-none"
            />
            {rejectModal.error && <p className="text-xs text-[var(--coop-danger)] mt-2 mb-0">{rejectModal.error}</p>}
            <div className="flex gap-2.5 mt-4">
              <button
                type="button"
                disabled={rejectModal.submitting}
                onClick={() => setRejectModal({ open: false, request: null, reason: '', submitting: false, error: '' })}
                className="flex-1 py-2.5 rounded-xl border border-[var(--coop-border)] text-sm font-semibold text-[var(--coop-text-secondary)] hover:bg-[var(--coop-surface-hover)] transition cursor-pointer bg-[var(--coop-surface)]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={rejectModal.submitting}
                onClick={handleConfirmReject}
                className="flex-1 py-2.5 rounded-xl border-none text-sm font-semibold text-white bg-red-500 hover:bg-[var(--coop-danger-solid-hover)] transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {rejectModal.submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                ยืนยันส่งกลับ
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Assign Advisor Modal */}
      {assignModal.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[var(--coop-overlay)] backdrop-blur-sm" onMouseDown={() => !assignModal.submitting && setAssignModal({ open: false, request: null, advisors: [], advisorId: '', date: '', loading: false, submitting: false, error: '' })}>
          <div className="bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-sm p-6" onMouseDown={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-2xl bg-[var(--coop-primary-soft)] flex items-center justify-center mx-auto mb-4">
              <UserCheck className="w-6 h-6 text-[var(--coop-primary)]" />
            </div>
            <h3 className="text-base font-bold text-[var(--coop-text)] text-center m-0">มอบหมายอาจารย์นิเทศ</h3>
            <p className="text-sm text-[var(--coop-muted)] text-center mt-2 mb-4">
              คำร้องของ <span className="font-semibold text-[var(--coop-text-secondary)]">{assignModal.request?.studentName || assignModal.request?.studentId}</span>
            </p>
            {assignModal.loading ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="w-5 h-5 text-[var(--coop-primary)] animate-spin" />
              </div>
            ) : (
              <div className="relative">
                <select
                  value={assignModal.advisorId}
                  onChange={(e) => setAssignModal((prev) => ({ ...prev, advisorId: e.target.value, error: '' }))}
                  className="w-full appearance-none rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] text-sm text-[var(--coop-text-secondary)] py-2.5 pl-3.5 pr-9 focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-500 transition cursor-pointer"
                >
                  <option value="">เลือกอาจารย์นิเทศ...</option>
                  {assignModal.advisors.map((a) => (
                    <option key={a.id} value={a.id}>{a.name || a.username}</option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[var(--coop-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}
            <label className="block mt-3 text-xs font-semibold text-[var(--coop-text-secondary)]">
              วันที่นิเทศ
              <input
                type="date"
                value={assignModal.date}
                onChange={(e) => setAssignModal((prev) => ({ ...prev, date: e.target.value, error: '' }))}
                className="w-full box-border h-11 mt-1.5 px-3.5 rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] text-sm font-normal text-[var(--coop-text-secondary)] focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-500"
              />
            </label>
            <p className="text-[11px] text-[var(--coop-muted)] mt-1.5 mb-0">เวลาและชั่วโมงกรอกได้ที่เมนู ตารางนิเทศงาน</p>
            {assignModal.error && <p className="text-xs text-[var(--coop-danger)] mt-2 mb-0">{assignModal.error}</p>}
            <div className="flex gap-2.5 mt-4">
              <button
                type="button"
                disabled={assignModal.submitting}
                onClick={() => setAssignModal({ open: false, request: null, advisors: [], advisorId: '', date: '', loading: false, submitting: false, error: '' })}
                className="flex-1 py-2.5 rounded-xl border border-[var(--coop-border)] text-sm font-semibold text-[var(--coop-text-secondary)] hover:bg-[var(--coop-surface-hover)] transition cursor-pointer bg-[var(--coop-surface)]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={assignModal.submitting || assignModal.loading}
                onClick={handleConfirmAssign}
                className="flex-1 py-2.5 rounded-xl border-none text-sm font-semibold text-white bg-violet-600 hover:bg-violet-700 transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {assignModal.submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                ยืนยันมอบหมาย
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* QR Response Modal */}
      {qrModal.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[var(--coop-overlay)] backdrop-blur-sm" onMouseDown={() => setQrModal({ open: false, request: null, link: '', loading: false, error: '', copied: false, expiresAt: '' })}>
          <div className="bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-sm p-6" onMouseDown={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-2xl bg-[var(--coop-primary-soft)] flex items-center justify-center mx-auto mb-4">
              <QrCode className="w-6 h-6 text-[var(--coop-primary)]" />
            </div>
            <h3 className="text-base font-bold text-[var(--coop-text)] text-center m-0">QR Code ตอบรับล่วงหน้า</h3>
            {qrModal.request && (
              <p className="text-sm text-[var(--coop-muted)] text-center mt-2 mb-0">
                {qrModal.request.studentName || qrModal.request.studentId}
                {(qrModal.request.active_company_name || qrModal.request.company) && <span className="block text-xs text-[var(--coop-muted)] mt-0.5">{qrModal.request.active_company_name || qrModal.request.company}</span>}
              </p>
            )}
            <div className="flex items-center justify-center mt-4">
              {qrModal.loading && <Loader2 className="w-7 h-7 text-[var(--coop-primary)] animate-spin" />}
              {!qrModal.loading && qrModal.error && (
                <p className="text-xs text-[var(--coop-danger)] text-center m-0">{qrModal.error}</p>
              )}
              {!qrModal.loading && !qrModal.error && qrModal.link && (
                <div className="bg-[var(--coop-surface)] p-3 rounded-2xl border border-[var(--coop-border)] shadow-sm">
                  <QRCodeCanvas value={qrModal.link} size={170} level="H" marginSize={1} />
                </div>
              )}
            </div>
            {!qrModal.loading && !qrModal.error && qrModal.link && (
              <>
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface-nested)] px-3 py-2">
                  <p className="flex-1 text-[11px] text-[var(--coop-muted)] truncate m-0">{qrModal.link}</p>
                  <button
                    type="button"
                    onClick={handleCopyQrLink}
                    className={`shrink-0 p-1.5 rounded-lg transition cursor-pointer border-none ${qrModal.copied ? 'text-[var(--coop-success)] bg-[var(--coop-success-bg)]' : 'text-[var(--coop-primary)] hover:bg-[var(--coop-primary-soft)] bg-transparent'}`}
                    aria-label="คัดลอกลิงก์"
                  >
                    {qrModal.copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-[var(--coop-muted)] text-center mt-2 mb-0">
                  ลิงก์ใช้งานได้ครั้งเดียว{qrModal.expiresAt ? ` และหมดอายุ ${new Date(qrModal.expiresAt).toLocaleString('th-TH')}` : ''}
                </p>
              </>
            )}
            <div className="flex gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => setQrModal({ open: false, request: null, link: '', loading: false, error: '', copied: false, expiresAt: '' })}
                className="flex-1 py-2.5 rounded-xl border border-[var(--coop-border)] text-sm font-semibold text-[var(--coop-text-secondary)] hover:bg-[var(--coop-surface-hover)] transition cursor-pointer bg-[var(--coop-surface)]"
              >
                ปิด
              </button>
              <button
                type="button"
                disabled={qrModal.loading || Boolean(qrModal.error) || !qrModal.link}
                onClick={() => qrModal.link && window.open(qrModal.link, '_blank', 'noopener,noreferrer')}
                className="flex-1 py-2.5 rounded-xl border-none text-sm font-semibold text-white bg-violet-600 hover:bg-violet-700 transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-4 h-4" />
                เปิดลิงก์
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Evaluation Link Modal (Manual Fallback) */}
      {evalLinkModal.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[var(--coop-overlay)] backdrop-blur-sm" onMouseDown={() => !evalLinkModal.resending && setEvalLinkModal(EVAL_LINK_INITIAL)}>
          <div className="bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto overflow-x-hidden p-5 sm:p-6" onMouseDown={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-2xl bg-[var(--coop-primary-soft)] flex items-center justify-center mx-auto mb-4">
              <ClipboardCheck className="w-6 h-6 text-[var(--coop-primary)]" />
            </div>
            <h3 className="text-base font-bold text-[var(--coop-text)] text-center m-0">ลิงก์แบบประเมินสถานประกอบการ</h3>
            {evalLinkModal.request && (
              <p className="text-sm text-[var(--coop-muted)] text-center mt-2 mb-0 min-w-0">
                <span className="block truncate">{evalLinkModal.request.studentName || evalLinkModal.request.studentId}</span>
                {(evalLinkModal.request.active_company_name || evalLinkModal.request.company) && (
                  <span className="block text-xs text-[var(--coop-muted)] mt-0.5 truncate">{evalLinkModal.request.active_company_name || evalLinkModal.request.company}</span>
                )}
              </p>
            )}

            {evalLinkModal.loading && (
              <div className="flex items-center justify-center py-8"><Loader2 className="w-7 h-7 text-[var(--coop-primary)] animate-spin" /></div>
            )}

            {!evalLinkModal.loading && evalLinkModal.link && (
              <div className="mt-4 space-y-3">
                <div className="flex items-center gap-2 rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface-nested)] pl-3 pr-1 py-1 min-w-0">
                  <p className="flex-1 min-w-0 text-xs text-[var(--coop-muted)] truncate m-0">{evalLinkModal.link}</p>
                  <button
                    type="button"
                    onClick={handleCopyEvalLink}
                    className={`shrink-0 w-11 h-11 flex items-center justify-center rounded-lg transition cursor-pointer border-none ${evalLinkModal.copied ? 'text-[var(--coop-success)] bg-[var(--coop-success-bg)]' : 'text-[var(--coop-primary)] hover:bg-[var(--coop-primary-soft)] bg-transparent'}`}
                    aria-label="คัดลอกลิงก์"
                  >
                    {evalLinkModal.copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
                  </button>
                </div>

                {evalLinkModal.evaluated && (
                  <p className="text-xs text-[var(--coop-success)] bg-[var(--coop-success-bg)] border border-[var(--coop-success-border)] rounded-lg px-3 py-2 m-0">
                    สถานประกอบการประเมินนักศึกษาคนนี้แล้ว
                  </p>
                )}
                {evalLinkModal.roundMessage && (
                  <p className="text-xs text-[var(--coop-warning)] bg-[var(--coop-warning-bg)] border border-[var(--coop-warning-border)] rounded-lg px-3 py-2 m-0">{evalLinkModal.roundMessage}</p>
                )}
                {evalLinkModal.endDate && (
                  <p className="text-[11px] text-[var(--coop-muted)] m-0">
                    ระบบเปิดให้ส่งแบบประเมินตั้งแต่วันสิ้นสุดฝึกงาน ({new Date(evalLinkModal.endDate).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })}) เป็นต้นไป
                  </p>
                )}

                <div className="rounded-xl border border-[var(--coop-border)] px-3 py-2.5">
                  <p className="text-[11px] text-[var(--coop-muted)] m-0">อีเมลผู้ประเมิน</p>
                  {evalLinkModal.recipientEmail ? (
                    <p className="text-sm font-semibold text-[var(--coop-text-secondary)] m-0 mt-0.5 break-all">{evalLinkModal.recipientEmail}</p>
                  ) : (
                    <input
                      type="email"
                      inputMode="email"
                      value={evalLinkModal.emailInput}
                      onChange={(e) => setEvalLinkModal((prev) => ({ ...prev, emailInput: e.target.value, error: '' }))}
                      placeholder="ยังไม่มีอีเมลในระบบ กรอกอีเมลผู้ประเมิน"
                      className="w-full mt-1 min-h-[44px] px-3 rounded-lg border border-[var(--coop-border)] text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-violet-300"
                    />
                  )}
                  {evalLinkModal.lastEmailSentAt && (
                    <p className="text-[11px] text-[var(--coop-muted)] m-0 mt-1.5">
                      ส่งล่าสุด {new Date(evalLinkModal.lastEmailSentAt).toLocaleString('th-TH')}
                    </p>
                  )}
                </div>
              </div>
            )}

            {evalLinkModal.error && (
              <p className="text-xs text-[var(--coop-danger)] text-center mt-3 mb-0">{evalLinkModal.error}</p>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => setEvalLinkModal(EVAL_LINK_INITIAL)}
                disabled={evalLinkModal.resending}
                className="sm:flex-1 min-h-[44px] rounded-xl border border-[var(--coop-border)] text-sm font-semibold text-[var(--coop-text-secondary)] hover:bg-[var(--coop-surface-hover)] transition cursor-pointer bg-[var(--coop-surface)] disabled:opacity-60"
              >
                ปิด
              </button>
              <button
                type="button"
                disabled={evalLinkModal.loading || !evalLinkModal.link}
                onClick={() => evalLinkModal.link && window.open(evalLinkModal.link, '_blank', 'noopener,noreferrer')}
                className="sm:flex-1 min-h-[44px] rounded-xl border border-[var(--coop-primary-soft-border)] text-sm font-semibold text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] hover:bg-[var(--coop-primary-soft)] transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-4 h-4" />
                เปิดหน้าประเมิน
              </button>
              <button
                type="button"
                disabled={evalLinkModal.loading || !evalLinkModal.link || evalLinkModal.resending}
                onClick={handleResendEvalEmail}
                className="sm:flex-1 min-h-[44px] rounded-xl border-none text-sm font-semibold text-white bg-[#7C3AED] hover:bg-violet-700 transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {evalLinkModal.resending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                ส่งอีเมลซ้ำ
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Schedule Internship Modal */}
      {scheduleModal.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[var(--coop-overlay)] backdrop-blur-sm" onMouseDown={() => !scheduleModal.submitting && setScheduleModal({ open: false, request: null, startDate: '', endDate: '', note: '', submitting: false, error: '' })}>
          <div className="bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-sm p-6" onMouseDown={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-2xl bg-[var(--coop-primary-soft)] flex items-center justify-center mx-auto mb-4">
              <Calendar className="w-6 h-6 text-[var(--coop-primary)]" />
            </div>
            <h3 className="text-base font-bold text-[var(--coop-text)] text-center m-0">กำหนดวันฝึกงาน</h3>
            {scheduleModal.continueToDispatch && (
              <p className="text-[11px] font-semibold text-[var(--coop-primary)] text-center mt-1 mb-0">ขั้นที่ 1 จาก 2 — กำหนดวันก่อนออกใบส่งตัว</p>
            )}
            <p className="text-sm text-[var(--coop-muted)] text-center mt-2 mb-4">
              คำร้องของ <span className="font-semibold text-[var(--coop-text-secondary)]">{scheduleModal.request?.studentName || scheduleModal.request?.studentId}</span>
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--coop-muted)] mb-1.5">วันเริ่มฝึกงาน</label>
                <input
                  type="date"
                  value={scheduleModal.startDate}
                  onChange={(e) => setScheduleModal((prev) => ({ ...prev, startDate: e.target.value, error: '' }))}
                  className="w-full box-border rounded-xl border border-[var(--coop-border)] px-3.5 py-2.5 text-sm text-[var(--coop-text-secondary)] focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--coop-muted)] mb-1.5">วันสิ้นสุดฝึกงาน</label>
                <input
                  type="date"
                  value={scheduleModal.endDate}
                  onChange={(e) => setScheduleModal((prev) => ({ ...prev, endDate: e.target.value, error: '' }))}
                  className="w-full box-border rounded-xl border border-[var(--coop-border)] px-3.5 py-2.5 text-sm text-[var(--coop-text-secondary)] focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--coop-muted)] mb-1.5">หมายเหตุ (ถ้ามี)</label>
                <textarea
                  value={scheduleModal.note}
                  onChange={(e) => setScheduleModal((prev) => ({ ...prev, note: e.target.value }))}
                  rows={2}
                  placeholder="เช่น ช่วงเวลาฝึกงานตามปฏิทินการศึกษา..."
                  className="w-full box-border rounded-xl border border-[var(--coop-border)] px-3.5 py-2.5 text-sm text-[var(--coop-text-secondary)] focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 resize-none"
                />
              </div>
            </div>
            {scheduleModal.error && <p className="text-xs text-[var(--coop-danger)] mt-2 mb-0">{scheduleModal.error}</p>}
            <div className="flex gap-2.5 mt-4">
              <button
                type="button"
                disabled={scheduleModal.submitting}
                onClick={() => setScheduleModal({ open: false, request: null, startDate: '', endDate: '', note: '', submitting: false, error: '' })}
                className="flex-1 py-2.5 rounded-xl border border-[var(--coop-border)] text-sm font-semibold text-[var(--coop-text-secondary)] hover:bg-[var(--coop-surface-hover)] transition cursor-pointer bg-[var(--coop-surface)]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={scheduleModal.submitting}
                onClick={handleScheduleSubmit}
                className="flex-1 py-2.5 rounded-xl border-none text-sm font-semibold text-white bg-violet-600 hover:bg-violet-700 transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {scheduleModal.submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                บันทึกวันฝึกงาน
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Dispatch Letter Modal — step 2 ของ flow ออกใบส่งตัว */}
      {dispatchModal.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[var(--coop-overlay)] backdrop-blur-sm" onMouseDown={() => !dispatchModal.submitting && setDispatchModal({ open: false, request: null, file: null, comment: '', submitting: false, error: '' })}>
          <div className="bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-sm p-6" onMouseDown={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-2xl bg-[var(--coop-primary-soft)] flex items-center justify-center mx-auto mb-4">
              <Send className="w-6 h-6 text-[var(--coop-primary)]" />
            </div>
            <h3 className="text-base font-bold text-[var(--coop-text)] text-center m-0">ออกหนังสือส่งตัวนักศึกษา</h3>
            <p className="text-sm text-[var(--coop-muted)] text-center mt-2 mb-4">
              คำร้องของ <span className="font-semibold text-[var(--coop-text-secondary)]">{dispatchModal.request?.studentName || dispatchModal.request?.studentId}</span>
            </p>
            {(() => {
              const s = dispatchModal.request?.internship_start_date || dispatchModal.request?.details?.startDate;
              const e = dispatchModal.request?.internship_end_date || dispatchModal.request?.details?.endDate;
              return (s || e) ? (
                <p className="text-xs text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] rounded-lg px-3 py-2 mt-0 mb-4 flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                  กำหนดฝึกงาน {s || '—'} ถึง {e || '—'} — เมื่อถึงวันเริ่มระบบจะเปลี่ยนเป็น "ออกฝึกงาน" อัตโนมัติ
                </p>
              ) : null;
            })()}
            <input
              ref={dispatchFileRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className="hidden"
              onChange={handleDispatchFileChange}
            />
            <button
              type="button"
              onClick={() => dispatchFileRef.current?.click()}
              disabled={dispatchModal.submitting}
              className="w-full flex flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-[var(--coop-border)] px-4 py-5 text-sm text-[var(--coop-muted)] hover:border-[var(--coop-primary-soft-border)] hover:bg-[var(--coop-primary-soft)] transition cursor-pointer bg-[var(--coop-surface)]"
            >
              <FileUp className="w-6 h-6 text-[var(--coop-primary)]" />
              {dispatchModal.file
                ? <span className="text-[var(--coop-text-secondary)] font-medium">{dispatchModal.file.name}</span>
                : <span>คลิกเพื่อแนบไฟล์หนังสือส่งตัว <span className="text-red-400">*</span> (PDF, JPG, PNG ≤ 20MB)</span>}
            </button>
            <textarea
              value={dispatchModal.comment}
              onChange={(e) => setDispatchModal((prev) => ({ ...prev, comment: e.target.value }))}
              rows={2}
              placeholder="หมายเหตุ (ถ้ามี)"
              className="w-full box-border rounded-xl border border-[var(--coop-border)] px-3.5 py-2.5 mt-3 text-sm text-[var(--coop-text-secondary)] focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 resize-none"
            />
            {dispatchModal.error && <p className="text-xs text-[var(--coop-danger)] mt-2 mb-0">{dispatchModal.error}</p>}
            <div className="flex gap-2.5 mt-4">
              <button
                type="button"
                disabled={dispatchModal.submitting}
                onClick={() => setDispatchModal({ open: false, request: null, file: null, comment: '', submitting: false, error: '' })}
                className="flex-1 py-2.5 rounded-xl border border-[var(--coop-border)] text-sm font-semibold text-[var(--coop-text-secondary)] hover:bg-[var(--coop-surface-hover)] transition cursor-pointer bg-[var(--coop-surface)]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={dispatchModal.submitting}
                onClick={handleDispatchSubmit}
                className="flex-1 py-2.5 rounded-xl border-none text-sm font-semibold text-white bg-violet-600 hover:bg-violet-700 transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {dispatchModal.submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                แนบไฟล์และออกใบส่งตัว
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Confirm Modal */}
      {deleteModal.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[var(--coop-overlay)] backdrop-blur-sm" onMouseDown={() => !deleteModal.submitting && setDeleteModal({ open: false, request: null, submitting: false, error: '' })}>
          <div className="bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-sm p-6" onMouseDown={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-2xl bg-[var(--coop-danger-bg)] flex items-center justify-center mx-auto mb-4">
              <Trash2 className="w-6 h-6 text-[var(--coop-danger)]" />
            </div>
            <h3 className="text-base font-bold text-[var(--coop-text)] text-center m-0">ยืนยันการลบคำร้อง</h3>
            <p className="text-sm text-[var(--coop-muted)] text-center mt-2 mb-0">
              คุณกำลังจะลบคำร้องของ <span className="font-semibold text-[var(--coop-text-secondary)]">{deleteModal.request?.studentName || deleteModal.request?.studentId}</span> ออกจากระบบอย่างถาวร ไม่สามารถกู้คืนได้
            </p>
            {deleteModal.error && <p className="text-xs text-[var(--coop-danger)] text-center mt-3 mb-0">{deleteModal.error}</p>}
            <div className="flex gap-2.5 mt-5">
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={() => setDeleteModal({ open: false, request: null, submitting: false, error: '' })}
                className="flex-1 py-2.5 rounded-xl border border-[var(--coop-border)] text-sm font-semibold text-[var(--coop-text-secondary)] hover:bg-[var(--coop-surface-hover)] transition cursor-pointer bg-[var(--coop-surface)]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleteModal.submitting}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 rounded-xl border-none text-sm font-semibold text-white bg-rose-500 hover:bg-[var(--coop-danger-solid-hover)] transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {deleteModal.submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                ยืนยันลบคำร้อง
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Sequential Approval Wizard — แนบหนังสือขอความอนุเคราะห์ทีละคน */}
      {approveWizard.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[var(--coop-overlay)] backdrop-blur-[2px]" onClick={closeApproveWizard} />
          <div className="relative bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 pt-5 pb-3 border-b border-[var(--coop-border)] shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[var(--coop-success-bg)] text-[var(--coop-success)] shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[var(--coop-text)] m-0">อนุมัติคำร้องแบบต่อเนื่อง</h3>
                  <p className="text-[11px] text-[var(--coop-muted)] m-0 mt-0.5">
                    รายการที่ {approveWizard.index + 1} จาก {approveWizard.queue.length} รายการ
                  </p>
                </div>
              </div>
              <div className="mt-3 h-1.5 w-full bg-[var(--coop-surface-nested)] rounded-full overflow-hidden">
                <div
                  className="h-full bg-violet-600 rounded-full transition-all duration-300"
                  style={{ width: `${approveWizard.queue.length > 0 ? (approveWizard.index / approveWizard.queue.length) * 100 : 0}%` }}
                />
              </div>
            </div>

            <div className="px-5 py-4 overflow-y-auto grow">
              {wizardCurrent ? (
                <div className="bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl p-3.5">
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                    <div>
                      <div className="text-[11px] text-[var(--coop-muted)] mb-0.5">ชื่อ-นามสกุล</div>
                      <div className="text-xs font-semibold text-[var(--coop-text)] break-words">{wizardCurrent.studentName || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--coop-muted)] mb-0.5">รหัสนักศึกษา</div>
                      <div className="text-xs font-semibold text-[var(--coop-text)]">{wizardCurrent.studentId || '-'}</div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-[11px] text-[var(--coop-muted)] mb-0.5">บริษัทที่ยื่นขอฝึกงาน</div>
                      <div className="text-xs font-semibold text-[var(--coop-text)] break-words">{wizardCurrent.active_company_name || wizardCurrent.company || '-'}</div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl p-4 text-xs text-[var(--coop-muted)]">
                  ไม่พบข้อมูลคำร้องในคิว — อาจถูกลบหรือปรับสถานะไปแล้ว
                </div>
              )}

              <div className="mt-4">
                <label className="block text-xs font-semibold text-[var(--coop-text-secondary)] mb-1.5">
                  หนังสือขอความอนุเคราะห์ / หนังสือส่งตัว <span className="text-[var(--coop-danger)]">*</span>
                </label>
                <input
                  ref={wizardFileRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setApproveWizard((p) => ({ ...p, file: f, error: '' }));
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => wizardFileRef.current?.click()}
                  disabled={approveWizard.submitting}
                  className={`w-full flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 transition cursor-pointer border-0 ${
                    approveWizard.file
                      ? 'border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)]'
                      : 'border-[var(--coop-border)] bg-[var(--coop-surface-nested)] hover:border-[var(--coop-primary-soft-border)] hover:bg-[var(--coop-primary-soft)]'
                  }`}
                >
                  <FileUp className={`w-6 h-6 ${approveWizard.file ? 'text-[var(--coop-primary)]' : 'text-[var(--coop-muted)]'}`} />
                  {approveWizard.file ? (
                    <>
                      <span className="text-xs font-semibold text-[var(--coop-primary)] break-all text-center">{approveWizard.file.name}</span>
                      <span className="text-[11px] text-[var(--coop-muted)]">คลิกเพื่อเปลี่ยนไฟล์</span>
                    </>
                  ) : (
                    <>
                      <span className="text-xs font-semibold text-[var(--coop-text-secondary)]">คลิกเพื่อเลือกไฟล์สำหรับนักศึกษาคนนี้</span>
                      <span className="text-[11px] text-[var(--coop-muted)]">PDF, JPG หรือ PNG</span>
                    </>
                  )}
                </button>
              </div>

              {approveWizard.error && (
                <div className="mt-3 text-[11px] text-[var(--coop-danger)] bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] rounded-xl px-3 py-2">
                  {approveWizard.error}
                </div>
              )}
            </div>

            <div className="pt-2.5 pb-3 px-5 border-t border-[var(--coop-border)] bg-[var(--coop-surface)] flex flex-col-reverse sm:flex-row items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={closeApproveWizard}
                disabled={approveWizard.submitting}
                className="w-full sm:w-auto py-2 px-3 text-xs font-semibold rounded-xl text-[var(--coop-text-secondary)] hover:text-[var(--coop-text)] hover:bg-[var(--coop-surface-hover)] transition cursor-pointer border-none bg-transparent disabled:opacity-50"
              >
                ยกเลิกคิว
              </button>
              {approveWizard.index + 1 < approveWizard.queue.length && (
                <button
                  type="button"
                  onClick={handleWizardSkip}
                  disabled={approveWizard.submitting}
                  className="w-full sm:w-auto py-2 px-3 text-xs font-semibold rounded-xl text-[var(--coop-muted)] hover:text-[var(--coop-text-secondary)] hover:bg-[var(--coop-surface-hover)] transition cursor-pointer border-none bg-transparent disabled:opacity-50"
                >
                  ข้ามรายการนี้
                </button>
              )}
              <button
                type="button"
                onClick={handleWizardSubmit}
                disabled={approveWizard.submitting || !wizardCurrent}
                className="w-full sm:w-auto py-2 px-3.5 text-xs font-semibold rounded-xl bg-[var(--coop-success-solid)] hover:bg-[var(--coop-success-solid-hover)] text-white whitespace-nowrap transition cursor-pointer border-none flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {approveWizard.submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {approveWizard.submitting
                  ? 'กำลังบันทึก...'
                  : approveWizard.index + 1 >= approveWizard.queue.length
                    ? 'แนบไฟล์และอนุมัติ (คนสุดท้าย)'
                    : 'แนบไฟล์และอนุมัติ →'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Batch Reject Modal */}
      {batchRejectModal.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[var(--coop-overlay)] backdrop-blur-[2px]" onClick={() => !batchRejectModal.submitting && setBatchRejectModal((p) => ({ ...p, open: false }))} />
          <div className="relative bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-sm p-5">
            <h3 className="text-base font-bold text-[var(--coop-text)] mt-0 mb-1">ตีกลับคำร้อง {selectedIds.length} รายการ</h3>
            <p className="text-xs text-[var(--coop-muted)] mb-3 m-0">ระบุเหตุผลร่วมสำหรับทุกรายการที่เลือก</p>
            <textarea
              value={batchRejectModal.reason}
              onChange={(e) => setBatchRejectModal((p) => ({ ...p, reason: e.target.value, error: '' }))}
              placeholder="เหตุผลที่ไม่อนุมัติ/ส่งกลับแก้ไข *"
              className="w-full box-border rounded-xl border border-[var(--coop-border)] p-3 text-xs resize-none h-24 text-[var(--coop-text-secondary)] bg-[var(--coop-surface-nested)] focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-400"
            />
            {batchRejectModal.error && <p className="text-[11px] font-semibold text-[var(--coop-danger)] mt-1.5 m-0">{batchRejectModal.error}</p>}
            <div className="flex gap-2 mt-4">
              <button type="button" onClick={() => setBatchRejectModal((p) => ({ ...p, open: false }))} disabled={batchRejectModal.submitting}
                className="flex-1 py-2.5 rounded-xl border border-[var(--coop-border)] text-sm font-semibold text-[var(--coop-text-secondary)] bg-[var(--coop-surface)] hover:bg-[var(--coop-surface-hover)] cursor-pointer">ยกเลิก</button>
              <button type="button" onClick={submitBatchReject} disabled={batchRejectModal.submitting}
                className="flex-1 py-2.5 rounded-xl border-none text-sm font-semibold text-white bg-red-500 hover:bg-[var(--coop-danger-solid-hover)] cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5">
                {batchRejectModal.submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                ยืนยันตีกลับ
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Batch Schedule Modal */}
      {batchScheduleModal.open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[var(--coop-overlay)] backdrop-blur-[2px]" onClick={() => !batchScheduleModal.submitting && setBatchScheduleModal((p) => ({ ...p, open: false }))} />
          <div className="relative bg-[var(--coop-surface)] rounded-2xl shadow-2xl w-full max-w-sm p-5">
            <h3 className="text-base font-bold text-[var(--coop-text)] mt-0 mb-1">กำหนดวันฝึกงาน {selectedIds.length} รายการ</h3>
            <p className="text-xs text-[var(--coop-muted)] mb-3 m-0">ระบุช่วงวันฝึกงานร่วมสำหรับทุกรายการที่เลือก</p>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-[var(--coop-muted)] mb-1 block">วันเริ่มฝึกงาน *</label>
                <input type="date" value={batchScheduleModal.startDate}
                  onChange={(e) => setBatchScheduleModal((p) => ({ ...p, startDate: e.target.value, error: '' }))}
                  className="w-full box-border h-10 px-3 text-xs text-[var(--coop-text-secondary)] bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[var(--coop-muted)] mb-1 block">วันสิ้นสุด *</label>
                <input type="date" value={batchScheduleModal.endDate}
                  onChange={(e) => setBatchScheduleModal((p) => ({ ...p, endDate: e.target.value, error: '' }))}
                  className="w-full box-border h-10 px-3 text-xs text-[var(--coop-text-secondary)] bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15" />
              </div>
            </div>
            {batchScheduleModal.error && <p className="text-[11px] font-semibold text-[var(--coop-danger)] mt-1.5 m-0">{batchScheduleModal.error}</p>}
            <div className="flex gap-2 mt-4">
              <button type="button" onClick={() => setBatchScheduleModal((p) => ({ ...p, open: false }))} disabled={batchScheduleModal.submitting}
                className="flex-1 py-2.5 rounded-xl border border-[var(--coop-border)] text-sm font-semibold text-[var(--coop-text-secondary)] bg-[var(--coop-surface)] hover:bg-[var(--coop-surface-hover)] cursor-pointer">ยกเลิก</button>
              <button type="button" onClick={submitBatchSchedule} disabled={batchScheduleModal.submitting}
                className="flex-1 py-2.5 rounded-xl border-none text-sm font-semibold text-white bg-[var(--coop-info-solid)] hover:bg-[var(--coop-info-solid-hover)] cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5">
                {batchScheduleModal.submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                บันทึก
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Toast */}
      {toast.open && createPortal(
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[110] bg-[var(--coop-surface)] border border-[var(--coop-border)] text-[var(--coop-text)] text-sm font-medium px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5" role="status">
          <CheckCircle2 className="w-5 h-5 text-[var(--coop-success)] shrink-0" />
          {toast.message}
          <button
            type="button"
            onClick={() => setToast({ open: false, message: '', severity: 'success' })}
            className="ml-1 text-[var(--coop-muted)] hover:text-[var(--coop-text-secondary)] transition cursor-pointer border-none bg-transparent text-lg leading-none p-0"
            aria-label="ปิด"
          >
            ×
          </button>
        </div>,
        document.body
      )}
    </>
  );
};

export default AllRequestsOverviewPage;
