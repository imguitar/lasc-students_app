import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Mail, Pencil, Pin, Plus, Search, Trash2 } from 'lucide-react';
import { newsEventService } from '../services';
import { NEWS_CATEGORIES, NEWS_STATUSES, NEWS_SYSTEMS, errorMessage, newsStatus, statusLabel, systemsLabel } from '../constants/news';
import { formatThaiDate } from './MonthlyNewsSection';
import { useToast } from './ui/use-toast';
import ConfirmDialog from './ConfirmDialog';
import UnifiedNewsDialog from './UnifiedNewsDialog';
import NewsEmailDialog from './news/NewsEmailDialog';
import { NewsBadges, NewsCover } from './news/NewsCard';
import './news/news.css';

/** ตารางจัดการข่าวของทั้งสองระบบ แสดงเฉพาะข่าวที่ผู้ใช้มีสิทธิ์จัดการ (backend คัดให้) */
export default function UnifiedNewsManager({ systems, isAdmin, onView }) {
  const { toast } = useToast();
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('loading');
  const [filters, setFilters] = useState({ search: '', category: '', system: '', status: '' });
  const [editing, setEditing] = useState(null); // null = ปิด, { id } = แก้ไข, {} = สร้าง
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [emailing, setEmailing] = useState(null);

  const load = useCallback(async () => {
    try {
      setItems((await newsEventService.getManaged()).data);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const query = filters.search.normalize('NFC').trim().toLowerCase();
    return items.filter((item) => (!filters.category || item.category === filters.category)
      && (!filters.system || item.target_systems.includes(filters.system))
      && (!filters.status || newsStatus(item) === filters.status)
      && (!query || `${item.title} ${item.summary || ''}`.normalize('NFC').toLowerCase().includes(query)));
  }, [items, filters]);

  const pin = async (item) => {
    try {
      const { message } = await newsEventService.togglePin(item.id);
      toast({ title: message });
      load();
    } catch (err) {
      toast({ variant: 'destructive', title: errorMessage(err, 'เปลี่ยนการปักหมุดไม่สำเร็จ') });
    }
  };
  const remove = async () => {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await newsEventService.delete(deleting.id);
      setDeleting(null);
      toast({ title: 'ลบข่าวเรียบร้อยแล้ว' });
      load();
    } catch (err) {
      setDeleteError(errorMessage(err, 'ลบข่าวไม่สำเร็จ'));
    } finally {
      setDeleteBusy(false);
    }
  };

  const filter = (name, label, options) => (
    <select aria-label={label} className="news-input" value={filters[name]} onChange={(event) => setFilters({ ...filters, [name]: event.target.value })}>
      <option value="">{label}</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
  const actions = (item) => (
    <div className="flex items-center gap-1.5">
      <button type="button" className={`news-icon-btn${item.is_pinned ? ' is-on' : ''}`} aria-pressed={item.is_pinned} title={item.is_pinned ? 'เลิกปักหมุด' : 'ปักหมุด'} aria-label={`${item.is_pinned ? 'เลิกปักหมุด' : 'ปักหมุด'} ${item.title}`} onClick={() => pin(item)}><Pin aria-hidden="true" /></button>
      <button type="button" className="news-icon-btn" title="เปิดอ่าน" aria-label={`เปิดอ่าน ${item.title}`} onClick={() => onView(item.id)}><Eye aria-hidden="true" /></button>
      {isAdmin && item.target_systems.includes('profile') && newsStatus(item) === 'published' && (
        <button type="button" className="news-icon-btn" title="ส่งอีเมลแจ้งข่าว" aria-label={`ส่งอีเมลแจ้งข่าว ${item.title}`} onClick={() => setEmailing(item)}><Mail aria-hidden="true" /></button>
      )}
      <button type="button" className="news-icon-btn" title="แก้ไข" aria-label={`แก้ไข ${item.title}`} onClick={() => setEditing({ id: item.id })}><Pencil aria-hidden="true" /></button>
      <button type="button" className="news-icon-btn is-danger" title="ลบ" aria-label={`ลบ ${item.title}`} onClick={() => { setDeleteError(''); setDeleting(item); }}><Trash2 aria-hidden="true" /></button>
    </div>
  );
  const badge = (item) => <span className={`news-badge is-${newsStatus(item)}`}>{statusLabel(newsStatus(item))}</span>;
  const period = (item) => `${formatThaiDate(item.published_at)}${item.expire_at ? ` ถึง ${formatThaiDate(item.expire_at)}` : ''}`;

  return (
    <section className="space-y-4" aria-label="จัดการข่าว">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_repeat(3,190px)_auto]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pf-muted)] pointer-events-none" aria-hidden="true" />
          <input type="search" aria-label="ค้นหาข่าว" placeholder="ค้นหาหัวข้อหรือสรุปข่าว" className="news-input !pl-10" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
        </div>
        {filter('category', 'ทุกหมวดหมู่', NEWS_CATEGORIES.map((value) => ({ value, label: value })))}
        {filter('system', 'ทุกระบบ', NEWS_SYSTEMS.map(({ value, short }) => ({ value, label: short })))}
        {filter('status', 'ทุกสถานะ', NEWS_STATUSES)}
        <button type="button" className="news-btn-primary" onClick={() => setEditing({})}><Plus aria-hidden="true" />สร้างข่าว</button>
      </div>

      <div className="rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface)] overflow-hidden">
        {status !== 'ready' || !filtered.length ? (
          <div className="py-14 px-4 flex flex-col items-center gap-3 text-center text-sm text-[var(--pf-text-secondary)]" role={status === 'error' ? 'alert' : 'status'}>
            {status === 'loading' && 'กำลังโหลดรายการข่าว...'}
            {status === 'error' && <>โหลดรายการข่าวไม่สำเร็จ<button type="button" className="news-btn" onClick={() => { setStatus('loading'); load(); }}>ลองใหม่</button></>}
            {status === 'ready' && (items.length
              ? <>ไม่พบข่าวตามตัวกรอง<button type="button" className="news-btn" onClick={() => setFilters({ search: '', category: '', system: '', status: '' })}>ล้างตัวกรอง</button></>
              : 'ยังไม่มีข่าว กด “สร้างข่าว” เพื่อเริ่มต้น')}
          </div>
        ) : (
          <>
            <table className="hidden md:table w-full text-sm text-left border-collapse">
              <thead><tr className="bg-[var(--pf-surface-nested)] text-xs text-[var(--pf-text-secondary)]">{['ข่าว', 'แสดงในระบบ', 'สถานะ', ''].map((head) => <th key={head} scope="col" className="px-4 py-3 font-semibold whitespace-nowrap">{head || <span className="sr-only">จัดการ</span>}</th>)}</tr></thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id} className="border-t border-[var(--pf-border)] align-middle">
                    <td className="px-4 py-3"><div className="flex items-center gap-3"><div className="w-24 shrink-0 rounded-lg overflow-hidden"><NewsCover url={item.cover_image} /></div><div className="min-w-0 space-y-1"><p className="m-0 font-semibold text-[var(--pf-text)] line-clamp-2 [overflow-wrap:anywhere]">{item.title}</p><NewsBadges news={item} /></div></div></td>
                    <td className="px-4 py-3 text-[var(--pf-text-secondary)]">{systemsLabel(item.target_systems)}</td>
                    <td className="px-4 py-3">{badge(item)}<p className="m-0 mt-1 text-xs text-[var(--pf-muted)]">{period(item)}</p></td>
                    <td className="px-4 py-3 w-px">{actions(item)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="md:hidden m-0 p-0 list-none">
              {filtered.map((item) => (
                <li key={item.id} className="p-4 space-y-3 border-t first:border-t-0 border-[var(--pf-border)]">
                  <NewsBadges news={item}>{badge(item)}</NewsBadges>
                  <p className="m-0 text-[15px] font-semibold text-[var(--pf-text)] [overflow-wrap:anywhere]">{item.title}</p>
                  <p className="m-0 text-xs leading-relaxed text-[var(--pf-muted)]">{systemsLabel(item.target_systems)}<br />{period(item)}</p>
                  {actions(item)}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {editing && <UnifiedNewsDialog itemId={editing.id} systems={systems} isAdmin={isAdmin} onClose={() => setEditing(null)} onSaved={(saved) => { toast({ title: `บันทึกข่าวแล้ว: ${statusLabel(newsStatus(saved))}` }); load(); }} />}
      {emailing && <NewsEmailDialog event={emailing} onClose={() => setEmailing(null)} onSent={load} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        icon={Trash2}
        title="ลบข่าวนี้?"
        message={deleting ? `“${deleting.title}” พร้อมรูปและไฟล์แนบจะถูกลบถาวรจาก ${systemsLabel(deleting.target_systems)}` : ''}
        confirmLabel="ลบข่าว"
        busy={deleteBusy}
        error={deleteError}
        onConfirm={remove}
        onClose={() => setDeleting(null)}
      />
    </section>
  );
}
