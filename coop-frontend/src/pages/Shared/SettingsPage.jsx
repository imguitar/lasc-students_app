import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Mail,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Link2,
  Unlink,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  Settings,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { Button, Alert } from '@mui/material';
import PageHeader from '../../components/PageHeader';
import api from '../../api/axios';

const SETTINGS_SECTIONS = [
  {
    key: 'notifications',
    label: 'การแจ้งเตือน',
    description: 'ช่องทางรับข้อมูลและสถานะคำร้อง',
    Icon: Bell,
  },
];

const ToggleSwitch = ({ checked, disabled, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => !disabled && onChange(!checked)}
    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 ${
      disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
    } ${checked ? 'bg-violet-600' : 'bg-slate-300'}`}
  >
    <span
      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
        checked ? 'translate-x-5' : 'translate-x-0.5'
      }`}
    />
  </button>
);

const SettingsPage = () => {
  const [activeSection, setActiveSection] = useState('notifications');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const [settings, setSettings] = useState({
    email_enabled: true,
    line_enabled: false,
    line_linked: false,
    line_linked_at: null,
    line_configured: false,
    line_oa_add_friend_url: null,
    link_code: null,
    link_code_expires_at: null,
  });

  const loadSettings = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/notifications/settings');
      if (res.data?.data) {
        setSettings(res.data.data);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'ไม่สามารถโหลดการตั้งค่าการแจ้งเตือนได้',
      });
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setSaving(true);
    setFeedback({ type: '', message: '' });
    try {
      const res = await api.put('/notifications/settings', {
        email_enabled: settings.email_enabled,
        line_enabled: settings.line_enabled,
      });
      if (res.data?.data) setSettings(res.data.data);
      setFeedback({
        type: 'success',
        message: res.data?.message || 'บันทึกการตั้งค่าเรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'ไม่สามารถบันทึกการตั้งค่าได้',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateCode = async () => {
    setGeneratingCode(true);
    setFeedback({ type: '', message: '' });
    try {
      const res = await api.post('/notifications/line/link-code');
      const d = res.data?.data;
      setSettings((prev) => ({
        ...prev,
        link_code: d?.code || null,
        link_code_expires_at: d?.expires_at || null,
        line_oa_add_friend_url: d?.add_friend_url || prev.line_oa_add_friend_url,
      }));
      setFeedback({
        type: 'success',
        message: 'สร้างรหัสเชื่อมต่อ LINE แล้ว กรุณาส่งรหัสนี้ในแชต LINE OA ภายใน 10 นาที',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'ไม่สามารถสร้างรหัสเชื่อมต่อ LINE ได้',
      });
    } finally {
      setGeneratingCode(false);
    }
  };

  const handleUnlink = async () => {
    setUnlinking(true);
    setFeedback({ type: '', message: '' });
    try {
      const res = await api.delete('/notifications/line/unlink');
      if (res.data?.data) setSettings(res.data.data);
      setFeedback({
        type: 'success',
        message: res.data?.message || 'ยกเลิกการเชื่อมต่อบัญชี LINE เรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'ไม่สามารถยกเลิกการเชื่อมต่อ LINE ได้',
      });
    } finally {
      setUnlinking(false);
    }
  };

  const handleCopyCode = async () => {
    if (!settings.link_code) return;
    try {
      await navigator.clipboard.writeText(settings.link_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors on restricted contexts
    }
  };

  const formatDateTime = (value) => {
    if (!value) return '-';
    try {
      return new Date(value).toLocaleString('th-TH', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '-';
    }
  };

  return (
    <main className="admin-main">
      <div className="unified-card w-full max-w-6xl mx-auto">
        <PageHeader
          icon={Settings}
          title="การตั้งค่า"
          subtitle="จัดการการแจ้งเตือนและช่องทางการรับข่าวสารจากระบบฝึกงาน"
          pill="ตั้งค่าบัญชีผู้ใช้"
        />

        <div className="content-wrapper">
          <div className="w-full max-w-4xl mx-auto space-y-5">
            {/* Compact Horizontal Tabs */}
            <div className="flex items-center gap-2 border-b border-slate-200/80 pb-3 overflow-x-auto">
              {SETTINGS_SECTIONS.map((sec) => {
                const IconComp = sec.Icon;
                const active = activeSection === sec.key;
                return (
                  <button
                    key={sec.key}
                    type="button"
                    onClick={() => setActiveSection(sec.key)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition cursor-pointer border whitespace-nowrap ${
                      active
                        ? 'bg-violet-50 border-violet-200 text-violet-700 shadow-xs'
                        : 'bg-white border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                    }`}
                  >
                    <IconComp className={`w-4 h-4 ${active ? 'text-violet-600' : 'text-slate-400'}`} />
                    <span>{sec.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Main Content */}
            <section className="space-y-5 min-w-0">
              {feedback.message && (
                <Alert
                  severity={feedback.type === 'error' ? 'error' : 'success'}
                  onClose={() => setFeedback({ type: '', message: '' })}
                  sx={{ borderRadius: '12px', fontSize: '0.875rem' }}
                >
                  {feedback.message}
                </Alert>
              )}

              {loading ? (
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-8 flex flex-col items-center justify-center gap-3">
                  <Loader2 className="w-7 h-7 text-violet-600 animate-spin" />
                  <p className="text-xs text-slate-500 m-0">กำลังโหลดการตั้งค่า...</p>
                </div>
              ) : (
                activeSection === 'notifications' && (
                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
                    <div className="p-5 sm:p-6 space-y-5">
                      <div className="border-b border-slate-100 pb-4">
                        <h2 className="m-0 text-base sm:text-lg font-extrabold text-slate-800">
                          การแจ้งเตือน (Notifications)
                        </h2>
                        <p className="m-0 mt-1 text-xs text-slate-500">
                          เลือกช่องทางที่ต้องการรับการแจ้งเตือนเมื่อมีความคืบหน้าของคำร้องหรือการประเมิน
                        </p>
                      </div>

                      <div className="space-y-4">
                        {/* Channel 1: Email */}
                        <div
                          className={`rounded-xl border bg-white p-4 sm:p-5 flex items-center justify-between gap-4 transition-all ${
                            settings.email_enabled
                              ? 'border-violet-200/90 shadow-sm shadow-violet-950/5'
                              : 'border-slate-200/80 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-start gap-3.5 min-w-0">
                            <span className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                              <Mail className="w-5 h-5" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-800">แจ้งเตือนทางอีเมล</div>
                              <p className="m-0 mt-1 text-xs text-slate-500 leading-relaxed">
                                รับอีเมลแจ้งสถานะคำร้อง การนัดนิเทศ และผลการประเมินเข้าสู่อีเมลของคุณโดยอัตโนมัติ
                              </p>
                            </div>
                          </div>
                          <ToggleSwitch
                            checked={settings.email_enabled}
                            onChange={(val) => setSettings((prev) => ({ ...prev, email_enabled: val }))}
                            label="เปิดหรือปิดการแจ้งเตือนทางอีเมล"
                          />
                        </div>

                        {/* Channel 2: LINE Messaging API */}
                        <div
                          className={`rounded-xl border bg-white p-4 sm:p-5 space-y-4 transition-all ${
                            settings.line_enabled && settings.line_linked
                              ? 'border-emerald-200/90 shadow-sm shadow-emerald-950/5'
                              : 'border-slate-200/80 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-4">
                            <div className="flex items-start gap-3.5 min-w-0">
                              <span className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                                <MessageCircle className="w-5 h-5" />
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-slate-800">แจ้งเตือนทาง LINE</span>
                                  {settings.line_linked ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full px-2 py-0.5 shrink-0 whitespace-nowrap">
                                      <CheckCircle2 className="w-3 h-3" /> เชื่อมต่อแล้ว
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 rounded-full px-2 py-0.5 shrink-0 whitespace-nowrap">
                                      <AlertCircle className="w-3 h-3" /> ยังไม่ได้เชื่อมต่อ
                                    </span>
                                  )}
                                </div>
                                <p className="m-0 mt-1 text-xs text-slate-500 leading-relaxed">
                                  รับข้อความแจ้งเตือนผ่าน LINE Official Account แบบเรียลไทม์ (LINE Messaging API)
                                </p>
                              </div>
                            </div>

                            <ToggleSwitch
                              checked={settings.line_enabled}
                              disabled={!settings.line_linked}
                              onChange={(val) => setSettings((prev) => ({ ...prev, line_enabled: val }))}
                              label="เปิดหรือปิดการแจ้งเตือนทาง LINE"
                            />
                          </div>

                          {!settings.line_configured && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-800 flex items-start gap-2.5">
                              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                              <span className="text-xs sm:text-sm leading-relaxed">
                                ขณะนี้ระบบยังไม่ได้ตั้งค่า LINE Channel Token ในเซิร์ฟเวอร์ คุณยังสามารถสร้างรหัสหรือจัดการการตั้งค่าได้ตามปกติ และระบบจะส่งแจ้งเตือนผ่านอีเมลแทน
                              </span>
                            </div>
                          )}

                          {/* LINE Connection Box */}
                          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 space-y-4">
                            {settings.line_linked ? (
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                <div className="space-y-1">
                                  <div className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                                    เชื่อมต่อบัญชี LINE สำเร็จแล้ว
                                  </div>
                                  <p className="m-0 text-xs text-slate-500">
                                    เชื่อมต่อเมื่อ: {formatDateTime(settings.line_linked_at)}
                                  </p>
                                </div>
                                <Button
                                  variant="outlined"
                                  onClick={handleUnlink}
                                  disabled={unlinking}
                                  startIcon={<Unlink className="w-4 h-4" />}
                                  sx={{
                                    minHeight: '44px',
                                    borderRadius: '12px',
                                    textTransform: 'none',
                                    fontWeight: 600,
                                    borderColor: '#fecdd3',
                                    color: '#e11d48',
                                    bgcolor: '#ffffff',
                                    '&:hover': { borderColor: '#fda4af', bgcolor: '#fff1f2' },
                                  }}
                                >
                                  {unlinking ? 'กำลังยกเลิก...' : 'ยกเลิกการเชื่อมต่อ'}
                                </Button>
                              </div>
                            ) : (
                              <>
                                <div className="text-xs sm:text-sm font-bold text-slate-800">วิธีเชื่อมต่อบัญชี LINE</div>
                                <ol className="m-0 p-0 list-none space-y-2.5 text-xs sm:text-sm text-slate-600">
                                  <li className="flex items-start gap-3">
                                    <span className="w-6 h-6 rounded-full bg-violet-100 text-violet-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                                      1
                                    </span>
                                    <span className="leading-relaxed">กดปุ่มเพิ่มเพื่อน LINE Official Account ของระบบ</span>
                                  </li>
                                  <li className="flex items-start gap-3">
                                    <span className="w-6 h-6 rounded-full bg-violet-100 text-violet-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                                      2
                                    </span>
                                    <span className="leading-relaxed">
                                      กดปุ่ม &ldquo;สร้างรหัสเชื่อมต่อ LINE&rdquo; เพื่อรับรหัสชั่วคราว (ใช้ได้ครั้งเดียวภายใน 10 นาที)
                                    </span>
                                  </li>
                                  <li className="flex items-start gap-3">
                                    <span className="w-6 h-6 rounded-full bg-violet-100 text-violet-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                                      3
                                    </span>
                                    <span className="leading-relaxed">ส่งรหัสที่ได้รับเข้าไปในแชต LINE OA จากนั้นกดปุ่มรีเฟรชสถานะ</span>
                                  </li>
                                </ol>

                                <div className="border-t border-slate-200/80 pt-4 mt-4 flex flex-wrap items-center gap-3">
                                  {settings.line_oa_add_friend_url && (
                                    <Button
                                      component="a"
                                      href={settings.line_oa_add_friend_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      variant="outlined"
                                      startIcon={<ExternalLink className="w-4 h-4" />}
                                      sx={{
                                        minHeight: '44px',
                                        borderRadius: '12px',
                                        textTransform: 'none',
                                        fontWeight: 600,
                                        borderColor: '#cbd5e1',
                                        color: '#334155',
                                        bgcolor: '#ffffff',
                                        '&:hover': { borderColor: '#7C3AED', bgcolor: '#EDE9FE', color: '#6D28D9' },
                                      }}
                                    >
                                      เพิ่มเพื่อน LINE OA
                                    </Button>
                                  )}

                                  <Button
                                    variant="contained"
                                    onClick={handleGenerateCode}
                                    disabled={generatingCode}
                                    startIcon={<Link2 className="w-4 h-4" />}
                                    sx={{
                                      minHeight: '44px',
                                      borderRadius: '12px',
                                      textTransform: 'none',
                                      fontWeight: 600,
                                      bgcolor: '#7C3AED',
                                      boxShadow: 'none',
                                      '&:hover': { bgcolor: '#6D28D9', boxShadow: 'none' },
                                    }}
                                  >
                                    {generatingCode ? 'กำลังสร้างรหัส...' : 'สร้างรหัสเชื่อมต่อ LINE'}
                                  </Button>

                                  <Button
                                    variant="outlined"
                                    onClick={() => loadSettings({ silent: true })}
                                    startIcon={<RefreshCw className="w-4 h-4" />}
                                    sx={{
                                      minHeight: '44px',
                                      borderRadius: '12px',
                                      textTransform: 'none',
                                      fontWeight: 600,
                                      borderColor: '#e2e8f0',
                                      color: '#475569',
                                      bgcolor: '#ffffff',
                                      '&:hover': { borderColor: '#cbd5e1', bgcolor: '#f8fafc' },
                                    }}
                                  >
                                    รีเฟรชสถานะ
                                  </Button>
                                </div>

                                {settings.link_code && (
                                  <div className="rounded-xl bg-violet-50 border border-violet-200 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                    <div className="space-y-0.5">
                                      <div className="text-[11px] font-semibold text-violet-700">
                                        รหัสเชื่อมต่อของคุณ (ส่งรหัสนี้ในแชต LINE OA)
                                      </div>
                                      <div className="font-mono text-lg font-extrabold tracking-wider text-violet-900">
                                        {settings.link_code}
                                      </div>
                                      {settings.link_code_expires_at && (
                                        <div className="text-[11px] text-violet-600">
                                          หมดอายุ: {formatDateTime(settings.link_code_expires_at)}
                                        </div>
                                      )}
                                    </div>
                                    <Button
                                      variant="outlined"
                                      onClick={handleCopyCode}
                                      startIcon={copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                                      sx={{
                                        minHeight: '44px',
                                        borderRadius: '12px',
                                        textTransform: 'none',
                                        fontWeight: 600,
                                        borderColor: '#c4b5fd',
                                        color: '#6D28D9',
                                        bgcolor: '#ffffff',
                                        '&:hover': { bgcolor: '#f5f3ff', borderColor: '#7C3AED' },
                                      }}
                                    >
                                      {copied ? 'คัดลอกแล้ว' : 'คัดลอกรหัส'}
                                    </Button>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Save Button Footer Bar */}
                    <div className="border-t border-slate-100 bg-slate-50/60 px-5 sm:px-6 py-4 rounded-b-2xl flex justify-end">
                      <Button
                        variant="contained"
                        onClick={handleSave}
                        disabled={saving}
                        sx={{
                          minHeight: '44px',
                          px: 3,
                          borderRadius: '12px',
                          textTransform: 'none',
                          fontWeight: 700,
                          bgcolor: '#7C3AED',
                          boxShadow: 'none',
                          '&:hover': { bgcolor: '#6D28D9', boxShadow: 'none' },
                        }}
                      >
                        {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
                      </Button>
                    </div>
                  </div>
                )
              )}
            </section>
          </div>
        </div>
      </div>
    </main>
  );
};

export default SettingsPage;
