import { useEffect, useRef, useState } from 'react';
import { Clock, X } from 'lucide-react';

/**
 * กล่องเลือกเวลาแบบ 24 ชั่วโมงของไทย (00:00 - 23:59 น.)
 * ไม่มีคอลัมน์ AM / PM ไม่ขึ้นกับระบบปฏิบัติการ Windows หรือ Locale ของเบราว์เซอร์
 */
export default function ThaiTimeInput({ value = '', onChange, placeholder = '--:--', className = '', ariaLabel }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);
  const hourListRef = useRef(null);
  const minuteListRef = useRef(null);

  // ปิด Popover เมื่อคลิกด้านนอก
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const [currentH, currentM] = (value || '').split(':');
  const selectedH = currentH !== undefined && currentH !== '' ? currentH.padStart(2, '0') : '';
  const selectedM = currentM !== undefined && currentM !== '' ? currentM.padStart(2, '0') : '';

  // เลื่อน scroll ไปยังเวลาที่เลือกไว้เมื่อเปิด Popover
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        if (hourListRef.current && selectedH) {
          const el = hourListRef.current.querySelector(`[data-hour="${selectedH}"]`);
          if (el) el.scrollIntoView({ block: 'center' });
        }
        if (minuteListRef.current && selectedM) {
          const el = minuteListRef.current.querySelector(`[data-minute="${selectedM}"]`);
          if (el) el.scrollIntoView({ block: 'center' });
        }
      }, 50);
    }
  }, [isOpen]);

  const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  const minutes = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

  const handleSelectHour = (hr) => {
    const min = selectedM || '00';
    onChange(`${hr}:${min}`);
  };

  const handleSelectMinute = (mn) => {
    const hr = selectedH || '08';
    onChange(`${hr}:${mn}`);
  };

  // พิมพ์เวลาด้วยคีย์บอร์ดได้โดยตรง และจัดรูปแบบอัตโนมัติ
  const handleInputChange = (e) => {
    let text = e.target.value.replace(/[^0-9:]/g, '');
    if (text.length === 2 && !text.includes(':') && !e.target.value.includes(':')) {
      text = text + ':';
    }
    if (text.length > 5) text = text.slice(0, 5);
    onChange(text);
  };

  const handleBlur = () => {
    if (!value) return;
    const parts = value.split(':');
    if (parts.length === 2) {
      let h = parseInt(parts[0], 10);
      let m = parseInt(parts[1], 10);
      if (isNaN(h) || h < 0) h = 0;
      if (h > 23) h = 23;
      if (isNaN(m) || m < 0) m = 0;
      if (m > 59) m = 59;
      onChange(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div
        className={`relative flex items-center h-9 w-full rounded-xl border border-[var(--pf-border)] bg-[var(--pf-surface)] px-3 text-xs shadow-2xs transition-colors focus-within:border-purple-500 focus-within:ring-2 focus-within:ring-purple-200/50 ${className}`}
      >
        <input
          type="text"
          value={value}
          onChange={handleInputChange}
          onBlur={handleBlur}
          onClick={() => setIsOpen(true)}
          placeholder={placeholder}
          aria-label={ariaLabel}
          maxLength={5}
          className="w-full bg-transparent font-medium text-[var(--pf-text)] placeholder:text-[var(--pf-muted)] focus:outline-none tracking-wider text-xs"
        />

        <div className="flex items-center gap-1 shrink-0 ml-1">
          {value && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="text-[var(--pf-muted)] hover:text-[var(--pf-text-secondary)] p-0.5 rounded"
              title="ล้างเวลา"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(prev => !prev);
            }}
            className="text-[var(--pf-muted)] hover:text-[var(--pf-primary)] p-0.5 rounded transition-colors"
            title="เลือกเวลาแบบ 24 ชั่วโมง (ไทย)"
          >
            <Clock className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Popover Dropdown (2 Columns: Hour 00-23, Minute 00-59 — ไม่มี AM/PM) */}
      {isOpen && (
        <div className="absolute z-50 left-0 mt-1.5 w-52 bg-[var(--pf-surface)] rounded-2xl shadow-xl border border-[var(--pf-border)] p-2.5 space-y-2 animate-in fade-in-50 zoom-in-95 duration-100">
          <div className="flex items-center justify-between px-1 text-[11px] font-bold text-[var(--pf-text-secondary)] border-b border-[var(--pf-border)] pb-1.5">
            <span>ชั่วโมง (00 - 23)</span>
            <span>นาที (00 - 59)</span>
          </div>

          <div className="grid grid-cols-2 gap-2 h-48">
            {/* Hour List (00 - 23) */}
            <div ref={hourListRef} className="overflow-y-auto space-y-0.5 pr-1 scrollbar-thin">
              {hours.map((hr) => {
                const isSelected = selectedH === hr;
                return (
                  <button
                    key={hr}
                    type="button"
                    data-hour={hr}
                    onClick={() => handleSelectHour(hr)}
                    className={`w-full py-1 text-center text-xs font-semibold rounded-lg transition-colors ${
                      isSelected
                        ? 'bg-purple-600 text-white shadow-2xs'
                        : 'text-[var(--pf-text)] hover:bg-[var(--pf-soft)] hover:text-[var(--pf-primary)]'
                    }`}
                  >
                    {hr}
                  </button>
                );
              })}
            </div>

            {/* Minute List (00 - 59) */}
            <div ref={minuteListRef} className="overflow-y-auto space-y-0.5 pr-1 border-l border-[var(--pf-border)] pl-1 scrollbar-thin">
              {minutes.map((mn) => {
                const isSelected = selectedM === mn;
                return (
                  <button
                    key={mn}
                    type="button"
                    data-minute={mn}
                    onClick={() => handleSelectMinute(mn)}
                    className={`w-full py-1 text-center text-xs font-semibold rounded-lg transition-colors ${
                      isSelected
                        ? 'bg-purple-600 text-white shadow-2xs'
                        : 'text-[var(--pf-text)] hover:bg-[var(--pf-soft)] hover:text-[var(--pf-primary)]'
                    }`}
                  >
                    {mn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Preset Buttons & Close */}
          <div className="pt-2 border-t border-[var(--pf-border)] space-y-2">
            <div className="flex items-center justify-between text-[10px] text-[var(--pf-muted)]">
              <span>เวลาด่วน:</span>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  const h = String(now.getHours()).padStart(2, '0');
                  const m = String(now.getMinutes()).padStart(2, '0');
                  onChange(`${h}:${m}`);
                }}
                className="text-[var(--pf-primary)] hover:underline font-medium"
              >
                เวลาปัจจุบัน
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {['08:30', '09:00', '13:00', '16:30'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    onChange(preset);
                  }}
                  className={`py-0.5 text-[10px] rounded border font-medium transition-colors ${
                    value === preset
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-[var(--pf-surface-nested)] text-[var(--pf-text-secondary)] border-[var(--pf-border)] hover:bg-[var(--pf-soft)]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  onChange('');
                }}
                className="text-[11px] text-[var(--pf-muted)] hover:text-red-600 font-medium px-1"
              >
                ล้างค่า
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-[11px] font-semibold bg-purple-600 text-white px-3 py-1 rounded-lg hover:bg-purple-700"
              >
                เสร็จสิ้น
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
