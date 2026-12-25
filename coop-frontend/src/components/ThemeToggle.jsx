import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

/**
 * Compact header button for switching Light / Dark mode (matches lasc-erp aesthetic).
 * Pass variant="on-dark" when rendered on the Royal Purple navbar gradient,
 * or variant="auto" (default) when it adapts to the active shell theme.
 */
export function ThemeToggle({ className = '', showLabel = false, variant = 'auto' }) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      aria-pressed={isDark}
      data-theme-variant={variant}
      className={`coop-theme-toggle inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors ${className}`}
    >
      {isDark ? (
        <Sun className="w-[18px] h-[18px]" strokeWidth={1.9} aria-hidden="true" />
      ) : (
        <Moon className="w-[18px] h-[18px]" strokeWidth={1.9} aria-hidden="true" />
      )}
      {showLabel && (
        <span className="text-xs font-semibold whitespace-nowrap">
          {isDark ? 'โหมดสว่าง' : 'โหมดมืด'}
        </span>
      )}
    </button>
  );
}

/**
 * Full-width switch row for MobileNavDrawer so mobile users can toggle theme easily.
 */
export function ThemeSwitchRow() {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'ปิดโหมดมืด (เปลี่ยนเป็นโหมดสว่าง)' : 'เปิดโหมดมืด'}
      onClick={toggleTheme}
      className="coop-theme-switch-row w-full flex items-center justify-between gap-3 min-h-[48px] px-4 cursor-pointer text-left"
    >
      <span className="inline-flex items-center gap-3 min-w-0">
        {isDark ? (
          <Sun className="w-[18px] h-[18px] shrink-0 text-[var(--coop-primary)]" strokeWidth={1.85} aria-hidden="true" />
        ) : (
          <Moon className="w-[18px] h-[18px] shrink-0 text-[var(--coop-primary)]" strokeWidth={1.85} aria-hidden="true" />
        )}
        <span className="text-sm font-medium truncate">
          {isDark ? 'ธีมมืด (Dark Mode)' : 'ธีมสว่าง (Light Mode)'}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={`coop-theme-track ${isDark ? 'is-dark' : ''}`}
      >
        <span className="coop-theme-thumb" />
      </span>
    </button>
  );
}

export default ThemeToggle;
