import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Megaphone, Calendar, Pin, ArrowRight } from 'lucide-react';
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
 * ข่าวสารใน coop อ่านอย่างเดียวจากแหล่งข้อมูลกลาง (student_app.news_events)
 * การสร้าง/แก้ไข/ลบข่าวทำที่หน้าเดียวในระบบฐานข้อมูลนักศึกษา (profile-frontend)
 */
const AnnouncementManager = () => {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [redirectStatus, setRedirectStatus] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  }, []);

  useEffect(() => {
    api.get('/public/announcements')
      .then((res) => setAnnouncements(res.data?.data || []))
      .catch(() => setAnnouncements([]))
      .finally(() => setLoading(false));
  }, []);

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
              ข่าวที่สร้างและเผยแพร่ในระบบฐานข้อมูลนักศึกษา โดยเลือกแสดงในระบบฝึกประสบการณ์วิชาชีพ จะแสดงที่นี่โดยอัตโนมัติ
            </p>
          </div>
        </div>
        <a
          href={withFromTheme(getManageNewsUrl())}
          onClick={handleOpenProfileNews}
          className="inline-flex items-center justify-center gap-2 shrink-0 min-h-[44px] px-5 rounded-xl bg-[var(--coop-primary)] hover:opacity-90 text-white text-sm font-semibold no-underline transition cursor-pointer"
        >
          <span>จัดการข่าว / สร้างข่าว</span>
          <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
        </a>
      </div>

      {/* Read-only list of live announcements synced to coop */}
      <div className="rounded-2xl border border-[var(--coop-border)] bg-[var(--coop-surface)] overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[var(--coop-border)] flex items-center justify-between gap-3">
          <h3 className="m-0 text-sm font-bold text-[var(--coop-text)]">
            ข่าวที่เผยแพร่ในระบบฝึกประสบการณ์วิชาชีพ ({announcements.length})
          </h3>
          <Link
            to="/news"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--coop-primary)] no-underline hover:underline"
          >
            <span>ดูหน้ารวมข่าว</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[var(--coop-muted)]">กำลังโหลดรายการข่าว...</div>
        ) : announcements.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Megaphone className="w-8 h-8 mx-auto text-[var(--coop-muted)] opacity-60" />
            <p className="m-0 text-sm font-semibold text-[var(--coop-text)]">ยังไม่มีข่าวที่เผยแพร่ในระบบนี้</p>
            <p className="m-0 text-xs text-[var(--coop-muted)]">กดปุ่ม “จัดการข่าว / สร้างข่าว” เพื่อสร้างข่าวใหม่และเลือกแสดงในระบบฝึกประสบการณ์วิชาชีพ</p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--coop-border)] m-0 p-0 list-none">
            {announcements.map((item) => {
              const cover = item.cover_image || item.coverImage;
              const dateVal = item.published_at || item.created_at;
              const dateText = dateVal ? new Date(dateVal).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
              const badge = categoryBadge[item.category] || 'bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] border-[var(--coop-border)]';
              return (
                <li key={item.id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-[var(--coop-surface-nested)] transition-colors">
                  {cover ? (
                    <img
                      src={cover}
                      alt={item.title}
                      className="w-full sm:w-20 h-36 sm:h-14 rounded-xl object-cover border border-[var(--coop-border)] shrink-0"
                    />
                  ) : (
                    <div className="w-full sm:w-20 h-20 sm:h-14 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center shrink-0">
                      <Megaphone className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {item.is_pinned && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border-[var(--coop-warning-border)]">
                          <Pin className="w-3 h-3" /> ปักหมุด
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
                    {item.summary && (
                      <p className="m-0 text-xs text-[var(--coop-muted)] line-clamp-1">{item.summary}</p>
                    )}
                  </div>
                  <Link
                    to={`/news/${item.id}`}
                    className="inline-flex items-center justify-center gap-1 shrink-0 min-h-[38px] px-3.5 rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface)] text-xs font-semibold text-[var(--coop-text-secondary)] hover:text-[var(--coop-primary)] hover:border-[var(--coop-primary-soft-border)] no-underline transition"
                  >
                    เปิดอ่าน
                  </Link>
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
