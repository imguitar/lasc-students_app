import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import RelocationStepper, { RELOCATION_STATUS_LABEL } from '../RelocationStepper';
import { getUploadUrl } from '../../utils/fileUrl';
import { downloadFileSmart } from '../../utils/documentViewer';
import { QRCodeCanvas } from 'qrcode.react';
import { ArrowRightLeft, Check, ChevronDown, Copy, Download, FileText, History, Mail, QrCode } from 'lucide-react';

const fileUrl = getUploadUrl;
const extOf = (url) => (url.match(/\.[a-z]+$/i) || ['.pdf'])[0];
const dlDoc = (url, baseName) => downloadFileSmart(fileUrl(url), `${baseName}${extOf(url)}`);

// การ์ดคำร้องขอเปลี่ยนสถานที่ฝึกงาน + ลิงก์ไปหน้าฟอร์มเต็มจอ — ใช้ในหน้า My Requests
const RelocationSection = ({ request, daysTrained = 0, items: itemsProp }) => {
  const navigate = useNavigate();
  const [itemsState, setItemsState] = useState([]);
  const [copied, setCopied] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // รับ items จาก parent ได้ (หน้า My Requests fetch รวมแล้ว) — ไม่ส่งมาก็ fetch เอง
  const items = itemsProp ?? itemsState;
  useEffect(() => {
    if (itemsProp) return;
    api.get('/relocations').then((res) => setItemsState(res.data?.data || [])).catch(() => {});
  }, [itemsProp]);

  // แสดงเฉพาะนักศึกษาที่ "ออกฝึกงานแล้ว" — สถานะชุดเดียวกับที่ backend ใช้เช็คกำลังฝึกงาน
  const INTERNING_STATUSES = ['ออกฝึกงาน', 'กำลังออกฝึกงาน'];
  const interning = INTERNING_STATUSES.includes(String(request?.status || '').trim());

  // คำร้องย้ายทั้งหมดของ internship request นี้ (ใหม่สุดก่อน) — รองรับย้ายหลายรอบ
  const TERMINAL = ['completed', 'rejected'];
  const mine = request ? items
    .filter((r) => Number(r.internship_request_id) === Number(request.id))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)) : [];
  // รอบที่กำลังดำเนินการ = รอบที่ยังไม่เสร็จสิ้น/ไม่ถูกปฏิเสธ
  const active = mine.find((r) => !TERMINAL.includes(r.status)) || null;
  // ประวัติรอบที่จบแล้ว (เสร็จสิ้น/ถูกปฏิเสธ)
  const history = mine.filter((r) => TERMINAL.includes(r.status));
  const roundOf = (r) => r.relocation_round || (mine.length - mine.indexOf(r));
  const lastRejected = !active && history[0]?.status === 'rejected' ? history[0] : null;

  if (!request) return null;
  // ไม่ออกฝึกงาน → ซ่อนทั้งการ์ด (ยกเว้นมี relocation ค้าง/ประวัติให้ติดตามต่อได้)
  if (!interning && !active && history.length === 0) return null;
  const approvalLink = active?.company_token
    ? `${window.location.origin}/coop/public/relocation-approval/${active.company_token}`
    : '';

  return (
    <div className="rounded-2xl bg-[var(--coop-surface)] border border-[var(--coop-border)] shadow-sm p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold text-[var(--coop-text)] m-0 flex items-center gap-2">
          <ArrowRightLeft className="w-4.5 h-4.5 text-[var(--coop-primary)]" style={{ width: 18, height: 18 }} />
          คำร้องขอเปลี่ยนสถานที่ฝึกงาน
        </h3>
        {active && (
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0 bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)]">
            รอบที่ {roundOf(active)} — {RELOCATION_STATUS_LABEL[active.status] || active.status}
          </span>
        )}
      </div>
      <div className="h-1 w-10 bg-gradient-to-r from-purple-600 to-indigo-600 rounded-full mt-2 mb-4" />

      {active ? (
        <>
          <div className="rounded-xl bg-[var(--coop-surface-nested)] border border-[var(--coop-border)] p-3.5 mb-4">
            <p className="text-xs text-[var(--coop-muted)] m-0">
              รอบที่ {roundOf(active)} — ขอย้ายไป <span className="font-semibold text-[var(--coop-text)]">{active.new_company_name}</span>
              {' '}• ยื่นเมื่อ {new Date(active.created_at).toLocaleDateString('th-TH')}
            </p>
          </div>
          <RelocationStepper status={active.status} />

          {/* การ์ดลิงก์/QR สำหรับสถานประกอบการเดิม (ใช้ได้ครั้งเดียว) */}
          {active.status === 'submitted_waiting_company' && active.company_token && (
            <div className="mt-4 rounded-xl border border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] p-4">
              <p className="text-xs font-bold text-[var(--coop-primary)] m-0 flex items-center gap-1.5">
                <QrCode style={{ width: 14, height: 14 }} className="shrink-0" />
                ลิงก์และ QR Code สำหรับสถานประกอบการเดิม
              </p>
              <p className="text-[11px] text-[var(--coop-primary)] mt-1 mb-3 leading-relaxed">
                เปิด QR ให้ผู้มีอำนาจสแกน หรือคัดลอกลิงก์ส่งให้ลงนามยินยอมออนไลน์ — ลิงก์ใช้ได้ครั้งเดียวและจะหมดอายุทันทีเมื่อลงนาม
              </p>
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <div className="bg-[var(--coop-surface)] p-2.5 rounded-xl border border-[var(--coop-primary-soft-border)] shadow-sm shrink-0">
                  <QRCodeCanvas value={approvalLink} size={120} />
                </div>
                <div className="w-full min-w-0">
                  <div className="flex items-stretch gap-1.5">
                    <input
                      readOnly
                      value={approvalLink}
                      onFocus={(e) => e.target.select()}
                      className="flex-1 min-w-0 h-9 px-3 text-[11px] text-[var(--coop-text-secondary)] bg-[var(--coop-surface)] border border-[var(--coop-primary-soft-border)] rounded-lg focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(approvalLink);
                          setCopied(true); setTimeout(() => setCopied(false), 1800);
                        } catch { /* noop */ }
                      }}
                      className="shrink-0 inline-flex items-center gap-1 px-3 h-9 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold border-none cursor-pointer transition-colors"
                    >
                      {copied ? <Check style={{ width: 13, height: 13 }} /> : <Copy style={{ width: 13, height: 13 }} />}
                      {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
                    </button>
                  </div>
                  <p className="text-[10px] text-[var(--coop-primary)] mt-1.5 m-0">หรือพิมพ์ QR แนบไปกับหนังสือส่งตัวกลับเพื่อให้บริษัทสแกนลงนาม</p>
                </div>
              </div>
            </div>
          )}

          {/* ขั้นรอสถานประกอบการใหม่ตอบรับ — แสดงตามวิธีนำส่งที่แอดมินเลือก */}
          {active.status === 'waiting_company_acceptance' && (
            active.dispatch_method === 'admin_email' ? (
              <div className="mt-4 rounded-xl border border-[var(--coop-info-border)] bg-[var(--coop-info-bg)] p-4">
                <p className="text-xs font-bold text-[var(--coop-info)] m-0 flex items-center gap-1.5">
                  <Mail style={{ width: 14, height: 14 }} className="shrink-0 text-[var(--coop-info)]" />
                  คณะได้จัดส่งหนังสือส่งตัวไปยังสถานประกอบการใหม่ทางอีเมลแล้ว (รอการตอบรับ)
                </p>
                <p className="text-[11px] text-[var(--coop-info)] mt-1.5 mb-0 leading-relaxed">
                  ส่งถึง <span className="font-semibold">{active.recipient_email || '-'}</span>
                  {active.dispatched_at && ` • ${new Date(active.dispatched_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`}
                </p>
                {active.new_request_letter_file && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a href={fileUrl(active.new_request_letter_file)} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 h-11 rounded-xl bg-[var(--coop-surface)] hover:bg-[var(--coop-info-bg)] text-[var(--coop-info)] text-xs font-bold no-underline border border-[var(--coop-info-border)] transition-colors">
                      <FileText style={{ width: 14, height: 14 }} /> ดูเอกสาร (สำเนา)
                    </a>
                    <button type="button" onClick={() => dlDoc(active.new_request_letter_file, `หนังสือส่งตัว_${active.new_company_name || 'ใหม่'}`)}
                      className="inline-flex items-center gap-1.5 px-4 h-11 rounded-xl bg-[var(--coop-info-solid)] hover:bg-[var(--coop-info-solid-hover)] text-white text-xs font-bold border-0 cursor-pointer transition-colors">
                      <Download style={{ width: 14, height: 14 }} /> ดาวน์โหลด
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-[var(--coop-primary-soft-border)] bg-[var(--coop-primary-soft)] p-4">
                <p className="text-xs font-bold text-[var(--coop-primary)] m-0 flex items-center gap-1.5">
                  <QrCode style={{ width: 14, height: 14 }} className="shrink-0" />
                  รอสถานประกอบการใหม่ตอบรับ — ส่งลิงก์/หนังสือให้บริษัท
                </p>
                <p className="text-[11px] text-[var(--coop-primary)] mt-1 mb-3 leading-relaxed">
                  คัดลอกลิงก์ตอบรับส่งให้ {active.new_company_name} หรือดาวน์โหลดหนังสือขอความอนุเคราะห์ไปมอบให้บริษัท — ลิงก์ใช้ได้ครั้งเดียว
                </p>
                {active.acceptance_token && (
                  <div className="flex items-stretch gap-1.5 mb-2.5">
                    <input
                      readOnly
                      value={`${window.location.origin}/coop/public/company-acceptance/${active.acceptance_token}`}
                      onFocus={(e) => e.target.select()}
                      className="flex-1 min-w-0 h-9 px-3 text-[11px] text-[var(--coop-text-secondary)] bg-[var(--coop-surface)] border border-[var(--coop-primary-soft-border)] rounded-lg focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(`${window.location.origin}/coop/public/company-acceptance/${active.acceptance_token}`);
                          setCopied(true); setTimeout(() => setCopied(false), 1800);
                        } catch { /* noop */ }
                      }}
                      className="shrink-0 inline-flex items-center gap-1 px-3 h-9 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold border-none cursor-pointer transition-colors"
                    >
                      {copied ? <Check style={{ width: 13, height: 13 }} /> : <Copy style={{ width: 13, height: 13 }} />}
                      {copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
                    </button>
                  </div>
                )}
                {active.new_request_letter_file && (
                  <div className="flex flex-wrap gap-2">
                    <a href={fileUrl(active.new_request_letter_file)} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 h-11 rounded-xl bg-[var(--coop-surface)] hover:bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] text-xs font-bold no-underline border border-[var(--coop-primary-soft-border)] transition-colors">
                      <FileText style={{ width: 14, height: 14 }} /> ดูเอกสาร (PDF)
                    </a>
                    <button type="button" onClick={() => dlDoc(active.new_request_letter_file, `หนังสือขอความอนุเคราะห์_${active.new_company_name || 'ใหม่'}`)}
                      className="inline-flex items-center gap-1.5 px-4 h-11 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold border-0 cursor-pointer transition-colors">
                      <Download style={{ width: 14, height: 14 }} /> ดาวน์โหลด
                    </button>
                  </div>
                )}
              </div>
            )
          )}

        </>
      ) : interning && (
        <>
          {lastRejected && (
            <div className="rounded-xl bg-[var(--coop-danger-bg)] border border-[var(--coop-danger-border)] px-3.5 py-2.5 mb-3">
              <p className="text-xs font-semibold text-[var(--coop-danger)] m-0">คำร้องรอบก่อนไม่ได้รับอนุมัติ — ยื่นใหม่ได้</p>
              {(lastRejected.advisor_comment || lastRejected.admin_comment) && (
                <p className="text-[11px] text-[var(--coop-danger)] mt-0.5 m-0">{lastRejected.advisor_comment || lastRejected.admin_comment}</p>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => navigate('/dashboard/relocation-request')}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold border-0 cursor-pointer transition-colors"
          >
            <ArrowRightLeft style={{ width: 14, height: 14 }} />
            {history.length > 0 ? 'ยื่นคำร้องขอเปลี่ยนแหล่งฝึกงานอีกครั้ง' : 'ยื่นคำร้องขอเปลี่ยนสถานที่ฝึกงาน'}
          </button>
          <p className="text-[10px] text-[var(--coop-muted)] mt-1.5 m-0">ฝึกสะสมแล้ว {daysTrained} วัน — แบบฟอร์มบันทึกข้อความจะดึงข้อมูลสถานที่เดิมมาให้อัตโนมัติ</p>
        </>
      )}

      {/* ประวัติการย้ายสถานที่ฝึกงาน — รอบที่จบแล้วทุกรอบ */}
      {history.length > 0 && (
        <div className="mt-4 rounded-xl border border-[var(--coop-border)] overflow-hidden">
          <button
            type="button"
            onClick={() => setHistoryOpen(!historyOpen)}
            className="w-full flex items-center justify-between gap-2 px-4 py-2.5 bg-[var(--coop-surface-nested)] hover:bg-[var(--coop-surface-hover)] transition border-0 cursor-pointer"
          >
            <span className="text-xs font-bold text-[var(--coop-text-secondary)] flex items-center gap-1.5">
              <History style={{ width: 14, height: 14 }} className="text-[var(--coop-muted)]" />
              ประวัติการย้ายสถานที่ฝึกงาน ({history.length} รอบ)
            </span>
            <ChevronDown style={{ width: 15, height: 15 }} className={`text-[var(--coop-muted)] transition-transform ${historyOpen ? 'rotate-180' : ''}`} />
          </button>
          {historyOpen && (
            <div className="divide-y divide-[var(--coop-divider)]">
              {history.map((r) => (
                <div key={r.id} className="px-4 py-3 bg-[var(--coop-surface)]">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-xs font-bold text-[var(--coop-text)] m-0">
                      รอบที่ {roundOf(r)}: ย้ายไป {r.new_company_name}
                    </p>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${r.status === 'completed' ? 'bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)]' : 'bg-[var(--coop-danger-bg)] text-[var(--coop-danger)] border border-[var(--coop-danger-border)]'}`}>
                      {r.status === 'completed' ? 'เสร็จสิ้น' : 'ไม่ได้รับอนุมัติ'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--coop-muted)] mt-1 m-0">
                    ยื่น {new Date(r.created_at).toLocaleDateString('th-TH')}
                    {' '}• {r.status === 'completed' ? 'เสร็จสิ้น' : 'ปิดรอบ'} {new Date(r.updated_at || r.created_at).toLocaleDateString('th-TH')}
                    {r.old_company && ` • จาก ${r.old_company}`}
                  </p>
                  {r.status === 'rejected' && (r.advisor_comment || r.admin_comment) && (
                    <p className="text-[11px] text-red-400 mt-1 m-0">เหตุผล: {r.admin_comment || r.advisor_comment}</p>
                  )}
                  {r.status === 'completed' && r.new_dispatch_letter_file && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <a
                        href={fileUrl(r.new_dispatch_letter_file)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 h-11 rounded-xl bg-[var(--coop-primary-soft)] hover:bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] text-xs font-bold no-underline border border-[var(--coop-primary-soft-border)] transition-colors"
                      >
                        <FileText style={{ width: 14, height: 14 }} />
                        หนังสือส่งตัวรอบนี้
                      </a>
                      <button
                        type="button"
                        onClick={() => dlDoc(r.new_dispatch_letter_file, `หนังสือส่งตัว_${r.new_company_name || 'รอบใหม่'}`)}
                        className="inline-flex items-center gap-1.5 px-4 h-11 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold border-0 cursor-pointer transition-colors"
                      >
                        <Download style={{ width: 14, height: 14 }} />
                        ดาวน์โหลด
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default RelocationSection;
