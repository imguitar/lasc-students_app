import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Eye, FileText, Image as ImageIcon, LoaderCircle, Pencil, Paperclip, Trash2, TriangleAlert, X } from 'lucide-react';
import { departmentService, facultyService, newsEventService, uploadService } from '../services';
import { fileUrl } from '../services/api';
import { NEWS_CATEGORIES, NEWS_ROLES, NEWS_SYSTEMS, NEWS_TARGETS, errorMessage, newsStatus, plainText } from '../constants/news';
import ConfirmDialog from './ConfirmDialog';
import ThaiTimeInput from './ThaiTimeInput';
import NewsArticle, { Lightbox } from './news/NewsArticle';
import NewsCard from './news/NewsCard';
import './news/news.css';

const NewsEditor = lazy(() => import('./news/NewsEditor'));

const LIMITS = { gallery: 12, attachments: 10 };
const YEARS = [1, 2, 3, 4, 5];

const toInputDateTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const toISO = (value) => (value ? new Date(value).toISOString() : null);

const toForm = (item, systems) => ({
  title: item?.title || '',
  summary: item?.summary || '',
  content: item?.content || '',
  category: item?.category || NEWS_CATEGORIES[0],
  target_systems: item?.target_systems || (systems.length === 1 ? systems : []),
  target_roles: item?.target_roles || ['all'],
  target_type: item?.target_type || 'all',
  faculty_id: item?.faculty_id || '',
  department_id: item?.department_id || '',
  year_level: item?.year_level || '',
  cover_image: item?.cover_image || '',
  gallery: item?.gallery || [],
  attachments: item?.attachments || [],
  external_url: item?.external_url || '',
  cta_label: item?.cta_label || '',
  status: item?.status || 'draft',
  publish_at: toInputDateTime(item?.publish_at),
  expire_at: toInputDateTime(item?.expire_at),
  is_pinned: Boolean(item?.is_pinned),
  event_date: item?.event_date?.slice(0, 10) || '',
  end_date: item?.end_date?.slice(0, 10) || '',
  start_time: item?.start_time || '',
  end_time: item?.end_time || '',
  location: item?.location || '',
});

const move = (list, from, to) => {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

function Field({ label, htmlFor, className = '', children }) {
  return <div className={className}><label className="news-label" htmlFor={htmlFor}>{label}</label>{children}</div>;
}

function UploadButton({ icon: Icon, label, busy, disabled, ...input }) {
  return (
    <label className={`news-btn ${busy || disabled ? 'opacity-60 !cursor-not-allowed' : ''}`}>
      {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Icon aria-hidden="true" />}
      {busy ? 'กำลังอัปโหลด...' : label}
      <input type="file" className="sr-only" disabled={busy || disabled} {...input} />
    </label>
  );
}

/** ปุ่มเลื่อนลำดับและลบ ใช้ร่วมกันทั้งรูปประกอบและไฟล์แนบ */
function OrderButtons({ list, index, name, vertical, onChange }) {
  const [Back, Next] = vertical ? [ArrowUp, ArrowDown] : [ArrowLeft, ArrowRight];
  return (
    <>
      <button type="button" className="news-icon-btn" aria-label={`เลื่อน ${name} ไปก่อนหน้า`} disabled={index === 0} onClick={() => onChange(move(list, index, index - 1))}><Back aria-hidden="true" /></button>
      <button type="button" className="news-icon-btn" aria-label={`เลื่อน ${name} ไปถัดไป`} disabled={index === list.length - 1} onClick={() => onChange(move(list, index, index + 1))}><Next aria-hidden="true" /></button>
      <button type="button" className="news-icon-btn is-danger" aria-label={`ลบ ${name}`} onClick={() => onChange(list.filter((_, at) => at !== index))}><Trash2 aria-hidden="true" /></button>
    </>
  );
}

/**
 * ฟอร์มสร้าง/แก้ไขข่าวของทั้งสองระบบ (student_app.news_events)
 * เปิด = mount ใหม่ทุกครั้ง ข้อมูลของข่าวก่อนหน้าจึงไม่ค้างในฟอร์มหรือตัวแก้ไข
 * systems = ระบบที่ผู้ใช้เผยแพร่ได้จาก /auth/me; สิทธิ์จริงตรวจซ้ำที่ backend ทุกครั้ง
 */
export default function UnifiedNewsDialog({ itemId, systems = ['profile'], isAdmin = false, onClose, onSaved }) {
  const [item, setItem] = useState(null);
  const [form, setForm] = useState(null); // null = กำลังโหลด
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');
  const [image, setImage] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [faculties, setFaculties] = useState([]);
  const initial = useRef('');
  const bodyRef = useRef(null);
  const systemsKey = systems.join();

  useEffect(() => {
    let active = true;
    const start = (news) => {
      const next = toForm(news, systemsKey.split(','));
      initial.current = JSON.stringify(next);
      setItem(news);
      setForm(next);
    };
    // รายการในตารางไม่มีเนื้อหาเต็ม จึงโหลดข่าวฉบับเต็มก่อนแก้ไขเสมอ
    if (itemId) newsEventService.getById(itemId).then((res) => { if (active) start(res.data); }).catch((err) => { if (active) setError(errorMessage(err, 'โหลดข่าวไม่สำเร็จ')); });
    else start(null);
    departmentService.getAll().then((res) => { if (active) setDepartments(res.data || []); }).catch(() => {});
    facultyService.getAll().then((res) => { if (active) setFaculties(res.data || []); }).catch(() => {});
    return () => { active = false; };
  }, [itemId, systemsKey]);

  const requestClose = () => {
    if (saving) return;
    if (form && JSON.stringify(form) !== initial.current) setLeaving(true);
    else onClose();
  };
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event) => { if (event.key === 'Escape' && !leaving) closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey); };
  }, [leaving]);

  useEffect(() => { if (error) bodyRef.current?.scrollTo({ top: 0 }); }, [error]);

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const bind = (name) => ({ id: `news-${name}`, value: form[name], onChange: (event) => set({ [name]: event.target.value }) });
  const toggle = (name, value) => set({ [name]: form[name].includes(value) ? form[name].filter((entry) => entry !== value) : [...form[name], value] });
  const toggleRole = (value) => {
    if (value === 'all') { set({ target_roles: ['all'] }); return; }
    const roles = form.target_roles.filter((role) => role !== 'all');
    const next = roles.includes(value) ? roles.filter((role) => role !== value) : [...roles, value];
    set({ target_roles: next.length ? next : ['all'] });
  };

  // ข่าวที่ไม่แสดงใน coop ผู้ที่ไม่ใช่แอดมินเผยแพร่ได้เฉพาะสาขาของตนเอง (backend กำหนดสาขาให้)
  const ownDepartment = Boolean(form) && !isAdmin && !form.target_systems.includes('coop');
  const targetType = form && (ownDepartment ? (form.year_level ? 'department_year' : 'department') : form.target_type);
  const restricted = form && (targetType !== 'all' || !form.target_roles.includes('all'));

  const upload = async (kind, files, send, add) => {
    setUploading(kind);
    setError('');
    try {
      for (const file of files) {
        const { data } = await send(file);
        add({ url: data.file_path, name: data.original_name, size: data.file_size });
      }
    } catch (err) {
      setError(errorMessage(err, 'อัปโหลดไฟล์ไม่สำเร็จ'));
    } finally {
      setUploading('');
    }
  };
  const pick = (kind, send) => (event) => {
    const files = [...event.target.files];
    event.target.value = '';
    if (!files.length) return;
    if (kind === 'cover_image') { upload(kind, files.slice(0, 1), send, (file) => set({ cover_image: file.url })); return; }
    if (form[kind].length + files.length > LIMITS[kind]) { setError(`เพิ่มได้ไม่เกิน ${LIMITS[kind]} ไฟล์`); return; }
    upload(kind, files, send, (file) => setForm((current) => ({ ...current, [kind]: [...current[kind], file] })));
  };

  const problem = () => {
    if (!form.title.trim()) return 'กรุณากรอกหัวข้อข่าว';
    if (!form.target_systems.length) return 'กรุณาเลือกระบบที่จะแสดงข่าวอย่างน้อย 1 ระบบ';
    if (form.status !== 'draft' && !plainText(form.content)) return 'กรุณากรอกเนื้อหาข่าวก่อนเผยแพร่';
    if (targetType === 'faculty' && !form.faculty_id) return 'กรุณาเลือกคณะ';
    if (!ownDepartment && targetType.startsWith('department') && !form.department_id) return 'กรุณาเลือกสาขาวิชา';
    if (targetType.endsWith('year') && !form.year_level) return 'กรุณาเลือกชั้นปี';
    return '';
  };
  const save = async (event) => {
    event.preventDefault();
    const message = problem();
    if (message) { setPreview(false); setError(message); return; }
    setSaving(true);
    setError('');
    try {
      const payload = { ...form, target_type: targetType, publish_at: toISO(form.publish_at), expire_at: toISO(form.expire_at) };
      const res = item ? await newsEventService.update(item.id, payload) : await newsEventService.create(payload);
      onSaved(res.data);
      onClose();
    } catch (err) {
      setPreview(false);
      setError(errorMessage(err, 'บันทึกข่าวไม่สำเร็จ'));
    } finally {
      setSaving(false);
    }
  };

  const scheduled = form && newsStatus(form) === 'scheduled';
  const saveLabel = !form ? 'บันทึก' : form.status === 'draft' ? 'บันทึกแบบร่าง' : form.status === 'archived' ? 'บันทึกและเก็บถาวร'
    : scheduled ? 'ตั้งเวลาเผยแพร่' : item?.status === 'published' ? 'บันทึกการแก้ไข' : 'เผยแพร่ข่าว';
  const shown = form && { ...form, summary: form.summary || plainText(form.content).slice(0, 200), published_at: form.publish_at || item?.published_at || new Date().toISOString(), author: item?.author };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center sm:p-5 bg-black/55 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="unified-news-dialog-title" className="w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-[var(--pf-text)] shadow-2xl flex flex-col overflow-hidden">
        <header className="px-4 sm:px-5 py-3 border-b border-[var(--pf-border)] flex items-center justify-between gap-3 shrink-0">
          <h2 id="unified-news-dialog-title" className="m-0 text-base sm:text-lg font-bold truncate">{preview ? 'ตัวอย่างก่อนเผยแพร่' : itemId ? 'แก้ไขข่าว' : 'สร้างข่าวใหม่'}</h2>
          <button type="button" className="news-icon-btn" onClick={requestClose} aria-label="ปิดหน้าต่าง"><X aria-hidden="true" /></button>
        </header>

        <div ref={bodyRef} className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5">
          {error && <div role="alert" className="news-alert mb-4">{error}</div>}
          {!form && !error && <p role="status" className="py-16 text-center text-sm text-[var(--pf-muted)]">กำลังโหลดข่าว...</p>}

          {preview && form && (
            <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)] items-start">
              <div className="w-full max-w-[340px] mx-auto"><span className="news-label">การ์ดข่าว</span><NewsCard news={shown} /></div>
              <div className="min-w-0"><span className="news-label">หน้าอ่านข่าว</span><NewsArticle news={shown} /></div>
            </div>
          )}

          {form && (
            <form id="unified-news-form" onSubmit={save} noValidate className={preview ? 'hidden' : 'space-y-5'}>
              <Field label="หัวข้อข่าว *" htmlFor="news-title"><input {...bind('title')} type="text" maxLength={250} className="news-input" placeholder="เช่น เปิดรับคำร้องฝึกประสบการณ์วิชาชีพ ภาคเรียนที่ 1/2570" /></Field>
              <div className="grid gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
                <Field label="หมวดหมู่ *" htmlFor="news-category"><select {...bind('category')} className="news-input">{NEWS_CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select></Field>
                <Field label="สรุปสั้นบนการ์ดข่าว (เว้นว่าง = ใช้ต้นเนื้อหา)" htmlFor="news-summary"><input {...bind('summary')} type="text" maxLength={300} className="news-input" /></Field>
              </div>
              <div>
                <span id="news-content-label" className="news-label">เนื้อหาข่าว *</span>
                <Suspense fallback={<div className="news-editor min-h-[280px]" aria-busy="true" />}>
                  <NewsEditor key={item?.id || 'new'} value={form.content} labelledBy="news-content-label" onChange={(content) => set({ content })} />
                </Suspense>
              </div>

              <fieldset className="news-panel min-w-0 space-y-4">
                <div>
                  <span className="news-label">แสดงข่าวในระบบ *</span>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {NEWS_SYSTEMS.filter(({ value }) => systems.includes(value)).map(({ value, label }) => (
                      <label key={value} className="news-check"><input type="checkbox" checked={form.target_systems.includes(value)} onChange={() => toggle('target_systems', value)} />{label}</label>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="news-label">ผู้อ่าน</span>
                  <div className="grid gap-2 grid-cols-2 sm:grid-cols-5">
                    {NEWS_ROLES.map(({ value, label }) => (
                      <label key={value} className="news-check"><input type="checkbox" checked={form.target_roles.includes(value)} onChange={() => toggleRole(value)} />{label}</label>
                    ))}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {!ownDepartment && (
                    <Field label="ขอบเขตผู้อ่าน" htmlFor="news-target_type"><select {...bind('target_type')} className="news-input">{NEWS_TARGETS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></Field>
                  )}
                  {targetType === 'faculty' && (
                    <Field label="คณะ *" htmlFor="news-faculty_id"><select {...bind('faculty_id')} className="news-input"><option value="">เลือกคณะ</option>{faculties.map((row) => <option key={row.id} value={row.id}>{row.faculty_name}</option>)}</select></Field>
                  )}
                  {!ownDepartment && targetType.startsWith('department') && (
                    <Field label="สาขาวิชา *" htmlFor="news-department_id"><select {...bind('department_id')} className="news-input"><option value="">เลือกสาขาวิชา</option>{departments.map((row) => <option key={row.id} value={row.id}>{row.department_name}</option>)}</select></Field>
                  )}
                  {(ownDepartment || targetType.endsWith('year')) && (
                    <Field label="ชั้นปี" htmlFor="news-year_level"><select {...bind('year_level')} className="news-input"><option value="">{ownDepartment ? 'ทุกชั้นปีในสาขาของคุณ' : 'เลือกชั้นปี'}</option>{YEARS.map((year) => <option key={year} value={year}>ชั้นปีที่ {year}</option>)}</select></Field>
                  )}
                </div>
                {ownDepartment && <p className="news-hint">ข่าวนี้แสดงเฉพาะผู้ใช้ในสาขาวิชาของคุณ</p>}
                {restricted && form.target_systems.includes('coop') && <p className="news-hint">ผู้ที่ยังไม่เข้าสู่ระบบจะไม่เห็นข่าวนี้ในระบบฝึกประสบการณ์วิชาชีพ</p>}
              </fieldset>

              <fieldset className="news-panel min-w-0 space-y-4">
                <div>
                  <span className="news-label">รูปปก (JPG, PNG, WebP, GIF ไม่เกิน 10 MB)</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {form.cover_image && <button type="button" onClick={() => setImage({ url: form.cover_image, name: 'รูปปก' })} aria-label="ดูรูปปก" className="w-40 aspect-video overflow-hidden rounded-xl border border-[var(--pf-border)] cursor-zoom-in"><img src={fileUrl(form.cover_image)} alt="" className="w-full h-full object-cover" /></button>}
                    <UploadButton icon={ImageIcon} label={form.cover_image ? 'เปลี่ยนรูปปก' : 'เลือกรูปปก'} busy={uploading === 'cover_image'} disabled={Boolean(uploading)} accept="image/jpeg,image/png,image/webp,image/gif" onChange={pick('cover_image', uploadService.uploadNewsImage)} />
                    {form.cover_image && <button type="button" className="news-icon-btn is-danger" aria-label="ลบรูปปก" onClick={() => set({ cover_image: '' })}><Trash2 aria-hidden="true" /></button>}
                  </div>
                </div>
                <div>
                  <span className="news-label">รูปประกอบ ({form.gallery.length}/{LIMITS.gallery})</span>
                  {form.gallery.length > 0 && (
                    <ul className="m-0 mb-3 p-0 list-none grid gap-3 grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-4">
                      {form.gallery.map((file, index) => (
                        <li key={file.url} className="min-w-0">
                          <button type="button" onClick={() => setImage(file)} aria-label={`ดูรูปที่ ${index + 1}`} className="block w-full aspect-[4/3] overflow-hidden rounded-xl border border-[var(--pf-border)] cursor-zoom-in"><img src={fileUrl(file.url)} alt="" className="w-full h-full object-cover" /></button>
                          <div className="mt-1.5 flex justify-between gap-1"><OrderButtons list={form.gallery} index={index} name={`รูปที่ ${index + 1}`} onChange={(gallery) => set({ gallery })} /></div>
                        </li>
                      ))}
                    </ul>
                  )}
                  <UploadButton icon={ImageIcon} label="เพิ่มรูปประกอบ" busy={uploading === 'gallery'} disabled={Boolean(uploading) || form.gallery.length >= LIMITS.gallery} multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={pick('gallery', uploadService.uploadNewsImage)} />
                </div>
                <div>
                  <span className="news-label">ไฟล์แนบ PDF, DOC, DOCX ไม่เกิน 25 MB ({form.attachments.length}/{LIMITS.attachments})</span>
                  {form.attachments.length > 0 && (
                    <ul className="m-0 mb-3 p-0 list-none space-y-2">
                      {form.attachments.map((file, index) => (
                        <li key={file.url} className="flex flex-wrap items-center justify-end gap-1.5 p-2 pl-3 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] text-sm">
                          <FileText size={18} className="shrink-0 text-[var(--pf-primary)]" aria-hidden="true" />
                          <span className="flex-1 basis-[160px] min-w-0 [overflow-wrap:anywhere]">{file.name}</span>
                          <a className="news-icon-btn" href={fileUrl(file.url)} target="_blank" rel="noopener noreferrer" aria-label={`เปิดดู ${file.name}`}><Eye aria-hidden="true" /></a>
                          <OrderButtons vertical list={form.attachments} index={index} name={file.name} onChange={(attachments) => set({ attachments })} />
                        </li>
                      ))}
                    </ul>
                  )}
                  <UploadButton icon={Paperclip} label="เพิ่มไฟล์แนบ" busy={uploading === 'attachments'} disabled={Boolean(uploading) || form.attachments.length >= LIMITS.attachments} multiple accept=".pdf,.doc,.docx" onChange={pick('attachments', uploadService.uploadNewsAttachment)} />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="ลิงก์เพิ่มเติม" htmlFor="news-external_url"><input {...bind('external_url')} type="url" className="news-input" placeholder="https://..." /></Field>
                  <Field label="ข้อความบนปุ่มลิงก์" htmlFor="news-cta_label"><input {...bind('cta_label')} type="text" maxLength={60} className="news-input" placeholder="เช่น ลงทะเบียนเข้าร่วม" /></Field>
                </div>
              </fieldset>

              <details className="news-panel" open={Boolean(item?.event_date) || undefined}>
                <summary className="cursor-pointer text-sm font-semibold">วันเวลาและสถานที่จัดกิจกรรม (ถ้ามี)</summary>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Field label="วันที่จัด" htmlFor="news-event_date"><input {...bind('event_date')} type="date" className="news-input" /></Field>
                  <Field label="วันสิ้นสุด" htmlFor="news-end_date"><input {...bind('end_date')} type="date" min={form.event_date} disabled={!form.event_date} className="news-input disabled:opacity-60" /></Field>
                  <div><span className="news-label">เวลาเริ่ม</span><ThaiTimeInput className="!h-11" ariaLabel="เวลาเริ่ม" value={form.start_time} onChange={(start_time) => set({ start_time })} /></div>
                  <div><span className="news-label">เวลาสิ้นสุด</span><ThaiTimeInput className="!h-11" ariaLabel="เวลาสิ้นสุด" value={form.end_time} onChange={(end_time) => set({ end_time })} /></div>
                  <Field label="สถานที่" htmlFor="news-location" className="sm:col-span-2"><input {...bind('location')} type="text" maxLength={200} className="news-input" /></Field>
                </div>
              </details>

              <fieldset className="news-panel min-w-0 grid gap-3 sm:grid-cols-3">
                <Field label="สถานะ" htmlFor="news-status">
                  <select {...bind('status')} className="news-input"><option value="draft">แบบร่าง (ยังไม่แสดง)</option><option value="published">เผยแพร่</option><option value="archived">เก็บถาวร (ซ่อนข่าว)</option></select>
                </Field>
                <Field label="เริ่มแสดง (เว้นว่าง = ทันที)" htmlFor="news-publish_at"><input {...bind('publish_at')} type="datetime-local" className="news-input" /></Field>
                <Field label="หยุดแสดง (เว้นว่าง = ไม่กำหนด)" htmlFor="news-expire_at"><input {...bind('expire_at')} type="datetime-local" className="news-input" /></Field>
                <label className="news-check sm:col-span-3"><input type="checkbox" checked={form.is_pinned} onChange={(event) => set({ is_pinned: event.target.checked })} />ปักหมุดไว้บนสุดในระบบฐานข้อมูลนักศึกษา</label>
              </fieldset>
            </form>
          )}
        </div>

        <footer className="px-4 sm:px-5 py-3 border-t border-[var(--pf-border)] flex flex-wrap items-center justify-end gap-2 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" className="news-btn mr-auto" disabled={!form} onClick={() => { setPreview(!preview); bodyRef.current?.scrollTo({ top: 0 }); }}>{preview ? <><Pencil aria-hidden="true" />กลับไปแก้ไข</> : <><Eye aria-hidden="true" />ดูตัวอย่าง</>}</button>
          <button type="button" className="news-btn max-sm:hidden" disabled={saving} onClick={requestClose}>ยกเลิก</button>
          <button type="submit" form="unified-news-form" className="news-btn-primary" disabled={!form || saving || Boolean(uploading)}>{saving && <LoaderCircle className="animate-spin" aria-hidden="true" />}{saving ? 'กำลังบันทึก...' : saveLabel}</button>
        </footer>
      </div>
      {image && <Lightbox image={image} onClose={() => setImage(null)} />}
      <ConfirmDialog open={leaving} icon={TriangleAlert} title="ออกโดยไม่บันทึก?" message="ข้อมูลที่แก้ไขในฟอร์มนี้จะหายไป" confirmLabel="ออกโดยไม่บันทึก" cancelLabel="กลับไปแก้ไข" onConfirm={onClose} onClose={() => setLeaving(false)} />
    </div>,
    document.body
  );
}
