import { ModalActions, ModalCancelButton, ModalConfirmButton } from '../../components/ModalActions';
import { useState } from 'react';
import useAsyncData from '../../hooks/useAsyncData';
import { LoadingBlock, ErrorRetry } from '../../components/common/AsyncStates';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import { getUploadUrl } from '../../utils/fileUrl';
import {
    Alert,
    Box,
    Button,
    Card,
    CardContent,
    Dialog,
    DialogContent,
    Menu,
    IconButton,
    MenuItem,
    Paper,
    Snackbar,
    Stack,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Typography,
} from '@mui/material';
import { Building2, Calendar, CalendarCheck, CalendarClock, CalendarDays, ChevronDown, ClipboardCheck, MoreVertical, Users, Video, MapPin, X, FileText, Upload, Trash2, ExternalLink } from 'lucide-react';
import '../Admin/Dashboard/AdminDashboardPage.css';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import SupervisionVisits, { VisitTimeFields } from '../../components/SupervisionVisits';
import { SUPERVISABLE_STATUSES } from '../../utils/supervision';

const EMPTY_APPOINTMENT = { open: false, requestId: null, date: '', startTime: '', endTime: '', hours: '', mode: 'Online', note: '', advisorName: '', advisorId: '' };

const AdvisorSupervisionPage = () => {
    const navigate = useNavigate();
    const [advisorName, setAdvisorName] = useState('');
    const [advisorDept, setAdvisorDept] = useState('');
    const [isDepartmentHead, setIsDepartmentHead] = useState(false);
    const [currentUserId, setCurrentUserId] = useState(null);
    const [departmentAdvisors, setDepartmentAdvisors] = useState([]);
    const [supervisionRows, setSupervisionRows] = useState([]);
    const [appointmentDialog, setAppointmentDialog] = useState(EMPTY_APPOINTMENT);
    // เปลี่ยนค่าเพื่อโหลดรายการเวลานิเทศใหม่หลังบันทึกนัดรายคน
    const [visitsVersion, setVisitsVersion] = useState(0);
    const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });
    const [actionMenu, setActionMenu] = useState({ anchor: null, request: null });

    const closeActionMenu = () => setActionMenu({ anchor: null, request: null });

    const toDate = (value) => {
        if (!value) return null;
        const parsed = new Date(value);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    };

    const formatDate = (value) => {
        const date = toDate(value);
        return date ? date.toLocaleDateString('th-TH') : '-';
    };

    const isDateInCurrentWeek = (value) => {
        const date = toDate(value);
        if (!date) return false;

        const today = new Date();
        const day = today.getDay();
        const diffToMonday = day === 0 ? -6 : 1 - day;
        const startOfWeek = new Date(today);
        startOfWeek.setDate(today.getDate() + diffToMonday);
        startOfWeek.setHours(0, 0, 0, 0);

        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(startOfWeek.getDate() + 6);
        endOfWeek.setHours(23, 59, 59, 999);

        return date >= startOfWeek && date <= endOfWeek;
    };
    const getSupervisionStatus = (request) => {
        if (request.supervisionReport || request.hasAdvisorEval) return 'นิเทศเสร็จสิ้น';

        const hasAppointment = Boolean(request.supervisionAppointment?.date);
        if (!hasAppointment) return 'ยังไม่กำหนดวัน';

        const appointmentDate = toDate(request.supervisionAppointment.date);
        if (appointmentDate && appointmentDate < new Date()) {
            return 'รอส่งรายงาน';
        }

        return 'นัดแล้ว';
    };

    // ตัดคำนำหน้า "สาขา"/"สาขาวิชา" และช่องว่างออกก่อนเทียบ กันชื่อสาขาไม่ตรงกันเป๊ะ
    const normalizeDept = (value) =>
        String(value || '')
            .replace(/^\s*สาขาวิชา\s*/, '')
            .replace(/^\s*สาขา\s*/, '')
            .replace(/\s+/g, '')
            .trim();

    // เช็คว่าคำร้องนี้มอบหมายให้ผู้ใช้ปัจจุบันเป็นผู้นิเทศหรือไม่
    const isAssignedToMe = (request, me) => {
        const appt = request?.supervisionAppointment;
        if (!appt || !me) return false;
        return String(appt.advisorId || '') === String(me.id);
    };

    // โหลดรายการนิเทศ + ข้อมูลผู้ใช้สด + รายชื่ออาจารย์ในสาขา ในคำขอชุดเดียว
    // (เดิมโหลดซ้ำ 2 รอบเมื่อสถานะประธานสาขาเปลี่ยน ผลรอบเก่าที่ตอบช้าอาจเขียนทับรอบใหม่ได้)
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

        const dept = user.department || user.major || '';
        const myName = user.name || user.full_name || 'อาจารย์ที่ปรึกษา';

        const [reqRes, meRes, advRes] = await Promise.allSettled([
            api.get('/requests', { signal }),
            // ประธานสาขาเปลี่ยนได้จากระบบฐานข้อมูลนักศึกษา: ใช้ค่าล่าสุดจากเซิร์ฟเวอร์ทับเสมอ (ล้มเหลวได้)
            api.get('/auth/me', { signal }),
            // รายชื่ออาจารย์ในสาขาเดียวกัน สำหรับให้ประธานสาขามอบหมาย (ล้มเหลวได้)
            api.get('/users?role=advisor', { signal }),
        ]);
        signal.throwIfAborted();
        if (reqRes.status === 'rejected') throw reqRes.reason;

        const fresh = meRes.status === 'fulfilled' ? meRes.value.data?.user : null;
        const isHead = fresh ? Boolean(fresh.isDepartmentHead) : Boolean(user.isDepartmentHead);
        const me = { id: user.id, name: myName, isDepartmentHead: isHead };

        const allRequests = reqRes.value.data.data || [];
        const deptKey = normalizeDept(dept);
        const rows = allRequests.filter((request) => {
            const sameDept = deptKey ? normalizeDept(request.department) === deptKey : true;
            if (!sameDept || !SUPERVISABLE_STATUSES.includes(request.status)) return false;
            // อาจารย์ทั่วไปเห็นเฉพาะนักศึกษาที่ตนได้รับมอบหมาย, ประธานสาขาเห็นภาพรวมทั้งหมด
            if (!me.isDepartmentHead) return isAssignedToMe(request, me);
            return true;
        });

        let advisors = [];
        if (advRes.status === 'fulfilled') {
            const list = advRes.value.data?.data || [];
            const matched = deptKey ? list.filter((x) => normalizeDept(x.department) === deptKey) : list;
            advisors = matched.length > 0 ? matched : list;
        }
        return { dept, me, rows, advisors };
    }, 'advisor-supervision', {
        onSuccess: (d) => {
            if (!d) return;
            setAdvisorName(d.me.name);
            setAdvisorDept(d.dept);
            setIsDepartmentHead(d.me.isDepartmentHead);
            setCurrentUserId(d.me.id);
            setSupervisionRows(d.rows);
            setDepartmentAdvisors(d.advisors);
        },
    });

    const persistRequests = (updater) => {
        setSupervisionRows((prev) => {
            const updated = updater(prev);
            return updated;
        });
    };

    const openAppointmentDialog = (request) => {
        setAppointmentDialog({
            open: true,
            requestId: request.id,
            date: request.supervisionAppointment?.date || '',
            startTime: request.supervisionAppointment?.startTime || '',
            endTime: request.supervisionAppointment?.endTime || '',
            hours: request.supervisionAppointment?.hoursSource === 'manual' ? String(request.supervisionAppointment.hours) : '',
            mode: request.supervisionAppointment?.mode || 'Online',
            note: request.supervisionAppointment?.note || '',
            advisorName: request.supervisionAppointment?.advisorName || '',
            advisorId: request.supervisionAppointment?.advisorId || ''
        });
    };

    const closeAppointmentDialog = () => {
        setAppointmentDialog(EMPTY_APPOINTMENT);
    };

    const fileToDataUrl = (file) =>
        new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });

    const [docModal, setDocModal] = useState({
        open: false,
        request: null,
        file: null,
        docName: '',
        submitting: false,
        error: ''
    });

    const openDocModal = (request) => {
        setDocModal({
            open: true,
            request,
            file: null,
            docName: '',
            submitting: false,
            error: ''
        });
    };

    const closeDocModal = () => {
        setDocModal({
            open: false,
            request: null,
            file: null,
            docName: '',
            submitting: false,
            error: ''
        });
    };

    const handleUploadDoc = async () => {
        if (!docModal.file) {
            setDocModal((prev) => ({ ...prev, error: 'กรุณาเลือกไฟล์เอกสาร (PDF, PNG หรือ JPG)' }));
            return;
        }

        const allowedTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'];
        if (!allowedTypes.includes(docModal.file.type)) {
            setDocModal((prev) => ({ ...prev, error: 'รองรับเฉพาะไฟล์ PDF, PNG หรือ JPG เท่านั้น' }));
            return;
        }

        if (docModal.file.size > 10 * 1024 * 1024) {
            setDocModal((prev) => ({ ...prev, error: 'ขนาดไฟล์ต้องไม่เกิน 10MB' }));
            return;
        }

        setDocModal((prev) => ({ ...prev, submitting: true, error: '' }));
        try {
            const dataUrl = await fileToDataUrl(docModal.file);
            const docName = docModal.docName.trim() || docModal.file.name;
            const res = await api.post(`/requests/${docModal.request.id}/supervision-documents`, {
                document_name: docName,
                document_type: 'เอกสารนิเทศ',
                data_url: dataUrl
            });

            const newDoc = res.data?.data || {
                id: Date.now().toString(),
                name: docName,
                url: dataUrl,
                uploadedAt: new Date().toISOString()
            };

            persistRequests((allRequests) =>
                allRequests.map((req) => {
                    if (req.id !== docModal.request.id) return req;
                    const prevAppt = req.supervisionAppointment || {};
                    const prevDocs = Array.isArray(prevAppt.documents) ? prevAppt.documents : [];
                    return {
                        ...req,
                        supervisionAppointment: {
                            ...prevAppt,
                            documents: [...prevDocs, newDoc]
                        }
                    };
                })
            );

            setDocModal((prev) => ({
                ...prev,
                file: null,
                docName: '',
                submitting: false,
                request: {
                    ...prev.request,
                    supervisionAppointment: {
                        ...(prev.request?.supervisionAppointment || {}),
                        documents: [...(prev.request?.supervisionAppointment?.documents || []), newDoc]
                    }
                }
            }));

            setToast({ open: true, message: 'แนบเอกสารนิเทศเรียบร้อยแล้ว', severity: 'success' });
        } catch (err) {
            setDocModal((prev) => ({
                ...prev,
                submitting: false,
                error: err.response?.data?.message || err.message || 'แนบเอกสารไม่สำเร็จ'
            }));
        }
    };

    const handleDeleteDoc = async (docId) => {
        if (!window.confirm('ยืนยันที่จะลบเอกสารนิเทศฉบับนี้หรือไม่?')) return;
        try {
            await api.delete(`/requests/${docModal.request.id}/supervision-documents/${docId}`);
            persistRequests((allRequests) =>
                allRequests.map((req) => {
                    if (req.id !== docModal.request.id) return req;
                    const prevAppt = req.supervisionAppointment || {};
                    const prevDocs = Array.isArray(prevAppt.documents) ? prevAppt.documents : [];
                    return {
                        ...req,
                        supervisionAppointment: {
                            ...prevAppt,
                            documents: prevDocs.filter((d) => d.id !== docId)
                        }
                    };
                })
            );

            setDocModal((prev) => ({
                ...prev,
                request: {
                    ...prev.request,
                    supervisionAppointment: {
                        ...(prev.request?.supervisionAppointment || {}),
                        documents: (prev.request?.supervisionAppointment?.documents || []).filter((d) => d.id !== docId)
                    }
                }
            }));

            setToast({ open: true, message: 'ลบเอกสารเรียบร้อยแล้ว', severity: 'success' });
        } catch (err) {
            setToast({
                open: true,
                message: 'เกิดข้อผิดพลาดในการลบเอกสาร: ' + (err.response?.data?.message || err.message),
                severity: 'error'
            });
        }
    };

    const saveAppointment = async () => {
        if (!appointmentDialog.date) {
            setToast({ open: true, message: 'กรุณาเลือกวันที่นิเทศ', severity: 'warning' });
            return;
        }

        try {
            const currentReq = supervisionRows.find((r) => r.id === appointmentDialog.requestId);
            const currentDocList = currentReq?.supervisionAppointment?.documents || [];

            const { date, startTime, endTime, hours, mode, note, advisorId } = appointmentDialog;
            await api.patch(`/requests/${appointmentDialog.requestId}/appointment`, { date, startTime, endTime, hours, mode, note, advisorId });
            setVisitsVersion((version) => version + 1);

            persistRequests((allRequests) =>
                allRequests.map((request) =>
                    request.id === appointmentDialog.requestId
                        ? {
                                ...request,
                                supervisionAppointment: {
                                    // คงเอกสารแนบและเมทาดาทาการมอบหมายเดิมไว้
                                    ...(request.supervisionAppointment || {}),
                                    date: appointmentDialog.date,
                                    startTime: appointmentDialog.startTime,
                                    endTime: appointmentDialog.endTime,
                                    hours: appointmentDialog.hours === '' ? null : Number(appointmentDialog.hours),
                                    hoursSource: appointmentDialog.hours === '' ? 'computed' : 'manual',
                                    mode: appointmentDialog.mode,
                                    note: appointmentDialog.note,
                                    advisorName: appointmentDialog.advisorName,
                                    advisorId: appointmentDialog.advisorId,
                                    documents: currentDocList,
                                    updatedAt: new Date().toISOString()
                                }
                            }
                        : request
                )
            );

            closeAppointmentDialog();
            setToast({ open: true, message: 'บันทึกนัดนิเทศเรียบร้อย', severity: 'success' });
        } catch (error) {
            setToast({ open: true, message: 'เกิดข้อผิดพลาดในการบันทึกข้อมูล: ' + (error.response?.data?.message || error.message), severity: 'error' });
        }
    };

    const activeDialogRequest = supervisionRows.find((r) => r.id === appointmentDialog.requestId);

    // ช่วงวันที่ฝึกงานสำหรับกำหนด min/max ของ date picker
    const internshipRange = (() => {
        if (!activeDialogRequest) return { min: '', max: '' };
        const toYMD = (v) => {
            const d = new Date(v);
            return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };
        return {
            min: toYMD(activeDialogRequest.internship_start_date || activeDialogRequest.details?.startDate),
            max: toYMD(activeDialogRequest.internship_end_date || activeDialogRequest.details?.endDate)
        };
    })();

    const summary = {
        totalStudents: supervisionRows.length,
        pendingSchedule: supervisionRows.filter((request) => getSupervisionStatus(request) === 'ยังไม่กำหนดวัน').length,
        thisWeek: supervisionRows.filter((request) => isDateInCurrentWeek(request.supervisionAppointment?.date)).length,
        pendingEvaluation: supervisionRows.filter((request) => !request.supervisionReport).length
    };

    const statusChipMap = {
        'ยังไม่กำหนดวัน': 'warning',
        'นัดแล้ว': 'info',
        'นิเทศแล้ว': 'success',
        'นิเทศเสร็จสิ้น': 'success',
        'รอส่งรายงาน': 'warning'
    };

    return (
        <>

            <main className="admin-main">
                <PageHeader
                    icon={CalendarDays}
                    title="ตารางนิเทศงานสหกิจศึกษา"
                    subtitle={`ภาพรวมและการติดตามนิเทศของ ${advisorName}`}
                />

                <Box
                    sx={{
                        display: 'grid',
                        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
                        gap: { xs: 1.25, md: 2 },
                        mb: 3,
                    }}
                >
                    {[
                        { title: 'นักศึกษาที่ดูแลทั้งหมด', value: loading ? '…' : summary.totalStudents, icon: <Users className="w-5 h-5" />, color: 'var(--coop-info)' },
                        { title: 'รอนัดนิเทศ', value: loading ? '…' : summary.pendingSchedule, icon: <CalendarClock className="w-5 h-5" />, color: 'var(--coop-warning)' },
                        { title: 'นิเทศสัปดาห์นี้', value: loading ? '…' : summary.thisWeek, icon: <CalendarDays className="w-5 h-5" />, color: 'var(--coop-info)' },
                        { title: 'ยังไม่ประเมิน', value: loading ? '…' : summary.pendingEvaluation, icon: <ClipboardCheck className="w-5 h-5" />, color: 'var(--coop-success)' },
                    ].map((item) => (
                        <StatCard
                            key={item.title}
                            title={item.title}
                            value={item.value}
                            icon={item.icon}
                            color={item.color}
                        />
                    ))}
                </Box>

                <Box sx={{ mb: 3 }}>
                    <SupervisionVisits
                        key={visitsVersion}
                        showHours
                        students={isDepartmentHead ? supervisionRows : []}
                        advisors={departmentAdvisors}
                        onChanged={reload}
                    />
                </Box>

                <Paper className="content-section" elevation={0} sx={{ width: '100%' }}>
                    <div className="section-header">
                        <h2>นักศึกษาที่ต้องนิเทศ</h2>
                    </div>

                    {loading ? (
                        <LoadingBlock rows={5} variant="table" label="กำลังโหลดรายการนิเทศ..." />
                    ) : loadError ? (
                        <ErrorRetry message="โหลดรายการนิเทศไม่สำเร็จ" onRetry={reload} />
                    ) : (
                    <>
                    <TableContainer component={Box} className="compact-table" sx={{ display: { xs: 'none', md: 'block' } }}>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>นักศึกษา</TableCell>
                                    <TableCell>บริษัท</TableCell>
                                    <TableCell>วันที่เริ่ม</TableCell>
                                    <TableCell>สถานะนิเทศ</TableCell>
                                    <TableCell>นัดหมาย</TableCell>
                                    <TableCell>Action</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {supervisionRows.length > 0 ? (
                                    supervisionRows.map((request) => {
                                        const supervisionStatus = getSupervisionStatus(request);
                                        const appointmentText = request.supervisionAppointment?.date
                                            ? `${formatDate(request.supervisionAppointment.date)} (${request.supervisionAppointment.mode})`
                                            : '-';

                                        return (
                                            <TableRow key={request.id} hover>
                                                <TableCell>
                                                    <Stack spacing={0.25}>
                                                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{request.studentName || '-'}</Typography>
                                                        <Typography variant="caption" color="text.secondary">{request.studentId || '-'}</Typography>
                                                    </Stack>
                                                </TableCell>
                                                <TableCell>{request.active_company_name || request.company || request.companyName || '-'}</TableCell>
                                                <TableCell>{formatDate(request.active_start_date || request.startDate || request.details?.startDate || request.details?.internship_info?.startDate || request.submittedDate || request.created_at)}</TableCell>
                                                <TableCell>
                                                    <Alert severity={statusChipMap[supervisionStatus] || 'default'} sx={{ py: 0, px: 1 }} icon={false}>
                                                        {supervisionStatus}
                                                    </Alert>
                                                </TableCell>
                                                <TableCell>
                                                    <Stack spacing={0.3}>
                                                        <Typography variant="body2">{appointmentText}</Typography>
                                                        {request.supervisionAppointment?.advisorName && (
                                                            <Typography variant="caption" sx={{ color: 'var(--coop-info)', fontWeight: 600, display: 'block' }}>
                                                                ผู้นิเทศ: {request.supervisionAppointment.advisorName}
                                                            </Typography>
                                                        )}
                                                        {request.supervisionAppointment?.note && (
                                                            <Typography variant="caption" color="text.secondary">
                                                                หมายเหตุ: {request.supervisionAppointment.note}
                                                            </Typography>
                                                        )}
                                                        {Array.isArray(request.supervisionAppointment?.documents) && request.supervisionAppointment.documents.length > 0 && (
                                                            <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                                                {request.supervisionAppointment.documents.map((doc) => (
                                                                    <a
                                                                        key={doc.id || doc.url}
                                                                        href={getUploadUrl(doc.url)}
                                                                        target="_blank"
                                                                        rel="noreferrer"
                                                                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--coop-primary)] hover:text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] hover:bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] rounded-md px-2 py-0.5 w-fit no-underline transition"
                                                                    >
                                                                        <FileText className="w-3 h-3 text-[var(--coop-primary)] shrink-0" />
                                                                        <span className="truncate max-w-[120px]">{doc.name || 'เอกสารนิเทศ'}</span>
                                                                    </a>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </Stack>
                                                </TableCell>
                                                <TableCell align="center">
                                                    <IconButton
                                                        size="small"
                                                        aria-label={`จัดการนิเทศคำร้อง ${request.id}`}
                                                        aria-haspopup="menu"
                                                        title="จัดการ"
                                                        onClick={(e) => { e.stopPropagation(); setActionMenu({ anchor: e.currentTarget, request }); }}
                                                        sx={{ p: 0.75, color: 'var(--coop-muted)', '&:hover': { bgcolor: 'var(--coop-surface-hover)', color: 'var(--coop-text-secondary)' }, '&:active': { bgcolor: 'var(--coop-surface-hover)' } }}
                                                    >
                                                        <MoreVertical className="w-4 h-4" />
                                                    </IconButton>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={7} align="center" sx={{ py: 3 }}>
                                            ไม่พบนักศึกษาที่ต้องนิเทศในสาขา {advisorDept || '-'}
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </TableContainer>

                    {/* Mobile Card Stack View (<768px) — ตามกฎ Table-to-Card ใน skill section 4 */}
                    <Box sx={{ display: { xs: 'flex', md: 'none' }, flexDirection: 'column', gap: 1.5 }}>
                        {supervisionRows.length === 0 ? (
                            <Typography variant="body2" sx={{ py: 4, textAlign: 'center', color: 'var(--coop-muted)' }}>
                                ไม่พบนักศึกษาที่ต้องนิเทศในสาขา {advisorDept || '-'}
                            </Typography>
                        ) : (
                            supervisionRows.map((request) => {
                                const supervisionStatus = getSupervisionStatus(request);
                                const done = supervisionStatus === 'นิเทศเสร็จสิ้น' || request.hasAdvisorEval;
                                const mine = isAssignedToMe(request, { id: currentUserId, name: advisorName });
                                const canEvaluate = done || mine;
                                const appointmentText = request.supervisionAppointment?.date
                                    ? `${formatDate(request.supervisionAppointment.date)} (${request.supervisionAppointment.mode})`
                                    : null;
                                const startDate = request.active_start_date || request.startDate || request.details?.startDate || request.details?.internship_info?.startDate || request.submittedDate || request.created_at;

                                return (
                                    <Box key={request.id} sx={{ bgcolor: 'var(--coop-surface-nested)', p: 2, borderRadius: '16px', border: '1px solid var(--coop-border)' }}>
                                        {/* หัวการ์ด: ชื่อ/รหัส + badge + เมนู */}
                                        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
                                            <Box sx={{ minWidth: 0 }}>
                                                <Typography variant="body2" sx={{ fontWeight: 700, color: 'var(--coop-text)', fontSize: '0.875rem' }}>
                                                    {request.studentName || '-'}
                                                </Typography>
                                                <Typography variant="caption" sx={{ color: 'var(--coop-muted)' }}>{request.studentId || '-'}</Typography>
                                            </Box>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                                                <Alert severity={statusChipMap[supervisionStatus] || 'default'} sx={{ py: 0, px: 1 }} icon={false}>
                                                    {supervisionStatus}
                                                </Alert>
                                                <IconButton
                                                    size="small"
                                                    aria-label={`จัดการนิเทศคำร้อง ${request.id}`}
                                                    aria-haspopup="menu"
                                                    title="จัดการ"
                                                    onClick={(e) => { e.stopPropagation(); setActionMenu({ anchor: e.currentTarget, request }); }}
                                                    sx={{ p: 0.75, color: 'var(--coop-muted)', '&:hover': { bgcolor: 'var(--coop-surface-hover)', color: 'var(--coop-text)' } }}
                                                >
                                                    <MoreVertical className="w-4 h-4" />
                                                </IconButton>
                                            </Box>
                                        </Box>

                                        {/* เนื้อหาการ์ด: บริษัท + วันเริ่ม (ที่ใหม่ล่าสุด) + นัดหมาย */}
                                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, mt: 1.5, pt: 1.5, borderTop: '1px solid var(--coop-divider)', fontSize: '0.75rem', color: 'var(--coop-text-secondary)' }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                                <Building2 className="w-3.5 h-3.5 text-[var(--coop-primary)] shrink-0" />
                                                <span className="break-words">{request.active_company_name || request.company || request.companyName || '-'}</span>
                                            </Box>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                                <Calendar className="w-3.5 h-3.5 text-[var(--coop-info)] shrink-0" />
                                                <span>เริ่มฝึก: {formatDate(startDate)}</span>
                                            </Box>
                                            {appointmentText && (
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                                    <CalendarClock className="w-3.5 h-3.5 text-[var(--coop-warning)] shrink-0" />
                                                    <span>
                                                        นัดนิเทศ: {appointmentText}
                                                        {request.supervisionAppointment?.advisorName && ` — ${request.supervisionAppointment.advisorName}`}
                                                    </span>
                                                </Box>
                                            )}
                                            {Array.isArray(request.supervisionAppointment?.documents) && request.supervisionAppointment.documents.length > 0 && (
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                                                    <FileText className="w-3.5 h-3.5 text-[var(--coop-primary)] shrink-0" />
                                                    <span className="font-semibold text-[var(--coop-primary)]">เอกสาร:</span>
                                                    {request.supervisionAppointment.documents.map((doc) => (
                                                        <a
                                                            key={doc.id || doc.url}
                                                            href={getUploadUrl(doc.url)}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="text-[var(--coop-primary)] hover:text-[var(--coop-primary)] underline text-xs"
                                                        >
                                                            {doc.name || 'ดูเอกสาร'}
                                                        </a>
                                                    ))}
                                                </Box>
                                            )}
                                        </Box>

                                        {/* ปุ่มหลักท้ายการ์ด — full width 44px */}
                                        {isDepartmentHead && !done && (
                                            <Button
                                                fullWidth
                                                variant="contained"
                                                startIcon={<CalendarCheck className="w-4 h-4" />}
                                                onClick={() => openAppointmentDialog(request)}
                                                sx={{ minHeight: '44px', mt: 1.5, borderRadius: '12px', textTransform: 'none', fontWeight: 700, bgcolor: '#7c3aed', '&:hover': { bgcolor: '#6d28d9' } }}
                                            >
                                                {request.supervisionAppointment?.date ? 'แก้ไขนัดหมายนิเทศงาน' : 'นัดหมายนิเทศงาน'}
                                            </Button>
                                        )}
                                        {!(isDepartmentHead && !done) && canEvaluate && (
                                            <Button
                                                fullWidth
                                                variant="contained"
                                                startIcon={<ClipboardCheck className="w-4 h-4" />}
                                                onClick={() => navigate(`/advisor-dashboard/supervision/evaluate/${request.id}`)}
                                                sx={{ minHeight: '44px', mt: 1.5, borderRadius: '12px', textTransform: 'none', fontWeight: 700, bgcolor: '#7c3aed', '&:hover': { bgcolor: '#6d28d9' } }}
                                            >
                                                {done ? 'ดูผลนิเทศ' : 'บันทึกผลนิเทศ'}
                                            </Button>
                                        )}
                                    </Box>
                                );
                            })
                        )}
                    </Box>
                    </>
                    )}
                </Paper>
            </main>

            <Menu
                anchorEl={actionMenu.anchor}
                open={Boolean(actionMenu.anchor)}
                onClose={closeActionMenu}
                PaperProps={{
                    className: '!rounded-2xl !shadow-[0_12px_40px_-8px_rgba(109,40,217,0.25)]',
                    sx: { mt: 0.5, minWidth: 220, border: '1px solid var(--coop-border)' }
                }}
            >
                {(() => {
                    const req = actionMenu.request;
                    const done = req && (getSupervisionStatus(req) === 'นิเทศเสร็จสิ้น' || req.hasAdvisorEval);
                    const mine = req && isAssignedToMe(req, { id: currentUserId, name: advisorName });
                    // ผู้ที่ไม่ได้รับมอบหมายเห็นเฉพาะผลที่บันทึกแล้ว (อ่านอย่างเดียว) — ซ่อนปุ่มบันทึกผลนิเทศ
                    const canEvaluate = done || mine;
                    return [
                        <MenuItem
                            key="schedule"
                            disabled={!isDepartmentHead || done}
                            onClick={() => { if (isDepartmentHead && !done && req) openAppointmentDialog(req); closeActionMenu(); }}
                            sx={{ fontSize: '0.8125rem', fontWeight: 600, gap: 1.25, py: 1.25, color: 'var(--coop-text)' }}
                        >
                            <CalendarClock className="w-4 h-4 text-[var(--coop-primary)]" />
                            {req?.supervisionAppointment?.date ? 'แก้ไขวันนัด/อาจารย์' : 'กำหนดวัน/อาจารย์'}
                            {done ? (
                                <Typography component="span" variant="caption" sx={{ color: 'var(--coop-muted)', ml: 'auto' }}>
                                    บันทึกผลแล้ว
                                </Typography>
                            ) : !isDepartmentHead && (
                                <Typography component="span" variant="caption" sx={{ color: 'var(--coop-muted)', ml: 'auto' }}>
                                    เฉพาะประธานสาขา
                                </Typography>
                            )}
                        </MenuItem>,
                        <MenuItem
                            key="documents"
                            onClick={() => { if (req) openDocModal(req); closeActionMenu(); }}
                            sx={{ fontSize: '0.8125rem', fontWeight: 600, gap: 1.25, py: 1.25, color: 'var(--coop-text)' }}
                        >
                            <FileText className="w-4 h-4 text-[var(--coop-primary)]" />
                            {req?.supervisionAppointment?.documents?.length ? 'จัดการเอกสารนิเทศ' : 'แนบเอกสารนิเทศ'}
                            {req?.supervisionAppointment?.documents?.length > 0 && (
                                <span className="text-[10px] font-bold text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] px-1.5 py-0.5 rounded-full ml-auto">
                                    {req.supervisionAppointment.documents.length}
                                </span>
                            )}
                        </MenuItem>,
                        canEvaluate && (
                            <MenuItem
                                key="evaluate"
                                onClick={() => { if (req) navigate(`/advisor-dashboard/supervision/evaluate/${req.id}`); closeActionMenu(); }}
                                sx={{ fontSize: '0.8125rem', fontWeight: 600, gap: 1.25, py: 1.25, color: done ? 'var(--coop-success)' : 'var(--coop-text)' }}
                            >
                                <ClipboardCheck className={`w-4 h-4 ${done ? 'text-[var(--coop-success)]' : 'text-[var(--coop-primary)]'}`} />
                                {done ? 'ดูผลนิเทศ (เสร็จสิ้น)' : 'บันทึกผลนิเทศ'}
                            </MenuItem>
                        )
                    ].filter(Boolean);
                })()}
            </Menu>

            <Dialog
                open={appointmentDialog.open}
                onClose={closeAppointmentDialog}
                fullWidth
                maxWidth="sm"
                PaperProps={{
                    className: '!rounded-3xl !shadow-[0_24px_64px_-12px_rgba(76,29,149,0.25)]',
                    sx: { overflow: 'hidden', bgcolor: 'var(--coop-modal-bg)', border: '1px solid var(--coop-border)' }
                }}
            >
                <div aria-hidden="true" style={{ height: 3, background: '#4C1D95', flexShrink: 0 }} />
                <div aria-hidden="true" style={{ height: 2, background: '#EAB308', flexShrink: 0 }} />
                <div className="px-6 pt-5 pb-4 border-b border-[var(--coop-divider)] flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] flex items-center justify-center shrink-0">
                            <CalendarClock className="w-5 h-5 text-[var(--coop-primary)]" />
                        </div>
                        <div>
                            <h3 className="text-base font-bold text-[var(--coop-text)] m-0">กำหนดวันนิเทศ</h3>
                            <p className="text-[11px] text-[var(--coop-muted)] mt-0.5 m-0">เลือกอาจารย์ผู้นิเทศ วันที่ และรูปแบบการนิเทศ</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={closeAppointmentDialog}
                        className="w-8 h-8 rounded-full hover:bg-[var(--coop-surface-hover)] flex items-center justify-center text-[var(--coop-muted)] hover:text-[var(--coop-text-secondary)] transition cursor-pointer border-none bg-transparent"
                        aria-label="ปิด"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <DialogContent sx={{ px: 3, py: 2.5 }}>
                    <div className="space-y-4">
                        <div>
                            <label className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-1.5 flex items-center gap-2">
                                อาจารย์ผู้รับผิดชอบนิเทศ
                                {departmentAdvisors.find((a) => a.id === appointmentDialog.advisorId)?.isDepartmentHead && (
                                    <span className="text-[10px] font-semibold text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] rounded-full px-2 py-0.5">ประธานสาขา</span>
                                )}
                            </label>
                            <div className="relative">
                                <select
                                    value={appointmentDialog.advisorId}
                                    onChange={(event) => {
                                        const found = departmentAdvisors.find((a) => a.id === event.target.value);
                                        setAppointmentDialog((prev) => ({ ...prev, advisorId: event.target.value, advisorName: found?.name || '' }));
                                    }}
                                    className="w-full appearance-none h-11 pl-3.5 pr-10 text-base md:text-sm text-[var(--coop-text-secondary)] bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-400 transition cursor-pointer"
                                >
                                    <option value="">— เลือกอาจารย์ผู้นิเทศ —</option>
                                    {departmentAdvisors.map((adv) => (
                                        <option key={adv.id} value={adv.id}>
                                            {adv.name}{adv.isDepartmentHead ? ' (ประธานสาขา)' : ''}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown className="w-4 h-4 text-[var(--coop-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            </div>
                            <p className="text-[10px] text-[var(--coop-muted)] mt-1.5 m-0">กำหนดโดยประธานสาขาวิชา</p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="sm:col-span-2">
                                <VisitTimeFields
                                    form={appointmentDialog}
                                    onChange={(values) => setAppointmentDialog((prev) => ({ ...prev, ...values }))}
                                    minDate={internshipRange.min || undefined}
                                    maxDate={internshipRange.max || undefined}
                                />
                            </div>
                            <div>
                                <label className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-1.5 block">รูปแบบการนิเทศ</label>
                                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[var(--coop-surface-nested)] rounded-xl">
                                    {[
                                        { value: 'Online', icon: <Video className="w-4 h-4" /> },
                                        { value: 'Onsite', icon: <MapPin className="w-4 h-4" /> },
                                    ].map((opt) => (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            onClick={() => setAppointmentDialog((prev) => ({ ...prev, mode: opt.value }))}
                                            style={appointmentDialog.mode === opt.value ? { background: 'linear-gradient(135deg, #4C1D95 0%, #6D28D9 100%)', borderColor: 'var(--coop-warning)' } : undefined}
                                            className={`h-11 sm:h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer border ${
                                                appointmentDialog.mode === opt.value
                                                    ? 'text-white shadow-sm'
                                                    : 'bg-transparent border-transparent text-[var(--coop-muted)] hover:text-[var(--coop-text-secondary)]'
                                            }`}
                                        >
                                            {opt.icon}
                                            {opt.value}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <p className="text-[10px] text-[var(--coop-warning)] bg-[var(--coop-warning-bg)] border border-[var(--coop-warning-border)] rounded-lg px-2.5 py-1.5 -mt-1.5 mb-0">
                            โปรดระบุวันที่นิเทศให้ตรงกับวันที่ในเอกสารราชการ/หนังสือนิเทศ
                            {internshipRange.min && internshipRange.max && ` (ช่วงฝึกงาน ${formatDate(internshipRange.min)} – ${formatDate(internshipRange.max)})`}
                        </p>

                        <div>
                            <label className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-1.5 block">หมายเหตุ</label>
                            <textarea
                                value={appointmentDialog.note}
                                onChange={(event) => setAppointmentDialog((prev) => ({ ...prev, note: event.target.value }))}
                                placeholder="รายละเอียดเพิ่มเติม เช่น ลิงก์ประชุม หรือสถานที่นัดหมาย..."
                                className="w-full box-border rounded-xl border border-[var(--coop-border)] p-3 text-base md:text-sm placeholder:text-[var(--coop-muted)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-400 resize-none h-20 text-[var(--coop-text-secondary)] bg-[var(--coop-surface-nested)] focus:bg-[var(--coop-surface)] transition"
                            />
                        </div>

                    </div>
                </DialogContent>

                <div className="px-6 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-[var(--coop-primary-soft-border)]">
                    <ModalActions className="!pt-0 !mt-0 !border-0 w-full">
                        <ModalCancelButton onClick={closeAppointmentDialog}>ยกเลิก</ModalCancelButton>
                        <ModalConfirmButton tone="confirm" onClick={saveAppointment}>บันทึกการนัดหมาย</ModalConfirmButton>
                    </ModalActions>
                </div>
            </Dialog>

            {/* Modal จัดการและแนบเอกสารนิเทศแยกต่างหาก (Separate Document Attachment Modal) */}
            <Dialog
                open={docModal.open}
                onClose={closeDocModal}
                fullWidth
                maxWidth="sm"
                PaperProps={{
                    className: '!rounded-3xl !shadow-[0_24px_64px_-12px_rgba(76,29,149,0.25)]',
                    sx: { overflow: 'hidden', bgcolor: 'var(--coop-modal-bg)', border: '1px solid var(--coop-border)' }
                }}
            >
                <div aria-hidden="true" style={{ height: 3, background: '#4C1D95', flexShrink: 0 }} />
                <div aria-hidden="true" style={{ height: 2, background: '#EAB308', flexShrink: 0 }} />
                <div className="px-6 pt-5 pb-4 border-b border-[var(--coop-divider)] flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] flex items-center justify-center shrink-0 shadow-sm">
                            <FileText className="w-5 h-5 text-[var(--coop-primary)]" />
                        </div>
                        <div>
                            <h3 className="text-base font-bold text-[var(--coop-text)] m-0">แนบเอกสารนิเทศงาน</h3>
                            <p className="text-xs text-[var(--coop-muted)] mt-0.5 m-0">
                                จัดการเอกสารสำหรับ {docModal.request?.studentName || '-'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={closeDocModal}
                        className="w-8 h-8 rounded-full hover:bg-[var(--coop-surface-hover)] flex items-center justify-center text-[var(--coop-muted)] hover:text-[var(--coop-text-secondary)] transition cursor-pointer border-none bg-transparent"
                        aria-label="ปิด"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <DialogContent sx={{ px: 3, py: 2.5 }}>
                    <div className="space-y-4">
                        {/* รายการเอกสารที่แนบไว้แล้ว */}
                        <div>
                            <label className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">
                                เอกสารที่แนบไว้แล้ว ({docModal.request?.supervisionAppointment?.documents?.length || 0})
                            </label>
                            {(!docModal.request?.supervisionAppointment?.documents || docModal.request.supervisionAppointment.documents.length === 0) ? (
                                <div className="text-center py-4 bg-[var(--coop-surface-nested)] border border-dashed border-[var(--coop-border)] rounded-xl text-[var(--coop-muted)] text-xs">
                                    ยังไม่มีเอกสารนิเทศที่แนบไว้
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {docModal.request.supervisionAppointment.documents.map((doc) => (
                                        <div
                                            key={doc.id || doc.url}
                                            className="flex items-center justify-between p-3 bg-[var(--coop-surface)] border border-[var(--coop-border)] rounded-xl shadow-xs gap-3"
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <div className="w-8 h-8 rounded-lg bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center shrink-0">
                                                    <FileText className="w-4 h-4" />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-sm font-semibold text-[var(--coop-text)] truncate m-0">{doc.name || 'เอกสารนิเทศ'}</p>
                                                    <p className="text-[11px] text-[var(--coop-muted)] m-0">
                                                        {doc.uploadedAt ? new Date(doc.uploadedAt).toLocaleDateString('th-TH') : ''}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                <a
                                                    href={getUploadUrl(doc.url)}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="w-8 h-8 rounded-lg hover:bg-[var(--coop-surface-hover)] flex items-center justify-center text-[var(--coop-muted)] hover:text-[var(--coop-primary)] transition"
                                                    title="เปิดดูเอกสาร"
                                                >
                                                    <ExternalLink className="w-4 h-4" />
                                                </a>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteDoc(doc.id)}
                                                    className="w-8 h-8 rounded-lg hover:bg-[var(--coop-danger-bg)] flex items-center justify-center text-[var(--coop-muted)] hover:text-[var(--coop-danger)] transition cursor-pointer border-none bg-transparent"
                                                    title="ลบเอกสาร"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* กล่องแนบเอกสารใหม่ */}
                        <div className="pt-3 border-t border-[var(--coop-border)]">
                            <label className="text-xs font-semibold text-[var(--coop-text-secondary)] mb-2 block">
                                แนบเอกสารใหม่ (PDF/PNG/JPG ≤ 10MB)
                            </label>

                            {docModal.error && (
                                <div className="mb-3 text-xs text-[var(--coop-danger)] bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] rounded-xl p-2.5">
                                    {docModal.error}
                                </div>
                            )}

                            <div className="space-y-3">
                                <div>
                                    <input
                                        type="text"
                                        value={docModal.docName}
                                        onChange={(e) => setDocModal((prev) => ({ ...prev, docName: e.target.value }))}
                                        placeholder="ชื่อเอกสาร (เช่น หนังสือนิเทศก์, กำหนดการนัดหมาย)..."
                                        className="w-full box-border h-11 px-3.5 text-base md:text-sm text-[var(--coop-text-secondary)] bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-400 transition"
                                    />
                                </div>

                                <div className="border-2 border-dashed border-[var(--coop-primary-soft-border)] hover:border-violet-400 bg-[var(--coop-primary-soft)] rounded-2xl p-4 text-center transition cursor-pointer relative">
                                    <input
                                        type="file"
                                        accept=".pdf,image/png,image/jpeg,image/jpg"
                                        onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            if (f) {
                                                setDocModal((prev) => ({
                                                    ...prev,
                                                    file: f,
                                                    docName: prev.docName || f.name.replace(/\.[^/.]+$/, ''),
                                                    error: ''
                                                }));
                                            }
                                        }}
                                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                    />
                                    <div className="flex flex-col items-center gap-1.5 pointer-events-none">
                                        <div className="w-10 h-10 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center">
                                            <Upload className="w-5 h-5" />
                                        </div>
                                        <span className="text-xs font-semibold text-[var(--coop-text-secondary)]">
                                            {docModal.file ? docModal.file.name : 'คลิกหรือลากไฟล์เอกสารมาวางที่นี่'}
                                        </span>
                                        <span className="text-[10px] text-[var(--coop-muted)]">
                                            รองรับไฟล์ PDF, PNG, JPG ขนาดไม่เกิน 10MB
                                        </span>
                                    </div>
                                </div>

                                {docModal.file && (
                                    <button
                                        type="button"
                                        onClick={handleUploadDoc}
                                        disabled={docModal.submitting}
                                        style={{ background: 'linear-gradient(135deg, #6D28D9 0%, #7C3AED 100%)' }}
                                        className="w-full min-h-[44px] px-6 rounded-xl text-white text-sm font-semibold shadow-[0_4px_14px_rgba(124,58,237,0.3)] transition cursor-pointer border-none flex items-center justify-center gap-2"
                                    >
                                        <Upload className="w-4 h-4" />
                                        <span>{docModal.submitting ? 'กำลังอัปโหลด...' : 'บันทึกเอกสารนิเทศ'}</span>
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </DialogContent>

                <div className="px-6 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-[var(--coop-primary-soft-border)] flex justify-end">
                    <button
                        type="button"
                        onClick={closeDocModal}
                        className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface-nested)] hover:bg-[var(--coop-surface-hover)] text-[var(--coop-text-secondary)] text-sm font-semibold transition cursor-pointer"
                    >
                        ปิดหน้าต่าง
                    </button>
                </div>
            </Dialog>

            <Snackbar
                open={toast.open}
                autoHideDuration={3000}
                onClose={() => setToast((prev) => ({ ...prev, open: false }))}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            >
                <Alert onClose={() => setToast((prev) => ({ ...prev, open: false }))} severity={toast.severity} variant="filled">
                    {toast.message}
                </Alert>
            </Snackbar>
        </>
    );
};

export default AdvisorSupervisionPage;
