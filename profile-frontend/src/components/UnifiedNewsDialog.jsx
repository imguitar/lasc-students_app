import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Eye, Pencil, UploadCloud, Trash2, Pin, Calendar, FileText,
  Image as ImageIcon, LoaderCircle, Check, ExternalLink, Megaphone
} from 'lucide-react';
import { uploadService, newsEventService } from '../services';
import { fileUrl } from '../services/api';

const CATEGORIES = ['ประชาสัมพันธ์', 'ฝึกประสบการณ์วิชาชีพ', 'กิจกรรม', 'วิชาการ', 'ศิษย์เก่า', 'ด่วน'];
const ROLE_OPTIONS = [
  { value: 'all', label: 'ทุกคน' },
  { value: 'student', label: 'นักศึกษา' },
  { value: 'advisor', label: 'อาจารย์' },
  { value: 'alumni', label: 'ศิษย์เก่า' },
  { value: 'staff', label: 'เจ้าหน้าที่' },
];
const STATUS_OPTIONS = [
  { value: 'draft', label: 'แบบร่าง' },
  { value: 'published', label: 'เผยแพร่แล้ว' },
  { value: 'archived', label: 'เก็บถาวร' },
];

const toInputDateTime = (val) => {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const emptyForm = (canCoop) => ({
  title: '',
  summary: '',
  content: '',
  category: 'ประชาสัมพันธ์',
  target_systems: canCoop ? ['profile', 'coop'] : ['profile'],
  target_roles: ['all'],
  cover_image: '',
  gallery: [],
  attachments: [],
  status: 'draft',
  publish_at: '',
  expire_at: '',
  is_pinned: false,
  external_url: '',
  cta_label: '',
});

/**
 * ฟอร์มสร้าง/แก้ไขข่าวรวมศูนย์ (Single Source of Truth: student_app.news_events)
 * ใช้ var(--pf-*) รองรับ Light/Dark และมือถือ ~390px พร้อม Preview การ์ดข่าวก่อนเผยแพร่
 */
export default function UnifiedNewsDialog({ open, item, canCoop = false, onClose, onSaved }) {
  const [form, setForm] = useState(() => emptyForm(canCoop));
  const [mode, setMode] = useState('edit'); // 'edit' | 'preview'
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setMode('edit');
    if (item) {
      setForm({
        title: item.title || '',
        summary: item.summary || '',
        content: item.content || item.description || '',
        category: CATEGORIES.includes(item.category) ? item.category : 'ประชาสัมพันธ์',
        target_systems: Array.isArray(item.target_systems) && item.target_systems.length > 0 ? item.target_systems : ['profile'],
        target_roles: Array.isArray(item.target_roles) && item.target_roles.length > 0 ? item.target_roles : ['all'],
        cover_image: item.cover_image || item.image_url || '',
        gallery: Array.isArray(item.gallery) ? item.gallery : [],
        attachments: Array.isArray(item.attachments) ? item.attachments : [],
        status: ['draft', 'published', 'archived'].includes(item.status) ? item.status : (item.is_published ? 'published' : 'draft'),
        publish_at: toInputDateTime(item.publish_at),
        expire_at: toInputDateTime(item.expire_at),
        is_pinned: Boolean(item.is_pinned),
        external_url: item.external_url || '',
        cta_label: item.cta_label || '',
      });
    } else {
      setForm(emptyForm(canCoop));
    }
  }, [open, item, canCoop]);

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, saving, onClose]);

  if (!open) return null;

  const toggleSystem = (sys) => {
    setForm((prev) => {
      const has = prev.target_systems.includes(sys);
      const next = has ? prev.target_systems.filter((s) => s !== sys) : [...prev.target_systems, sys];
      return { ...prev, target_systems: next };
    });
  };

  const toggleRole = (role) => {
    setForm((prev) => {
      if (role === 'all') return { ...prev, target_roles: ['all'] };
      const withoutAll = prev.target_roles.filter((r) => r !== 'all');
      const next = withoutAll.includes(role)
        ? withoutAll.filter((r) => r !== role)
        : [...withoutAll, role];
      return { ...prev, target_roles: next.length > 0 ? next : ['all'] };
    });
  };

  const handleUploadCover = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading('cover');
    setError('');
    try {
      const res = await uploadService.uploadNewsImage(file);
      const url = res?.data?.file_path || res?.data?.url || res?.url;
      if (!url) throw new Error('อัปโหลดรูปปกไม่สำเร็จ');
      setForm((prev) => ({ ...prev, cover_image: url }));
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'อัปโหลดรูปปกไม่สำเร็จ');
    } finally {
      setUploading('');
    }
  };

  const handleUploadGallery = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setUploading('gallery');
    setError('');
    try {
      const added = [];
      for (const file of files) {
        if (form.gallery.length + added.length >= 12) break;
        const res = await uploadService.uploadNewsImage(file);
        const url = res?.data?.file_path || res?.data?.url || res?.url;
        if (url) added.push({ url, name: res?.data?.original_name || file.name, size: file.size });
      }
      setForm((prev) => ({ ...prev, gallery: [...prev.gallery, ...added] }));
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'อัปโหลดรูปประกอบไม่สำเร็จ');
    } finally {
      setUploading('');
    }
  };

  const handleUploadAttachments = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setUploading('attachment');
    setError('');
    try {
      const added = [];
      for (const file of files) {
        if (form.attachments.length + added.length >= 10) break;
        const res = await uploadService.uploadNewsAttachment(file);
        const url = res?.data?.file_path || res?.data?.url || res?.url;
        if (url) added.push({ url, name: res?.data?.original_name || file.name, size: file.size });
      }
      setForm((prev) => ({ ...prev, attachments: [...prev.attachments, ...added] }));
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'อัปโหลดไฟล์แนบไม่สำเร็จ');
    } finally {
      setUploading('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.title.trim()) return setError('กรุณากรอกหัวข้อข่าว');
    if (form.target_systems.length === 0) return setError('กรุณาเลือกระบบปลายทางอย่างน้อย 1 ระบบ');
    if (form.status !== 'draft' && !form.content.trim()) return setError('กรุณากรอกเนื้อหาข่าวก่อนเผยแพร่');

    setSaving(true);
    try {
      const payload = {
        ...form,
        title: form.title.trim(),
        summary: form.summary.trim() || null,
        content: form.content,
        publish_at: form.publish_at ? new Date(form.publish_at).toISOString() : null,
        expire_at: form.expire_at ? new Date(form.expire_at).toISOString() : null,
        external_url: form.external_url.trim() || null,
        cta_label: form.external_url.trim() ? (form.cta_label.trim() || null) : null,
        cover_image: form.cover_image || null,
      };
      const res = item?.id
        ? await newsEventService.update(item.id, payload)
        : await newsEventService.create(payload);
      onSaved?.(res?.data || res);
      onClose?.();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'บันทึกข่าวไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = 'w-full rounded-xl border border-[var(--pf-border)] bg-[var(--pf-bg)] px-3.5 py-2.5 text-sm text-[var(--pf-text)] focus:outline-none focus:ring-2 focus:ring-[var(--pf-primary)]/30 focus:border-[var(--pf-primary)]';
  const labelClass = 'block text-xs font-semibold text-[var(--pf-text-secondary)] mb-1.5';

  const modal = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-sm"
      onClick={() => { if (!saving) onClose?.(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unified-news-dialog-title"
        className="w-full max-w-3xl max-h-[92vh] rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--pf-border)] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 id="unified-news-dialog-title" className="m-0 text-base sm:text-lg font-bold text-[var(--pf-text)] truncate">
              {item ? 'แก้ไขข่าวสารและประกาศ' : 'สร้างข่าวสารและประกาศใหม่'}
            </h2>
            <p className="m-0 text-xs text-[var(--pf-muted)]">บันทึกครั้งเดียว แสดงผลได้ทั้งระบบฐานข้อมูลนักศึกษาและระบบฝึกประสบการณ์วิชาชีพ</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMode(mode === 'edit' ? 'preview' : 'edit')}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-soft)] text-xs font-semibold text-[var(--pf-primary)] cursor-pointer hover:opacity-90"
            >
              {mode === 'edit' ? <><Eye size={14} /> ตัวอย่าง</> : <><Pencil size={14} /> กลับไปแก้ไข</>}
            </button>
            <button
              type="button"
              onClick={() => { if (!saving) onClose?.(); }}
              aria-label="ปิดหน้าต่าง"
              className="w-9 h-9 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-bg)] text-[var(--pf-muted)] hover:text-[var(--pf-text)] flex items-center justify-center cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {mode === 'preview' ? (
            <div className="space-y-4">
              <p className="m-0 text-xs font-semibold text-[var(--pf-muted)]">ตัวอย่างการ์ดข่าวก่อนเผยแพร่</p>
              <article className="max-w-md mx-auto rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface)] overflow-hidden shadow-md">
                {form.cover_image ? (
                  <img src={fileUrl(form.cover_image)} alt={form.title || 'รูปปกข่าว'} className="w-full h-44 object-cover" />
                ) : (
                  <div className="w-full h-36 bg-[var(--pf-soft)] text-[var(--pf-primary)] flex items-center justify-center">
                    <Megaphone size={36} />
                  </div>
                )}
                <div className="p-4 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {form.is_pinned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                        <Pin size={11} /> ปักหมุด
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--pf-soft)] text-[var(--pf-primary)]">
                      {form.category}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold border border-[var(--pf-border)] text-[var(--pf-muted)]">
                      {STATUS_OPTIONS.find((s) => s.value === form.status)?.label}
                    </span>
                  </div>
                  <h3 className="m-0 text-base font-bold text-[var(--pf-text)] leading-snug">
                    {form.title || 'หัวข้อข่าวสาร...'}
                  </h3>
                  <p className="m-0 text-xs text-[var(--pf-text-secondary)] line-clamp-3">
                    {form.summary || form.content?.replace(/<[^>]+>/g, '') || 'สรุปเนื้อหาข่าว...'}
                  </p>
                  <div className="pt-2 border-t border-[var(--pf-border)] flex items-center justify-between text-[11px] text-[var(--pf-muted)]">
                    <span className="inline-flex items-center gap-1"><Calendar size={12} /> {form.publish_at ? new Date(form.publish_at).toLocaleDateString('th-TH') : 'เผยแพร่ทันที'}</span>
                    <span>{form.target_systems.map((s) => (s === 'coop' ? 'ฝึกประสบการณ์' : 'ฐานข้อมูลนักศึกษา')).join(' + ')}</span>
                  </div>
                </div>
              </article>
            </div>
          ) : (
            <form id="unified-news-form" onSubmit={handleSubmit} className="space-y-5">
              {/* Main Info */}
              <div className="space-y-3.5">
                <div>
                  <label className={labelClass} htmlFor="news-title">หัวข้อข่าว *</label>
                  <input
                    id="news-title"
                    type="text"
                    required
                    maxLength={250}
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="เช่น เปิดรับสมัครนักศึกษาฝึกงาน ภาคการศึกษาที่ 1/2569"
                    className={inputClass}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className={labelClass} htmlFor="news-category">หมวดหมู่ *</label>
                    <select
                      id="news-category"
                      value={form.category}
                      onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                      className={inputClass}
                    >
                      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="news-status">สถานะการเผยแพร่</label>
                    <select
                      id="news-status"
                      value={form.status}
                      onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                      className={inputClass}
                    >
                      {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className={labelClass} htmlFor="news-summary">สรุปสั้น (แสดงบนการ์ดข่าว)</label>
                  <input
                    id="news-summary"
                    type="text"
                    maxLength={300}
                    value={form.summary}
                    onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
                    placeholder="สรุปใจความสำคัญ 1–2 บรรทัด"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="news-content">เนื้อหาแบบละเอียด (ระบบกรอง XSS อัตโนมัติ)</label>
                  <textarea
                    id="news-content"
                    rows={5}
                    value={form.content}
                    onChange={(e) => setForm((p) => ({ ...p, content: e.target.value }))}
                    placeholder="กรอกรายละเอียดข่าว ประกาศ หรือกำหนดการ..."
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Scope: Systems & Roles */}
              <div className="rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-bg)] p-4 space-y-3.5">
                <div>
                  <span className={labelClass}>แสดงผลในระบบปลายทาง *</span>
                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[var(--pf-text)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.target_systems.includes('profile')}
                        onChange={() => toggleSystem('profile')}
                        className="w-4 h-4 accent-[var(--pf-primary)]"
                      />
                      <span>แสดงในระบบฐานข้อมูลนักศึกษา</span>
                    </label>
                    {canCoop && (
                      <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[var(--pf-text)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.target_systems.includes('coop')}
                          onChange={() => toggleSystem('coop')}
                          className="w-4 h-4 accent-[var(--pf-primary)]"
                        />
                        <span>แสดงในระบบฝึกประสบการณ์วิชาชีพ</span>
                      </label>
                    )}
                  </div>
                </div>
                <div>
                  <span className={labelClass}>กลุ่มเป้าหมาย</span>
                  <div className="flex flex-wrap gap-2">
                    {ROLE_OPTIONS.map((r) => {
                      const active = form.target_roles.includes(r.value);
                      return (
                        <button
                          key={r.value}
                          type="button"
                          onClick={() => toggleRole(r.value)}
                          className={`inline-flex items-center gap-1 min-h-[34px] px-3 rounded-full text-xs font-semibold border cursor-pointer transition ${
                            active
                              ? 'bg-[var(--pf-primary)] text-white border-[var(--pf-primary)]'
                              : 'bg-[var(--pf-surface)] text-[var(--pf-text-secondary)] border-[var(--pf-border)] hover:border-[var(--pf-primary)]'
                          }`}
                        >
                          {active && <Check size={12} />}
                          {r.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Publish Window & Pin */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div>
                  <label className={labelClass} htmlFor="news-publish-at">วันที่เริ่มแสดงผล (เว้นว่าง = ทันที)</label>
                  <input
                    id="news-publish-at"
                    type="datetime-local"
                    value={form.publish_at}
                    onChange={(e) => setForm((p) => ({ ...p, publish_at: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="news-expire-at">วันที่สิ้นสุดการแสดงผล</label>
                  <input
                    id="news-expire-at"
                    type="datetime-local"
                    value={form.expire_at}
                    onChange={(e) => setForm((p) => ({ ...p, expire_at: e.target.value }))}
                    className={inputClass}
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--pf-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_pinned}
                  onChange={(e) => setForm((p) => ({ ...p, is_pinned: e.target.checked }))}
                  className="w-4 h-4 accent-[var(--pf-primary)]"
                />
                <Pin size={15} className="text-amber-500" />
                <span>ปักหมุดข่าวสำคัญไว้ด้านบนสุด</span>
              </label>

              {/* Media & Attachments */}
              <div className="rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-bg)] p-4 space-y-4">
                {/* Cover */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <span className={labelClass}>รูปปก (Cover Image)</span>
                    <label className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-xs font-semibold text-[var(--pf-text)] cursor-pointer hover:border-[var(--pf-primary)]">
                      {uploading === 'cover' ? <LoaderCircle size={15} className="animate-spin" /> : <ImageIcon size={15} />}
                      <span>{form.cover_image ? 'เปลี่ยนรูปปก' : 'อัปโหลดรูปปก'}</span>
                      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleUploadCover} />
                    </label>
                  </div>
                  {form.cover_image && (
                    <div className="relative w-28 h-16 rounded-xl overflow-hidden border border-[var(--pf-border)] shrink-0">
                      <img src={fileUrl(form.cover_image)} alt="รูปปก" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, cover_image: '' }))}
                        aria-label="ลบรูปปก"
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}
                </div>

                {/* Gallery */}
                <div>
                  <span className={labelClass}>รูปประกอบเพิ่มเติม ({form.gallery.length}/12)</span>
                  <label className="inline-flex items-center gap-2 min-h-[38px] px-3.5 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-xs font-semibold text-[var(--pf-text)] cursor-pointer hover:border-[var(--pf-primary)]">
                    {uploading === 'gallery' ? <LoaderCircle size={14} className="animate-spin" /> : <UploadCloud size={14} />}
                    <span>เพิ่มรูปประกอบ</span>
                    <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleUploadGallery} />
                  </label>
                  {form.gallery.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {form.gallery.map((g, i) => (
                        <div key={g.url || i} className="relative w-16 h-16 rounded-lg overflow-hidden border border-[var(--pf-border)]">
                          <img src={fileUrl(g.url)} alt={g.name || ''} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setForm((p) => ({ ...p, gallery: p.gallery.filter((_, idx) => idx !== i) }))}
                            className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Attachments */}
                <div>
                  <span className={labelClass}>ไฟล์แนบเอกสาร PDF / DOC / DOCX ({form.attachments.length}/10)</span>
                  <label className="inline-flex items-center gap-2 min-h-[38px] px-3.5 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-xs font-semibold text-[var(--pf-text)] cursor-pointer hover:border-[var(--pf-primary)]">
                    {uploading === 'attachment' ? <LoaderCircle size={14} className="animate-spin" /> : <FileText size={14} />}
                    <span>แนบเอกสาร</span>
                    <input type="file" multiple accept=".pdf,.doc,.docx" className="hidden" onChange={handleUploadAttachments} />
                  </label>
                  {form.attachments.length > 0 && (
                    <ul className="mt-2.5 space-y-1.5 list-none p-0 m-0">
                      {form.attachments.map((f, i) => (
                        <li key={f.url || i} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-[var(--pf-border)] bg-[var(--pf-surface)] text-xs text-[var(--pf-text)]">
                          <span className="truncate">{f.name || f.url}</span>
                          <button
                            type="button"
                            onClick={() => setForm((p) => ({ ...p, attachments: p.attachments.filter((_, idx) => idx !== i) }))}
                            className="text-rose-600 hover:text-rose-700 cursor-pointer shrink-0"
                            aria-label="ลบไฟล์แนบ"
                          >
                            <Trash2 size={14} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Optional External Link */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelClass} htmlFor="news-ext-url">ลิงก์เพิ่มเติม (https://...)</label>
                  <input
                    id="news-ext-url"
                    type="url"
                    value={form.external_url}
                    onChange={(e) => setForm((p) => ({ ...p, external_url: e.target.value }))}
                    placeholder="https://..."
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="news-cta">ข้อความบนปุ่มลิงก์</label>
                  <input
                    id="news-cta"
                    type="text"
                    maxLength={60}
                    value={form.cta_label}
                    onChange={(e) => setForm((p) => ({ ...p, cta_label: e.target.value }))}
                    placeholder="เช่น สมัครเข้าร่วมกิจกรรม"
                    className={inputClass}
                  />
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--pf-border)] bg-[var(--pf-bg)] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={() => onClose?.()}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-sm font-semibold text-[var(--pf-text-secondary)] cursor-pointer hover:opacity-90"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            form="unified-news-form"
            disabled={saving || Boolean(uploading)}
            onClick={(e) => { if (mode === 'preview') { e.preventDefault(); setMode('edit'); } }}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[var(--pf-primary)] text-white text-sm font-semibold cursor-pointer hover:opacity-90 disabled:opacity-60"
          >
            {saving && <LoaderCircle size={15} className="animate-spin" />}
            <span>{mode === 'preview' ? 'กลับไปแก้ไขเพื่อบันทึก' : (item ? 'บันทึกการแก้ไข' : 'บันทึกข่าว')}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
