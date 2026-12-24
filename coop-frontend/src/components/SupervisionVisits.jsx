import { useMemo, useState } from 'react';
import { Dialog } from '@mui/material';
import { Check, Clock, Pencil, RotateCcw, Users, X } from 'lucide-react';
import api from '../api/axios';
import useAsyncData from '../hooks/useAsyncData';
import { ErrorRetry, LoadingBlock } from './common/AsyncStates';
import { ModalActions, ModalCancelButton, ModalConfirmButton } from './ModalActions';

const STATUS = {
  scheduled: { label: 'รอยืนยัน', className: 'bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border-[var(--coop-warning-border)] dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/35' },
  approved: { label: 'ยืนยันแล้ว', className: 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border-[var(--coop-success-border)] dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/35' },
  cancelled: { label: 'ยกเลิก', className: 'bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] border-[var(--coop-border)] dark:bg-white/10 dark:text-slate-300 dark:border-white/15' },
};
const INPUT = 'w-full box-border h-11 px-3.5 text-base md:text-sm rounded-xl border border-solid border-[var(--coop-border)] bg-[var(--coop-surface-input)] text-[var(--coop-text)] placeholder:text-[var(--coop-muted)] focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-[var(--coop-focus)] disabled:opacity-60';
const LABEL = 'text-xs font-semibold text-[var(--coop-text-secondary)] mb-1.5 block';
const ICON_BUTTON = 'min-h-[44px] min-w-[44px] px-3 rounded-xl border border-solid border-[var(--coop-border)] bg-[var(--coop-surface-nested)] text-[var(--coop-text)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--coop-surface-hover)] hover:border-[var(--coop-border-strong)] cursor-pointer disabled:opacity-50 transition-colors';
const EMPTY_FORM = { requestIds: [], advisorId: '', date: '', startTime: '', endTime: '', hours: '', mode: 'Onsite', note: '' };

const formatDate = (value) => new Date(`${value}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
const messageOf = (error) => error.response?.data?.message || 'เชื่อมต่อระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง';

// ชั่วโมงที่ระบบจะคำนวณให้เมื่อไม่กรอกเอง (backend คำนวณซ้ำเสมอ)
const hoursBetween = (start, end) => {
  if (!start || !end || end <= start) return null;
  const minutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  return Math.round((minutes(end) - minutes(start)) / 60 * 100) / 100;
};

// นิเทศพร้อมกันหลายคนแสดงเป็นครั้งเดียว
const groupVisits = (rows) => {
  const groups = new Map();
  for (const row of rows) {
    const key = row.visitGroupId ? `${row.visitGroupId}|${row.date}|${row.advisorId}|${row.status}` : `v${row.id}`;
    if (groups.has(key)) groups.get(key).students.push(row);
    else groups.set(key, { ...row, key, students: [row] });
  }
  return [...groups.values()];
};

/** วันที่ เวลา ชั่วโมง ใช้ร่วมกันทั้งนัดกลุ่มและแก้ไขเวลา */
export const VisitTimeFields = ({ form, onChange, dateDisabled = false, minDate, maxDate }) => {
  const computed = hoursBetween(form.startTime, form.endTime);
  const set = (name) => (event) => onChange({ [name]: event.target.value });
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <label className="col-span-2 sm:col-span-1">
        <span className={LABEL}>วันที่นิเทศ</span>
        <input type="date" className={INPUT} value={form.date} min={minDate} max={maxDate} disabled={dateDisabled} onChange={set('date')} />
      </label>
      <label>
        <span className={LABEL}>เวลาเริ่ม</span>
        <input type="time" className={INPUT} value={form.startTime} onChange={set('startTime')} />
      </label>
      <label>
        <span className={LABEL}>เวลาสิ้นสุด</span>
        <input type="time" className={INPUT} value={form.endTime} onChange={set('endTime')} />
      </label>
      <label className="col-span-2 sm:col-span-1">
        <span className={LABEL}>ชั่วโมง (แก้เองได้)</span>
        <input type="number" inputMode="decimal" min="0.25" max="24" step="0.25" className={INPUT} value={form.hours} placeholder={computed ? `คำนวณได้ ${computed}` : 'คำนวณจากเวลา'} onChange={set('hours')} />
      </label>
      <p className="col-span-2 sm:col-span-4 m-0 text-xs text-[var(--coop-muted)]">เว้นช่องชั่วโมงว่างเพื่อใช้เวลาสิ้นสุด - เวลาเริ่ม</p>
    </div>
  );
};

const FormDialog = ({ title, onClose, onSubmit, submitting, error, submitLabel, children }) => (
  <Dialog open onClose={() => !submitting && onClose()} fullWidth maxWidth="sm" aria-labelledby="supervision-dialog-title" PaperProps={{ className: '!rounded-2xl' }}>
    <form onSubmit={(event) => { event.preventDefault(); onSubmit(); }} className="flex flex-col min-h-0">
      <div className="px-5 py-4 border-b border-[var(--coop-divider)] flex items-center justify-between gap-3">
        <h3 id="supervision-dialog-title" className="m-0 text-base font-bold text-[var(--coop-text)]">{title}</h3>
        <button type="button" onClick={onClose} disabled={submitting} aria-label="ปิด" className="w-11 h-11 -mr-2 rounded-xl border-0 bg-transparent text-[var(--coop-muted)] hover:bg-[var(--coop-surface-hover)] hover:text-[var(--coop-text)] inline-flex items-center justify-center cursor-pointer transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="px-5 py-4 space-y-4 overflow-y-auto">
        {children}
        {error && <p role="alert" className="m-0 text-sm text-[var(--coop-danger)]">{error}</p>}
      </div>
      <div className="px-5 pb-4">
        <ModalActions>
          <ModalCancelButton onClick={onClose} disabled={submitting} />
          <ModalConfirmButton type="submit" loading={submitting}>{submitLabel}</ModalConfirmButton>
        </ModalActions>
      </div>
    </form>
  </Dialog>
);

/**
 * รายการนิเทศ: เวลา ชั่วโมง และการยืนยัน
 * เฉพาะรายการที่ยืนยันแล้วจึงนับเป็นชั่วโมงนิเทศในการประเมินของ LASC ERP
 * @param students คำร้องที่เลือกนิเทศกลุ่มได้ (ส่งมาเฉพาะผู้มีสิทธิ์กำหนดนัด)
 */
const SupervisionVisits = ({ students = [], advisors = [], showHours = false, onChanged }) => {
  const [visits, setVisits] = useState([]);
  const [hours, setHours] = useState(null);
  const [dialog, setDialog] = useState(null); // { kind: 'edit' | 'group', visit, form }
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const { loading, error: loadError, reload } = useAsyncData(async (signal) => {
    const [list, total] = await Promise.all([
      api.get('/supervisions', { signal }),
      showHours ? api.get('/supervisions/hours', { signal }) : null,
    ]);
    return { list: list.data.data, total: total?.data.data };
  }, 'supervisions', { onSuccess: ({ list, total }) => { setVisits(list); setHours(total || null); } });

  const rows = useMemo(() => groupVisits(visits.filter((visit) => visit.status !== 'cancelled')), [visits]);
  const candidates = useMemo(() => {
    const text = search.trim().toLowerCase();
    return students.filter((request) => !text || `${request.studentId} ${request.studentName} ${request.company}`.toLowerCase().includes(text));
  }, [students, search]);

  const patchForm = (values) => setDialog((prev) => ({ ...prev, form: { ...prev.form, ...values } }));
  const open = (next) => { setError(''); setSearch(''); setDialog(next); };

  const run = async (work) => {
    setSubmitting(true);
    setError('');
    try {
      await work();
      setDialog(null);
      reload();
      onChanged?.();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setSubmitting(false);
    }
  };

  const saveEdit = () => run(() => {
    const { visit, form } = dialog;
    return api.patch(`/supervisions/${visit.id}`, {
      ...(visit.canManage ? { date: form.date } : {}),
      startTime: form.startTime, endTime: form.endTime, hours: form.hours, note: form.note,
      applyToGroup: visit.students.length > 1, expectedUpdatedAt: visit.updatedAt,
    });
  });
  const saveGroup = () => {
    if (!dialog.form.requestIds.length) { setError('กรุณาเลือกนักศึกษาอย่างน้อย 1 คน'); return; }
    run(() => api.post('/supervisions', dialog.form));
  };
  const setStatus = (visit, status) => run(() => api.patch(`/supervisions/${visit.id}/status`, {
    status, applyToGroup: visit.students.length > 1, expectedUpdatedAt: visit.updatedAt,
  }));

  const editForm = (visit) => ({
    date: visit.date, startTime: visit.startTime || '', endTime: visit.endTime || '', note: visit.note || '',
    hours: visit.hoursSource === 'manual' ? String(visit.hours) : '',
  });

  const actions = (visit) => (
    <div className="flex flex-wrap items-center gap-2 md:justify-end">
      {visit.canManage && !visit.canConfirm && visit.status === 'scheduled' && (
        <span className="text-xs text-[var(--coop-text-secondary)]">ชั่วโมงของคุณ ต้องให้ผู้อื่นยืนยัน</span>
      )}
      {(visit.canConfirm || visit.status === 'scheduled') && (
        <button type="button" className={ICON_BUTTON} disabled={submitting} onClick={() => open({ kind: 'edit', visit, form: editForm(visit) })}>
          <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> แก้เวลา
        </button>
      )}
      {visit.canConfirm && visit.status === 'scheduled' && (
        <button type="button" className={`${ICON_BUTTON} !bg-violet-600 !border-violet-600 !text-white hover:!bg-violet-700`} disabled={submitting || visit.hours === null} title={visit.hours === null ? 'กรอกเวลาหรือชั่วโมงก่อนยืนยัน' : undefined} onClick={() => setStatus(visit, 'approved')}>
          <Check className="w-3.5 h-3.5" aria-hidden="true" /> ยืนยันชั่วโมง
        </button>
      )}
      {visit.canManage && visit.status === 'approved' && (
        <button type="button" className={ICON_BUTTON} disabled={submitting} onClick={() => setStatus(visit, 'scheduled')}>
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> ยกเลิกการยืนยัน
        </button>
      )}
    </div>
  );

  const badge = (status) => (
    <span className={`inline-flex rounded-full border border-solid px-2.5 py-0.5 text-xs font-semibold ${STATUS[status].className}`}>{STATUS[status].label}</span>
  );
  const names = (visit) => visit.students.map((row) => row.studentName || row.studentId).join(', ');
  const time = (visit) => (visit.startTime ? `${visit.startTime}-${visit.endTime} น.` : 'ยังไม่ระบุเวลา');

  return (
    <section
      aria-label="เวลาและชั่วโมงนิเทศ"
      className="rounded-2xl border border-solid border-[var(--coop-border)] bg-[var(--coop-surface)] text-[var(--coop-text)] shadow-[var(--coop-shadow)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="m-0 text-base font-bold text-[var(--coop-text)]">เวลาและชั่วโมงนิเทศ</h2>
          <p className="m-0 mt-0.5 text-xs text-[var(--coop-muted)]">
            นิเทศหลายคนในเวลาเดียวกันนับเวลาจริงครั้งเดียว
            {hours && <> · ชั่วโมงของฉันที่ยืนยันแล้ว <strong className="text-[var(--coop-text)] tabular-nums">{hours.hours}</strong></>}
          </p>
        </div>
        {students.length > 0 && (
          <button type="button" className={`${ICON_BUTTON} !text-sm`} onClick={() => open({ kind: 'group', form: EMPTY_FORM })}>
            <Users className="w-4 h-4" aria-hidden="true" /> นัดนิเทศกลุ่ม
          </button>
        )}
      </div>
      {!dialog && error && <p role="alert" className="mt-0 mb-3 text-sm text-[var(--coop-danger)]">{error}</p>}

      {loading && !visits.length ? <LoadingBlock rows={3} variant="table" label="กำลังโหลดเวลานิเทศ..." />
        : loadError ? <ErrorRetry message="โหลดเวลานิเทศไม่สำเร็จ" onRetry={reload} />
          : !rows.length ? <p className="m-0 py-6 text-center text-sm text-[var(--coop-muted)]">ยังไม่มีนัดนิเทศ</p>
            : (
              <ul className="list-none m-0 p-0 divide-y divide-[var(--coop-divider)]">
                {rows.map((visit) => (
                  <li key={visit.key} className="py-3 grid gap-2 md:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_auto_auto] md:items-center md:gap-4">
                    <div className="text-sm text-[var(--coop-text)]">
                      <span className="font-semibold">{formatDate(visit.date)}</span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--coop-text-secondary)] tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-[var(--coop-primary)]" aria-hidden="true" /> {time(visit)}
                        {visit.hours !== null && <strong className="text-[var(--coop-text)]">· {visit.hours} ชม.{visit.hoursSource === 'manual' ? ' (กรอกเอง)' : ''}</strong>}
                      </span>
                    </div>
                    <div className="min-w-0 text-sm text-[var(--coop-text)]">
                      {visit.students.length > 1 && <strong>กลุ่ม {visit.students.length} คน: </strong>}{names(visit)}
                      <span className="block mt-0.5 text-xs text-[var(--coop-muted)]">ผู้นิเทศ {visit.advisorName || '-'}{visit.confirmedBy ? ` · ยืนยันโดย ${visit.confirmedBy}` : ''}</span>
                    </div>
                    <div>{badge(visit.status)}</div>
                    {actions(visit)}
                  </li>
                ))}
              </ul>
            )}

      {dialog?.kind === 'edit' && (
        <FormDialog title="แก้ไขเวลานิเทศ" onClose={() => setDialog(null)} onSubmit={saveEdit} submitting={submitting} error={error} submitLabel="บันทึกเวลา">
          <p className="m-0 text-sm text-[var(--coop-text-secondary)]">{names(dialog.visit)}</p>
          <VisitTimeFields form={dialog.form} onChange={patchForm} dateDisabled={!dialog.visit.canManage} />
          <label className="block">
            <span className={LABEL}>หมายเหตุ</span>
            <input className={INPUT} value={dialog.form.note} onChange={(event) => patchForm({ note: event.target.value })} />
          </label>
        </FormDialog>
      )}

      {dialog?.kind === 'group' && (
        <FormDialog title="นัดนิเทศกลุ่ม" onClose={() => setDialog(null)} onSubmit={saveGroup} submitting={submitting} error={error} submitLabel="บันทึกนัด">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label>
              <span className={LABEL}>อาจารย์นิเทศ</span>
              <select required className={INPUT} value={dialog.form.advisorId} onChange={(event) => patchForm({ advisorId: event.target.value })}>
                <option value="">เลือกอาจารย์นิเทศ</option>
                {advisors.map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.name}</option>)}
              </select>
            </label>
            <label>
              <span className={LABEL}>รูปแบบ</span>
              <select className={INPUT} value={dialog.form.mode} onChange={(event) => patchForm({ mode: event.target.value })}>
                <option value="Onsite">Onsite</option>
                <option value="Online">Online</option>
              </select>
            </label>
          </div>
          <VisitTimeFields form={dialog.form} onChange={patchForm} />
          <fieldset className="border-0 m-0 p-0 min-w-0">
            <legend className={LABEL}>นักศึกษา (เลือกแล้ว {dialog.form.requestIds.length} คน)</legend>
            <input type="search" className={INPUT} placeholder="ค้นหารหัส ชื่อ หรือสถานประกอบการ" aria-label="ค้นหานักศึกษา" value={search} onChange={(event) => setSearch(event.target.value)} />
            <div className="mt-2 max-h-56 overflow-y-auto border border-solid border-[var(--coop-border)] bg-[var(--coop-surface-nested)] rounded-xl divide-y divide-[var(--coop-divider)]">
              {candidates.map((request) => (
                <label key={request.id} className="flex items-center gap-3 px-3 py-2 min-h-[44px] text-sm text-[var(--coop-text)] hover:bg-[var(--coop-surface-hover)] cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-[var(--coop-primary-bright)]"
                    checked={dialog.form.requestIds.includes(request.id)}
                    onChange={(event) => patchForm({ requestIds: event.target.checked ? [...dialog.form.requestIds, request.id] : dialog.form.requestIds.filter((id) => id !== request.id) })}
                  />
                  <span className="min-w-0">{request.studentName || request.studentId}<span className="block text-xs text-[var(--coop-muted)]">{request.studentId} · {request.company || '-'}</span></span>
                </label>
              ))}
              {!candidates.length && <p className="m-0 p-3 text-sm text-[var(--coop-muted)]">ไม่พบนักศึกษา</p>}
            </div>
          </fieldset>
        </FormDialog>
      )}
    </section>
  );
};

export default SupervisionVisits;
