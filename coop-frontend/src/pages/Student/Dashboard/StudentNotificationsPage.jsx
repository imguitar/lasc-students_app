import { useRef, useState } from 'react';
import useAsyncData from '../../../hooks/useAsyncData';
import { ErrorRetry } from '../../../components/common/AsyncStates';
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
  CalendarDays,
  Calendar,
  XCircle,
  Inbox,
  Info,
  Video,
  MapPin,
  UserRound,
  ChevronDown,
} from 'lucide-react';
import './DashboardPage.css';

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

const noticeIcon = (type) => {
  if (type === 'company_response') return Building2;
  if (type === 'supervision_assigned' || type === 'supervision_completed') return Calendar;
  if (type === 'status_updated') return FileText;
  return Info;
};

const FILTER_OPTIONS = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'unread', label: 'ยังไม่ได้อ่าน' },
];

// ซ่อน scrollbar ทุกเบราว์เซอร์ แต่ยังเลื่อนได้
const HIDE_SCROLLBAR = '[scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden';

const StudentNotificationsPage = () => {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [filter, setFilter] = useState('all');
  const [markingAll, setMarkingAll] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [requestLoading, setRequestLoading] = useState(false);
  const [pageError, setPageError] = useState('');
  const [userRole] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('user') || 'null')?.role || 'student';
    } catch {
      return 'student';
    }
  });
  // คำขอรายละเอียดคำร้องล่าสุดเท่านั้นที่มีผล (กดสลับรายการรัวๆ ผลของรายการเก่าไม่เขียนทับ)
  const detailAbortRef = useRef(null);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const { loading, error: loadError, reload } = useAsyncData(async (signal) => {
    if (!localStorage.getItem('user')) {
      navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
      return null;
    }
    const res = await api.get('/notifications', {
      signal,
    });
    return res.data?.data || [];
  }, 'notifications', {
    onSuccess: (list) => { if (list) setNotifications(list); },
  });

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
    setSelectedRequest(null);
    setPageError('');
    if (!notice.is_read) markAsRead(notice.id);

    detailAbortRef.current?.abort();
    if (notice.request_id) {
      const controller = new AbortController();
      detailAbortRef.current = controller;
      setRequestLoading(true);
      try {
        const res = await api.get(`/requests/${notice.request_id}`, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setSelectedRequest(res.data?.data || null);
      } catch (err) {
        if (controller.signal.aborted || err.code === 'ERR_CANCELED') return;
        console.error('Failed to load request detail:', err.response?.data?.message || err.message);
        setPageError('โหลดรายละเอียดคำร้องไม่สำเร็จ');
      } finally {
        if (!controller.signal.aborted) setRequestLoading(false);
      }
    } else {
      setRequestLoading(false);
    }
  };

  const handleViewRequest = (notice) => {
    if (notice.request_id) {
      navigate(`/dashboard/request/${notice.request_id}`);
    } else if (notice.link) {
      navigate(notice.link);
    }
  };

  const filtered = notifications.filter((n) => (filter === 'unread' ? !n.is_read : true));

  const selectedNotice = notifications.find((n) => n.id === selectedId) || null;
  const isAdvisor = userRole === 'advisor';
  const homePath = isAdvisor ? '/advisor-dashboard' : userRole === 'admin' ? '/admin-dashboard' : '/dashboard';
  const isCompanyNotice = selectedNotice?.type === 'company_response';
  const isSupervisionNotice = ['supervision_assigned', 'supervision_completed'].includes(selectedNotice?.type);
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

      <main className="dashboard-main max-w-full overflow-x-hidden">
        <div className="px-1 sm:px-2">
          <PageHeader
            icon={Bell}
            title="การแจ้งเตือนทั้งหมด"
            subtitle={isAdvisor ? 'การแจ้งเตือนการมอบหมายนิเทศและความเคลื่อนไหวที่เกี่ยวข้องกับคุณ' : 'ติดตามผลการตอบรับจากสถานประกอบการและสถานะคำร้องของคุณ'}
            right={
              <>
                {unreadCount > 0 && (
                  <span className="text-xs font-semibold text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] px-2.5 py-1 rounded-lg">
                    {unreadCount} ยังไม่ได้อ่าน
                  </span>
                )}
                <BackButton onClick={() => navigate(homePath)} />
              </>
            }
          />

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="h-10 px-3.5 text-xs text-[var(--coop-text-secondary)] bg-[var(--coop-surface)] border border-[var(--coop-border)] rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500/15 focus:border-violet-500 transition cursor-pointer min-w-[140px]"
            >
              {FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={loading || markingAll || unreadCount === 0}
              className="h-10 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shadow-[0_4px_14px_rgba(124,58,237,0.25)] transition cursor-pointer border-none flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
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
          ) : loadError ? (
            <ErrorRetry message="โหลดการแจ้งเตือนไม่สำเร็จ" onRetry={reload} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] gap-4 items-stretch md:h-[calc(100dvh-300px)] md:min-h-[480px]">
              {/* Left: List View — always visible (mobile uses inline accordion) */}
              <div className="flex flex-col bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] shadow-2xs overflow-hidden md:h-full md:min-h-0">
                {filtered.length === 0 ? (
                  <div className="py-16 px-4 flex flex-col items-center justify-center text-center gap-2 md:flex-1 md:py-0">
                    <div className="w-14 h-14 rounded-full bg-[var(--coop-success-bg)] text-[var(--coop-success)] flex items-center justify-center">
                      <Check className="w-7 h-7 stroke-[2.5]" />
                    </div>
                    <div className="text-sm font-bold text-[var(--coop-text-secondary)]">ไม่มีการแจ้งเตือน</div>
                    <div className="text-xs text-[var(--coop-muted)]">เมื่อมีความเคลื่อนไหวของคำร้อง ระบบจะแจ้งเตือนที่นี่</div>
                  </div>
                ) : (
                  <div className={`divide-y divide-[var(--coop-divider)] max-h-[70vh] md:max-h-none md:flex-1 md:min-h-0 overflow-y-auto ${HIDE_SCROLLBAR}`}>
                    {filtered.map((notice) => {
                      const isUnread = !notice.is_read;
                      const isSelected = notice.id === selectedId;
                      const isExpanded = expandedId === notice.id;
                      const isCompanyResponse = notice.type === 'company_response';
                      const isSupervision = ['supervision_assigned', 'supervision_completed'].includes(notice.type);
                      const accepted = isAcceptedNotice(notice);
                      const Icon = noticeIcon(notice.type);
                      return (
                        <div key={notice.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedId((prev) => (prev === notice.id ? null : notice.id));
                              handleSelectNotice(notice);
                            }}
                            className={`w-full text-left p-3.5 transition-colors cursor-pointer border-none select-none ${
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
                                <Icon className={`w-4 h-4 ${isUnread ? 'text-[var(--coop-primary)]' : 'text-[var(--coop-muted)]'}`} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                  <p className={`m-0 text-xs leading-snug truncate ${isUnread ? 'font-bold text-[var(--coop-text)]' : 'font-medium text-[var(--coop-text-secondary)]'}`}>
                                    {notice.title}
                                  </p>
                                  <span className="flex items-center gap-1.5 shrink-0">
                                    {isUnread && <span className="w-2 h-2 rounded-full bg-violet-600" />}
                                    <ChevronDown className={`w-3.5 h-3.5 text-[var(--coop-muted)] transition-transform duration-200 md:hidden ${isExpanded ? 'rotate-180' : ''}`} />
                                  </span>
                                </div>
                                {notice.message && (
                                  <p className={`m-0 mt-1 text-[11px] leading-relaxed break-words ${isExpanded ? 'line-clamp-none md:line-clamp-2' : 'line-clamp-2'} ${isUnread ? 'text-[var(--coop-text-secondary)]' : 'text-[var(--coop-muted)]'}`}>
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
                                  {isSupervision && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]">
                                      นิเทศ
                                    </span>
                                  )}
                                  <span className="text-[10px] text-[var(--coop-muted)]">{timeAgo(notice.created_at)}</span>
                                </div>
                              </div>
                            </div>
                          </button>

                          {/* Collapsible detail — mobile only */}
                          {isExpanded && (
                            <div className="md:hidden px-3.5 pb-3.5 pt-1 bg-[var(--coop-primary-soft)] border-l-4 border-l-violet-600 transition-all duration-300 ease-in-out">
                              {notice.request_id && requestLoading && isSelected && (
                                <div className="flex items-center gap-2 py-2 text-[11px] text-[var(--coop-muted)]">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--coop-primary)]" />
                                  กำลังโหลดรายละเอียด...
                                </div>
                              )}

                              {isSelected && selectedRequest && isSupervision && (
                                <div className="rounded-xl bg-[var(--coop-surface)] border border-[var(--coop-primary-soft-border)] p-3 my-2 space-y-2">
                                  <div className="text-[10px] font-bold text-[var(--coop-primary)]">รายละเอียดการนิเทศ</div>
                                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                                    <div>
                                      <div className="text-[var(--coop-muted)]">วันนัดนิเทศ</div>
                                      <div className="font-bold text-[var(--coop-text)]">{formatDateThai(selectedRequest.supervisionAppointment?.date)}</div>
                                    </div>
                                    <div>
                                      <div className="text-[var(--coop-muted)]">รูปแบบ</div>
                                      <div className="font-bold text-[var(--coop-text)] flex items-center gap-1">
                                        {selectedRequest.supervisionAppointment?.mode === 'Onsite'
                                          ? <MapPin className="w-3 h-3 text-[var(--coop-primary)]" />
                                          : <Video className="w-3 h-3 text-[var(--coop-primary)]" />}
                                        {selectedRequest.supervisionAppointment?.mode || '-'}
                                      </div>
                                    </div>
                                    <div className="col-span-2">
                                      <div className="text-[var(--coop-muted)]">อาจารย์ผู้นิเทศ</div>
                                      <div className="font-bold text-[var(--coop-text)]">{selectedRequest.supervisionAppointment?.advisorName || '-'}</div>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {isSelected && selectedRequest && isCompanyResponse && (signatureUrl || signerName) && (
                                <div className="rounded-xl bg-[var(--coop-surface)] border border-[var(--coop-border)] p-3 my-2 flex items-center gap-3">
                                  {signatureUrl && (
                                    <img src={signatureUrl} alt="ลายเซ็น" className="coop-signature-ink h-12 max-w-[110px] object-contain border border-[var(--coop-border)] rounded-lg bg-transparent p-1" />
                                  )}
                                  <div className="min-w-0">
                                    {signerName && <div className="text-xs font-bold text-[var(--coop-text)] truncate">{signerName}</div>}
                                    {signerPosition && <div className="text-[10px] text-[var(--coop-muted)]">{signerPosition}</div>}
                                  </div>
                                </div>
                              )}

                              {/* Actions */}
                              <div className="flex items-center gap-2 pt-1 flex-wrap">
                                {isAdvisor && isSupervision ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => navigate('/advisor-dashboard/supervision')}
                                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 text-white text-[11px] font-semibold transition cursor-pointer border-none"
                                    >
                                      <CalendarDays className="w-3.5 h-3.5" />
                                      ไปยังหน้านิเทศ
                                    </button>
                                    {notice.request_id && (
                                      <button
                                        type="button"
                                        onClick={() => navigate(`/advisor-dashboard/supervision/evaluate/${notice.request_id}`)}
                                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--coop-primary-soft-border)] text-[var(--coop-primary)] text-[11px] font-semibold transition cursor-pointer bg-[var(--coop-surface)]"
                                      >
                                        <PenTool className="w-3.5 h-3.5" />
                                        บันทึก/ดูผลนิเทศ
                                      </button>
                                    )}
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleViewRequest(notice)}
                                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 text-white text-[11px] font-semibold transition cursor-pointer border-none"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    {isAdvisor ? 'ดูข้อมูลคำร้อง' : 'ดูคำร้องฉบับเต็ม'}
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right: Reading Pane — desktop only (mobile reads inline via accordion) */}
              <div className="hidden md:flex md:flex-col bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] shadow-2xs overflow-hidden md:h-full md:min-h-0">
                {!selectedNotice ? (
                  <div className="flex-1 min-h-0 h-full flex flex-col items-center justify-center text-center gap-2 px-4">
                    <div className="w-14 h-14 rounded-2xl bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] text-[var(--coop-primary)] flex items-center justify-center">
                      <Inbox className="w-7 h-7" />
                    </div>
                    <div className="text-sm font-bold text-[var(--coop-text-secondary)]">เลือกการแจ้งเตือนเพื่ออ่าน</div>
                    <div className="text-xs text-[var(--coop-muted)]">คลิกรายการฝั่งซ้ายเพื่อดูรายละเอียดฉบับเต็ม</div>
                  </div>
                ) : (
                  <div className={`p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto ${HIDE_SCROLLBAR}`}>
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
                      {isCompanyNotice && (
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold shrink-0 ${
                          isAccepted
                            ? 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)]'
                            : 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)]'
                        }`}>
                          {isAccepted ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                          {isAccepted ? 'ตอบรับแล้ว' : 'ปฏิเสธ'}
                        </span>
                      )}
                      {isSupervisionNotice && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold shrink-0 bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]">
                          <CalendarDays className="w-3.5 h-3.5" />
                          นิเทศ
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
                          {/* Confirmation Bar — เฉพาะแจ้งเตือนผลตอบรับสถานประกอบการ */}
                          {isCompanyNotice && (
                          <div className={`rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs font-semibold ${
                            isAccepted
                              ? 'bg-[var(--coop-success-bg)] border border-[var(--coop-success-border)] text-[var(--coop-success)]'
                              : 'bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] text-[var(--coop-danger)]'
                          }`}>
                            {isAccepted ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                            {isAccepted
                              ? 'สถานประกอบการยืนยันรับคุณเข้าฝึกงานแล้ว'
                              : 'สถานประกอบการปฏิเสธคำร้องฝึกงานนี้'}
                          </div>
                          )}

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

                          {/* Signature Zone — เฉพาะผลตอบรับสถานประกอบการ */}
                          {isCompanyNotice && (signatureUrl || signerName) && (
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

                          {/* Attachment Zone — เฉพาะผลตอบรับสถานประกอบการ */}
                          {isCompanyNotice && dispatchLetter?.dataUrl && (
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
                                    onClick={() => openDataUrlInNewTab(dispatchLetter.dataUrl, dispatchLetter.fileName || 'หนังสือขอความอนุเคราะห์.pdf')}
                                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold transition cursor-pointer border-none"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    เปิดอ่าน
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => downloadDataUrl(dispatchLetter.dataUrl, dispatchLetter.fileName || 'หนังสือขอความอนุเคราะห์.pdf')}
                                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--coop-border)] hover:bg-[var(--coop-surface-hover)] text-[var(--coop-text-secondary)] text-[11px] font-semibold transition cursor-pointer bg-transparent"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    ดาวน์โหลด
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Supervision Detail — เฉพาะแจ้งเตือนนิเทศ */}
                          {isSupervisionNotice && (
                            <div className="rounded-2xl border border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] p-4 space-y-3">
                              <div className="flex items-center gap-2">
                                <CalendarDays className="w-4 h-4 text-[var(--coop-primary)]" />
                                <span className="text-xs font-bold text-[var(--coop-text-secondary)]">รายละเอียดการนิเทศ</span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div className="rounded-xl bg-[var(--coop-surface)] border border-[var(--coop-border)] p-3">
                                  <div className="text-[10px] text-[var(--coop-muted)] mb-0.5">วันนัดนิเทศ</div>
                                  <div className="text-xs font-bold text-[var(--coop-text)]">
                                    {formatDateThai(selectedRequest.supervisionAppointment?.date)}
                                  </div>
                                </div>
                                <div className="rounded-xl bg-[var(--coop-surface)] border border-[var(--coop-border)] p-3">
                                  <div className="text-[10px] text-[var(--coop-muted)] mb-0.5">รูปแบบ</div>
                                  <div className="text-xs font-bold text-[var(--coop-text)] flex items-center gap-1.5">
                                    {selectedRequest.supervisionAppointment?.mode === 'Onsite'
                                      ? <MapPin className="w-3.5 h-3.5 text-[var(--coop-primary)]" />
                                      : <Video className="w-3.5 h-3.5 text-[var(--coop-primary)]" />}
                                    {selectedRequest.supervisionAppointment?.mode || '-'}
                                  </div>
                                </div>
                                <div className="rounded-xl bg-[var(--coop-surface)] border border-[var(--coop-border)] p-3">
                                  <div className="text-[10px] text-[var(--coop-muted)] mb-0.5">อาจารย์ผู้นิเทศ</div>
                                  <div className="text-xs font-bold text-[var(--coop-text)]">
                                    {selectedRequest.supervisionAppointment?.advisorName || '-'}
                                  </div>
                                </div>
                                <div className="rounded-xl bg-[var(--coop-surface)] border border-[var(--coop-border)] p-3">
                                  <div className="text-[10px] text-[var(--coop-muted)] mb-0.5">นักศึกษา / สถานประกอบการ</div>
                                  <div className="text-xs font-bold text-[var(--coop-text)] flex items-center gap-1.5 min-w-0">
                                    <UserRound className="w-3.5 h-3.5 text-[var(--coop-primary)] shrink-0" />
                                    <span className="truncate">
                                      {selectedRequest.studentName || selectedRequest.studentId || '-'}
                                    </span>
                                  </div>
                                  {selectedRequest.company && (
                                    <div className="text-[10px] text-[var(--coop-muted)] mt-1 truncate">{selectedRequest.company}</div>
                                  )}
                                </div>
                              </div>
                              {selectedRequest.supervisionAppointment?.note && (
                                <div className="rounded-xl bg-[var(--coop-surface)] border border-[var(--coop-border)] p-3">
                                  <div className="text-[10px] text-[var(--coop-muted)] mb-0.5">หมายเหตุ</div>
                                  <div className="text-xs text-[var(--coop-text-secondary)] leading-relaxed">{selectedRequest.supervisionAppointment.note}</div>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Actions — เลือกปุ่มตามประเภทแจ้งเตือนและบทบาทผู้ใช้ */}
                          <div className="flex items-center gap-2 pt-1 flex-wrap">
                            {isAdvisor && isSupervisionNotice ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => navigate('/advisor-dashboard/supervision')}
                                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shadow-[0_4px_14px_rgba(124,58,237,0.25)] transition cursor-pointer border-none"
                                >
                                  <CalendarDays className="w-4 h-4" />
                                  ไปยังหน้านิเทศ
                                </button>
                                {selectedNotice.request_id && (
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/advisor-dashboard/supervision/evaluate/${selectedNotice.request_id}`)}
                                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[var(--coop-primary-soft-border)] hover:bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] text-xs font-semibold transition cursor-pointer bg-transparent"
                                  >
                                    <PenTool className="w-4 h-4" />
                                    บันทึก/ดูผลนิเทศ
                                  </button>
                                )}
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleViewRequest(selectedNotice)}
                                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shadow-[0_4px_14px_rgba(124,58,237,0.25)] transition cursor-pointer border-none"
                              >
                                <Eye className="w-4 h-4" />
                                {isAdvisor ? 'ดูข้อมูลคำร้อง' : 'ดูคำร้องฉบับเต็ม'}
                              </button>
                            )}
                          </div>
                        </>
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

export default StudentNotificationsPage;
