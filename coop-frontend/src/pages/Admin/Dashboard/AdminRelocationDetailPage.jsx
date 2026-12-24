import { ModalActions, ModalCancelButton, ModalConfirmButton } from '../../../components/ModalActions';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../../../api/axios';
import {
    Alert, Dialog, DialogContent, Snackbar, TextField,
} from '@mui/material';
import {
    ArrowLeft, ArrowRight, Building2, Calendar, Check, CheckCircle2, Clock3, Copy, Download, FileText, FileSignature,
    FileCheck, Loader2, Mail, MapPin, Paperclip, QrCode, Send, User, Upload, XCircle,
} from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import './AdminDashboardPage.css';
import RelocationStepper, { RELOCATION_STATUS_LABEL } from '../../../components/RelocationStepper';
import PageHeader from '../../../components/PageHeader';
import SignaturePad from '../../../components/SignaturePad';
import { getUploadUrl } from '../../../utils/fileUrl';
import { downloadFileSmart } from '../../../utils/documentViewer';
import { isOffice } from '../../../utils/roles';

const fileUrl = getUploadUrl;

const statusColor = (status) =>
    status === 'rejected' ? 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border-[var(--coop-danger-border)]'
    : status === 'completed' ? 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border-[var(--coop-success-border)]'
    : 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border-[var(--coop-primary-soft-border)]';

const InfoRow = ({ label, children }) => (
    <div>
        <p className="text-[11px] font-semibold text-[var(--coop-muted)] m-0">{label}</p>
        <p className="text-sm text-[var(--coop-text)] m-0 mt-0.5 break-words">{children || '-'}</p>
    </div>
);

// หน้ารายละเอียดคำร้องเปลี่ยนสถานที่ฝึกงาน (admin) — ดูข้อมูลเต็ม + ดำเนินการทีละขั้น
const AdminRelocationDetailPage = () => {
    const navigate = useNavigate();
    const { id } = useParams();
    const [item, setItem] = useState(null);
    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [uploadDialog, setUploadDialog] = useState({ open: false, item: null, endpoint: '', title: '', fileName: '', dataUrl: '', comment: '', startDate: '', endDate: '', deliveryMethod: 'student_delivery', recipientEmail: '' });
    const [rejectDialog, setRejectDialog] = useState({ open: false, item: null, comment: '' });
    const [deanDialog, setDeanDialog] = useState({ open: false, item: null, decision: 'allow', signature: '', comment: '' });
    const [deanQr, setDeanQr] = useState({ open: false, link: '', copied: false });
    const [showPhoto, setShowPhoto] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });

    const load = () => {
        api.get('/relocations')
            .then((res) => {
                const rows = res.data?.data || [];
                const found = rows.find((r) => String(r.id) === String(id));
                if (found) setItem(found); else setNotFound(true);
            })
            .catch(() => setNotFound(true))
            .finally(() => setLoading(false));
    };

    useEffect(() => {
        const userStr = localStorage.getItem('user');
        if (!userStr) { navigate('/login?next=' + encodeURIComponent((window.location.pathname + window.location.search).replace(/^\/coop/, '') || '/')); return; }
        const user = JSON.parse(userStr);
        if (!isOffice(user.role)) { navigate('/dashboard'); return; }
        load();
    }, [navigate, id]);

    const callApi = async (method, url, body, okMsg) => {
        setSubmitting(true);
        try {
            const res = await api[method](url, body);
            setToast({ open: true, message: okMsg, severity: 'success' });
            load();
            return res.data || true;
        } catch (e) {
            setToast({ open: true, message: e.response?.data?.message || 'ดำเนินการไม่สำเร็จ', severity: 'error' });
            return false;
        } finally {
            setSubmitting(false);
        }
    };

    const submitDean = async () => {
        const { item: it, decision, signature, comment } = deanDialog;
        if (!signature) {
            setToast({ open: true, message: 'กรุณาลงลายมือชื่อดิจิทัล (คณบดี/ผู้บันทึกแทน)', severity: 'warning' });
            return;
        }
        const ok = await callApi('patch', `/relocations/${it.id}/admin-approve`,
            { decision, dean_signature_data_url: signature, comment },
            decision === 'allow' ? 'คณบดีอนุญาตแล้ว — พร้อมออกหนังสือขอความอนุเคราะห์' : 'บันทึกผลไม่อนุญาตแล้ว');
        if (ok) setDeanDialog({ open: false, item: null, decision: 'allow', signature: '', comment: '' });
    };

    const adminReject = async () => {
        if (!rejectDialog.comment.trim()) {
            setToast({ open: true, message: 'กรุณาระบุเหตุผลที่ตีกลับ', severity: 'warning' });
            return;
        }
        const ok = await callApi('patch', `/relocations/${rejectDialog.item.id}/admin-reject`, { comment: rejectDialog.comment }, 'ตีกลับคำร้องแล้ว');
        if (ok) setRejectDialog({ open: false, item: null, comment: '' });
    };

    // สร้างลิงก์/QR ให้คณบดีลงนามพิจารณาเอง (one-time)
    const openDeanQr = async (r) => {
        try {
            const res = await api.post(`/relocations/${r.id}/dean-link`);
            const token = res?.data?.data?.token;
            if (token) setDeanQr({ open: true, copied: false, kind: 'dean', link: `${window.location.origin}/coop/public/relocation-dean/${token}` });
        } catch (e) {
            setToast({ open: true, message: e.response?.data?.message || 'สร้างลิงก์คณบดีไม่สำเร็จ', severity: 'error' });
        }
    };

    // ลิงก์/QR ให้สถานประกอบการใหม่ตอบรับ (one-time)
    const openAcceptanceQr = async (r) => {
        try {
            const res = await api.get(`/relocations/${r.id}/acceptance-link`);
            const token = res?.data?.data?.token;
            if (token) setDeanQr({ open: true, copied: false, kind: 'acceptance', link: `${window.location.origin}/coop/public/company-acceptance/${token}` });
        } catch (e) {
            setToast({ open: true, message: e.response?.data?.message || 'สร้างลิงก์ตอบรับไม่สำเร็จ', severity: 'error' });
        }
    };

    // ช่วงวันฝึกงาน — บังคับก่อนออกหนังสือขอความอนุเคราะห์/ส่งตัว
    const NEEDS_DATES = ['request-letter', 'dispatch-letter'];
    const toISODate = (v) => {
        if (!v) return '';
        const d = new Date(v);
        return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
    };
    // นับวันทำการ จันทร์–เสาร์ (หักอาทิตย์) — ตรงกับ backend
    const countWorkDays = (s, e) => {
        if (!s || !e) return 0;
        let d = new Date(`${s}T00:00:00`); const end = new Date(`${e}T00:00:00`); let n = 0;
        while (d <= end) { if (d.getDay() !== 0) n += 1; d.setDate(d.getDate() + 1); }
        return n;
    };

    // ดึงอีเมลแรกจากข้อความผู้ประสานงาน/พี่เลี้ยง ไว้ prefill ช่องปลายทางอีเมล
    const extractEmail = (text) => (/[\w.+-]+@[\w-]+\.[\w.]+/.exec(text || '') || [null])[0];

    const openUpload = (it, endpoint, title) =>
        setUploadDialog({
            open: true, item: it, endpoint, title, fileName: '', dataUrl: '', comment: '',
            startDate: toISODate(it.new_start_date), endDate: toISODate(it.new_end_date),
            deliveryMethod: it.dispatch_method || 'student_delivery',
            recipientEmail: it.mentor_email || extractEmail(it.new_company_contact) || ''
        });

    const submitUpload = async () => {
        const { item: it, endpoint, fileName, dataUrl, comment, startDate, endDate, deliveryMethod, recipientEmail } = uploadDialog;
        if (!dataUrl) { setToast({ open: true, message: 'กรุณาแนบไฟล์เอกสาร (PDF/PNG/JPG ≤10MB)', severity: 'warning' }); return; }
        const needsDates = NEEDS_DATES.includes(endpoint);
        if (needsDates && (!startDate || !endDate)) {
            setToast({ open: true, message: 'กรุณาระบุวันที่เริ่มและสิ้นสุดการฝึกงาน ณ สถานประกอบการใหม่', severity: 'warning' }); return;
        }
        if (needsDates && endDate < startDate) {
            setToast({ open: true, message: 'วันสิ้นสุดการฝึกงานต้องไม่ก่อนวันเริ่มต้น', severity: 'warning' }); return;
        }
        const isRequestLetter = endpoint === 'request-letter';
        if (isRequestLetter && deliveryMethod === 'admin_email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
            setToast({ open: true, message: 'กรุณาระบุอีเมลปลายทางของสถานประกอบการใหม่ให้ถูกต้อง', severity: 'warning' }); return;
        }
        const res2 = await callApi('patch', `/relocations/${it.id}/${endpoint}`,
            { file_name: fileName, file_data_url: dataUrl, comment,
              ...(needsDates ? { new_start_date: startDate, new_end_date: endDate } : {}),
              ...(isRequestLetter ? { dispatch_method: deliveryMethod, recipient_email: recipientEmail } : {}) },
            `${uploadDialog.title} เรียบร้อย`);
        const ok = !!res2;
        // หลังออกหนังสือขอความอนุเคราะห์ → เด้ง QR ลิงก์ตอบรับของที่ใหม่ทันที (เฉพาะโหมดให้ นศ. ส่งต่อ — โหมดอีเมลส่งลิงก์ไปทางเมลแล้ว)
        if (ok && endpoint === 'request-letter' && deliveryMethod === 'student_delivery' && res2?.data?.acceptance_token) {
            setDeanQr({ open: true, copied: false, kind: 'acceptance', link: `${window.location.origin}/coop/public/company-acceptance/${res2.data.acceptance_token}` });
        }
        if (ok) setUploadDialog({ open: false, item: null, endpoint: '', title: '', fileName: '', dataUrl: '', comment: '', startDate: '', endDate: '', deliveryMethod: 'student_delivery', recipientEmail: '' });
    };

    const onPickFile = (file) => {
        if (!file) return;
        if (!/\.(pdf|png|jpe?g)$/i.test(file.name) || file.size > 10 * 1024 * 1024) {
            setToast({ open: true, message: 'รองรับ PDF/PNG/JPG ≤ 10MB', severity: 'warning' });
            return;
        }
        const reader = new FileReader();
        reader.onload = () => setUploadDialog((p) => ({ ...p, fileName: file.name, dataUrl: reader.result }));
        reader.readAsDataURL(file);
    };

    // ปุ่ม action ตามสถานะ — เหมือนหน้ารายการ แต่ใหญ่กดง่าย
    const renderActions = (r) => {
        // Clean Violet theme — สูง 48px (h-12) เต็มความกว้าง แตะง่ายบนมือถือ
        const btn = 'w-full inline-flex items-center justify-center gap-2 px-4 h-12 rounded-xl text-sm font-semibold cursor-pointer transition-all disabled:opacity-50';
        const btnPrimary = `${btn} bg-violet-600 hover:bg-violet-700 active:bg-violet-800 text-white shadow-xs border-0`;
        const btnTool = `${btn} bg-[var(--coop-primary-soft)] hover:bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]`;
        const btnReject = `${btn} bg-[var(--coop-surface)] hover:bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)]`;
        switch (r.status) {
            case 'advisor_approved_waiting_admin':
                return (
                    <>
                        {/* ลำดับ: ปุ่มหลัก → เครื่องมือ → ตีกลับล่างสุด */}
                        <button type="button" onClick={() => setDeanDialog({ open: true, item: r, decision: 'allow', signature: '', comment: '' })} disabled={submitting} className={btnPrimary}>
                            <CheckCircle2 style={{ width: 15, height: 15 }} /> เสนอคณบดีพิจารณา
                        </button>
                        <button type="button" onClick={() => openDeanQr(r)} disabled={submitting} title="สร้างลิงก์/QR ส่งให้คณบดีลงนามเอง" className={btnTool}>
                            <QrCode style={{ width: 15, height: 15 }} /> ลิงก์ / QR ลงนาม (คณบดี)
                        </button>
                        <button type="button" onClick={() => setRejectDialog({ open: true, item: r, comment: '' })} disabled={submitting} className={btnReject}>
                            <XCircle style={{ width: 15, height: 15 }} /> ตีกลับ
                        </button>
                    </>
                );
            case 'admin_approved_generating_request_letter':
                return (
                    <button type="button" onClick={() => openUpload(r, 'request-letter', 'ออกหนังสือขอความอนุเคราะห์ (ที่ใหม่)')} disabled={submitting} className={btnPrimary}>
                        <FileSignature style={{ width: 15, height: 15 }} /> ออกหนังสือขอความอนุเคราะห์
                    </button>
                );
            case 'waiting_company_acceptance':
                return (
                    <>
                        <button type="button" onClick={() => openUpload(r, 'acceptance', 'บันทึกการตอบรับจากสถานประกอบการใหม่')} disabled={submitting} className={btnPrimary}>
                            <FileCheck style={{ width: 15, height: 15 }} /> บันทึกผลตอบรับจากสถานประกอบการ
                        </button>
                        <button type="button" onClick={() => openAcceptanceQr(r)} disabled={submitting} title="สร้างลิงก์/QR ส่งให้สถานประกอบการใหม่ตอบรับออนไลน์" className={btnTool}>
                            <QrCode style={{ width: 15, height: 15 }} /> ลิงก์ / QR ตอบรับ (ที่ใหม่)
                        </button>
                    </>
                );
            case 'company_accepted_generating_dispatch_letter':
                return (
                    <button type="button" onClick={() => openUpload(r, 'dispatch-letter', 'ออกหนังสือส่งตัวฉบับใหม่')} disabled={submitting} className={btnPrimary}>
                        <FileSignature style={{ width: 15, height: 15 }} /> ออกหนังสือส่งตัวใหม่
                    </button>
                );
            default:
                return <span className="text-xs text-[var(--coop-muted)]">ไม่มีดำเนินการที่ต้องทำในขั้นตอนนี้</span>;
        }
    };

    const docLink = (url, label) => url ? (
        <span key={label} className="inline-flex items-stretch rounded-xl overflow-hidden border border-[var(--coop-primary-soft-border)] shadow-2xs">
            <a href={fileUrl(url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-4 h-11 text-xs font-semibold bg-[var(--coop-primary-soft)] hover:bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] no-underline transition-colors">
                <FileText style={{ width: 14, height: 14 }} /> {label}
            </a>
            <button
                type="button"
                title="ดาวน์โหลด"
                onClick={() => downloadFileSmart(fileUrl(url), `${label}${(url.match(/\.[a-z]+$/i) || ['.pdf'])[0]}`)}
                className="inline-flex items-center px-3.5 h-11 bg-[var(--coop-surface)] hover:bg-violet-600 text-[var(--coop-primary)] hover:text-white border-0 border-l border-[var(--coop-primary-soft-border)] transition-colors cursor-pointer"
            >
                <Download style={{ width: 14, height: 14 }} />
            </button>
        </span>
    ) : null;

    const r = item;
    const avatarSrc = r?.student_avatar
        ? (/^https?:|^data:/.test(r.student_avatar) ? r.student_avatar : fileUrl(r.student_avatar))
        : '';
    const hasActions = r && ['advisor_approved_waiting_admin', 'admin_approved_generating_request_letter', 'waiting_company_acceptance', 'company_accepted_generating_dispatch_letter'].includes(r.status);

    return (
        <>

            <main className="admin-main">
                <div className="max-w-7xl mx-auto w-full">
                    <Link to="/admin-dashboard/relocations" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--coop-muted)] no-underline hover:text-[var(--coop-primary)] transition mb-4">
                        <ArrowLeft style={{ width: 14, height: 14 }} /> กลับไปหน้ารายการคำร้อง
                    </Link>

                    {loading ? (
                        <div className="flex items-center justify-center py-16 text-[var(--coop-muted)] text-sm gap-2">
                            <Loader2 className="w-4 h-4 animate-spin" /> กำลังโหลดข้อมูล...
                        </div>
                    ) : notFound || !r ? (
                        <div className="bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] p-10 text-center">
                            <p className="text-[var(--coop-muted)] text-sm m-0">ไม่พบคำร้องขอเปลี่ยนสถานที่ฝึกงานหมายเลข #{id}</p>
                            <Link to="/admin-dashboard/relocations" className="text-xs font-semibold text-[var(--coop-primary)] no-underline hover:underline mt-2 inline-block">กลับไปหน้ารายการ</Link>
                        </div>
                    ) : (
                        <>
                            {/* Header: เลขคำร้อง + วันยื่น + สถานะ */}
                            <PageHeader
                                icon={FileText}
                                title={`คำร้องขอเปลี่ยนสถานที่ฝึกงาน #${r.id}`}
                                subtitle={`ยื่นเมื่อ ${new Date(r.created_at).toLocaleString('th-TH')}`}
                                right={
                                    <span className={`text-[11px] font-bold px-3 py-1.5 rounded-full border ${statusColor(r.status)}`}>
                                        {RELOCATION_STATUS_LABEL[r.status] || r.status}
                                    </span>
                                }
                            />

                            <div className="space-y-4 pb-24 md:pb-4">
                                {/* 1. ข้อมูลนักศึกษา */}
                                <section className="bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] p-4 sm:p-5 shadow-sm">
                                    <h2 className="text-sm font-bold text-[var(--coop-text)] m-0 mb-3 flex items-center gap-2">
                                        <User style={{ width: 15, height: 15 }} className="text-[var(--coop-primary)]" /> ข้อมูลนักศึกษา
                                    </h2>
                                    <div className="flex items-start gap-4">
                                        <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3">
                                            <InfoRow label="ชื่อ-นามสกุล">{r.studentName}</InfoRow>
                                            <InfoRow label="รหัสนักศึกษา">{r.student_id}</InfoRow>
                                            <InfoRow label="สาขาวิชา">{r.department}</InfoRow>
                                            <InfoRow label="ตำแหน่งที่ฝึก">{r.old_position}</InfoRow>
                                        </div>
                                        {/* รูปถ่ายนักศึกษา */}
                                        <div className="shrink-0 self-start">
                                            <div className={`w-[76px] h-[101px] sm:w-28 sm:h-[149px] rounded-2xl overflow-hidden border-2 border-[var(--coop-border)] shadow-sm bg-[var(--coop-surface-nested)] flex items-center justify-center ${avatarSrc ? 'cursor-zoom-in hover:border-[var(--coop-primary-soft-border)] transition' : ''}`}
                                                onClick={() => avatarSrc && setShowPhoto(true)}
                                                role={avatarSrc ? 'button' : undefined}
                                                aria-label={avatarSrc ? 'ขยายรูปนักศึกษา' : undefined}>
                                                {avatarSrc ? (
                                                    <img src={avatarSrc} alt={r.studentName} className="w-full h-full object-cover" />
                                                ) : (
                                                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-[var(--coop-primary-soft)] to-[var(--coop-surface-nested)] text-[var(--coop-primary)]">
                                                        <User style={{ width: 26, height: 26 }} />
                                                        <span className="text-base font-bold mt-0.5">{(r.studentName || '').trim().charAt(0) || '?'}</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </section>

                                {/* 2. เปรียบเทียบสถานที่เดิม vs ใหม่ */}
                                <section className="bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] p-4 sm:p-5 shadow-sm">
                                    <h2 className="text-sm font-bold text-[var(--coop-text)] m-0 mb-3 flex items-center gap-2">
                                        <Building2 style={{ width: 15, height: 15 }} className="text-[var(--coop-primary)]" /> เปรียบเทียบสถานที่ฝึกงาน
                                    </h2>
                                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
                                        <div className="rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface-nested)] p-3.5">
                                            <p className="text-[10px] font-bold text-[var(--coop-muted)] uppercase tracking-wide m-0">สถานที่เดิม</p>
                                            <p className="text-sm font-bold text-[var(--coop-text)] m-0 mt-1">{r.old_company || '-'}</p>
                                            <p className="text-xs text-[var(--coop-muted)] m-0 mt-1.5">ฝึกสะสม {r.days_trained} วัน • คงเหลือ {r.days_remaining} วัน</p>
                                        </div>
                                        <div className="flex sm:flex-col items-center justify-center text-[var(--coop-primary)]">
                                            <ArrowRight style={{ width: 20, height: 20 }} className="rotate-90 sm:rotate-0" />
                                        </div>
                                        <div className="rounded-xl border border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] p-3.5">
                                            <p className="text-[10px] font-bold text-[var(--coop-primary)] uppercase tracking-wide m-0">สถานที่ใหม่</p>
                                            <p className="text-sm font-bold text-[var(--coop-primary)] m-0 mt-1">{r.new_company_name}</p>
                                            <div className="mt-2 space-y-1.5 text-xs text-[var(--coop-text-secondary)]">
                                                <p className="m-0 flex items-start gap-1.5"><MapPin style={{ width: 12, height: 12 }} className="shrink-0 mt-0.5 text-[var(--coop-muted)]" />{r.new_company_address || '-'}</p>
                                                <p className="m-0">หัวหน้าหน่วยงาน: {r.mentor_name || r.new_company_contact || '-'}{r.mentor_position ? ` (${r.mentor_position})` : ''}</p>
                                                {r.mentor_phone && <p className="m-0">โทร: {r.mentor_phone}</p>}
                                                {r.mentor_email && <p className="m-0 break-all">อีเมล: {r.mentor_email}</p>}
                                            </div>
                                        </div>
                                    </div>
                                </section>

                                {/* 3. เหตุผล + ลายเซ็นนักศึกษา + เอกสาร */}
                                <section className="bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] p-4 sm:p-5 shadow-sm">
                                    <h2 className="text-sm font-bold text-[var(--coop-text)] m-0 mb-3 flex items-center gap-2">
                                        <FileText style={{ width: 15, height: 15 }} className="text-[var(--coop-primary)]" /> เหตุผลและเอกสารแนบ
                                    </h2>
                                    <div className="rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] p-3.5 text-sm text-[var(--coop-text-secondary)] leading-relaxed">{r.reason || '-'}</div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                                        {r.student_signature && (
                                            <div>
                                                <p className="text-[10px] font-semibold text-[var(--coop-muted)] m-0 mb-1">ลายเซ็นนักศึกษา</p>
                                                <img src={r.student_signature} alt="ลายเซ็นนักศึกษา" className="coop-signature-ink w-full h-20 object-contain bg-transparent rounded-xl border border-[var(--coop-border)]" />
                                            </div>
                                        )}
                                        <div className="flex flex-wrap content-start gap-2">
                                            {docLink(r.return_letter_file, 'หนังสือส่งตัวกลับ (บริษัทเดิม)')}
                                            {docLink(r.new_request_letter_file, 'หนังสือขอความอนุเคราะห์')}
                                            {docLink(r.new_acceptance_letter_file, 'ใบตอบรับ (บริษัทใหม่)')}
                                            {docLink(r.acceptance_proof_file, r.acceptance_proof_name ? `เอกสารแนบตอบรับ: ${r.acceptance_proof_name}` : 'เอกสารแนบตอบรับ (บริษัทใหม่)')}
                                            {docLink(r.new_dispatch_letter_file, 'หนังสือส่งตัวฉบับใหม่')}
                                        </div>
                                    </div>
                                </section>

                                {/* 4. ประวัติการอนุมัติ / ลายเซ็นทุกฝ่าย */}
                                <section className="bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] p-4 sm:p-5 shadow-sm">
                                    <h2 className="text-sm font-bold text-[var(--coop-text)] m-0 mb-3 flex items-center gap-2">
                                        <CheckCircle2 style={{ width: 15, height: 15 }} className="text-[var(--coop-primary)]" /> ลำดับขั้นตอนและลายเซ็น
                                    </h2>
                                    <RelocationStepper status={r.status} />
                                    {(r.advisor_comment || r.admin_comment || r.company_signer_name) && (
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 text-xs">
                                            {r.company_signer_name && <div className="rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] p-3"><p className="font-semibold text-[var(--coop-muted)] m-0">ผู้ลงนามบริษัทเดิม</p><p className="text-[var(--coop-text-secondary)] m-0 mt-0.5">{r.company_signer_name}{r.company_signer_position ? ` (${r.company_signer_position})` : ''}</p></div>}
                                            {r.advisor_comment && <div className="rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] p-3"><p className="font-semibold text-[var(--coop-muted)] m-0">หมายเหตุอาจารย์</p><p className="text-[var(--coop-text-secondary)] m-0 mt-0.5">{r.advisor_comment}</p></div>}
                                            {r.admin_comment && <div className="rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] p-3"><p className="font-semibold text-[var(--coop-muted)] m-0">หมายเหตุคณบดี</p><p className="text-[var(--coop-text-secondary)] m-0 mt-0.5">{r.admin_comment}</p></div>}
                                        </div>
                                    )}
                                    {(r.company_signature || r.advisor_signature || r.dean_signature) && (
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-3">
                                            {[
                                                [`บริษัท${r.company_signer_name ? ` (${r.company_signer_name})` : ''}`, r.company_signature],
                                                ['อาจารย์ที่ปรึกษา', r.advisor_signature],
                                                [`คณบดี${r.dean_decision ? ` (${r.dean_decision === 'allow' ? 'อนุญาต' : 'ไม่อนุญาต'})` : ''}`, r.dean_signature]
                                            ].filter(([, sig]) => sig).map(([label, sig]) => (
                                                <div key={label}>
                                                    <p className="text-[10px] font-semibold text-[var(--coop-muted)] m-0 mb-1 truncate">ลายเซ็น{label}</p>
                                                    <img src={sig} alt={label} className="w-full h-16 object-contain bg-[var(--coop-surface)] rounded-xl border border-[var(--coop-border)]" />
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </section>

                                {/* 5. Action — desktop inline / mobile sticky bottom */}
                                {hasActions && (
                                    <section className="bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] p-4 sm:p-5 shadow-sm sticky bottom-2 md:static z-10">
                                        <h2 className="text-sm font-bold text-[var(--coop-text)] m-0 mb-3">ดำเนินการ</h2>
                                        <div className="flex flex-col space-y-2.5">{renderActions(r)}</div>
                                    </section>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </main>

            {/* Dialog เสนอคณบดีพิจารณา + ลงนาม */}
            <Dialog open={deanDialog.open} onClose={() => !submitting && setDeanDialog((p) => ({ ...p, open: false }))} fullWidth maxWidth="sm" PaperProps={{ className: '!rounded-3xl' }}>
                <DialogContent sx={{ px: 3, py: 3 }}>
                    <h3 className="text-base font-bold text-[var(--coop-text)] mt-0 mb-1">เสนอคณบดีพิจารณา / ลงนาม</h3>
                    <p className="text-xs text-[var(--coop-muted)] mb-3 m-0">{deanDialog.item?.studentName} → {deanDialog.item?.new_company_name}</p>

                    <div className="rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface-nested)] p-3 mb-3">
                        <p className="text-[10px] font-bold text-[var(--coop-muted)] mb-2">ลายเซ็นที่ผ่านการพิจารณาแล้ว</p>
                        <div className="grid grid-cols-3 gap-2">
                            {[
                                ['นักศึกษา', deanDialog.item?.student_signature],
                                [`บริษัท${deanDialog.item?.company_signer_name ? ` (${deanDialog.item.company_signer_name})` : ''}`, deanDialog.item?.company_signature],
                                ['อาจารย์ที่ปรึกษา', deanDialog.item?.advisor_signature]
                            ].filter(([, sig]) => sig).map(([label, sig]) => (
                                <div key={label}>
                                    <img src={sig} alt={label} className="w-full h-14 object-contain bg-[var(--coop-surface)] rounded-lg border border-[var(--coop-border)]" />
                                    <p className="text-[9px] text-[var(--coop-muted)] text-center mt-0.5 truncate">{label}</p>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="flex gap-2 mb-3">
                        {[['allow', 'อนุญาตให้เปลี่ยน'], ['deny', 'ไม่อนุญาตให้เปลี่ยน']].map(([val, label]) => (
                            <button key={val} type="button" onClick={() => setDeanDialog((p) => ({ ...p, decision: val }))}
                                className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer transition ${deanDialog.decision === val
                                    ? val === 'allow' ? 'bg-[var(--coop-success-solid)] text-white border-emerald-600' : 'bg-[var(--coop-danger-solid)] text-white border-red-600'
                                    : 'bg-[var(--coop-surface)] text-[var(--coop-muted)] border-[var(--coop-border)] hover:border-[var(--coop-border)]'}`}>
                                {label}
                            </button>
                        ))}
                    </div>

                    <div className="mb-3">
                        <p className="text-[11px] font-semibold text-[var(--coop-text-secondary)] mb-1">ลายมือชื่อคณบดี / ผู้บันทึกแทน *</p>
                        <SignaturePad height={120} onChange={(d) => setDeanDialog((p) => ({ ...p, signature: d || '' }))} />
                    </div>
                    <TextField fullWidth size="small" label="หมายเหตุ (ไม่บังคับ)" value={deanDialog.comment}
                        onChange={(e) => setDeanDialog((p) => ({ ...p, comment: e.target.value }))} />

                    <ModalActions className="!pt-0 !mt-4 !border-0">
                        <ModalCancelButton onClick={() => setDeanDialog((p) => ({ ...p, open: false }))} disabled={submitting}>ยกเลิก</ModalCancelButton>
                        <ModalConfirmButton
                            tone={deanDialog.decision === 'allow' ? 'approve' : 'danger'}
                            onClick={submitDean}
                            disabled={!deanDialog.signature}
                            loading={submitting}
                        >
                            {deanDialog.decision === 'allow' ? 'ลงนามอนุญาต' : 'ลงนามไม่อนุญาต'}
                        </ModalConfirmButton>
                    </ModalActions>
                </DialogContent>
            </Dialog>

            {/* Dialog แนบไฟล์แต่ละขั้น */}
            <Dialog open={uploadDialog.open} onClose={() => setUploadDialog((p) => ({ ...p, open: false }))} fullWidth maxWidth="xs" PaperProps={{ className: '!rounded-3xl' }}>
                <DialogContent sx={{ px: 3, py: 3 }}>
                    {/* Header — ไอคอนเอกสาร + ชื่อเรื่อง */}
                    <h3 className="text-base font-bold text-[var(--coop-text)] mt-0 mb-3 flex items-center gap-2">
                        <span className="w-8 h-8 rounded-xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] flex items-center justify-center flex-none">
                            <FileText className="w-4 h-4 text-[var(--coop-primary)]" />
                        </span>
                        {uploadDialog.title}
                    </h3>
                    {/* กล่องบริบท: สถานประกอบการใหม่ + นักศึกษา + วันคงเหลือ */}
                    <div className="bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] rounded-2xl p-3 text-xs space-y-1 mb-4">
                        <p className="m-0 text-[var(--coop-text-secondary)] flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5 text-[var(--coop-primary)] flex-none" /> สถานประกอบการใหม่: <strong className="text-[var(--coop-primary)] font-bold">{uploadDialog.item?.new_company_name || '-'}</strong></p>
                        <p className="m-0 text-[var(--coop-text-secondary)] flex items-center gap-1.5"><User className="w-3.5 h-3.5 text-[var(--coop-primary)] flex-none" /> นักศึกษา: <strong className="text-[var(--coop-text)]">{uploadDialog.item?.studentName || '-'}</strong>{uploadDialog.item?.student_id ? ` (${uploadDialog.item.student_id})` : ''}</p>
                        {typeof uploadDialog.item?.days_remaining === 'number' && (
                            <p className="m-0 text-[var(--coop-text-secondary)] flex items-center gap-1.5"><Clock3 className="w-3.5 h-3.5 text-[var(--coop-primary)] flex-none" /> ระยะเวลาคงเหลือ: <strong className="text-[var(--coop-text)]">{uploadDialog.item.days_remaining} วัน</strong></p>
                        )}
                    </div>
                    {/* ขั้นที่ 1: ช่วงวันฝึกงาน ณ ที่ใหม่ — บังคับก่อนออกหนังสือขอความอนุเคราะห์/ส่งตัว */}
                    {NEEDS_DATES.includes(uploadDialog.endpoint) && (
                        <div className="mb-3">
                            <p className="text-[11px] font-semibold text-[var(--coop-text-secondary)] m-0 mb-2 flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 text-[var(--coop-primary)]" /> กำหนดช่วงวันฝึกงาน ณ สถานประกอบการใหม่</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <TextField fullWidth size="small" type="date" label="วันที่เริ่มฝึกงานใหม่" required
                                    InputLabelProps={{ shrink: true }}
                                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px' } }}
                                    value={uploadDialog.startDate}
                                    onChange={(e) => setUploadDialog((p) => ({ ...p, startDate: e.target.value }))} />
                                <TextField fullWidth size="small" type="date" label="วันที่สิ้นสุดการฝึกงาน" required
                                    InputLabelProps={{ shrink: true }}
                                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px' } }}
                                    inputProps={{ min: uploadDialog.startDate || undefined }}
                                    value={uploadDialog.endDate}
                                    onChange={(e) => setUploadDialog((p) => ({ ...p, endDate: e.target.value }))} />
                            </div>
                            {uploadDialog.startDate && uploadDialog.endDate && uploadDialog.endDate >= uploadDialog.startDate && (
                                <p className="text-[11px] text-[var(--coop-primary)] m-0 mt-2 leading-relaxed">
                                    รวม <strong>{countWorkDays(uploadDialog.startDate, uploadDialog.endDate)} วันทำการ</strong>
                                    {' '}(จันทร์–เสาร์) ≈ <strong>{countWorkDays(uploadDialog.startDate, uploadDialog.endDate) * 8} ชั่วโมง</strong>
                                </p>
                            )}
                            {uploadDialog.startDate && uploadDialog.endDate && uploadDialog.endDate < uploadDialog.startDate && (
                                <p className="text-[11px] text-[var(--coop-danger)] font-semibold m-0 mt-2">วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น</p>
                            )}
                        </div>
                    )}
                    {/* ขั้น 1.5: วิธีนำส่งเอกสารถึงสถานประกอบการใหม่ — เฉพาะหนังสือขอความอนุเคราะห์ */}
                    {uploadDialog.endpoint === 'request-letter' && (
                        <div className="mb-3">
                            <p className="text-[11px] font-semibold text-[var(--coop-text-secondary)] m-0 mb-2 flex items-center gap-1.5">
                                <Send className="w-3.5 h-3.5 text-[var(--coop-primary)]" /> วิธีนำส่งหนังสือถึงสถานประกอบการใหม่
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {[
                                    { val: 'student_delivery', icon: User, title: 'นักศึกษานำส่งด้วยตนเอง', desc: 'นศ. ได้รับลิงก์ + ไฟล์ PDF ไปส่งต่อให้บริษัท' },
                                    { val: 'admin_email', icon: Mail, title: 'แอดมินส่งอีเมลทางการ', desc: 'ระบบส่งอีเมลพร้อมลิงก์ตอบรับถึงบริษัทโดยตรง' },
                                ].map((opt) => {
                                    const on = uploadDialog.deliveryMethod === opt.val;
                                    return (
                                        <button key={opt.val} type="button"
                                            onClick={() => setUploadDialog((p) => ({ ...p, deliveryMethod: opt.val }))}
                                            className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${on ? 'border-violet-400 bg-[var(--coop-primary-soft)] ring-1 ring-violet-200' : 'border-[var(--coop-border)] bg-[var(--coop-surface)] hover:border-[var(--coop-primary-soft-border)] hover:bg-[var(--coop-primary-soft)]'}`}>
                                            <span className={`flex items-center gap-1.5 text-xs font-bold ${on ? 'text-[var(--coop-primary)]' : 'text-[var(--coop-text-secondary)]'}`}>
                                                <opt.icon className={`w-3.5 h-3.5 ${on ? 'text-[var(--coop-primary)]' : 'text-[var(--coop-muted)]'}`} />
                                                {opt.title}
                                                {on && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--coop-primary)] ml-auto" />}
                                            </span>
                                            <span className="block text-[10px] text-[var(--coop-muted)] mt-1 leading-relaxed">{opt.desc}</span>
                                        </button>
                                    );
                                })}
                            </div>
                            {uploadDialog.deliveryMethod === 'admin_email' && (
                                <div className="mt-2.5">
                                    <TextField fullWidth size="small" type="email" label="อีเมลปลายทางสถานประกอบการใหม่" required
                                        placeholder="hr@company.com"
                                        InputLabelProps={{ shrink: true }}
                                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px' } }}
                                        value={uploadDialog.recipientEmail}
                                        onChange={(e) => setUploadDialog((p) => ({ ...p, recipientEmail: e.target.value }))} />
                                    <p className="text-[10px] text-[var(--coop-muted)] mt-1.5 m-0">ระบบจะส่งอีเมลทางการพร้อมลิงก์ตอบรับออนไลน์ (ใช้ได้ครั้งเดียว) ถึงอีเมลนี้ทันทีที่บันทึก</p>
                                </div>
                            )}
                        </div>
                    )}
                    {/* ขั้นที่ 2: แนบไฟล์เอกสาร (backend บังคับ) */}
                    <p className="text-[11px] font-semibold text-[var(--coop-text-secondary)] m-0 mb-2 flex items-center gap-1.5"><Paperclip className="w-3.5 h-3.5 text-[var(--coop-primary)]" /> แนบหนังสือฉบับลงนาม / เอกสารประกอบ <span className="text-[var(--coop-danger)]">*</span></p>
                    <label className={`flex flex-col items-center justify-center gap-1.5 border-2 border-dashed rounded-2xl p-4 text-center transition-all cursor-pointer ${uploadDialog.dataUrl ? 'border-[var(--coop-success-border)] bg-[var(--coop-success-bg)]' : 'border-[var(--coop-border)] hover:border-[var(--coop-primary-soft-border)] bg-[var(--coop-surface-nested)] hover:bg-[var(--coop-primary-soft)]'}`}>
                        <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={(e) => onPickFile(e.target.files?.[0])} />
                        {uploadDialog.dataUrl ? (
                            <><FileText style={{ width: 20, height: 20 }} className="text-[var(--coop-success)]" /><span className="text-[11px] font-semibold text-[var(--coop-success)] truncate max-w-[260px]">{uploadDialog.fileName}</span></>
                        ) : (
                            <>
                                <Upload style={{ width: 20, height: 20 }} className="text-[var(--coop-primary)]" />
                                <span className="text-xs font-medium text-[var(--coop-text-secondary)]">คลิกเพื่อเลือกไฟล์ หรือลากไฟล์มาวางที่นี่</span>
                                <span className="text-[10px] text-[var(--coop-muted)]">PDF, PNG, JPG (สูงสุด 10MB)</span>
                            </>
                        )}
                    </label>
                    {/* ขั้นที่ 3: หมายเหตุ */}
                    <div className="mt-3">
                        <TextField fullWidth size="small" multiline minRows={2}
                            placeholder="ระบุรายละเอียดเพิ่มเติมถึงสถานประกอบการ (ถ้ามี)..."
                            InputProps={{ sx: { borderRadius: '12px', fontSize: '12px' } }}
                            value={uploadDialog.comment}
                            onChange={(e) => setUploadDialog((p) => ({ ...p, comment: e.target.value }))} />
                    </div>
                    <ModalActions className="!pt-0 !mt-4 !border-0">
                        <ModalCancelButton onClick={() => setUploadDialog((p) => ({ ...p, open: false }))}>ยกเลิก</ModalCancelButton>
                        <ModalConfirmButton tone="confirm" onClick={submitUpload} disabled={!uploadDialog.dataUrl} loading={submitting}>
                            บันทึกและออกเอกสาร
                        </ModalConfirmButton>
                    </ModalActions>
                </DialogContent>
            </Dialog>

            {/* Dialog ตีกลับ */}
            <Dialog open={rejectDialog.open} onClose={() => setRejectDialog((p) => ({ ...p, open: false }))} fullWidth maxWidth="xs" PaperProps={{ className: '!rounded-3xl' }}>
                <DialogContent sx={{ px: 3, py: 3 }}>
                    <h3 className="text-base font-bold text-[var(--coop-text)] mt-0 mb-3">ตีกลับคำร้อง — ระบุเหตุผล</h3>
                    <TextField fullWidth multiline minRows={3} size="small" label="เหตุผล *" value={rejectDialog.comment}
                        onChange={(e) => setRejectDialog((p) => ({ ...p, comment: e.target.value }))} />
                    <ModalActions className="!pt-0 !mt-4 !border-0">
                        <ModalCancelButton onClick={() => setRejectDialog((p) => ({ ...p, open: false }))}>ยกเลิก</ModalCancelButton>
                        <ModalConfirmButton tone="danger" onClick={adminReject} loading={submitting}>ยืนยันตีกลับ</ModalConfirmButton>
                    </ModalActions>
                </DialogContent>
            </Dialog>

            {/* Dialog ลิงก์ + QR ให้คณบดีลงนาม */}
            <Dialog open={deanQr.open} onClose={() => setDeanQr({ open: false, link: '', copied: false })} fullWidth maxWidth="xs" PaperProps={{ className: '!rounded-3xl' }}>
                <DialogContent sx={{ px: 3, py: 3 }}>
                    <h3 className="text-base font-bold text-[var(--coop-text)] mt-0 mb-1 text-center">ลิงก์และ QR Code สำหรับการยินยอม/ลงนาม</h3>
                    <p className="text-xs text-[var(--coop-muted)] mb-3 m-0 text-center">
                        {item?.studentName}
                        <span className="block text-[10px] text-[var(--coop-muted)] mt-0.5">
                            {deanQr.kind === 'acceptance'
                                ? 'ส่งลิงก์ให้สถานประกอบการใหม่เปิดเพื่ออ่านหนังสือและลงนามตอบรับนักศึกษา'
                                : 'ให้คณบดี/ผู้มีอำนาจลงนามเปิดลิงก์เพื่อพิจารณาอนุญาตการเปลี่ยนแหล่งฝึก'}
                        </span>
                    </p>
                    <div className="flex justify-center">
                        <div className="bg-[var(--coop-surface)] p-3 rounded-2xl border border-[var(--coop-border)] shadow-sm">
                            <QRCodeCanvas id="relocation-dean-qr-canvas" value={deanQr.link} size={170} level="H" marginSize={1} />
                        </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface-nested)] px-3 py-2">
                        <p className="flex-1 text-[11px] text-[var(--coop-muted)] truncate m-0">{deanQr.link}</p>
                        <button type="button" aria-label="คัดลอกลิงก์" onClick={async () => {
                            try {
                                await navigator.clipboard.writeText(deanQr.link);
                                setDeanQr((p) => ({ ...p, copied: true }));
                                setTimeout(() => setDeanQr((p) => ({ ...p, copied: false })), 2500);
                            } catch { setToast({ open: true, message: 'ไม่สามารถคัดลอกลิงก์ได้', severity: 'error' }); }
                        }} className={`shrink-0 p-1.5 rounded-lg transition cursor-pointer border-none ${deanQr.copied ? 'text-[var(--coop-success)] bg-[var(--coop-success-bg)]' : 'text-[var(--coop-primary)] hover:bg-[var(--coop-primary-soft)] bg-transparent'}`}>
                            {deanQr.copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        </button>
                    </div>
                    <p className="text-[11px] text-[var(--coop-muted)] text-center mt-2 mb-0">
                        {deanQr.kind === 'acceptance'
                            ? 'ลิงก์ใช้งานได้ครั้งเดียว — เมื่อสถานประกอบการตอบรับแล้วจะใช้ซ้ำไม่ได้'
                            : 'ลิงก์ใช้งานได้ครั้งเดียว — เมื่อคณบดีลงนามพิจารณาแล้วจะใช้ซ้ำไม่ได้'}
                    </p>
                    <ModalActions className="!pt-0 !mt-4 !border-0">
                        <ModalCancelButton onClick={() => setDeanQr({ open: false, link: '', copied: false })}>ปิด</ModalCancelButton>
                        <ModalConfirmButton tone="confirm" onClick={() => {
                            const canvas = document.getElementById('relocation-dean-qr-canvas');
                            if (!canvas) return;
                            const a = document.createElement('a');
                            a.href = canvas.toDataURL('image/png');
                            a.download = `relocation-dean-qr-${item?.id}.png`;
                            a.click();
                        }}>
                            <Download className="w-3.5 h-3.5" /> ดาวน์โหลด QR Code
                        </ModalConfirmButton>
                    </ModalActions>
                </DialogContent>
            </Dialog>

            {/* Lightbox ดูรูปนักศึกษาขยาย */}
            {showPhoto && avatarSrc && (
                <div className="fixed inset-0 z-[60] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={() => setShowPhoto(false)}>
                    <div className="rounded-2xl overflow-hidden border-2 border-white/20 shadow-2xl bg-[#231142] max-w-[85vw]" onClick={(e) => e.stopPropagation()}>
                        <img src={avatarSrc} alt={r.studentName} className="max-h-[75vh] w-auto object-contain block" />
                        <p className="text-center text-[11px] text-slate-300 py-2 m-0 bg-[var(--coop-overlay)]">{r.studentName} • {r.student_id}</p>
                    </div>
                </div>
            )}

            <Snackbar open={toast.open} autoHideDuration={3000} onClose={() => setToast((p) => ({ ...p, open: false }))} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
                <Alert onClose={() => setToast((p) => ({ ...p, open: false }))} severity={toast.severity} variant="filled">{toast.message}</Alert>
            </Snackbar>
        </>
    );
};

export default AdminRelocationDetailPage;
