import { useEffect, useMemo, useState } from 'react';
import UtilityBar from '../../components/UtilityBar';
import PublicSiteHeader from '../../components/PublicSiteHeader';
import SubNav from '../../components/SubNav';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import {
  ChevronRightIcon,
  ChevronLeftIcon,
  ChevronDownIcon,
  MagnifyingGlassIcon,
  MegaphoneIcon,
  MapPinIcon,
  CalendarIcon,
  NewspaperIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  UserCircleIcon,
} from '@heroicons/react/24/outline';
import { RotateCcw } from 'lucide-react';

const ALL_DEPARTMENTS = [
  'สาขาวิชาวิทยาการคอมพิวเตอร์',
  'สาขาวิชาเทคโนโลยีคอมพิวเตอร์และดิจิทัล',
  'สาขาวิชาสาธารณสุขชุมชน',
  'สาขาวิชาวิทยาศาสตร์การกีฬา',
  'สาขาวิชาเทคโนโลยีการเกษตร',
  'สาขาวิชาเทคโนโลยีและนวัตกรรมอาหาร',
  'สาขาวิชาอาชีวอนามัยและความปลอดภัย',
  'สาขาวิชาวิศวกรรมซอฟต์แวร์และปัญญาประดิษฐ์',
  'สาขาวิชาวิศวกรรมโลจิสติกส์',
  'สาขาวิชาวิศวกรรมการจัดการอุตสาหกรรมและสิ่งแวดล้อม',
  'สาขาวิชาการออกแบบผลิตภัณฑ์และนวัตกรรมวัสดุ',
  'สาขาวิชาเทคโนโลยีโยธาและสถาปัตยกรรม',
];

const categoryPill = {
  'ประชาสัมพันธ์': 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]',
  'ฝึกประสบการณ์วิชาชีพ': 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)]',
  'รับสมัคร': 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)]',
  'ประกาศ': 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]',
  'กิจกรรม': 'bg-[var(--coop-info-bg)] text-[var(--coop-info)] border border-[var(--coop-info-border)]',
  'วิชาการ': 'bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]',
  'ศิษย์เก่า': 'bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border border-[var(--coop-warning-border)]',
  'ด่วน': 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)]',
  'ทั่วไป': 'bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] border border-[var(--coop-border)]',
};

const PAGE_SIZE = 9;

const normalizeDept = (s = '') => s.replace(/สาขาวิชา/g, '').replace(/\s+/g, '').trim();

const NewsListPage = () => {
  const navigate = useNavigate();
  const [news, setNews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [department, setDepartment] = useState('all');
  const [sortBy, setSortBy] = useState('latest');
  const [page, setPage] = useState(1);

  useEffect(() => {
    api.get('/public/announcements')
      .then(res => setNews(res.data.data || []))
      .catch(() => setNews([]))
      .finally(() => setLoading(false));
  }, []);

  const categories = useMemo(
    () => [...new Set(news.map(n => n.category).filter(Boolean))],
    [news]
  );

  const hasDepartmentData = useMemo(
    () => news.some(n => n.department || n.major),
    [news]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const normSelectedDept = department === 'all' ? '' : normalizeDept(department);

    let list = news.filter(n => {
      const matchesSearch = !q
        || (n.title || '').toLowerCase().includes(q)
        || (n.summary || '').toLowerCase().includes(q)
        || (n.content || '').toLowerCase().includes(q);
      const matchesCategory = category === 'all' || n.category === category;
      const newsDept = normalizeDept(n.department || n.major || '');
      const matchesDept = department === 'all'
        || !newsDept
        || newsDept.includes(normSelectedDept)
        || normSelectedDept.includes(newsDept);
      return matchesSearch && matchesCategory && matchesDept;
    });

    list = [...list].sort((a, b) => {
      const pinDiff = (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0);
      if (sortBy === 'pinned') return pinDiff;
      const da = new Date(a.published_at || a.created_at).getTime();
      const db = new Date(b.published_at || b.created_at).getTime();
      if (sortBy === 'oldest') return da - db;
      return pinDiff || (db - da);
    });

    return list;
  }, [news, search, category, department, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const hasFilter = search.trim() !== '' || category !== 'all' || department !== 'all' || sortBy !== 'latest';

  const resetFilters = () => {
    setSearch('');
    setCategory('all');
    setDepartment('all');
    setSortBy('latest');
    setPage(1);
  };

  const selectClass = 'w-full appearance-none rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface-nested)] px-4 py-2.5 pr-10 text-sm font-medium text-[var(--coop-text-secondary)] transition focus:border-purple-600 focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-4 focus:ring-purple-500/10 cursor-pointer';
  const chevron = (
    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-[var(--coop-muted)]">
      <ChevronDownIcon className="w-4 h-4" />
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--coop-surface-nested)]">
      <UtilityBar />
      <PublicSiteHeader />
      <SubNav />

      {/* Hero Header */}
      <div className="text-white relative overflow-hidden" style={{ background: 'linear-gradient(90deg, #1e1b4b 0%, #3b0764 18%, #5b21b6 48%, #6d28d9 66%, #4c1d95 86%, #2e1065 100%)' }}>
        <div className="absolute bottom-0 left-0 right-0 h-[3px] z-10 pointer-events-none" style={{ background: 'linear-gradient(90deg, #b8860b 0%, #d4af37 18%, #fde047 50%, #f59e0b 78%, #b8860b 100%)' }} />
        <div className="absolute -top-16 -right-10 w-64 h-64 bg-purple-400/20 rounded-full blur-3xl" />
        <div className="absolute -bottom-20 -left-10 w-72 h-72 bg-fuchsia-400/15 rounded-full blur-3xl" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 relative">
          <nav className="flex items-center gap-1.5 text-xs text-purple-200/80 mb-4">
            <Link to="/" className="hover:text-white no-underline text-purple-200/80 transition-colors">หน้าแรก</Link>
            <ChevronRightIcon className="w-3.5 h-3.5" />
            <span className="text-white font-medium">ข่าวสารและประกาศ</span>
          </nav>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/10 text-purple-200 border border-white/20 backdrop-blur-md mb-3">
            <MegaphoneIcon className="w-3.5 h-3.5" /> ประชาสัมพันธ์
          </span>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight m-0 text-white">
            ข่าวสารและประกาศทั้งหมด
          </h1>
          <p className="mt-2 text-purple-100/85 text-sm sm:text-base max-w-2xl font-light m-0">
            ติดตามข่าวสารการรับสมัคร กำหนดการ และประกาศสำคัญเกี่ยวกับการฝึกประสบการณ์วิชาชีพ
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        {/* Filter Bar */}
        <div className="bg-[var(--coop-surface)] rounded-3xl shadow-xl shadow-purple-950/5 border border-[var(--coop-primary-soft-border)] p-5 sm:p-6 -mt-8 relative z-10">
          <div className={`grid grid-cols-1 gap-3.5 ${hasDepartmentData ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
            <div className="relative">
              <MagnifyingGlassIcon className="w-4 h-4 text-purple-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1); }}
                placeholder="ค้นหาหัวข้อข่าว, เนื้อหา..."
                className="w-full rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface-nested)] pl-11 pr-4 py-2.5 text-sm font-medium text-[var(--coop-text-secondary)] transition focus:border-purple-600 focus:bg-[var(--coop-surface)] focus:outline-none focus:ring-4 focus:ring-purple-500/10"
              />
            </div>

            <div className="relative">
              <select
                value={category}
                onChange={e => { setCategory(e.target.value); setPage(1); }}
                className={selectClass}
              >
                <option value="all">ทุกหมวดหมู่</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              {chevron}
            </div>

            {hasDepartmentData && (
              <div className="relative">
                <select
                  value={department}
                  onChange={e => { setDepartment(e.target.value); setPage(1); }}
                  className={selectClass}
                >
                  <option value="all">ทุกสาขาวิชา (12 สาขา)</option>
                  {ALL_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                {chevron}
              </div>
            )}

            <div className="flex gap-2">
              <div className="relative flex-1">
                <select
                  value={sortBy}
                  onChange={e => { setSortBy(e.target.value); setPage(1); }}
                  className={selectClass}
                >
                  <option value="latest">ล่าสุด</option>
                  <option value="oldest">เก่าที่สุด</option>
                  <option value="pinned">ข่าวปักหมุดก่อน</option>
                </select>
                {chevron}
              </div>
              {hasFilter && (
                <button
                  onClick={resetFilters}
                  title="ล้างตัวกรอง"
                  className="shrink-0 w-[42px] rounded-xl border border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] hover:bg-purple-600 hover:text-white hover:border-purple-600 flex items-center justify-center transition-all cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 text-xs text-[var(--coop-muted)] font-medium">
            พบ <span className="text-[var(--coop-primary)] font-bold">{filtered.length}</span> รายการ
          </div>
        </div>

        {/* News Grid */}
        <div className="mt-8">
          {loading ? (
            <div className="flex justify-center py-20">
              <div className="w-10 h-10 rounded-full border-4 border-[var(--coop-primary-soft-border)] border-t-purple-600 animate-spin" />
            </div>
          ) : pageItems.length === 0 ? (
            <div className="bg-[var(--coop-surface)] rounded-3xl border border-[var(--coop-border)] shadow-sm py-16 px-6 flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-full bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] flex items-center justify-center mb-4">
                <NewspaperIcon className="w-10 h-10" />
              </div>
              <h3 className="text-lg font-bold text-[var(--coop-text)] m-0 mb-1.5">ไม่พบข่าวสารหรือประกาศที่ตรงกับเงื่อนไข</h3>
              <p className="text-sm text-[var(--coop-muted)] m-0 mb-5">ลองเปลี่ยนคำค้นหา หรือเลือกหมวดหมู่อื่นเพิ่มเติม</p>
              {hasFilter && (
                <button
                  onClick={resetFilters}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] hover:bg-purple-600 hover:text-white border border-[var(--coop-primary-soft-border)] px-5 py-2.5 rounded-xl transition-all cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> ล้างการค้นหา
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {pageItems.map(item => (
                  <div
                    key={item.id}
                    onClick={() => navigate(`/news/${item.id}`)}
                    className="group rounded-2xl border border-[var(--coop-border)] bg-[var(--coop-surface)] hover:border-[var(--coop-primary-soft-border)] hover:shadow-xl hover:-translate-y-1 transition-all duration-300 overflow-hidden flex flex-col cursor-pointer"
                  >
                    {(item.cover_image || item.coverImage) ? (
                      <div className="aspect-[16/9] overflow-hidden">
                        <img
                          src={item.cover_image || item.coverImage}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      </div>
                    ) : (
                      <div className="aspect-[16/9] bg-gradient-to-br from-[var(--coop-primary-soft)] via-[var(--coop-primary-soft)] to-[var(--coop-primary-soft)] relative overflow-hidden flex items-center justify-center">
                        <div className="absolute -top-8 -right-8 w-32 h-32 bg-[var(--coop-primary-soft-border)] rounded-full blur-2xl" />
                        <div className="absolute -bottom-10 -left-6 w-36 h-36 bg-[var(--coop-primary-soft-border)] rounded-full blur-2xl" />
                        <MegaphoneIcon className="w-10 h-10 text-[var(--coop-primary)] relative" />
                      </div>
                    )}

                    <div className="p-5 flex flex-col gap-2.5 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`font-semibold px-3 py-1 rounded-full text-[11px] ${categoryPill[item.category] || categoryPill['ทั่วไป']}`}>
                          {item.category}
                        </span>
                        {item.is_pinned ? (
                          <span className="bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border border-[var(--coop-warning-border)] px-2.5 py-1 rounded-full text-[11px] font-medium inline-flex items-center gap-1">
                            <MapPinIcon className="w-3 h-3" /> ปักหมุด
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-[var(--coop-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <CalendarIcon className="w-3.5 h-3.5" />
                          {new Date(item.published_at || item.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <UserCircleIcon className="w-3.5 h-3.5" />
                          {item.author && item.author.toLowerCase() !== 'admin' ? item.author : 'งานฝึกประสบการณ์วิชาชีพ'}
                        </span>
                      </div>

                      <h3 className="m-0 text-base font-bold text-[var(--coop-text)] group-hover:text-[var(--coop-primary)] line-clamp-2 leading-snug transition-colors">
                        {item.title}
                      </h3>

                      <p className="m-0 line-clamp-2 text-[var(--coop-muted)] text-sm leading-relaxed flex-1">
                        {item.summary || item.content}
                      </p>

                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--coop-primary)] group-hover:text-[var(--coop-primary)] mt-1 transition-colors">
                        อ่านรายละเอียด <ArrowRightIcon className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-10">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={safePage === 1}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface)] text-[var(--coop-text-secondary)] hover:border-[var(--coop-primary-soft-border)] hover:text-[var(--coop-primary)] disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                  >
                    <ChevronLeftIcon className="w-3.5 h-3.5" /> ย้อนกลับ
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                    <button
                      key={p}
                      onClick={() => setPage(p)}
                      className={`w-10 h-10 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        p === safePage
                          ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-500/25 border border-transparent'
                          : 'border border-[var(--coop-border)] bg-[var(--coop-surface)] text-[var(--coop-text-secondary)] hover:border-[var(--coop-primary-soft-border)] hover:text-[var(--coop-primary)]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                  <button
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    disabled={safePage === totalPages}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl border border-[var(--coop-border)] bg-[var(--coop-surface)] text-[var(--coop-text-secondary)] hover:border-[var(--coop-primary-soft-border)] hover:text-[var(--coop-primary)] disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                  >
                    ถัดไป <ChevronRightIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default NewsListPage;
