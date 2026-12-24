import { useEffect, useState } from 'react';
import { Mail, Send, History, Users, Clock, MapPin, AlertCircle, CheckCircle, RefreshCw } from 'lucide-react';
import { newsEventService, departmentService, facultyService } from '../../services';
import { useToast } from '../ui/use-toast';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../ui/dialog';
import ThaiTimeInput from '../ThaiTimeInput';
import { formatThaiDate } from '../MonthlyNewsSection';

const EMAIL_TARGET_GROUPS = [
  { value: 'all', label: 'นักศึกษาทั้งหมด' },
  { value: 'department', label: 'นักศึกษาตามสาขาวิชา' },
  { value: 'year', label: 'นักศึกษาตามชั้นปี' },
  { value: 'department_year', label: 'นักศึกษาตามสาขาวิชา + ชั้นปี' },
  { value: 'faculty', label: 'นักศึกษาตามคณะ' },
  { value: 'teachers', label: 'อาจารย์และที่ปรึกษา' },
  { value: 'everyone', label: 'ทุกคน (นักศึกษา + อาจารย์)' }
];

/** ส่งอีเมลแจ้งข่าวที่เผยแพร่แล้ว และดูประวัติการส่ง (เฉพาะแอดมิน) */
export default function NewsEmailDialog({ event, onClose, onSent }) {
  const { toast } = useToast();
  const [departments, setDepartments] = useState([]);
  const [faculties, setFaculties] = useState([]);
  const [emailTargetType, setEmailTargetType] = useState(event.target_type || 'all');
  const [emailFacultyId, setEmailFacultyId] = useState(event.faculty_id ? String(event.faculty_id) : '');
  const [emailDepartmentId, setEmailDepartmentId] = useState(event.department_id ? String(event.department_id) : '');
  const [emailYearLevel, setEmailYearLevel] = useState(event.year_level ? String(event.year_level) : '');
  const [emailStartTime, setEmailStartTime] = useState(event.start_time || '');
  const [emailEndTime, setEmailEndTime] = useState(event.end_time || '');
  const [emailLocation, setEmailLocation] = useState(event.location || '');
  const [emailForceResend, setEmailForceResend] = useState(false);
  const [showRecipientList, setShowRecipientList] = useState(false);

  const [emailRecipients, setEmailRecipients] = useState([]);
  const [emailSummary, setEmailSummary] = useState(null);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [sendingEmails, setSendingEmails] = useState(false);
  const [sendResult, setSendResult] = useState(null);

  // Email History Modal / Tab
  const [emailActiveTab, setEmailActiveTab] = useState('send'); // 'send' | 'history'
  const [emailHistoryLogs, setEmailHistoryLogs] = useState([]);
  const [emailHistorySummary, setEmailHistorySummary] = useState(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [retryingFailed, setRetryingFailed] = useState(false);

  useEffect(() => {
    departmentService.getAll().then((res) => setDepartments(res.data || [])).catch(() => {});
    facultyService.getAll().then((res) => setFaculties(res.data || [])).catch(() => {});
  }, []);

  const fetchEmailRecipients = async () => {
    setLoadingRecipients(true);
    try {
      const params = {
        target_type: emailTargetType
      };
      if (emailFacultyId) params.faculty_id = emailFacultyId;
      if (emailDepartmentId) params.department_id = emailDepartmentId;
      if (emailYearLevel) params.year_level = emailYearLevel;

      const res = await newsEventService.getEmailRecipients(event.id, params);
      if (res.success && res.data) {
        setEmailRecipients(res.data.recipients || []);
        setEmailSummary(res.data.summary || null);
      }
    } catch (err) {
      console.error('Error fetching email recipients:', err);
      toast({
        variant: 'destructive',
        title: 'เกิดข้อผิดพลาด',
        description: err.response?.data?.message || 'ไม่สามารถดึงรายชื่อผู้รับได้'
      });
    } finally {
      setLoadingRecipients(false);
    }
  };

  useEffect(() => {
    if (emailActiveTab === 'send') {
      fetchEmailRecipients();
    }
  }, [emailTargetType, emailFacultyId, emailDepartmentId, emailYearLevel]);

  const fetchEmailHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await newsEventService.getEmailHistory(event.id);
      if (res.success && res.data) {
        setEmailHistoryLogs(res.data.logs || []);
        setEmailHistorySummary(res.data.summary || null);
      }
    } catch (err) {
      console.error('Error fetching email history:', err);
      toast({
        variant: 'destructive',
        title: 'เกิดข้อผิดพลาด',
        description: 'ไม่สามารถดึงประวัติการส่งอีเมลได้'
      });
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (emailActiveTab === 'history') {
      fetchEmailHistory();
    }
  }, [emailActiveTab]);

  const handleSendEmails = async () => {
    setSendingEmails(true);
    try {
      const payload = {
        target_type: emailTargetType,
        faculty_id: emailFacultyId ? parseInt(emailFacultyId, 10) : null,
        department_id: emailDepartmentId ? parseInt(emailDepartmentId, 10) : null,
        year_level: emailYearLevel ? parseInt(emailYearLevel, 10) : null,
        force_resend: emailForceResend,
        start_time: emailStartTime,
        end_time: emailEndTime,
        location: emailLocation
      };

      const res = await newsEventService.sendEmailBatch(event.id, payload);
      if (res.success && res.data) {
        setSendResult(res.data);
        toast({
          title: 'ส่งอีเมลแจ้งเตือนเรียบร้อยแล้ว',
          description: `สำเร็จ: ${res.data.sent} คน, ล้มเหลว: ${res.data.failed} คน, ข้าม: ${res.data.skipped} คน`
        });
        fetchEmailRecipients();
        onSent?.();
      }
    } catch (err) {
      console.error('Error sending emails:', err);
      toast({
        variant: 'destructive',
        title: 'เกิดข้อผิดพลาดในการส่งอีเมล',
        description: err.response?.data?.message || err.message
      });
    } finally {
      setSendingEmails(false);
    }
  };

  const handleRetryFailedEmails = async () => {
    setRetryingFailed(true);
    try {
      const res = await newsEventService.retryFailedEmail(event.id);
      if (res.success) {
        toast({
          title: 'ส่งใหม่อีกครั้งเรียบร้อย',
          description: `สำเร็จ: ${res.data.sent} คน, ล้มเหลว: ${res.data.failed} คน`
        });
        fetchEmailHistory();
      }
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'เกิดข้อผิดพลาด',
        description: err.response?.data?.message || 'ไม่สามารถส่งใหม่อีกครั้งได้'
      });
    } finally {
      setRetryingFailed(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader className="pb-3 border-b border-[var(--pf-border)]">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <DialogTitle className="text-base sm:text-lg font-bold text-[var(--pf-text)] flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[var(--pf-soft)] text-[var(--pf-primary)] flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <span>ส่ง Email แจ้งเตือนกิจกรรม</span>
            </DialogTitle>

            {/* Tabs */}
            <div className="flex items-center bg-[var(--pf-surface-nested)] p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setEmailActiveTab('send')}
                className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
                  emailActiveTab === 'send'
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-primary)] shadow-xs'
                    : 'text-[var(--pf-text-secondary)] hover:text-[var(--pf-text)]'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>ส่งแจ้งเตือน</span>
              </button>
              <button
                type="button"
                onClick={() => setEmailActiveTab('history')}
                className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
                  emailActiveTab === 'history'
                    ? 'bg-[var(--pf-surface)] text-[var(--pf-primary)] shadow-xs'
                    : 'text-[var(--pf-text-secondary)] hover:text-[var(--pf-text)]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>ประวัติการส่ง</span>
              </button>
            </div>
          </div>

          {event && (
            <DialogDescription className="text-xs text-[var(--pf-text-secondary)] pt-1 flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-[var(--pf-primary)]">{event.title}</span>
              <span className="text-[var(--pf-muted)]">•</span>
              <span>{formatThaiDate(event.event_date || event.published_at)}</span>
              <span className="text-[var(--pf-muted)]">•</span>
              <span>⏰ {emailStartTime ? `${emailStartTime}${emailEndTime ? ` - ${emailEndTime}` : ''} น.` : 'ไม่ระบุเวลา'}</span>
              <span className="text-[var(--pf-muted)]">•</span>
              <span>📍 {emailLocation || 'ไม่ระบุสถานที่'}</span>
            </DialogDescription>
          )}
        </DialogHeader>

        {emailActiveTab === 'send' ? (
          <div className="space-y-4 pt-3">
            {/* Audience Selection Section */}
            <div className="p-4 rounded-2xl bg-[var(--pf-soft)] border border-[var(--pf-soft-border)] space-y-3">
              <Label className="text-xs font-bold text-[var(--pf-primary)] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[var(--pf-primary)]" />
                <span>เลือกกลุ่มผู้รับอีเมล</span>
              </Label>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* Group Type */}
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-[var(--pf-text-secondary)]">กลุ่มเป้าหมาย</span>
                  <select
                    value={emailTargetType}
                    onChange={(e) => setEmailTargetType(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-text)] font-medium focus:outline-none focus:border-purple-500"
                  >
                    {EMAIL_TARGET_GROUPS.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>

                {/* Faculty Selector */}
                {emailTargetType === 'faculty' && (
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-[var(--pf-text-secondary)]">คณะ</span>
                    <select
                      value={emailFacultyId}
                      onChange={(e) => setEmailFacultyId(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-text)] font-medium focus:outline-none focus:border-purple-500"
                    >
                      <option value="">-- เลือกคณะ --</option>
                      {faculties.map(f => (
                        <option key={f.id} value={f.id}>{f.faculty_name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Department Selector */}
                {(emailTargetType === 'department' || emailTargetType === 'department_year') && (
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-[var(--pf-text-secondary)]">สาขาวิชา</span>
                    <select
                      value={emailDepartmentId}
                      onChange={(e) => setEmailDepartmentId(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-text)] font-medium focus:outline-none focus:border-purple-500"
                    >
                      <option value="">-- เลือกสาขาวิชา --</option>
                      {departments.map(d => (
                        <option key={d.id} value={d.id}>{d.department_name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Year Level Selector */}
                {(emailTargetType === 'year' || emailTargetType === 'department_year') && (
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-[var(--pf-text-secondary)]">ชั้นปี</span>
                    <select
                      value={emailYearLevel}
                      onChange={(e) => setEmailYearLevel(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-[var(--pf-surface)] border border-[var(--pf-border)] rounded-xl text-[var(--pf-text)] font-medium focus:outline-none focus:border-purple-500"
                    >
                      <option value="">-- ทุกชั้นปี --</option>
                      <option value="1">ชั้นปีที่ 1</option>
                      <option value="2">ชั้นปีที่ 2</option>
                      <option value="3">ชั้นปีที่ 3</option>
                      <option value="4">ชั้นปีที่ 4</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Event Time & Location to display in Email */}
            <div className="p-4 rounded-2xl bg-indigo-50/40 border border-indigo-100/80 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <Label className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-indigo-600" />
                  <span>ข้อมูลเวลาและสถานที่จัดกิจกรรม (ที่จะระบุในเนื้อหาอีเมล)</span>
                </Label>
                <span className="text-[10px] text-indigo-600 font-medium bg-indigo-100/70 px-2 py-0.5 rounded-full">
                  สามารถระบุหรือแก้ไขก่อนกดส่งได้
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-[var(--pf-text)] flex items-center gap-1">
                    <Clock className="w-3 h-3 text-indigo-500" />
                    <span>เวลาเริ่มต้น (เช่น 09:00 น.)</span>
                  </Label>
                  <ThaiTimeInput
                    value={emailStartTime}
                    onChange={setEmailStartTime}
                    placeholder="--:--"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-[var(--pf-text)] flex items-center gap-1">
                    <Clock className="w-3 h-3 text-indigo-500" />
                    <span>เวลาสิ้นสุด (เช่น 12:00 น.)</span>
                  </Label>
                  <ThaiTimeInput
                    value={emailEndTime}
                    onChange={setEmailEndTime}
                    placeholder="--:--"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-[var(--pf-text)] flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-rose-500" />
                    <span>สถานที่จัดกิจกรรม</span>
                  </Label>
                  <Input
                    type="text"
                    placeholder="เช่น ห้องประชุม 1 อาคาร 3"
                    value={emailLocation}
                    onChange={(e) => setEmailLocation(e.target.value)}
                    className="h-9 text-xs rounded-xl bg-[var(--pf-surface)] border-[var(--pf-border)]"
                  />
                </div>
              </div>

              {/* Email Display Preview Bar */}
              <div className="pt-2 border-t border-indigo-100/60 flex items-center justify-between text-xs flex-wrap gap-2 text-[var(--pf-text-secondary)]">
                <div className="flex items-center gap-3 flex-wrap text-[11px]">
                  <span className="font-medium text-[var(--pf-text-secondary)]">ตัวอย่างข้อมูลที่จะแสดงในกล่องกิจกรรม:</span>
                  <span className="inline-flex items-center gap-1 bg-[var(--pf-surface)] px-2 py-0.5 rounded-md border border-indigo-100">
                    {formatThaiDate(event.event_date || event.published_at)}
                  </span>
                  <span className="inline-flex items-center gap-1 bg-[var(--pf-surface)] px-2 py-0.5 rounded-md border border-indigo-100 font-semibold text-indigo-700">
                    ⏰ {emailStartTime ? `${emailStartTime}${emailEndTime ? ` - ${emailEndTime}` : ''} น.` : 'ไม่ระบุเวลา'}
                  </span>
                  <span className="inline-flex items-center gap-1 bg-[var(--pf-surface)] px-2 py-0.5 rounded-md border border-indigo-100 font-semibold text-[var(--pf-primary)]">
                    📍 {emailLocation || 'ไม่ระบุสถานที่'}
                  </span>
                </div>
              </div>
            </div>

            {/* Recipient Statistics Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface-nested)] text-center">
                <div className="text-[11px] text-[var(--pf-text-secondary)] font-medium">ผู้รับทั้งหมด</div>
                <div className="text-lg font-bold text-[var(--pf-text)] mt-0.5">
                  {loadingRecipients ? '...' : (emailSummary?.total ?? 0)}
                </div>
              </div>

              <div className="p-3 rounded-xl border border-emerald-100 bg-emerald-50/50 text-center">
                <div className="text-[11px] text-emerald-700 font-medium">พร้อมส่งรอบนี้</div>
                <div className="text-lg font-bold text-emerald-700 mt-0.5">
                  {loadingRecipients ? '...' : (emailForceResend ? (emailSummary?.hasEmail ?? 0) : (emailSummary?.readyToSend ?? 0))}
                </div>
              </div>

              <div className="p-3 rounded-xl border border-amber-100 bg-amber-50/50 text-center">
                <div className="text-[11px] text-amber-700 font-medium">เคยส่งสำเร็จแล้ว</div>
                <div className="text-lg font-bold text-amber-700 mt-0.5">
                  {loadingRecipients ? '...' : (emailSummary?.alreadySent ?? 0)}
                </div>
              </div>

              <div className="p-3 rounded-xl border border-rose-100 bg-rose-50/50 text-center">
                <div className="text-[11px] text-rose-700 font-medium">ไม่มีอีเมล</div>
                <div className="text-lg font-bold text-rose-700 mt-0.5">
                  {loadingRecipients ? '...' : (emailSummary?.missingEmail ?? 0)}
                </div>
              </div>
            </div>

            {/* Duplicate Prevention & Options */}
            <div className="space-y-2">
              {emailSummary?.alreadySent > 0 && !emailForceResend && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">ระบบป้องกันการส่งซ้ำ:</span> มีผู้รับจำนวน {emailSummary.alreadySent} คนที่เคยได้รับอีเมลสำหรับกิจกรรมนี้แล้ว ระบบจะข้ามเพื่อไม่ให้รบกวนผู้ใช้
                  </div>
                </div>
              )}

              {emailSummary?.missingEmail > 0 && (
                <div className="p-3 rounded-xl bg-[var(--pf-surface-nested)] border border-[var(--pf-border)] text-xs text-[var(--pf-text-secondary)] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-[var(--pf-text-secondary)] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">หมายเหตุ:</span> ผู้รับ {emailSummary.missingEmail} คนไม่มีข้อมูลอีเมลในระบบ โดยระบบจะบันทึกสถานะเป็น SKIPPED และข้ามการส่งอัตโนมัติ
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 p-2.5 rounded-xl border border-[var(--pf-border)] hover:bg-[var(--pf-surface-nested)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailForceResend}
                  onChange={(e) => setEmailForceResend(e.target.checked)}
                  className="w-4 h-4 text-[var(--pf-primary)] rounded border-[var(--pf-border)] focus:ring-purple-500"
                />
                <div className="text-xs">
                  <span className="font-bold text-[var(--pf-text)]">ส่งซ้ำอีกครั้ง (Force Resend)</span>
                  <span className="text-[var(--pf-text-secondary)] ml-1">บังคับส่งอีเมลให้ทุกคนที่มีอีเมล รวมถึงคนที่เคยได้รับแล้ว</span>
                </div>
              </label>
            </div>

            {/* Collapsible Recipient Preview List */}
            <div className="border border-[var(--pf-border)] rounded-xl overflow-hidden">
              <div
                onClick={() => setShowRecipientList(!showRecipientList)}
                className="p-3 bg-[var(--pf-surface-nested)] flex items-center justify-between cursor-pointer hover:bg-[var(--pf-surface-nested)] transition-colors text-xs font-bold text-[var(--pf-text)]"
              >
                <span className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[var(--pf-primary)]" />
                  รายชื่อผู้รับ ({emailRecipients.length} คน)
                </span>
                <span className="text-[11px] text-[var(--pf-primary)] hover:underline">
                  {showRecipientList ? 'ย่อรายชื่อ ▲' : 'ดูรายชื่อทั้งหมด ▼'}
                </span>
              </div>

              {showRecipientList && (
                <div className="max-h-56 overflow-y-auto border-t border-[var(--pf-border)]">
                  {emailRecipients.length === 0 ? (
                    <div className="p-4 text-center text-xs text-[var(--pf-muted)]">
                      ไม่พบผู้รับในเงื่อนไขที่เลือก
                    </div>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--pf-surface-nested)] text-[11px] text-[var(--pf-text-secondary)] border-b border-[var(--pf-border)] sticky top-0">
                        <tr>
                          <th className="p-2.5 pl-3">ชื่อ-นามสกุล / รหัส</th>
                          <th className="p-2.5">สาขา / ชั้นปี</th>
                          <th className="p-2.5">อีเมล</th>
                          <th className="p-2.5 pr-3 text-right">สถานะ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--pf-border)] text-[11px]">
                        {emailRecipients.map((r, i) => (
                          <tr key={i} className="hover:bg-[var(--pf-soft)]">
                            <td className="p-2.5 pl-3">
                              <div className="font-semibold text-[var(--pf-text)]">{r.name}</div>
                              <div className="text-[10px] text-[var(--pf-muted)]">{r.role === 'student' || r.role === 'alumni' ? r.username : 'บุคลากร'}</div>
                            </td>
                            <td className="p-2.5 text-[var(--pf-text-secondary)]">
                              <div>{r.departmentName || '-'}</div>
                              {r.year && <div className="text-[10px] text-[var(--pf-primary)]">ปี {r.year}</div>}
                            </td>
                            <td className="p-2.5 font-mono text-[11px] text-[var(--pf-text-secondary)]">
                              {r.email || <span className="text-red-400 italic">ไม่มีอีเมล</span>}
                            </td>
                            <td className="p-2.5 pr-3 text-right">
                              {!r.hasEmail ? (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--pf-surface-nested)] text-[var(--pf-text-secondary)]">
                                  ไม่มีอีเมล
                                </span>
                              ) : r.alreadySent && !emailForceResend ? (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                  เคยส่งแล้ว
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  พร้อมส่ง
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>

            {/* Send Result Banner */}
            {sendResult && (
              <div className="p-4 rounded-xl bg-[var(--pf-soft)] border border-[var(--pf-soft-border)] space-y-2 animate-in fade-in">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--pf-primary)]">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  <span>ผลการส่งอีเมลแจ้งเตือนล่าสุด</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="bg-[var(--pf-surface)] p-2 rounded-lg border border-emerald-100">
                    <div className="text-emerald-700 font-bold text-sm">✅ {sendResult.sent}</div>
                    <div className="text-[10px] text-[var(--pf-text-secondary)]">ส่งสำเร็จ</div>
                  </div>
                  <div className="bg-[var(--pf-surface)] p-2 rounded-lg border border-rose-100">
                    <div className="text-rose-700 font-bold text-sm">❌ {sendResult.failed}</div>
                    <div className="text-[10px] text-[var(--pf-text-secondary)]">ล้มเหลว</div>
                  </div>
                  <div className="bg-[var(--pf-surface)] p-2 rounded-lg border border-[var(--pf-border)]">
                    <div className="text-[var(--pf-text)] font-bold text-sm">⏭️ {sendResult.skipped}</div>
                    <div className="text-[10px] text-[var(--pf-text-secondary)]">ข้าม</div>
                  </div>
                </div>
                {sendResult.simulated && (
                  <p className="text-[10px] text-[var(--pf-primary)] bg-[var(--pf-soft)] p-2 rounded-lg leading-relaxed">
                    💡 <strong>โหมดจำลอง (Simulated Mode):</strong> ระบบได้จำลองการส่งและบันทึกลง Console สำหรับการทดสอบในเครื่อง สามารถตั้งค่า SMTP หรือ EMAIL_API_KEY ในไฟล์ .env สำหรับการส่งจริงใน Production
                  </p>
                )}
              </div>
            )}

            {/* Dialog Footer Actions */}
            <DialogFooter className="pt-3 border-t border-[var(--pf-border)] flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onClose()}
                disabled={sendingEmails}
                className="text-xs rounded-xl"
              >
                ปิดหน้าต่าง
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={handleSendEmails}
                disabled={
                  sendingEmails ||
                  loadingRecipients ||
                  (emailForceResend ? (emailSummary?.hasEmail === 0) : (emailSummary?.readyToSend === 0))
                }
                className="bg-purple-600 hover:bg-purple-700 text-white text-xs rounded-xl flex items-center gap-1.5"
              >
                {sendingEmails ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>กำลังส่งอีเมล...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      ส่ง Email แจ้งเตือน ({emailForceResend ? (emailSummary?.hasEmail || 0) : (emailSummary?.readyToSend || 0)} คน)
                    </span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          /* History Tab */
          <div className="space-y-4 pt-3">
            {/* History Summary */}
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface-nested)]">
                <div className="text-[var(--pf-text-secondary)] text-[10px]">บันทึกทั้งหมด</div>
                <div className="text-base font-bold text-[var(--pf-text)]">{emailHistorySummary?.total || 0}</div>
              </div>
              <div className="p-2.5 rounded-xl border border-emerald-100 bg-emerald-50/50">
                <div className="text-emerald-700 text-[10px]">ส่งสำเร็จ</div>
                <div className="text-base font-bold text-emerald-700">{emailHistorySummary?.sent || 0}</div>
              </div>
              <div className="p-2.5 rounded-xl border border-rose-100 bg-rose-50/50">
                <div className="text-rose-700 text-[10px]">ล้มเหลว</div>
                <div className="text-base font-bold text-rose-700">{emailHistorySummary?.failed || 0}</div>
              </div>
              <div className="p-2.5 rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface-nested)]">
                <div className="text-[var(--pf-text-secondary)] text-[10px]">ข้าม</div>
                <div className="text-base font-bold text-[var(--pf-text-secondary)]">{emailHistorySummary?.skipped || 0}</div>
              </div>
            </div>

            {emailHistorySummary?.failed > 0 && (
              <div className="flex items-center justify-between p-3 rounded-xl bg-rose-50 border border-rose-200">
                <div className="text-xs text-rose-800 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>มีรายการส่งไม่สำเร็จ {emailHistorySummary.failed} รายการ</span>
                </div>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={handleRetryFailedEmails}
                  disabled={retryingFailed}
                  className="text-xs h-7 rounded-lg flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${retryingFailed ? 'animate-spin' : ''}`} />
                  <span>{retryingFailed ? 'กำลังส่งใหม่...' : 'ส่งใหม่อีกครั้ง'}</span>
                </Button>
              </div>
            )}

            {/* Logs Table */}
            <div className="border border-[var(--pf-border)] rounded-xl overflow-hidden">
              {loadingHistory ? (
                <div className="p-8 text-center text-xs text-[var(--pf-muted)]">
                  <div className="w-6 h-6 border-2 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  กำลังโหลดประวัติ...
                </div>
              ) : emailHistoryLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--pf-muted)]">
                  ยังไม่มีประวัติการส่งอีเมลสำหรับกิจกรรมนี้
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--pf-surface-nested)] text-[11px] text-[var(--pf-text-secondary)] border-b border-[var(--pf-border)] sticky top-0">
                      <tr>
                        <th className="p-2.5 pl-3">ผู้รับ</th>
                        <th className="p-2.5">อีเมล</th>
                        <th className="p-2.5">วันที่-เวลา</th>
                        <th className="p-2.5">สถานะ</th>
                        <th className="p-2.5 pr-3">รายละเอียด / Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--pf-border)] text-[11px]">
                      {emailHistoryLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[var(--pf-soft)]">
                          <td className="p-2.5 pl-3">
                            <div className="font-semibold text-[var(--pf-text)]">{log.recipient_name || '-'}</div>
                            <div className="text-[10px] text-[var(--pf-muted)]">{log.user?.username || ''} ({log.recipient_role || '-'})</div>
                          </td>
                          <td className="p-2.5 font-mono text-[10px] text-[var(--pf-text-secondary)]">
                            {log.recipient_email}
                          </td>
                          <td className="p-2.5 text-[var(--pf-text-secondary)] text-[10px] whitespace-nowrap">
                            {log.sent_at ? new Date(log.sent_at).toLocaleString('th-TH') : new Date(log.created_at).toLocaleString('th-TH')}
                          </td>
                          <td className="p-2.5">
                            {log.status === 'SENT' && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                SENT
                              </span>
                            )}
                            {log.status === 'FAILED' && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                FAILED
                              </span>
                            )}
                            {log.status === 'SKIPPED' && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--pf-surface-nested)] text-[var(--pf-text-secondary)]">
                                SKIPPED
                              </span>
                            )}
                            {log.status === 'PENDING' && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700">
                                PENDING
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 pr-3 text-[10px] text-[var(--pf-text-secondary)] max-w-xs truncate">
                            {log.error_message ? (
                              <span className="text-rose-600">{log.error_message}</span>
                            ) : log.status === 'SENT' ? (
                              <span className="text-emerald-600">สำเร็จ</span>
                            ) : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onClose()}
                className="text-xs rounded-xl"
              >
                ปิดหน้าต่าง
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
