import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Megaphone, Newspaper, Search, Settings2 } from 'lucide-react';
import { newsEventService } from '../services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/use-toast';
import { NEWS_CATEGORIES, errorMessage } from '../constants/news';
import { THAI_MONTHS } from '../components/MonthlyNewsSection';
import UnifiedNewsManager from '../components/UnifiedNewsManager';
import NewsArticle from '../components/news/NewsArticle';
import NewsCard from '../components/news/NewsCard';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog';
import '../components/news/news.css';

const PAGE = 12;
const EMPTY = { search: '', category: '', month: '', year: '' };
const thisYear = new Date().getFullYear() + 543;
const YEARS = [thisYear + 1, thisYear, thisYear - 1, thisYear - 2, thisYear - 3];

function NewsReader({ linkTo }) {
  const [filters, setFilters] = useState(EMPTY);
  const [news, setNews] = useState([]);
  const [status, setStatus] = useState('loading');
  const [limit, setLimit] = useState(PAGE);
  const [attempt, setAttempt] = useState(0);
  const filtering = Object.values(filters).some(Boolean);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await newsEventService.getAll(Object.fromEntries(Object.entries(filters).filter(([, value]) => value)));
        if (active) { setNews(data); setLimit(PAGE); setStatus('ready'); }
      } catch {
        if (active) setStatus('error');
      }
    }, filters.search ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [filters, attempt]);

  const filter = (name, label, options) => (
    <select aria-label={label} className="news-input" value={filters[name]} onChange={(event) => setFilters({ ...filters, [name]: event.target.value })}>
      <option value="">{label}</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
  return (
    <>
      <div className="grid gap-2 grid-cols-2 lg:grid-cols-[minmax(0,1fr)_200px_150px_130px]">
        <div className="relative col-span-2 lg:col-span-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pf-muted)] pointer-events-none" aria-hidden="true" />
          <input type="search" aria-label="ค้นหาข่าว" placeholder="ค้นหาหัวข้อ เนื้อหา หรือสถานที่" className="news-input !pl-10" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
        </div>
        <div className="col-span-2 lg:col-span-1">{filter('category', 'ทุกหมวดหมู่', NEWS_CATEGORIES.map((value) => ({ value, label: value })))}</div>
        {filter('month', 'ทุกเดือน', THAI_MONTHS)}
        {filter('year', 'ทุกปี', YEARS.map((value) => ({ value, label: `พ.ศ. ${value}` })))}
      </div>
      {status !== 'ready' || !news.length ? (
        <div role={status === 'error' ? 'alert' : 'status'} className="py-16 px-4 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--pf-border-strong)] bg-[var(--pf-surface)] text-center text-sm text-[var(--pf-text-secondary)]">
          <Megaphone size={28} className="text-[var(--pf-brand-accent)]" aria-hidden="true" />
          {status === 'loading' && 'กำลังโหลดข่าว...'}
          {status === 'error' && <>โหลดข่าวไม่สำเร็จ<button type="button" className="news-btn" onClick={() => { setStatus('loading'); setAttempt(attempt + 1); }}>ลองใหม่</button></>}
          {status === 'ready' && (filtering ? <>ไม่พบข่าวตามที่ค้นหา<button type="button" className="news-btn" onClick={() => setFilters(EMPTY)}>ล้างตัวกรอง</button></> : 'ยังไม่มีข่าวในขณะนี้')}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{news.slice(0, limit).map((item) => <NewsCard key={item.id} news={item} to={linkTo(item.id)} />)}</div>
          {news.length > limit && <div className="text-center"><button type="button" className="news-btn" onClick={() => setLimit(limit + PAGE)}>แสดงเพิ่ม ({news.length - limit})</button></div>}
        </>
      )}
    </>
  );
}

/** ข่าวสารและกิจกรรม: อ่านข่าว (/news-events), เปิดข่าว (?id=), จัดการข่าว (?manage=1 ใช้จาก coop ด้วย) */
export default function NewsEvents() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [article, setArticle] = useState(null);
  const id = params.get('id');
  const systems = user?.news_systems || [];
  const canManage = systems.length > 0;
  const isAdmin = user?.role === 'admin';
  // แอดมินเข้าหน้านี้เพื่อจัดการข่าวเป็นหลัก ผู้อื่นเริ่มที่หน้าอ่านข่าว
  const managing = params.has('manage') ? params.get('manage') === '1' : isAdmin;
  const linkTo = (next, manage = managing) => {
    const query = new URLSearchParams({ ...(manage !== isAdmin ? { manage: manage ? '1' : '0' } : {}), ...(next ? { id: next } : {}) }).toString();
    return `/news-events${query ? `?${query}` : ''}`;
  };

  useEffect(() => {
    setArticle(null);
    if (!id) return undefined;
    let active = true;
    newsEventService.getById(id).then((res) => { if (active) setArticle(res.data); }).catch((err) => {
      if (!active) return;
      toast({ variant: 'destructive', title: errorMessage(err, 'เปิดข่าวไม่สำเร็จ') });
      navigate(linkTo(null), { replace: true });
    });
    return () => { active = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => navigate(linkTo(null), { replace: true });

  return (
    <div className="space-y-5 min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="m-0 text-2xl font-bold text-[var(--pf-text)]">{managing ? 'จัดการข่าว' : 'ข่าวสารและกิจกรรม'}</h1>
          <p className="m-0 mt-1 text-sm text-[var(--pf-text-secondary)]">{managing ? 'สร้างครั้งเดียว เลือกแสดงในระบบฐานข้อมูลนักศึกษาหรือระบบฝึกประสบการณ์วิชาชีพ' : 'ประกาศและกิจกรรมจากคณะและสาขาวิชา'}</p>
        </div>
        {canManage && (
          <button type="button" className="news-btn" onClick={() => navigate(linkTo(null, !managing))}>
            {managing ? <><Newspaper aria-hidden="true" />ไปหน้าอ่านข่าว</> : <><Settings2 aria-hidden="true" />จัดการข่าว</>}
          </button>
        )}
      </header>
      {!managing && <NewsReader linkTo={linkTo} />}
      {managing && (canManage
        ? <UnifiedNewsManager systems={systems} isAdmin={isAdmin} onView={(next) => navigate(linkTo(next))} />
        : <div role="alert" className="news-alert">บัญชีของคุณไม่มีสิทธิ์จัดการข่าว</div>)}

      <Dialog open={Boolean(id && article)} onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent className="max-w-3xl max-h-[92dvh] overflow-y-auto overflow-x-hidden p-4 pt-12 sm:p-8 sm:pt-12 !bg-[var(--pf-surface)] !border-[var(--pf-border)] text-[var(--pf-text)] sm:rounded-2xl">
          <DialogTitle className="sr-only">{article?.title}</DialogTitle>
          <DialogDescription className="sr-only">รายละเอียดข่าว</DialogDescription>
          {article && <NewsArticle news={article} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
