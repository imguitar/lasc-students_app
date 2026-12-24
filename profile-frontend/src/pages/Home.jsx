import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Building2,
  Calendar,
  ChevronRight,
  FolderKanban,
  GraduationCap,
  Images,
  LayoutDashboard,
  MapPin,
  Megaphone,
  Pin,
  RefreshCw,
  ShieldCheck,
  UserCircle,
  Users,
} from 'lucide-react';
import { BASE_PATH, fileUrl, redirectToLogin } from '../services/api';
import { COOP_URL, ERP_URL, newsEventService } from '../services';
import { withFromTheme } from '../utils/themeTransition';
import { useAuth } from '../context/AuthContext';
import ProfileNavbar from '../components/ProfileNavbar';
import { displayNameOf } from '../components/HomeUserMenu';
import { formatThaiDate } from '../components/MonthlyNewsSection';
import './Home.css';

const STAFF_ROLES = ['admin', 'teacher', 'advisor'];

const PROFILE_MENU = { to: '/profile', icon: UserCircle, title: 'โปรไฟล์ของฉัน', description: 'ดูและแก้ไขข้อมูลส่วนตัวและช่องทางติดต่อ' };
const ALUMNI_MENU = { to: '/alumni', icon: GraduationCap, title: 'ทำเนียบศิษย์เก่า', description: 'ค้นหารุ่นพี่ที่สำเร็จการศึกษาและเส้นทางอาชีพ' };

// ชื่อเมนูและสิทธิ์ตรงกับแถบเมนูใน Layout.jsx
const STAFF_MENUS = [
  { to: '/students', icon: Users, title: 'จัดการนักศึกษา', description: 'ค้นหาและดูข้อมูลนักศึกษาจากทะเบียนกลาง' },
  { to: '/projects', icon: FolderKanban, title: 'จัดการโปรเจกต์จบ', description: 'ตรวจหัวข้อ เอกสาร และติดตามสถานะโครงงาน' },
  ALUMNI_MENU,
  { to: '/portfolio', icon: Images, title: 'ผลงานนักศึกษา', description: 'ชมแฟ้มสะสมผลงานและทักษะของนักศึกษา' },
  { to: '/departments', icon: Building2, title: 'ข้อมูลสาขาวิชา', description: 'ข้อมูลและรายละเอียดของสาขาวิชาในคณะ' },
  PROFILE_MENU,
];
const STUDENT_MENUS = [
  PROFILE_MENU,
  { to: '/projects', icon: FolderKanban, title: 'ปริญญานิพนธ์ / โปรเจกต์จบ', description: 'บันทึกหัวข้อ เอกสาร และติดตามผลการอนุมัติ' },
  { to: '/portfolio', icon: Images, title: 'ผลงาน / Portfolio', description: 'รวบรวมผลงานและทักษะไว้ในแฟ้มเดียว' },
  ALUMNI_MENU,
  { to: '/news-events', icon: Megaphone, title: 'ข่าวสารและกิจกรรม', description: 'ประกาศและกิจกรรมจากคณะและสาขาวิชา' },
];

const overviewItems = (isStaff) => [
  isStaff
    ? { to: '/students', icon: Users, label: 'สถานะนักศึกษา', meta: 'ข้อมูลปัจจุบันจากทะเบียนกลาง' }
    : { to: '/profile', icon: UserCircle, label: 'ข้อมูลนักศึกษา', meta: 'ข้อมูลส่วนตัวและการศึกษา' },
  { to: '/alumni', icon: GraduationCap, label: 'ทำเนียบศิษย์เก่า', meta: 'ประวัติการจบและเส้นทางอาชีพ' },
  { to: '/projects', icon: FolderKanban, label: 'ปริญญานิพนธ์', meta: 'หัวข้อ เอกสาร และสถานะ' },
  { to: '/portfolio', icon: Images, label: 'พอร์ตโฟลิโอ', meta: 'ผลงาน ทักษะ และเรซูเม่' },
];

const NEWS_LIMIT = 4;
const isPinned = (item) => Boolean(item.is_pinned);

/** ลิงก์ภายในระบบ: ผู้ที่ยังไม่เข้าสู่ระบบจะไปหน้าเข้าสู่ระบบก่อน แล้วกลับมาหน้าที่เลือก */
function AppLink({ user, to, children, ...props }) {
  if (user) return <Link to={to} {...props}>{children}</Link>;
  return <button type="button" onClick={() => redirectToLogin(to, { force: true })} {...props}>{children}</button>;
}

function NewsCover({ item }) {
  const [failed, setFailed] = useState(false);
  if (item.image_url && !failed) {
    return <img src={fileUrl(item.image_url)} alt="" loading="lazy" onError={() => setFailed(true)} />;
  }
  return (
    <span className="profile-home-news-fallback">
      <img src={`${BASE_PATH}/logo.png`} alt="" loading="lazy" />
    </span>
  );
}

function NewsSection({ user, sectionRef }) {
  const [news, setNews] = useState([]);
  const [status, setStatus] = useState('loading');
  const userId = user?.id;

  // API ข่าวต้องเข้าสู่ระบบ และคัดกลุ่มเป้าหมาย (คณะ/สาขา/ชั้นปี) ตามผู้ใช้ให้แล้ว
  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const res = await newsEventService.getAll({ is_published: true });
      // อาจารย์ได้ฉบับร่างของตนเองติดมาด้วย หน้าแรกแสดงเฉพาะที่เผยแพร่แล้ว
      const published = (res?.data || []).filter((item) => item.is_published);
      published.sort((a, b) => isPinned(b) - isPinned(a) || new Date(b.created_at) - new Date(a.created_at));
      setNews(published.slice(0, NEWS_LIMIT));
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => { if (userId) load(); }, [userId, load]);

  let body;
  if (!user) {
    body = (
      <div className="profile-home-empty">
        <Megaphone aria-hidden="true" />
        <strong>เข้าสู่ระบบเพื่อดูข่าวสาร</strong>
        <p>ระบบจะแสดงประกาศและกิจกรรมที่ตรงกับคณะ สาขา และชั้นปีของคุณ</p>
        <AppLink user={user} to="/news-events" className="profile-home-btn-secondary">เข้าสู่ระบบ</AppLink>
      </div>
    );
  } else if (status === 'loading') {
    body = (
      <div className="profile-home-news-grid" role="status" aria-label="กำลังโหลดข่าวสาร">
        {Array.from({ length: NEWS_LIMIT }, (_, index) => <div key={index} className="profile-home-news-skeleton" />)}
      </div>
    );
  } else if (status === 'error') {
    body = (
      <div className="profile-home-empty" role="alert">
        <AlertTriangle aria-hidden="true" />
        <strong>โหลดข่าวสารไม่สำเร็จ</strong>
        <p>กรุณาตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง</p>
        <button type="button" onClick={load} className="profile-home-btn-secondary">ลองใหม่</button>
      </div>
    );
  } else if (news.length === 0) {
    body = (
      <div className="profile-home-empty">
        <Megaphone aria-hidden="true" />
        <strong>ยังไม่มีข่าวสารในขณะนี้</strong>
        <p>เมื่อคณะหรือสาขาวิชาเผยแพร่ประกาศ ข่าวล่าสุดจะแสดงที่นี่</p>
        <Link to="/news-events" className="profile-home-btn-secondary">ไปหน้าข่าวสารและกิจกรรม</Link>
      </div>
    );
  } else {
    body = (
      <div className="profile-home-news-grid">
        {news.map((item) => (
          <Link key={item.id} to={`/news-events?id=${item.id}`} className="profile-home-news-card">
            <div className="profile-home-news-cover"><NewsCover item={item} /></div>
            <div className="profile-home-news-body">
              <div className="profile-home-news-meta">
                <span className="profile-home-news-type">{item.type || 'ประกาศ'}</span>
                {isPinned(item) && (
                  <span className="profile-home-news-pin"><Pin aria-hidden="true" />ปักหมุด</span>
                )}
              </div>
              <h3>{item.title}</h3>
              {item.description && <p>{item.description}</p>}
              <span className="profile-home-news-date">
                <Calendar aria-hidden="true" />
                เผยแพร่ {formatThaiDate(item.created_at)}
              </span>
            </div>
          </Link>
        ))}
      </div>
    );
  }

  return (
    <section ref={sectionRef} tabIndex={-1} className="profile-home-section profile-home-news" aria-labelledby="profile-home-news-title">
      <div className="profile-home-section-head">
        <div>
          <h2 id="profile-home-news-title">ข่าวสารและประกาศจากระบบ</h2>
          <p>ประกาศและกิจกรรมล่าสุดจากคณะและสาขาวิชา</p>
        </div>
        {user && news.length > 0 && (
          <Link to="/news-events" className="profile-home-more">
            ดูข่าวทั้งหมด<ArrowRight aria-hidden="true" />
          </Link>
        )}
      </div>
      {body}
    </section>
  );
}

/** ลิงก์ข้ามระบบ: อ่านธีมตอนกดเพื่อส่ง from_theme ให้ตรงกับที่ผู้ใช้เห็นอยู่ */
function SystemLink({ url, icon: Icon, title, description }) {
  return (
    <a
      href={withFromTheme(url)}
      onClick={(event) => { event.currentTarget.href = withFromTheme(url); }}
      className="profile-home-system"
    >
      <span className="profile-home-icon" aria-hidden="true"><Icon /></span>
      <span className="profile-home-system-text">
        <strong>{title}</strong>
        <span>{description}</span>
      </span>
      <ArrowRight className="profile-home-go" aria-hidden="true" />
    </a>
  );
}

export default function Home({ sessionError = '', onRetry }) {
  const { user, refreshUser, logout } = useAuth();
  const newsRef = useRef(null);
  const isStaff = STAFF_ROLES.includes(user?.role);
  const menus = isStaff ? STAFF_MENUS : STUDENT_MENUS;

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

  const showNews = () => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    newsRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    newsRef.current?.focus({ preventScroll: true });
  };

  return (
    <div className="profile-home">
      <ProfileNavbar
        user={user}
        contained={false}
        showShortcut={true}
        onLogin={() => redirectToLogin('/', { force: true })}
        onLogout={() => logout({ stay: true })}
      />

      <main className="profile-home-main">
        {sessionError && (
          <div className="profile-home-notice" role="status">
            <span className="profile-home-notice-msg">
              <AlertTriangle aria-hidden="true" />
              <span>ยังไม่สามารถตรวจสอบสถานะเซสชันได้ในขณะนี้</span>
            </span>
            {onRetry && (
              <button type="button" onClick={onRetry} className="profile-home-notice-retry">
                <RefreshCw aria-hidden="true" />
                <span>ลองตรวจสอบอีกครั้ง</span>
              </button>
            )}
          </div>
        )}

        <section className="profile-home-hero" aria-labelledby="profile-home-title">
          <div className="profile-home-hero-copy">
            {user && <p className="profile-home-greeting">สวัสดี คุณ{displayNameOf(user)}</p>}
            <h1 id="profile-home-title">
              ระบบฐานข้อมูล<span className="profile-home-title-accent">นักศึกษา</span>
            </h1>
            <p className="profile-home-lead">
              ประวัตินักศึกษา โปรเจกต์จบ ผลงาน และทำเนียบศิษย์เก่า ของคณะศิลปศาสตร์และวิทยาศาสตร์ รวมไว้ในที่เดียว
            </p>
            <div className="profile-home-cta-group">
              <AppLink user={user} to="/dashboard" className="profile-home-btn-primary">
                {user ? 'เข้าสู่แดชบอร์ด' : 'เข้าสู่ระบบ'}
                <ArrowRight aria-hidden="true" />
              </AppLink>
              <button type="button" onClick={showNews} className="profile-home-btn-secondary">
                <Megaphone aria-hidden="true" />
                ข่าวสารและกิจกรรม
              </button>
            </div>
          </div>

          <aside className="profile-home-overview" aria-labelledby="profile-home-overview-title">
            <div className="profile-home-overview-head">
              <h2 id="profile-home-overview-title">
                <LayoutDashboard aria-hidden="true" />
                ภาพรวมแดชบอร์ด
              </h2>
              <span className="profile-home-overview-badge">เชื่อมโยง LASC ERP</span>
            </div>
            <ul>
              {overviewItems(isStaff || !user).map(({ to, icon: Icon, label, meta }) => (
                <li key={to}>
                  <AppLink user={user} to={to} className="profile-home-overview-item">
                    <span className="profile-home-icon" aria-hidden="true"><Icon /></span>
                    <span className="profile-home-overview-text">
                      <strong>{label}</strong>
                      <span>{meta}</span>
                    </span>
                    <ChevronRight className="profile-home-go" aria-hidden="true" />
                  </AppLink>
                </li>
              ))}
            </ul>
          </aside>
        </section>

        <section className="profile-home-section" aria-labelledby="profile-home-menus-title">
          <div className="profile-home-section-head">
            <div>
              <h2 id="profile-home-menus-title">เมนูสำคัญของระบบ</h2>
              <p>{user ? 'เลือกงานที่ต้องการได้ทันที' : 'เข้าสู่ระบบเพื่อเริ่มใช้งาน'}</p>
            </div>
          </div>
          <div className="profile-home-menus">
            {menus.map(({ to, icon: Icon, title, description }) => (
              <AppLink key={to} user={user} to={to} className="profile-home-menu-card">
                <span className="profile-home-icon is-large" aria-hidden="true"><Icon /></span>
                <strong>{title}</strong>
                <span>{description}</span>
              </AppLink>
            ))}
          </div>
        </section>

        <NewsSection user={user} sectionRef={newsRef} />

        <section className="profile-home-section" aria-labelledby="profile-home-systems-title">
          <div className="profile-home-section-head">
            <div>
              <h2 id="profile-home-systems-title">เชื่อมต่อระบบในเครือคณะ</h2>
              <p>ใช้บัญชีเดียวกัน ไม่ต้องเข้าสู่ระบบซ้ำ</p>
            </div>
          </div>
          <div className="profile-home-systems">
            <SystemLink
              url={COOP_URL}
              icon={Briefcase}
              title="ระบบฝึกประสบการณ์วิชาชีพ"
              description="ยื่นคำร้อง ติดตามสถานะ และบันทึกการฝึกงาน"
            />
            {isStaff && (
              <SystemLink
                url={ERP_URL}
                icon={ShieldCheck}
                title="ระบบส่วนกลาง (LASC ERP)"
                description="งานบุคลากรและงานบริหารของคณะ สำหรับอาจารย์และบุคลากร"
              />
            )}
          </div>
        </section>
      </main>

      <footer className="profile-home-footer">
        <div className="profile-home-footer-inner">
          <div className="profile-home-footer-brand">
            <strong>คณะศิลปศาสตร์และวิทยาศาสตร์</strong>
            <span>มหาวิทยาลัยราชภัฏศรีสะเกษ</span>
          </div>
          <span className="profile-home-footer-meta">
            <MapPin aria-hidden="true" />
            319 ถนนไทยพันทา ต.โพธิ์ อ.เมือง จ.ศรีสะเกษ 33000
          </span>
        </div>
      </footer>
    </div>
  );
}
