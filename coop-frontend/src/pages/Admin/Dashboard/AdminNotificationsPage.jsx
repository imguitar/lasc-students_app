import { useEffect, useState } from 'react';
import BackButton from '../../../components/BackButton';
import PageHeader from '../../../components/PageHeader';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../../api/axios';
import { openDocumentInNewTab, downloadDocument } from '../../../utils/documentViewer';
import {
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Eye,
  Building2,
  PenTool,
  Paperclip,
  Download,
  Send,
  CalendarDays,
  XCircle,
  Inbox,
} from 'lucide-react';
import './AdminDashboardPage.css';
import { isOffice, roleOf } from '../../../utils/roles';

const timeAgo = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'เมื่อสักครู่';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} ชั่วโมงที่แล้ว`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} วันที่แล้ว`;
  return date.toLocaleDateString('th-TH');
};

const formatDateTime = (dateStr) => {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
};

const formatDateThai = (dateStr) => {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('th-TH');
};

const openDataUrlInNewTab = (dataUrl, fileName = 'evidence.pdf') => {
  if (!dataUrl) return;
  openDocumentInNewTab(dataUrl);
};

const downloadDataUrl = (dataUrl, fileName = 'evidence.pdf') => {
  if (!dataUrl) return;
  downloadDocument(dataUrl, fileName);
};

const parseDispatchLetter = (raw) => {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const isAcceptedNotice = (notice) => {
  const text = `${notice?.title || ''} ${notice?.message || ''}`;
  return !text.includes('ปฏิเสธ');
};

const READ_FILTER_OPTIONS = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'unread', label: 'ยังไม่ได้อ่าน' },
  { value: 'read', label: 'อ่านแล้ว' },
];

const TYPE_FILTER_OPTIONS = [
  { value: 'all', label: 'ทุกประเภทการแจ้งเตือน' },
  { value: 'student_request', label: 'คำร้องฝึกงานของนักศึกษา' },
  { value: 'company', label: 'การตอบรับ / แบบประเมินสถานประกอบการ' },
  { value: 'advisor', label: 'การประเมินของอาจารย์นิเทศ' },
  { value: 'system', label: 'แจ้งเตือนระบบ / ข้อผิดพลาด' },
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

// จัดกลุ่ม type ของ notification เป็นหมวดใหญ่สำหรับตัวกรอง
const getNoticeCategory = (type) => {
  const t = String(type || '');
  if (t === 'company_response' || t === 'company_evaluation_submitted' || t.includes('company')) return 'company';
  if (t.includes('supervision') || t.includes('advisor')) return 'advisor';
  if (t.includes('request') || t.includes('student')) return 'student_request';
  return 'system';
};

const normDeptName = (s) => String(s || '').replace(/สาขาวิชา|สาขา/g, '').replace(/\s+/g, '');

const matchDeptFilter = (noticeDept, filterValue) => {
  if (filterValue === 'all') return true;
  const a = normDeptName(noticeDept);
  const b = normDeptName(filterValue);
  if (!a) return false;
  return a === b || a.includes(b) || b.includes(a);
};

const AdminNotificationsPage = () => {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [markingAll, setMarkingAll] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [requestLoading, setRequestLoading] = useState(false);
  const [pageError, setPageError] = useState('');
  const [replyText, setReplyText] = useState('');
  const [replies, setReplies] = useState({});

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const loadNotifications = async () => {
    try {
      const res = await api.get('/notifications', {
      });
      setNotifications(res.data?.data || []);
    } catch (err) {
      console.error('Failed to load notifications:', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (!userStr) {
      navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
      return;
    }
    const user = JSON.parse(userStr);
    if (!isOffice(roleOf(user))) {
      navigate('/dashboard');
      return;
    }
    loadNotifications();
  }, [navigate]);

  const markAsRead = async (noticeId) => {
    try {
      await api.patch(
        `/notifications/${noticeId}/read`
      );
    } catch (err) {
      console.error('Failed to mark notification read:', err.response?.data?.message || err.message);
    }
    setNotifications((prev) =>
      prev.map((item) => (item.id === noticeId ? { ...item, is_read: 1 } : item))
    );
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await api.patch(
        '/notifications/read-all'
      );
      setNotifications((prev) => prev.map((item) => ({ ...item, is_read: 1 })));
    } catch (err) {
      console.error('Failed to mark all as read:', err.response?.data?.message || err.message);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleSelectNotice = async (notice) => {
    setSelectedId(notice.id);
    setReplyText(replies[notice.id]?.[replies[notice.id].length - 1]?.draft || '');
    setSelectedRequest(null);
    setPageError('');
    if (!notice.is_read) markAsRead(notice.id);

    if (notice.request_id) {
      setRequestLoading(true);
      try {
        const res = await api.get(`/requests/${notice.request_id}`, {
        });
        setSelectedRequest(res.data?.data || null);
      } catch (err) {
        console.error('Failed to load request detail:', err.response?.data?.message || err.message);
      } finally {
        setRequestLoading(false);
      }
    }
  };

  const handleSendReply = (notice) => {
    const text = replyText.trim();
    if (!text) return;
    // จำลองการตอบกลับ — ไม่ได้ส่งอีเมลจริง
    setReplies((prev) => ({
      ...prev,
      [notice.id]: [
        ...(prev[notice.id] || []),
        { text, sentAt: new Date().toISOString() },
      ],
    }));
    setReplyText('');
  };

  const handleViewRequest = (notice) => {
    const link = notice.link || (notice.request_id ? `/dashboard/request/${notice.request_id}` : null);
    if (link) navigate(link);
  };

  const filtered = notifications.filter((n) => {
    if (filter === 'unread' && n.is_read) return false;
    if (filter === 'read' && !n.is_read) return false;
    if (typeFilter !== 'all' && getNoticeCategory(n.type) !== typeFilter) return false;
    if (!matchDeptFilter(n.department, deptFilter)) return false;
    return true;
  });

  const selectedNotice = notifications.find((n) => n.id === selectedId) || null;
  const details = selectedRequest?.details || {};
  const companyResponse = details.companyResponse || {};
  const dispatchLetter = parseDispatchLetter(selectedRequest?.dispatchLetter || details.dispatchLetter);
  const signatureUrl = details.signature || companyResponse.signature || null;
  const signerName = details.signerName || companyResponse.signerName || '';
  const signerPosition = details.signerPosition || companyResponse.signerPosition || '';
  const internshipStart = selectedRequest?.internship_start_date || details.startDate;
  const internshipEnd = selectedRequest?.internship_end_date || details.endDate;
  const isAccepted = selectedNotice ? isAcceptedNotice(selectedNotice) : true;

  return (
    <>

      <main className="admin-main max-w-full overflow-x-hidden">
        <div className="content-section px-3 sm:px-6">
          <PageHeader
            icon={Bell}
            title="ศูนย์แจ้งเตือนการตอบรับ"
            subtitle="จดหมายตอบรับจากสถานประกอบการและความเคลื่อนไหวของคำร้องทั้งหมด"
            right={
              <>
                {unreadCount > 0 && (
                  <span className="text-xs font-semibold text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] px-2.5 py-1 rounded-lg">
                    {unreadCount} ยังไม่ได้อ่าน
                  </span>
                )}
                <BackButton onClick={() => (selectedId && window.innerWidth < 768 ? setSelectedId(null) : navigate('/admin-dashboard'))} />
              </>
            }
          />

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2.5 mb-4">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-10 px-3.5 text-xs text-[var(--coop-text-secondary)] bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-500 transition cursor-pointer min-w-[200px]"
            >
              {TYPE_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-10 px-3.5 text-xs text-[var(--coop-text-secondary)] bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-500 transition cursor-pointer min-w-[190px]"
            >
              <option value="all">ทุกสาขาวิชา</option>
              {Object.values(DEPARTMENT_MAP).map((dept) => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="h-10 px-3.5 text-xs text-[var(--coop-text-secondary)] bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] rounded-xl focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-500 transition cursor-pointer min-w-[140px]"
            >
              {READ_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={markingAll || unreadCount === 0}
              className="h-10 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shadow-sm transition cursor-pointer border-0 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckCheck className="w-4 h-4" />
              อ่านทั้งหมดแล้ว
            </button>
          </div>

          {pageError && (
            <div className="mb-4 rounded-xl bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] px-4 py-3 text-xs text-[var(--coop-danger)] font-medium">
              {pageError}
            </div>
          )}

          {/* Inbox Layout */}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 w-full">
              <Loader2 className="w-8 h-8 text-[var(--coop-primary)] animate-spin stroke-[2.2]" />
              <p className="text-xs font-medium text-[var(--coop-muted)] mt-3 m-0">กำลังโหลดการแจ้งเตือน...</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] gap-4 items-start">
              {/* Left: List View */}
              <div className={`${selectedId ? 'hidden md:block' : 'block'} bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] shadow-2xs overflow-hidden`}>
                {filtered.length === 0 ? (
                  <div className="py-16 px-4 flex flex-col items-center justify-center text-center gap-2">
                    <div className="w-14 h-14 rounded-full bg-[var(--coop-success-bg)] text-[var(--coop-success)] flex items-center justify-center">
                      <Check className="w-7 h-7 stroke-[2.5]" />
                    </div>
                    <div className="text-sm font-bold text-[var(--coop-text-secondary)]">
                      {notifications.length === 0 ? 'ไม่มีการแจ้งเตือน' : 'ไม่พบการแจ้งเตือนตามเงื่อนไขที่เลือก'}
                    </div>
                    <div className="text-xs text-[var(--coop-muted)]">
                      {notifications.length === 0 ? 'จดหมายตอบรับใหม่จะแสดงที่นี่' : 'ลองเปลี่ยนตัวกรองประเภทหรือสาขาวิชา'}
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--coop-divider)] max-h-[70vh] overflow-y-auto">
                    {filtered.map((notice) => {
                      const isUnread = !notice.is_read;
                      const isSelected = notice.id === selectedId;
                      const category = getNoticeCategory(notice.type);
                      const isCompanyResponse = notice.type === 'company_response';
                      const accepted = isAcceptedNotice(notice);
                      const NoticeIcon = category === 'company' ? Building2
                        : category === 'advisor' ? PenTool
                        : category === 'student_request' ? FileText
                        : category === 'system' ? XCircle
                        : Bell;
                      return (
                        <button
                          key={notice.id}
                          type="button"
                          onClick={() => handleSelectNotice(notice)}
                          className={`w-full text-left p-3.5 transition-colors cursor-pointer border-none ${
                            isSelected
                              ? 'bg-[var(--coop-primary-soft)] border-l-4 border-l-violet-600'
                              : isUnread
                                ? 'bg-[var(--coop-surface)] hover:bg-[var(--coop-surface-hover)] border-l-4 border-l-violet-400'
                                : 'bg-[var(--coop-surface)] hover:bg-[var(--coop-surface-hover)] border-l-4 border-l-transparent'
                          }`}
                          style={{ borderTop: 'none', borderRight: 'none', borderBottom: 'none' }}
                        >
                          <div className="flex items-start gap-2.5">
                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                              isUnread ? 'bg-[var(--coop-primary-soft)] border-[var(--coop-primary-soft-border)]' : 'bg-[var(--coop-surface-nested)] border-[var(--coop-border)]'
                            }`}>
                              <NoticeIcon className={`w-4 h-4 ${isUnread ? 'text-[var(--coop-primary)]' : 'text-[var(--coop-muted)]'}`} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <p className={`m-0 text-xs leading-snug truncate ${isUnread ? 'font-bold text-[var(--coop-text)]' : 'font-medium text-[var(--coop-text-secondary)]'}`}>
                                  {notice.title}
                                </p>
                                {isUnread && <span className="w-2 h-2 rounded-full bg-violet-600 shrink-0" />}
                              </div>
                              {notice.message && (
                                <p className={`m-0 mt-1 text-[11px] leading-relaxed line-clamp-2 ${isUnread ? 'text-[var(--coop-text-secondary)]' : 'text-[var(--coop-muted)]'}`}>
                                  {notice.message}
                                </p>
                              )}
                              <div className="flex items-center gap-2 mt-1.5">
                                {isCompanyResponse && (
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    accepted
                                      ? 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)]'
                                      : 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)]'
                                  }`}>
                                    <span className={`w-1 h-1 rounded-full ${accepted ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                                    {accepted ? 'ตอบรับ' : 'ปฏิเสธ'}
                                  </span>
                                )}
                                <span className="text-[10px] text-[var(--coop-muted)]">{timeAgo(notice.created_at)}</span>
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right: Reading Pane */}
              <div className={`${selectedId ? 'block' : 'hidden md:block'} bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] shadow-2xs min-h-[400px]`}>
                {!selectedNotice ? (
                  <div className="h-full min-h-[400px] flex flex-col items-center justify-center text-center gap-2 py-16 px-4">
                    <div className="w-14 h-14 rounded-2xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] text-[var(--coop-primary)] flex items-center justify-center">
                      <Inbox className="w-7 h-7" />
                    </div>
                    <div className="text-sm font-bold text-[var(--coop-text-secondary)]">เลือกจดหมายเพื่ออ่าน</div>
                    <div className="text-xs text-[var(--coop-muted)]">คลิกรายการแจ้งเตือนฝั่งซ้ายเพื่อดูรายละเอียดฉบับเต็ม</div>
                  </div>
                ) : (
                  <div className="p-5 sm:p-6">
                    {/* Letter Header */}
                    <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--coop-border)]">
                      <div className="min-w-0">
                        <h2 className="text-base font-bold text-[var(--coop-text)] m-0 break-words">{selectedNotice.title}</h2>
                        <div className="flex items-center gap-1.5 mt-1.5 text-[11px] text-[var(--coop-muted)]">
                          <Clock className="w-3 h-3 text-[var(--coop-muted)]" />
                          <span>{formatDateTime(selectedNotice.created_at)}</span>
                          <span className="text-[var(--coop-muted)]">•</span>
                          <span>{timeAgo(selectedNotice.created_at)}</span>
                        </div>
                      </div>
                      {selectedNotice.type === 'company_response' && (
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold shrink-0 ${
                          isAccepted
                            ? 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)]'
                            : 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)]'
                        }`}>
                          {isAccepted ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                          {isAccepted ? 'ตอบรับแล้ว' : 'ปฏิเสธ'}
                        </span>
                      )}
                    </div>

                    {/* Letter Body */}
                    <div className="py-4 space-y-4">
                      {selectedNotice.message && (
                        <p className="m-0 text-sm text-[var(--coop-text-secondary)] leading-relaxed break-words">
                          {selectedNotice.message}
                        </p>
                      )}

                      {requestLoading && (
                        <div className="flex items-center gap-2 text-xs text-[var(--coop-muted)]">
                          <Loader2 className="w-4 h-4 animate-spin text-[var(--coop-primary)]" />
                          กำลังโหลดรายละเอียดคำร้อง...
                        </div>
                      )}

                      {selectedRequest && (
                        <>
                          {/* Confirmation Bar */}
                          <div className={`rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs font-semibold ${
                            isAccepted
                              ? 'bg-[var(--coop-success-bg)] border border-[var(--coop-success-border)] text-[var(--coop-success)]'
                              : 'bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] text-[var(--coop-danger)]'
                          }`}>
                            {isAccepted ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                            {isAccepted
                              ? 'สถานประกอบการยืนยันการรับนักศึกษาเข้าฝึกงานแล้ว'
                              : 'สถานประกอบการปฏิเสธคำร้องฝึกงานนี้'}
                          </div>

                          {/* Internship Dates */}
                          {(internshipStart || internshipEnd) && (
                            <div className="rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] p-3.5 flex items-center gap-2.5">
                              <CalendarDays className="w-4 h-4 text-[var(--coop-primary)] shrink-0" />
                              <div className="text-xs">
                                <span className="text-[var(--coop-muted)]">ช่วงวันฝึกงานที่อนุมัติ: </span>
                                <span className="font-semibold text-[var(--coop-text)]">
                                  {formatDateThai(internshipStart)} — {formatDateThai(internshipEnd)}
                                </span>
                              </div>
                            </div>
                          )}

                          {/* Signature Zone */}
                          {(signatureUrl || signerName) && (
                            <div className="rounded-2xl border border-[var(--coop-border)] p-4">
                              <div className="flex items-center gap-2 mb-3">
                                <PenTool className="w-4 h-4 text-[var(--coop-primary)]" />
                                <span className="text-xs font-bold text-[var(--coop-text-secondary)]">ลายมือชื่อผู้มีอำนาจ / ผู้ดูแลการฝึกงาน</span>
                              </div>
                              <div className="flex items-end gap-4 flex-wrap">
                                {signatureUrl && (
                                  <div className="w-40 h-20 rounded-xl bg-[var(--coop-surface)] border border-[var(--coop-border)] flex items-center justify-center overflow-hidden shrink-0">
                                    <img src={signatureUrl} alt="ลายเซ็นสถานประกอบการ" className="coop-signature-ink max-w-full max-h-full object-contain" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  {signerName && <div className="text-sm font-bold text-[var(--coop-text)]">{signerName}</div>}
                                  {signerPosition && <div className="text-xs text-[var(--coop-muted)] mt-0.5">{signerPosition}</div>}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Attachment Zone */}
                          {dispatchLetter?.dataUrl && (
                            <div className="rounded-2xl border border-[var(--coop-border)] p-4">
                              <div className="flex items-center gap-2 mb-3">
                                <Paperclip className="w-4 h-4 text-[var(--coop-primary)]" />
                                <span className="text-xs font-bold text-[var(--coop-text-secondary)]">เอกสารแนบ</span>
                              </div>
                              <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] p-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-9 h-9 rounded-xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] flex items-center justify-center shrink-0">
                                    <FileText className="w-5 h-5 text-[var(--coop-primary)]" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-[var(--coop-text)] truncate">
                                      {dispatchLetter.fileName || 'หนังสือขอความอนุเคราะห์'}
                                    </div>
                                    <div className="text-[10px] text-[var(--coop-muted)] mt-0.5">เอกสารหลักฐานการตอบรับ</div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openDataUrlInNewTab(dispatchLetter.dataUrl, dispatchLetter.fileName || 'หลักฐานการตอบรับ.pdf')}
                                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold transition cursor-pointer border-none"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    เปิดอ่าน
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => downloadDataUrl(dispatchLetter.dataUrl, dispatchLetter.fileName || 'หลักฐานการตอบรับ.pdf')}
                                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--coop-border)] hover:bg-[var(--coop-surface-hover)] text-[var(--coop-text-secondary)] text-[11px] font-semibold transition cursor-pointer bg-transparent"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    ดาวน์โหลด
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Actions */}
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleViewRequest(selectedNotice)}
                              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shadow-sm transition cursor-pointer border-0"
                            >
                              <Eye className="w-4 h-4" />
                              ดูคำร้องฉบับเต็ม
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Quick Reply */}
                    <div className="pt-4 border-t border-[var(--coop-border)]">
                      <label className="text-xs font-medium text-[var(--coop-text-secondary)] mb-1.5 block">
                        ตอบกลับ / แจ้งประสานงานถึงสถานประกอบการ
                      </label>
                      <textarea
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="พิมพ์ข้อความตอบกลับหรือรายละเอียดประสานงานเพิ่มเติม..."
                        className="w-full box-border rounded-2xl border border-[var(--coop-border)] p-3 text-xs placeholder:text-[var(--coop-muted)] focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-500 resize-none h-20 text-[var(--coop-text)] bg-[var(--coop-surface-nested)] focus:bg-[var(--coop-surface)] transition"
                      />
                      <div className="flex items-center justify-between gap-2 mt-2">
                        <span className="text-[10px] text-[var(--coop-muted)]">ระบบจำลอง — ข้อความจะไม่ถูกส่งเป็นอีเมลจริง</span>
                        <button
                          type="button"
                          onClick={() => handleSendReply(selectedNotice)}
                          disabled={!replyText.trim()}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold transition cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Send className="w-3.5 h-3.5" />
                          ส่งข้อความ
                        </button>
                      </div>

                      {(replies[selectedNotice.id] || []).length > 0 && (
                        <div className="mt-3 space-y-2">
                          {replies[selectedNotice.id].map((reply, idx) => (
                            <div key={idx} className="rounded-xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] p-3">
                              <div className="text-[10px] text-[var(--coop-primary)] font-semibold mb-1">ตอบกลับเมื่อ {formatDateTime(reply.sentAt)}</div>
                              <p className="m-0 text-xs text-[var(--coop-text-secondary)] leading-relaxed break-words">{reply.text}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </>
  );
};

export default AdminNotificationsPage;
