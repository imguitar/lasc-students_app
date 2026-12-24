import { CheckCircle2, Circle, XCircle } from 'lucide-react';

const STEPS = [
  'ยื่นคำร้อง+ลงนาม',
  'บริษัทเดิมยินยอม',
  'อาจารย์ที่ปรึกษาพิจารณา',
  'คณบดี/สำนักงานออกเอกสาร',
  'รับหนังสือส่งตัวใหม่'
];

// map status → step index ที่ "เสร็จแล้ว" (0-based, -1 = ยังไม่เริ่ม)
const STEP_OF_STATUS = {
  submitted_waiting_company: 0,
  submitted_waiting_advisor: 1, // legacy (ข้ามขั้นบริษัท)
  company_approved_waiting_advisor: 1,
  advisor_approved_waiting_admin: 2,
  admin_approved_generating_request_letter: 3,
  waiting_company_acceptance: 3,
  company_accepted_generating_dispatch_letter: 3,
  completed: 4,
  rejected: -1
};

export const RELOCATION_STATUS_LABEL = {
  submitted_waiting_company: 'รอบริษัทเดิมลงนามยินยอม',
  company_approved_waiting_advisor: 'รออาจารย์ที่ปรึกษาพิจารณา',
  submitted_waiting_advisor: 'รออาจารย์ที่ปรึกษาพิจารณา',
  advisor_approved_waiting_admin: 'รอสำนักงานคณบดีดำเนินการ',
  admin_approved_generating_request_letter: 'กำลังออกหนังสือขอความอนุเคราะห์',
  waiting_company_acceptance: 'รอแบบตอบรับจากที่ใหม่',
  company_accepted_generating_dispatch_letter: 'กำลังออกหนังสือส่งตัวใหม่',
  completed: 'เสร็จสิ้น',
  rejected: 'ไม่อนุมัติ'
};

const RelocationStepper = ({ status }) => {
  if (status === 'rejected') {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] px-3.5 py-2.5">
        <XCircle className="w-4 h-4 text-[var(--coop-danger)] shrink-0" />
        <span className="text-xs font-semibold text-[var(--coop-danger)]">คำร้องไม่ได้รับอนุมัติ / ถูกตีกลับ</span>
      </div>
    );
  }
  const doneIndex = STEP_OF_STATUS[status] ?? -1;
  const icon = (done, active) => done ? (
    <CheckCircle2 className="w-5 h-5 text-[var(--coop-success)] shrink-0" />
  ) : (
    <Circle className={`w-5 h-5 shrink-0 ${active ? 'text-[var(--coop-primary)]' : 'text-[var(--coop-muted)]'}`} />
  );
  const labelClass = (done, active) =>
    `${done ? 'text-[var(--coop-success)]' : active ? 'text-[var(--coop-primary)] font-semibold' : 'text-[var(--coop-muted)]'}`;
  return (
    <>
      {/* Mobile: แนวตั้ง — อ่าน label ยาวได้เต็มบรรทัด ไม่ล้น */}
      <div className="flex flex-col sm:hidden">
        {STEPS.map((label, idx) => {
          const done = idx <= doneIndex;
          const active = idx === doneIndex + 1;
          return (
            <div key={label} className="flex items-stretch gap-2.5">
              <div className="flex flex-col items-center w-5 shrink-0">
                {icon(done, active)}
                {idx < STEPS.length - 1 && (
                  <div className={`w-px flex-1 min-h-[10px] ${idx < doneIndex ? 'bg-emerald-300' : 'bg-[var(--coop-surface-hover)]'}`} />
                )}
              </div>
              <span className={`text-xs font-medium pb-4 leading-5 ${labelClass(done, active)}`}>
                {label}
              </span>
            </div>
          );
        })}
      </div>
      {/* Desktop: แนวนอนเดิม */}
      <div className="hidden sm:flex items-center">
        {STEPS.map((label, idx) => {
          const done = idx <= doneIndex;
          const active = idx === doneIndex + 1;
          return (
            <div key={label} className="flex items-center flex-1 last:flex-none">
              <div className="flex flex-col items-center gap-1">
                {icon(done, active)}
                <span className={`text-[10px] font-medium text-center leading-tight w-20 ${labelClass(done, active)}`}>
                  {label}
                </span>
              </div>
              {idx < STEPS.length - 1 && (
                <div className={`h-px flex-1 mx-1 mb-4 ${idx < doneIndex ? 'bg-emerald-300' : 'bg-[var(--coop-surface-hover)]'}`} />
              )}
            </div>
          );
        })}
      </div>
    </>
  );
};

// จุดสถานะแบบกะทัดรัดสำหรับตารางจอเล็ก — hover ดู label ผ่าน title tooltip
export const RelocationDots = ({ status }) => {
  if (status === 'rejected') {
    return <XCircle className="w-4 h-4 text-[var(--coop-danger)]" title={RELOCATION_STATUS_LABEL.rejected} />;
  }
  const doneIndex = STEP_OF_STATUS[status] ?? -1;
  return (
    <div className="flex items-center gap-1" title={RELOCATION_STATUS_LABEL[status] || status}>
      {STEPS.map((s, idx) => (
        <span
          key={s}
          className={`w-2 h-2 rounded-full shrink-0 ${idx <= doneIndex ? 'bg-emerald-500' : idx === doneIndex + 1 ? 'bg-violet-500' : 'bg-[var(--coop-surface-hover)]'}`}
        />
      ))}
    </div>
  );
};

export default RelocationStepper;
