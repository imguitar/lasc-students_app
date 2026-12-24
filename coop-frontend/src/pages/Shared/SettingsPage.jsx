import React, { useCallback, useEffect, useState } from 'react';
import {
  Mail,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Settings,
  Loader2,
} from 'lucide-react';
import { Alert } from '@mui/material';
import PageHeader from '../../components/PageHeader';
import api from '../../api/axios';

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
    } ${checked ? 'bg-violet-600' : 'bg-[var(--coop-border-strong)]'}`}
  >
    <span
      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[#ffffff] shadow-sm transition duration-200 ${
        checked ? 'translate-x-5' : 'translate-x-0.5'
      }`}
    />
  </button>
);

const SettingsPage = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const [settings, setSettings] = useState({
    email_enabled: true,
    line_enabled: false,
    line_linked: false,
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
          <div className="w-full max-w-3xl mx-auto space-y-5">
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
              <div className="bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] shadow-[var(--coop-shadow)] p-10 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 text-[var(--coop-primary)] animate-spin" />
                <p className="text-xs text-[var(--coop-muted)] m-0">กำลังโหลดการตั้งค่า...</p>
              </div>
            ) : (
              <div className="bg-[var(--coop-surface)] rounded-2xl border border-[var(--coop-border)] shadow-[var(--coop-shadow)] overflow-hidden">
                {/* Card Header */}
                <div className="px-6 py-5 border-b border-[var(--coop-divider)]">
                  <h2 className="m-0 text-lg font-semibold text-[var(--coop-text)]">
                    การแจ้งเตือน (Notifications)
                  </h2>
                  <p className="m-0 mt-1 text-sm text-[var(--coop-muted)]">
                    เลือกช่องทางที่ต้องการรับการแจ้งเตือนเมื่อมีความคืบหน้าของคำร้องหรือการประเมิน
                  </p>
                </div>

                {/* Clean Rows */}
                <div className="divide-y divide-[var(--coop-divider)]">
                  {/* Channel 1: Email */}
                  <div className="px-6 py-5 flex items-center justify-between gap-4 hover:bg-[var(--coop-surface-hover)] transition-colors">
                    <div className="flex items-start gap-4 min-w-0">
                      <span className="h-10 w-10 rounded-xl bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)] flex items-center justify-center shrink-0">
                        <Mail className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--coop-text)] text-sm sm:text-base">
                          แจ้งเตือนทางอีเมล
                        </div>
                        <p className="m-0 mt-0.5 text-sm text-[var(--coop-muted)] leading-relaxed">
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
                  <div className="px-6 py-5 flex items-center justify-between gap-4 hover:bg-[var(--coop-surface-hover)] transition-colors">
                    <div className="flex items-start gap-4 min-w-0">
                      <span className="h-10 w-10 rounded-xl bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)] flex items-center justify-center shrink-0">
                        <MessageCircle className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-[var(--coop-text)] text-sm sm:text-base">
                            แจ้งเตือนทาง LINE
                          </span>
                          {settings.line_linked ? (
                            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium bg-[var(--coop-success-bg)] text-[var(--coop-success)] border border-[var(--coop-success-border)] shrink-0 whitespace-nowrap">
                              <CheckCircle2 className="w-3 h-3" /> เชื่อมต่อแล้ว
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium bg-[var(--coop-warning-bg)] text-[var(--coop-warning)] border border-[var(--coop-warning-border)] shrink-0 whitespace-nowrap">
                              <AlertCircle className="w-3 h-3" /> ยังไม่ได้เชื่อมต่อ
                            </span>
                          )}
                          {!settings.line_linked && settings.line_link_url && (
                            <a href={settings.line_link_url} className="text-xs font-semibold text-[var(--coop-primary)] underline underline-offset-2">
                              เชื่อมต่อใน LASC ERP
                            </a>
                          )}
                        </div>
                        <p className="m-0 mt-0.5 text-sm text-[var(--coop-muted)] leading-relaxed">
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
                </div>

                {/* Card Footer Bar */}
                <div className="px-6 py-4 bg-[var(--coop-surface-nested)] border-t border-[var(--coop-divider)] flex items-center justify-end">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border-0 bg-violet-600 px-4 py-2 text-sm font-medium text-white !shadow-sm transition-colors hover:bg-violet-700 active:bg-violet-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
};

export default SettingsPage;
