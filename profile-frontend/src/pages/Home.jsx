import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Briefcase,
  Calendar,
  ExternalLink,
  FolderGit2,
  FolderKanban,
  GraduationCap,
  LayoutDashboard,
  Link2,
  MapPin,
  Megaphone,
  Pin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { redirectToLogin } from '../services/api';
import { COOP_URL, newsEventService } from '../services';
import { withFromTheme } from '../utils/themeTransition';
import { useAuth } from '../context/AuthContext';
import ProfileNavbar, { mainPageOf } from '../components/ProfileNavbar';
import { displayNameOf } from '../components/HomeUserMenu';
import './Home.css';

// การ์ด 4 โมดูลหลักตามสไตล์ KPI Card จากหน้า Dashboard (แถบสีบน + กล่องไอคอนพาสเทล)
const MODULE_CARDS = [
  {
    key: 'students',
    accent: 'purple',
    icon: Users,
    title: 'ประวัตินักศึกษา',
    tag: 'ข้อมูลกลาง',
    description: 'ตรวจสอบและอัปเดตข้อมูลส่วนตัว ข้อมูลการศึกษา และช่องทางติดต่อได้ครบจบในที่เดียว',
    to: '/students',
  },
  {
    key: 'alumni',
    accent: 'blue',
    icon: GraduationCap,
    title: 'ทำเนียบศิษย์เก่า',
    tag: 'เครือข่ายรุ่นพี่',
    description: 'ติดตามข้อมูลการสำเร็จการศึกษา เส้นทางอาชีพ และเชื่อมต่อเครือข่ายศิษย์เก่าของคณะ',
    to: '/alumni',
  },
  {
    key: 'projects',
    accent: 'amber',
    icon: FolderKanban,
    title: 'ปริญญานิพนธ์ / โปรเจกต์จบ',
    tag: 'ติดตามสถานะ',
    description: 'บันทึกหัวข้อ เอกสาร และติดตามขั้นตอนการอนุมัติและการสอบโครงงานได้อย่างโปร่งใส',
    to: '/projects',
  },
  {
    key: 'portfolio',
    accent: 'green',
    icon: FolderGit2,
    title: 'ผลงาน / Portfolio',
    tag: 'แฟ้มสะสมผลงาน',
    description: 'รวบรวมโครงงาน ผลงานดีเด่น และเรซูเม่พร้อมเชื่อมโยงกับข้อมูลการฝึกงานและสหกิจศึกษา',
    to: '/portfolio',
  },
];

// โมดูลย่อใน Mini Preview Card ฝั่งขวาของ Hero (ไม่ใช้ตัวเลขสมมติ)
const PREVIEW_TILES = [
  { accent: 'purple', icon: Users, label: 'สถานะนักศึกษา', meta: 'กำลังศึกษา · ข้อมูลปัจจุบัน' },
  { accent: 'blue', icon: GraduationCap, label: 'ทำเนียบศิษย์เก่า', meta: 'ประวัติการจบ · เส้นทางอาชีพ' },
  { accent: 'amber', icon: FolderKanban, label: 'ปริญญานิพนธ์', meta: 'ยื่นหัวข้อ · รอสอบ · สมบูรณ์' },
  { accent: 'green', icon: FolderGit2, label: 'พอร์ตโฟลิโอ', meta: 'ผลงาน · ทักษะ · เรซูเม่' },
];

const JOURNEY_STEPS = [
  { label: 'เข้าศึกษา', accent: 'purple' },
  { label: 'ทำโปรเจกต์จบ', accent: 'amber' },
  { label: 'สหกิจศึกษา', accent: 'green' },
  { label: 'ศิษย์เก่า', accent: 'blue' },
];

const SHORT_THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const formatShortDate = (dateString) => {
  if (!dateString) return '';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${SHORT_THAI_MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
};

export default function Home({ sessionError = '', onRetry }) {
  const { user, refreshUser, logout } = useAuth();
  const mainPage = user && mainPageOf(user);
  const [latestNews, setLatestNews] = useState([]);

  // เข้าหรือออกจากระบบที่แท็บอื่นหรือที่ ERP แล้วกลับมา (รวมปุ่มย้อนกลับที่คืนหน้าเดิมจาก bfcache)
  useEffect(() => {
    let last = 0;
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 1000) return;
      last = Date.now();
      refreshUser();
    };
    const onPageShow = (event) => { if (event.persisted) check(); };
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', check);
    };
  }, [refreshUser]);

  // API ข่าวต้องใช้ auth จึงดึงข่าวล่าสุดเฉพาะเมื่อผู้ใช้เข้าสู่ระบบแล้วเท่านั้น
  useEffect(() => {
    if (!user) {
      setLatestNews([]);
      return undefined;
    }
    let active = true;
    newsEventService.getAll({ is_published: true })
      .then((res) => {
        if (!active || !res?.success || !Array.isArray(res.data)) return;
        const sorted = [...res.data].sort((a, b) => {
          if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
          return new Date(b.event_date || b.created_at || 0) - new Date(a.event_date || a.created_at || 0);
        });
        setLatestNews(sorted.slice(0, 3));
      })
      .catch(() => {
        if (active) setLatestNews([]);
      });
    return () => { active = false; };
  }, [user]);

  const handleSignIn = () => {
    redirectToLogin('/', { force: true });
  };

  return (
    <div className="profile-home">
      <ProfileNavbar
        user={user}
        contained={false}
        showShortcut={true}
        onLogin={handleSignIn}
        onLogout={() => logout({ stay: true })}
      />

      <main className="profile-home-main">
        {sessionError && (
          <div className="profile-home-notice" role="status">
            <span className="profile-home-notice-msg">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>ยังไม่สามารถตรวจสอบสถานะเซสชันได้ในขณะนี้</span>
            </span>
            {onRetry && (
              <button type="button" onClick={onRetry} className="profile-home-notice-retry">
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ลองตรวจสอบอีกครั้ง</span>
              </button>
            )}
          </div>
        )}

        {/* 1. Hero Section (2 คอลัมน์บน Desktop) */}
        <section className="profile-home-hero" aria-labelledby="profile-home-title">
          <div className="profile-home-hero-copy">
            <span className="profile-home-badge">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>LASC SSKRU · Student Database</span>
            </span>

            {user && (
              <p className="profile-home-greeting">
                สวัสดี คุณ{displayNameOf(user)}
              </p>
            )}

            <h1 id="profile-home-title">
              ระบบฐานข้อมูล<span className="profile-home-title-accent">นักศึกษา</span>
            </h1>

            <p className="profile-home-lead">
              ศูนย์กลางจัดการประวัตินักศึกษา ทำเนียบศิษย์เก่า ปริญญานิพนธ์/โปรเจกต์จบ
              และแฟ้มสะสมผลงาน (Portfolio) ของคณะศิลปศาสตร์และวิทยาศาสตร์ มหาวิทยาลัยราชภัฏศรีสะเกษ
            </p>

            <div className="profile-home-cta-group">
              {user ? (
                <Link to={mainPage.to} className="profile-home-btn-primary">
                  <span>เข้าสู่ระบบ{mainPage.label}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              ) : (
                <button type="button" onClick={handleSignIn} className="profile-home-btn-primary">
                  <span>เข้าสู่ระบบส่วนกลาง</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              )}

              {user ? (
                <Link to="/news-events" className="profile-home-btn-secondary">
                  <Megaphone className="w-4 h-4" aria-hidden="true" />
                  <span>ข่าวสารและกิจกรรม</span>
                </Link>
              ) : (
                <a href={withFromTheme(COOP_URL)} onClick={(e) => { e.currentTarget.href = withFromTheme(COOP_URL); }} className="profile-home-btn-secondary">
                  <Briefcase className="w-4 h-4" aria-hidden="true" />
                  <span>ระบบสหกิจศึกษา</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          {/* ฝั่งขวา: Mini Preview Card สไตล์หน้า Dashboard */}
          <aside className="profile-home-preview" aria-label="ตัวอย่างโมดูลหลักในแดชบอร์ด">
            <div className="profile-home-preview-bar" />
            <div className="profile-home-preview-head">
              <div className="profile-home-preview-title">
                <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
                <span>ภาพรวมแดชบอร์ด</span>
              </div>
              <span className="profile-home-preview-status">
                <span className="profile-home-live-dot" aria-hidden="true" />
                เชื่อมโยง LASC ERP
              </span>
            </div>

            <div className="profile-home-preview-grid">
              {PREVIEW_TILES.map(({ accent, icon: Icon, label, meta }) => (
                <div key={label} className={`profile-home-mini-tile accent-${accent}`}>
                  <div className="profile-home-mini-top">
                    <span className="profile-home-mini-icon" aria-hidden="true">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="profile-home-mini-label">{label}</span>
                  </div>
                  <p className="profile-home-mini-meta">{meta}</p>
                </div>
              ))}
            </div>

            <div className="profile-home-journey">
              <div className="profile-home-journey-label">เส้นทางข้อมูลนักศึกษาในระบบ</div>
              <div className="profile-home-journey-steps">
                {JOURNEY_STEPS.map((step, index) => (
                  <React.Fragment key={step.label}>
                    <span className={`profile-home-journey-pill accent-${step.accent}`}>
                      {step.label}
                    </span>
                    {index < JOURNEY_STEPS.length - 1 && (
                      <ArrowRight className="w-3 h-3 profile-home-journey-arrow" aria-hidden="true" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </aside>
        </section>

        {/* 2. การ์ดจุดเด่น 4 โมดูลหลัก (สไตล์ KPI Card จาก Dashboard) */}
        <section className="profile-home-section" aria-labelledby="profile-home-modules-title">
          <div className="profile-home-section-head">
            <div>
              <h2 id="profile-home-modules-title">โมดูลสำคัญของระบบ</h2>
              <p>เข้าถึงข้อมูลและการทำงานหลักได้จากแดชบอร์ดเดียว ทั้งนักศึกษา ศิษย์เก่า และอาจารย์</p>
            </div>
          </div>

          <div className="profile-home-modules">
            {MODULE_CARDS.map(({ key, accent, icon: Icon, title, tag, description, to }) => {
              const cardInner = (
                <>
                  <div className="profile-home-module-bar" aria-hidden="true" />
                  <div className="profile-home-module-body">
                    <div className="profile-home-module-top">
                      <span className="profile-home-module-icon" aria-hidden="true">
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="profile-home-module-tag">{tag}</span>
                    </div>
                    <h3>{title}</h3>
                    <p>{description}</p>
                    <span className="profile-home-module-link">
                      <span>{user ? 'เปิดดูโมดูล' : 'เข้าสู่ระบบเพื่อใช้งาน'}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </>
              );

              return user ? (
                <Link key={key} to={to} className={`profile-home-module-card accent-${accent}`}>
                  {cardInner}
                </Link>
              ) : (
                <button
                  key={key}
                  type="button"
                  onClick={handleSignIn}
                  className={`profile-home-module-card accent-${accent}`}
                >
                  {cardInner}
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. ข่าวสารและประชาสัมพันธ์ (เมื่อล็อกอินและมีข่าว) หรือการ์ดแนะนำการเชื่อมต่อบัญชี & LINE */}
        {user && latestNews.length > 0 ? (
          <section className="profile-home-news-panel" aria-labelledby="profile-home-news-title">
            <div className="profile-home-news-bar" aria-hidden="true" />
            <div className="profile-home-news-inner">
              <div className="profile-home-news-head">
                <div className="profile-home-news-heading">
                  <span className="profile-home-news-icon" aria-hidden="true">
                    <Megaphone className="w-5 h-5" />
                  </span>
                  <div>
                    <h2 id="profile-home-news-title">ข่าวสารและประชาสัมพันธ์ล่าสุด</h2>
                    <p>ประกาศและกิจกรรมสำคัญจากคณะและสาขาวิชา</p>
                  </div>
                </div>
                <Link to="/news-events" className="profile-home-news-all">
                  <span>ดูทั้งหมด</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="profile-home-news-grid">
                {latestNews.map((item) => (
                  <Link key={item.id} to="/news-events" className="profile-home-news-card">
                    <div className="profile-home-news-meta">
                      <span className="profile-home-news-type">
                        {item.event_type || 'ประกาศ'}
                      </span>
                      {item.is_pinned && (
                        <span className="profile-home-news-pin">
                          <Pin className="w-3 h-3" aria-hidden="true" />
                          ปักหมุด
                        </span>
                      )}
                    </div>
                    <h3>{item.title}</h3>
                    {item.event_date && (
                      <div className="profile-home-news-date">
                        <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{formatShortDate(item.event_date)}</span>
                      </div>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          </section>
        ) : (
          <section className="profile-home-news-panel" aria-labelledby="profile-home-connect-title">
            <div className="profile-home-news-bar" aria-hidden="true" />
            <div className="profile-home-news-inner">
              <div className="profile-home-news-head">
                <div className="profile-home-news-heading">
                  <span className="profile-home-news-icon" aria-hidden="true">
                    <ShieldCheck className="w-5 h-5" />
                  </span>
                  <div>
                    <h2 id="profile-home-connect-title">เชื่อมต่อบัญชีส่วนกลางและการแจ้งเตือน</h2>
                    <p>ใช้งานได้ต่อเนื่องทั้งระบบฐานข้อมูลนักศึกษา ระบบสหกิจศึกษา และ LASC ERP</p>
                  </div>
                </div>
                <a href={withFromTheme(COOP_URL)} onClick={(e) => { e.currentTarget.href = withFromTheme(COOP_URL); }} className="profile-home-news-all">
                  <span>ไประบบสหกิจศึกษา</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>

              <div className="profile-home-connect-grid">
                <div className="profile-home-connect-item accent-purple">
                  <span className="profile-home-connect-icon" aria-hidden="true">
                    <Link2 className="w-4 h-4" />
                  </span>
                  <div>
                    <h3>เข้าสู่ระบบครั้งเดียว (SSO)</h3>
                    <p>ใช้บัญชีเดียวกับ LASC ERP และระบบสหกิจศึกษา ไม่ต้องสมัครหรือจำรหัสผ่านหลายชุด</p>
                  </div>
                </div>
                <div className="profile-home-connect-item accent-green">
                  <span className="profile-home-connect-icon" aria-hidden="true">
                    <BellRing className="w-4 h-4" />
                  </span>
                  <div>
                    <h3>แจ้งเตือนผ่าน LINE และอีเมล</h3>
                    <p>รับข่าวสาร ประกาศสำคัญ การอนุมัติโครงงาน และการแจ้งเตือนกำหนดการได้ทันที</p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* 4. Footer */}
      <footer className="profile-home-footer">
        <div className="profile-home-footer-inner">
          <div className="profile-home-footer-brand">
            <strong>คณะศิลปศาสตร์และวิทยาศาสตร์</strong>
            <span>มหาวิทยาลัยราชภัฏศรีสะเกษ</span>
          </div>
          <div className="profile-home-footer-meta">
            <span>
              <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              319 ถนนไทยพันทา ต.โพธิ์ อ.เมือง จ.ศรีสะเกษ 33000
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
