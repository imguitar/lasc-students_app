import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ExternalLink, Megaphone, Calendar, Pin, ArrowRight,
  ArrowUp, ArrowDown, Eye, EyeOff, Save, LoaderCircle, CheckCircle2, AlertCircle
} from 'lucide-react';
import api from '../../api/axios';
import CoopSplashScreen from '../CoopSplashScreen';
import { getProfileUrl } from '../../utils/sso';
import { withFromTheme } from '../../utils/themeTransition';

const categoryBadge = {
  'ประชาสัมพันธ์': 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border-[var(--coop-primary-soft-border)]',
  'ฝึกประสบการณ์วิชาชีพ': 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border-[var(--coop-success-border)]',
  'กิจกรรม': 'bg-[var(--coop-info-bg)] text-[var(--coop-info)] border-[var(--coop-info-border)]',
  'วิชาการ': 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border-[var(--coop-primary-soft-border)]',
  'ศิษย์เก่า': 'bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border-[var(--coop-warning-border)]',
  'ด่วน': 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border-[var(--coop-danger-border)]',
};

const getManageNewsUrl = () => `${getProfileUrl().replace(/\/+$/, '')}/news-events?manage=1`;

/**
 * จัดการการแสดงผลข่าวเฉพาะหน้าเว็บ coop (ปักหมุด, ลำดับ, ซ่อนจากหน้าแรก)
 * ไม่กระทบเนื้อหาหรือการปักหมุดในระบบฐานข้อมูลนักศึกษา (profile-frontend)
 */
const AnnouncementManager = () => {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [orderDirty, setOrderDirty] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', text: string }
  const [redirectStatus, setRedirectStatus] = useState(null);
  const timerRef = useRef(null);
  const toastRef = useRef(null);

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (toastRef.current) window.clearTimeout(toastRef.current);
  }, []);

  const showFeedback = useCallback((type, text) => {
    setFeedback({ type, text });
    if (toastRef.current) window.clearTimeout(toastRef.current);
    toastRef.current = window.setTimeout(() => setFeedback(null), 3500);
  }, []);

  const fetchAnnouncements = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/public/announcements');
      setAnnouncements(res.data?.data || []);
      setOrderDirty(false);
    } catch {
      setAnnouncements([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAnnouncements(); }, [fetchAnnouncements]);

  const handleOpenProfileNews = (e) => {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) {
      return;
    }
    if (e) e.preventDefault();
    const target = withFromTheme(getManageNewsUrl());
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setRedirectStatus('กำลังเปิดหน้าจัดการข่าวสารในระบบฐานข้อมูลนักศึกษา...');
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      window.location.assign(target);
    }, reduced ? 0 : 900);
  };

  const handleToggleDisplay = async (item, patch, successMsg) => {
    setBusyId(item.id);
    try {
      await api.patch(`/announcements/${item.id}/coop-display`, patch);
      showFeedback('success', successMsg);
      await fetchAnnouncements();
    } catch (err) {
      showFeedback('error', err.response?.data?.message || 'อัปเดตไม่สำเร็จ');
    } finally {
      setBusyId(null);
    }
  };

  const moveItem = (index, delta) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= announcements.length) return;
    setAnnouncements((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
    setOrderDirty(true);
  };

  const handleSaveOrder = async () => {
    setSavingOrder(true);
    try {
      const ids = announcements.map((a) => a.id);
      await api.patch('/announcements/coop-order', { ids });
      setOrderDirty(false);
      showFeedback('success', 'บันทึกลำดับข่าวหน้าเว็บฝึกประสบการณ์วิชาชีพเรียบร้อยแล้ว');
      await fetchAnnouncements();
    } catch (err) {
      showFeedback('error', err.response?.data?.message || 'บันทึกลำดับข่าวไม่สำเร็จ');
    } finally {
      setSavingOrder(false);
    }
  };

  return (
    <div className="space-y-5">
      {redirectStatus && <CoopSplashScreen statusText={redirectStatus} />}

      {/* Callout linking to unified news manager in profile-frontend */}
      <div className="rounded-2xl border border-[var(--coop-primary-soft-border)] bg-[var(--coop-surface)] p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)] flex items-center justify-center shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="m-0 text-base font-bold text-[var(--coop-text)]">
              จัดการข่าวสารและประกาศรวมศูนย์ที่ระบบฐานข้อมูลนักศึกษา
            </h2>
            <p className="m-0 mt-1 text-xs sm:text-sm text-[var(--coop-muted)] leading-relaxed">
              สร้าง/แก้ไขเนื้อหาข่าวได้ที่ระบบฐานข้อมูลนักศึกษา และจัดลำดับ/ปักหมุดเฉพาะหน้าเว็บนี้ได้ด้านล่างโดยไม่กระทบระบบอื่น
            </p>
          </div>
        </div>
        <a
          href={withFromTheme(getManageNewsUrl())}
          onClick={handleOpenProfileNews}
          className="inline-flex items-center justify-center gap-2 shrink-0 min-h-[44px] px-5 rounded-xl bg-[linear-gradient(135deg,#4c1d95,#6d28d9)] hover:opacity-90 text-white text-sm font-semibold no-underline transition cursor-pointer"
        >
          <span>สร้าง/จัดการข่าว</span>
          <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
        </a>
      </div>

      {/* Inline Toast Feedback */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border-[var(--coop-success-border)]'
              : 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border-[var(--coop-danger-border)]'
          }`}
        >
          {feedback.type === 'success'
            ? <CheckCircle2 className="w-4 h-4 shrink-0" />
            : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Coop-specific Pin / Reorder / Hide-on-home Manager */}
      <div className="rounded-2xl border border-[var(--coop-border)] bg-[var(--coop-surface)] overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[var(--coop-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="m-0 text-sm font-bold text-[var(--coop-text)]">
            ข่าวที่เผยแพร่ในระบบฝึกประสบการณ์วิชาชีพ ({announcements.length})
          </h3>
          <div className="flex items-center gap-2.5 flex-wrap">
            {orderDirty && (
              <button
                type="button"
                disabled={savingOrder}
                onClick={handleSaveOrder}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 rounded-xl bg-[linear-gradient(135deg,#4c1d95,#6d28d9)] text-white text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-60"
              >
                {savingOrder ? <LoaderCircle className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>บันทึกลำดับข่าว</span>
              </button>
            )}
            <Link
              to="/news"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--coop-primary)] no-underline hover:underline"
            >
              <span>ดูหน้ารวมข่าว</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[var(--coop-muted)]">กำลังโหลดรายการข่าว...</div>
        ) : announcements.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Megaphone className="w-8 h-8 mx-auto text-[var(--coop-muted)] opacity-60" />
            <p className="m-0 text-sm font-semibold text-[var(--coop-text)]">ยังไม่มีข่าวที่เผยแพร่ในระบบนี้</p>
            <p className="m-0 text-xs text-[var(--coop-muted)]">กดปุ่ม “สร้าง/จัดการข่าว” เพื่อสร้างข่าวใหม่และเลือกแสดงในระบบฝึกประสบการณ์วิชาชีพ</p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--coop-border)] m-0 p-0 list-none">
            {announcements.map((item, idx) => {
              const cover = item.cover_image;
              const dateVal = item.published_at || item.created_at;
              const dateText = dateVal ? new Date(dateVal).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
              const badge = categoryBadge[item.category] || 'bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] border-[var(--coop-border)]';
              const isPinned = Boolean(item.coop_is_pinned);
              const isHidden = Boolean(item.coop_hidden_on_home);
              const isBusy = busyId === item.id;

              return (
                <li
                  key={item.id}
                  className={`p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center gap-3 sm:gap-4 transition-colors ${
                    isHidden ? 'opacity-65 bg-[var(--coop-surface-nested)]' : 'hover:bg-[var(--coop-surface-nested)]'
                  }`}
                >
                  {/* Order index + thumbnail + content */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="w-7 text-center text-xs font-bold text-[var(--coop-muted)] shrink-0">
                      #{idx + 1}
                    </span>
                    {cover ? (
                      <img
                        src={cover}
                        alt={item.title}
                        className="w-16 h-12 rounded-xl object-cover border border-[var(--coop-border)] shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-12 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center shrink-0">
                        <Megaphone className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isPinned && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border-[var(--coop-warning-border)]">
                            <Pin className="w-3 h-3" /> ปักหมุดหน้าแรก
                          </span>
                        )}
                        {isHidden && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-[var(--coop-surface)] text-[var(--coop-muted)] border-[var(--coop-border)]">
                            <EyeOff className="w-3 h-3" /> ซ่อนจากหน้าแรก
                          </span>
                        )}
                        {item.category && (
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${badge}`}>
                            {item.category}
                          </span>
                        )}
                        {dateText && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--coop-muted)]">
                            <Calendar className="w-3 h-3" /> {dateText}
                          </span>
                        )}
                      </div>
                      <p className="m-0 text-sm font-bold text-[var(--coop-text)] truncate">{item.title}</p>
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex items-center gap-1.5 flex-wrap lg:flex-nowrap shrink-0 pl-10 lg:pl-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleDisplay(
                        item,
                        { coop_is_pinned: !isPinned },
                        !isPinned ? 'ปักหมุดข่าวเฉพาะหน้าเว็บนี้แล้ว' : 'เลิกปักหมุดข่าวเฉพาะหน้าเว็บนี้แล้ว'
                      )}
                      title={isPinned ? 'เลิกปักหมุดหน้าแรก' : 'ปักหมุดหน้าแรก'}
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition disabled:opacity-50 ${
                        isPinned
                          ? 'bg-[var(--coop-warning-bg)] border-[var(--coop-warning-border)] text-[var(--coop-warning)]'
                          : 'bg-[var(--coop-surface)] border-[var(--coop-border)] text-[var(--coop-muted)] hover:text-[var(--coop-primary)]'
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleDisplay(
                        item,
                        { coop_hidden_on_home: !isHidden },
                        !isHidden ? 'ซ่อนข่าวจากหน้าแรกแล้ว' : 'แสดงข่าวบนหน้าแรกแล้ว'
                      )}
                      title={isHidden ? 'แสดงบนหน้าแรก' : 'ซ่อนจากหน้าแรก'}
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition disabled:opacity-50 ${
                        isHidden
                          ? 'bg-[var(--coop-surface-nested)] border-[var(--coop-border)] text-[var(--coop-text-secondary)]'
                          : 'bg-[var(--coop-surface)] border-[var(--coop-border)] text-[var(--coop-muted)] hover:text-[var(--coop-primary)]'
                      }`}
                    >
                      {isHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      title="เลื่อนขึ้น"
                      aria-label="เลื่อนขึ้น"
                      className="w-9 h-9 rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface)] text-[var(--coop-text-secondary)] hover:text-[var(--coop-primary)] flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={idx === announcements.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      title="เลื่อนลง"
                      aria-label="เลื่อนลง"
                      className="w-9 h-9 rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface)] text-[var(--coop-text-secondary)] hover:text-[var(--coop-primary)] flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>

                    <Link
                      to={`/news/${item.id}`}
                      className="inline-flex items-center justify-center gap-1 shrink-0 min-h-[36px] px-3 rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface)] text-xs font-semibold text-[var(--coop-text-secondary)] hover:text-[var(--coop-primary)] hover:border-[var(--coop-primary-soft-border)] no-underline transition"
                    >
                      เปิดอ่าน
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export default AnnouncementManager;
