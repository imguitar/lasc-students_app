import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Pencil, Trash2, Pin, Megaphone, Calendar } from 'lucide-react';
import { newsEventService } from '../services';
import { fileUrl } from '../services/api';
import ConfirmDialog from './ConfirmDialog';
import UnifiedNewsDialog from './UnifiedNewsDialog';

const CATEGORIES = ['ประชาสัมพันธ์', 'ฝึกประสบการณ์วิชาชีพ', 'กิจกรรม', 'วิชาการ', 'ศิษย์เก่า', 'ด่วน'];
const STATUS_LABELS = {
  draft: { label: 'แบบร่าง', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  published: { label: 'เผยแพร่แล้ว', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  archived: { label: 'เก็บถาวร', className: 'bg-slate-100 text-slate-600 border-slate-200' },
};

/**
 * แผงจัดการข่าวรวมศูนย์สำหรับผู้ดูแลระบบ / อาจารย์ / เจ้าหน้าที่
 * ใช้ student_app.news_events เป็น Single Source of Truth ร่วมกับระบบฝึกประสบการณ์วิชาชีพ
 */
export default function UnifiedNewsManager({ canManage = true, canCoop = false, autoOpenCreate = false, onChanged, onSelect }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = canManage
        ? await newsEventService.getManaged()
        : await newsEventService.getAll();
      setItems(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (canManage && autoOpenCreate) {
      setEditing(null);
      setDialogOpen(true);
    }
  }, [canManage, autoOpenCreate]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (canManage && statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      const cat = item.category || item.type;
      if (categoryFilter !== 'ALL' && cat !== categoryFilter) return false;
      if (!q) return true;
      return (item.title || '').toLowerCase().includes(q)
        || (item.summary || '').toLowerCase().includes(q);
    });
  }, [items, search, statusFilter, categoryFilter, canManage]);

  const handleTogglePin = async (id) => {
    try {
      await newsEventService.togglePin(id);
      await load();
      onChanged?.();
    } catch {
      // ignore
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await newsEventService.delete(deleting.id);
      setDeleting(null);
      await load();
      onChanged?.();
    } catch (err) {
      setDeleteError(err.response?.data?.message || 'ลบข่าวไม่สำเร็จ');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface)] shadow-sm overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-[var(--pf-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--pf-soft)] text-[var(--pf-primary)] flex items-center justify-center shrink-0">
            <Megaphone size={20} />
          </div>
          <div className="min-w-0">
            <h2 className="m-0 text-base font-bold text-[var(--pf-text)] truncate">
              {canManage ? 'จัดการข่าวสารรวมศูนย์' : 'รายการข่าวสารและประกาศ'}
            </h2>
            <p className="m-0 text-xs text-[var(--pf-muted)]">
              {canManage
                ? 'สร้าง/แก้ไขข่าวสำหรับระบบฐานข้อมูลนักศึกษาและระบบฝึกประสบการณ์วิชาชีพ'
                : 'ค้นหาและกรองข่าวสาร ประกาศ และกิจกรรมตามหมวดหมู่'}
            </p>
          </div>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => { setEditing(null); setDialogOpen(true); }}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-[var(--pf-primary)] text-white text-sm font-semibold cursor-pointer hover:opacity-90 shrink-0"
          >
            <Plus size={16} />
            <span>สร้างข่าวใหม่</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="p-4 border-b border-[var(--pf-border)] bg-[var(--pf-bg)] flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pf-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาหัวข้อหรือสรุปข่าว..."
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-xs sm:text-sm text-[var(--pf-text)] focus:outline-none focus:ring-2 focus:ring-[var(--pf-primary)]/30"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-xs sm:text-sm text-[var(--pf-text)]"
        >
          <option value="ALL">ทุกหมวดหมู่</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {canManage && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 px-3 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-xs sm:text-sm text-[var(--pf-text)]"
          >
            <option value="ALL">ทุกสถานะ</option>
            <option value="published">เผยแพร่แล้ว</option>
            <option value="draft">แบบร่าง</option>
            <option value="archived">เก็บถาวร</option>
          </select>
        )}
      </div>

      {/* List */}
      {loading ? (
        <div className="p-8 text-center text-sm text-[var(--pf-muted)]">กำลังโหลดรายการข่าว...</div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-sm text-[var(--pf-muted)]">ยังไม่มีข่าวที่ตรงเงื่อนไข</div>
      ) : (
        <ul className="divide-y divide-[var(--pf-border)] m-0 p-0 list-none">
          {filtered.map((item) => {
            const st = STATUS_LABELS[item.status] || STATUS_LABELS.draft;
            const dateVal = item.publish_at || item.created_at;
            return (
              <li key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-[var(--pf-bg)] transition-colors">
                {item.cover_image ? (
                  <img
                    src={fileUrl(item.cover_image)}
                    alt={item.title}
                    onClick={() => onSelect?.(item)}
                    className={`w-full sm:w-20 h-32 sm:h-14 rounded-xl object-cover border border-[var(--pf-border)] shrink-0${onSelect ? ' cursor-pointer' : ''}`}
                  />
                ) : (
                  <div
                    onClick={() => onSelect?.(item)}
                    className={`w-full sm:w-20 h-14 rounded-xl bg-[var(--pf-soft)] text-[var(--pf-primary)] flex items-center justify-center shrink-0${onSelect ? ' cursor-pointer' : ''}`}
                  >
                    <Megaphone size={18} />
                  </div>
                )}
                <div
                  onClick={() => onSelect?.(item)}
                  className={`min-w-0 flex-1 space-y-1${onSelect ? ' cursor-pointer' : ''}`}
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {item.is_pinned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                        <Pin size={10} /> ปักหมุด
                      </span>
                    )}
                    {canManage && (
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${st.className}`}>{st.label}</span>
                    )}
                    {(item.category || item.type) && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--pf-soft)] text-[var(--pf-primary)]">{item.category || item.type}</span>
                    )}
                    {canManage && (
                      <span className="text-[11px] text-[var(--pf-muted)]">
                        {(item.target_systems || []).map((s) => (s === 'coop' ? 'ฝึกประสบการณ์' : 'ฐานข้อมูลนักศึกษา')).join(' + ')}
                      </span>
                    )}
                    {dateVal && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--pf-muted)]">
                        <Calendar size={11} /> {new Date(dateVal).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    )}
                  </div>
                  <p className="m-0 text-sm font-bold text-[var(--pf-text)] truncate">{item.title}</p>
                  {item.summary && (
                    <p className="m-0 text-xs text-[var(--pf-muted)] line-clamp-1">{item.summary}</p>
                  )}
                </div>
                {canManage && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTogglePin(item.id)}
                      title={item.is_pinned ? 'เลิกปักหมุด' : 'ปักหมุด'}
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition ${
                        item.is_pinned ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-[var(--pf-surface)] border-[var(--pf-border)] text-[var(--pf-muted)] hover:text-[var(--pf-primary)]'
                      }`}
                    >
                      <Pin size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => { setEditing(item); setDialogOpen(true); }}
                      title="แก้ไข"
                      className="w-9 h-9 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-[var(--pf-text-secondary)] hover:text-[var(--pf-primary)] flex items-center justify-center cursor-pointer"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDeleteError(''); setDeleting(item); }}
                      title="ลบ"
                      className="w-9 h-9 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <UnifiedNewsDialog
        open={dialogOpen}
        item={editing}
        canCoop={canCoop}
        onClose={() => setDialogOpen(false)}
        onSaved={() => { load(); onChanged?.(); }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="ยืนยันการลบข่าวสาร"
        message={deleting ? `ต้องการลบข่าว “${deleting.title}” ออกจากระบบหรือไม่? ข่าวนี้จะหายจากทั้งสองระบบที่เลือกแสดงผลไว้` : ''}
        confirmLabel="ลบข่าว"
        cancelLabel="ยกเลิก"
        danger
        busy={deleteBusy}
        error={deleteError}
        icon={Trash2}
        onConfirm={handleConfirmDelete}
        onClose={() => { if (!deleteBusy) setDeleting(null); }}
      />
    </section>
  );
}
