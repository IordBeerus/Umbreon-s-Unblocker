import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Palette,
  Settings,
  Shield,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { DesktopPreferences } from './SystemSettingsView';
import { describeBattery, useBatteryStatus } from '../utils/battery';

export interface TaskbarWindowItem {
  id: string;
  title: string;
  icon: ReactNode;
  minimized: boolean;
  focused: boolean;
}

interface TaskbarProps {
  startOpen: boolean;
  onToggleStart: () => void;
  windows: TaskbarWindowItem[];
  onClickWindow: (id: string) => void;
  cloakEnabled: boolean;
  onOpenCloak: () => void;
  onToggleCloak: () => void;
  onOpenSettings: () => void;
  onOpenPersonalize: () => void;
  onShowDesktop: () => void;
  preferences: DesktopPreferences;
  onChangePreferences: (next: DesktopPreferences) => void;
  isDarkTheme: boolean;
  onToggleLightDark: () => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

interface TaskbarTooltipState {
  label: string;
  bottom: number;
  left?: number;
  right?: number;
  align: 'left' | 'center' | 'right';
}

export function Taskbar({
  startOpen,
  onToggleStart,
  windows,
  onClickWindow,
  cloakEnabled,
  onOpenCloak,
  onToggleCloak,
  onOpenSettings,
  onOpenPersonalize,
  onShowDesktop,
  preferences,
  onChangePreferences,
  isDarkTheme,
  onToggleLightDark,
}: TaskbarProps) {
  const [now, setNow] = useState(() => new Date());
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [brightness, setBrightness] = useState(95);
  const [calMonthOffset, setCalMonthOffset] = useState(0);
  const [tooltip, setTooltip] = useState<TaskbarTooltipState | null>(null);

  const showTooltipFor = (el: HTMLElement, label: string) => {
    const rect = el.getBoundingClientRect();
    const bottom = Math.max(54, window.innerHeight - rect.top + 8);
    if (rect.left < 72) {
      setTooltip({ label, bottom, left: Math.max(8, rect.left), align: 'left' });
    } else if (window.innerWidth - rect.right < 96) {
      setTooltip({
        label,
        bottom,
        right: Math.max(8, window.innerWidth - rect.right),
        align: 'right',
      });
    } else {
      setTooltip({
        label,
        bottom,
        left: rect.left + rect.width / 2,
        align: 'center',
      });
    }
  };

  const hideTooltip = () => setTooltip(null);

  // Live 1-second digital clock update
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!quickSettingsOpen && !calendarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuickSettingsOpen(false);
        setCalendarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickSettingsOpen, calendarOpen]);

  const timeStr = now.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    ...(preferences.showClockSeconds ? { second: '2-digit' } : {}),
  });
  const dateStr = now.toLocaleDateString([], { month: 'numeric', day: 'numeric', year: 'numeric' });
  const longDateStr = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  const calendarGrid = useMemo(() => {
    const base = new Date(now.getFullYear(), now.getMonth() + calMonthOffset, 1);
    const year = base.getFullYear();
    const month = base.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstDay; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);
    const monthLabel = base.toLocaleDateString([], { month: 'long', year: 'numeric' });
    return { year, month, cells, monthLabel };
  }, [now, calMonthOffset]);

  const isCentered = preferences.taskbarAlign === 'center';
  const battery = useBatteryStatus();
  const batteryPercent = battery.level === null ? null : Math.round(battery.level * 100);
  const batterySummary = describeBattery(battery);
  const BatteryIcon = battery.charging
    ? BatteryCharging
    : batteryPercent !== null && batteryPercent <= 20
    ? BatteryLow
    : batteryPercent !== null && batteryPercent <= 70
    ? BatteryMedium
    : BatteryFull;

  return (
    <>
      {/* Screen brightness subtle tint overlay when user adjusts Quick Settings brightness slider */}
      {brightness < 95 && (
        <div
          className="fixed inset-0 pointer-events-none z-50 transition-opacity duration-150"
          style={{
            backgroundColor: '#000000',
            opacity: Math.max(0, Math.min(0.45, (100 - brightness) * 0.006)),
          }}
          aria-hidden="true"
        />
      )}

      {/* Dismiss overlay for tray flyouts */}
      {(quickSettingsOpen || calendarOpen) && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => {
            setQuickSettingsOpen(false);
            setCalendarOpen(false);
          }}
          aria-hidden="true"
        />
      )}

      {/* Windows 11 Quick Settings Flyout */}
      {quickSettingsOpen && (
        <div
          role="dialog"
          aria-label="Quick Settings"
          className="fixed bottom-14 right-3 z-50 w-[332px] max-w-[calc(100vw-24px)] rounded-xl border overflow-hidden backdrop-blur-xl select-none"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-primary)',
            boxShadow: '0 20px 54px rgba(0, 0, 0, 0.3)',
          }}
        >
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangePreferences({ ...preferences, wifiConnected: !preferences.wifiConnected })
                }
                aria-pressed={preferences.wifiConnected}
                className="p-2.5 rounded-lg border flex flex-col items-start gap-2 cursor-pointer transition-colors"
                style={{
                  backgroundColor: preferences.wifiConnected ? 'var(--accent)' : 'var(--bg-subtle)',
                  borderColor: preferences.wifiConnected ? 'var(--accent)' : 'var(--border-hairline)',
                  color: preferences.wifiConnected ? 'var(--accent-contrast)' : 'var(--text-primary)',
                }}
              >
                {preferences.wifiConnected ? (
                  <Wifi className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <WifiOff className="w-4 h-4" aria-hidden="true" />
                )}
                <span className="text-[11px] font-semibold leading-tight">
                  {preferences.wifiConnected ? 'Campus-5G' : 'Wi-Fi Off'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangePreferences({ ...preferences, soundMuted: !preferences.soundMuted })
                }
                aria-pressed={!preferences.soundMuted}
                className="p-2.5 rounded-lg border flex flex-col items-start gap-2 cursor-pointer transition-colors"
                style={{
                  backgroundColor: !preferences.soundMuted ? 'var(--accent)' : 'var(--bg-subtle)',
                  borderColor: !preferences.soundMuted ? 'var(--accent)' : 'var(--border-hairline)',
                  color: !preferences.soundMuted ? 'var(--accent-contrast)' : 'var(--text-primary)',
                }}
              >
                {preferences.soundMuted ? (
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                )}
                <span className="text-[11px] font-semibold leading-tight">
                  {preferences.soundMuted ? 'Muted' : 'Audio On'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangePreferences({ ...preferences, batterySaver: !preferences.batterySaver })
                }
                aria-pressed={preferences.batterySaver}
                className="p-2.5 rounded-lg border flex flex-col items-start gap-2 cursor-pointer transition-colors"
                style={{
                  backgroundColor: preferences.batterySaver ? 'var(--accent)' : 'var(--bg-subtle)',
                  borderColor: preferences.batterySaver ? 'var(--accent)' : 'var(--border-hairline)',
                  color: preferences.batterySaver ? 'var(--accent-contrast)' : 'var(--text-primary)',
                }}
              >
                <BatteryCharging className="w-4 h-4" aria-hidden="true" />
                <span className="text-[11px] font-semibold leading-tight">
                  {preferences.batterySaver ? 'Eco Active' : 'Power Mode'}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleCloak}
                aria-pressed={cloakEnabled}
                className="p-2.5 rounded-lg border flex flex-col items-start gap-2 cursor-pointer transition-colors"
                style={{
                  backgroundColor: cloakEnabled ? 'var(--accent)' : 'var(--bg-subtle)',
                  borderColor: cloakEnabled ? 'var(--accent)' : 'var(--border-hairline)',
                  color: cloakEnabled ? 'var(--accent-contrast)' : 'var(--text-primary)',
                }}
              >
                <Shield className="w-4 h-4" aria-hidden="true" />
                <span className="text-[11px] font-semibold leading-tight">
                  {cloakEnabled ? 'Cloaked' : 'Tab Cloak'}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleLightDark}
                className="p-2.5 rounded-lg border flex flex-col items-start gap-2 cursor-pointer transition-colors"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <Palette className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <span className="text-[11px] font-semibold leading-tight">
                  {isDarkTheme ? 'Dark Mode' : 'Light Mode'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setQuickSettingsOpen(false);
                  onOpenPersonalize();
                }}
                className="p-2.5 rounded-lg border flex flex-col items-start gap-2 cursor-pointer transition-colors"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <Monitor className="w-4 h-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <span className="text-[11px] font-semibold leading-tight">Themes</span>
              </button>
            </div>

            {/* Brightness Slider */}
            <div className="flex items-center gap-3 pt-1">
              <Sun className="w-4 h-4 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
              <label htmlFor="tray-brightness" className="sr-only">
                Display Brightness
              </label>
              <input
                id="tray-brightness"
                type="range"
                min={45}
                max={100}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="w-full accent-[var(--accent)] cursor-pointer"
              />
              <span className="text-[11px] font-mono-tabular w-9 text-right" style={{ color: 'var(--text-muted)' }}>
                {brightness}%
              </span>
            </div>
          </div>

          <div
            className="px-4 py-2.5 border-t flex items-center justify-between text-xs"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <span
              className="inline-flex items-center gap-1.5 font-mono-tabular min-w-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              <BatteryIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{batterySummary}</span>
            </span>

            <button
              type="button"
              onClick={() => {
                setQuickSettingsOpen(false);
                onOpenSettings();
              }}
              aria-label="Open System Settings"
              className="p-1.5 rounded-md hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Windows 11 Calendar & Digital Clock Flyout */}
      {calendarOpen && (
        <div
          role="dialog"
          aria-label="Clock and Calendar"
          className="fixed bottom-14 right-3 z-50 w-[308px] max-w-[calc(100vw-24px)] rounded-xl border overflow-hidden backdrop-blur-xl select-none"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-primary)',
            boxShadow: '0 20px 54px rgba(0, 0, 0, 0.3)',
          }}
        >
          <div className="p-4 border-b" style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-subtle)' }}>
            <p className="text-2xl font-bold font-mono-tabular tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
            </p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {longDateStr}
            </p>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                {calendarGrid.monthLabel}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCalMonthOffset((m) => m - 1)}
                  aria-label="Previous month"
                  className="p-1 rounded hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setCalMonthOffset((m) => m + 1)}
                  aria-label="Next month"
                  className="p-1 rounded hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
              {WEEKDAYS.map((d) => (
                <span key={d} className="py-1 font-medium">
                  {d}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-xs font-mono-tabular">
              {calendarGrid.cells.map((day, idx) => {
                if (day === null) return <span key={`empty-${idx}`} />;
                const isToday =
                  calMonthOffset === 0 &&
                  day === now.getDate() &&
                  calendarGrid.month === now.getMonth() &&
                  calendarGrid.year === now.getFullYear();

                return (
                  <span
                    key={`${calendarGrid.month}-${day}`}
                    className="h-7 flex items-center justify-center rounded-full text-xs"
                    style={{
                      backgroundColor: isToday ? 'var(--accent)' : 'transparent',
                      color: isToday ? 'var(--accent-contrast)' : 'var(--text-primary)',
                      fontWeight: isToday ? 700 : 500,
                    }}
                  >
                    {day}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Floating Taskbar Hover Tooltip (rendered outside overflow containers so edges never clip) */}
      {tooltip && !quickSettingsOpen && !calendarOpen && (
        <div
          role="tooltip"
          data-testid="taskbar-tooltip"
          className={`fixed z-50 px-2.5 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap pointer-events-none max-w-[260px] truncate transition-opacity duration-150 ${
            tooltip.align === 'center' ? '-translate-x-1/2' : ''
          }`}
          style={{
            bottom: `${tooltip.bottom}px`,
            ...(tooltip.left !== undefined ? { left: `${tooltip.left}px` } : {}),
            ...(tooltip.right !== undefined ? { right: `${tooltip.right}px` } : {}),
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-primary)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.22)',
          }}
        >
          {tooltip.label}
        </div>
      )}

      {/* Windows 11 Fixed Bottom Taskbar */}
      <footer
        className={`fixed bottom-0 left-0 right-0 z-40 h-12 px-2 sm:px-3 border-t flex items-center justify-between gap-2 backdrop-blur-xl select-none ${
          isCentered ? 'md:grid md:grid-cols-[1fr_auto_1fr]' : ''
        }`}
        style={{
          backgroundColor: 'var(--taskbar-bg)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        {/* Left desktop spacer when centered */}
        {isCentered && <div className="hidden md:flex items-center" />}

        {/* Start Button + Open Window Switcher */}
        <div className="flex items-center gap-1 overflow-x-auto min-w-0">
          <button
            type="button"
            onClick={() => {
              hideTooltip();
              setQuickSettingsOpen(false);
              setCalendarOpen(false);
              onToggleStart();
            }}
            onMouseEnter={(e) => showTooltipFor(e.currentTarget, 'Start')}
            onMouseLeave={hideTooltip}
            onFocus={(e) => showTooltipFor(e.currentTarget, 'Start')}
            onBlur={hideTooltip}
            aria-expanded={startOpen}
            aria-label="Start Menu"
            className="h-9 px-2.5 rounded-md inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors hover:bg-black/6 dark:hover:bg-white/10"
            style={{
              backgroundColor: startOpen ? 'var(--accent-soft)' : 'transparent',
            }}
          >
            {/* Classic 4-pane Windows SVG logo */}
            <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
              <rect x="2" y="2" width="9" height="9" rx="1" fill="#0078d4" />
              <rect x="13" y="2" width="9" height="9" rx="1" fill="#2899f5" />
              <rect x="2" y="13" width="9" height="9" rx="1" fill="#0067c0" />
              <rect x="13" y="13" width="9" height="9" rx="1" fill="#1884e6" />
            </svg>
          </button>

          {windows.map((win) => {
            const winTooltip = win.minimized ? `${win.title} (Minimized)` : win.title;
            return (
              <button
                key={win.id}
                type="button"
                onClick={() => {
                  hideTooltip();
                  setQuickSettingsOpen(false);
                  setCalendarOpen(false);
                  onClickWindow(win.id);
                }}
                onMouseEnter={(e) => showTooltipFor(e.currentTarget, winTooltip)}
                onMouseLeave={hideTooltip}
                onFocus={(e) => showTooltipFor(e.currentTarget, winTooltip)}
                onBlur={hideTooltip}
                aria-label={`Window: ${win.title}`}
                className="relative h-9 px-2.5 sm:px-3 rounded-md inline-flex items-center gap-2 max-w-[164px] shrink-0 cursor-pointer transition-colors hover:bg-black/6 dark:hover:bg-white/10"
                style={{
                  backgroundColor: win.focused && !win.minimized ? 'var(--bg-surface)' : 'transparent',
                  color: 'var(--text-primary)',
                  boxShadow:
                    win.focused && !win.minimized ? 'inset 0 0 0 1px var(--border-hairline)' : 'none',
                }}
              >
                <span className="w-4 h-4 flex items-center justify-center shrink-0" style={{ color: 'var(--accent)' }}>
                  {win.icon}
                </span>
                <span className="text-xs font-medium truncate hidden sm:inline">{win.title}</span>
                <span
                  className="absolute bottom-0.5 left-1/2 -translate-x-1/2 h-0.5 rounded-full transition-all"
                  style={{
                    width: win.focused && !win.minimized ? '16px' : '6px',
                    backgroundColor: win.focused && !win.minimized ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                />
              </button>
            );
          })}
        </div>

        {/* Right Windows System Tray: Cloak · Wi-Fi + Volume + Battery · 1s Digital Clock · Show Desktop */}
        <div className="flex items-center justify-end gap-1 shrink-0" aria-label="System Tray">
          <button
            type="button"
            onClick={() => {
              hideTooltip();
              setQuickSettingsOpen(false);
              setCalendarOpen(false);
              onOpenCloak();
            }}
            onMouseEnter={(e) =>
              showTooltipFor(
                e.currentTarget,
                cloakEnabled ? 'Tab Cloak: Active' : 'Tab Cloak: Off'
              )
            }
            onMouseLeave={hideTooltip}
            onFocus={(e) =>
              showTooltipFor(
                e.currentTarget,
                cloakEnabled ? 'Tab Cloak: Active' : 'Tab Cloak: Off'
              )
            }
            onBlur={hideTooltip}
            aria-label={cloakEnabled ? 'Tab Cloak Active' : 'Open Tab Cloak'}
            className="h-8 px-2 rounded-md inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
            style={{
              backgroundColor: cloakEnabled ? 'var(--accent)' : 'transparent',
              color: cloakEnabled ? 'var(--accent-contrast)' : 'var(--text-primary)',
            }}
          >
            <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden lg:inline">{cloakEnabled ? 'Cloaked' : 'Cloak'}</span>
          </button>

          {/* Wi-Fi, Volume & Battery Quick Settings Cluster */}
          <button
            type="button"
            onClick={() => {
              hideTooltip();
              setCalendarOpen(false);
              setQuickSettingsOpen((prev) => !prev);
            }}
            onMouseEnter={(e) =>
              showTooltipFor(
                e.currentTarget,
                `Quick Settings · Wi-Fi ${preferences.wifiConnected ? 'Connected' : 'Off'}`
              )
            }
            onMouseLeave={hideTooltip}
            onFocus={(e) =>
              showTooltipFor(
                e.currentTarget,
                `Quick Settings · Wi-Fi ${preferences.wifiConnected ? 'Connected' : 'Off'}`
              )
            }
            onBlur={hideTooltip}
            aria-expanded={quickSettingsOpen}
            aria-label={`Quick Settings: Wi-Fi ${
              preferences.wifiConnected ? 'Connected' : 'Off'
            }, ${batterySummary}`}
            className="h-9 px-2 rounded-md inline-flex items-center gap-2 cursor-pointer transition-colors hover:bg-black/6 dark:hover:bg-white/10"
            style={{
              backgroundColor: quickSettingsOpen ? 'var(--accent-soft)' : 'transparent',
              color: 'var(--text-primary)',
            }}
          >
            <span
              className="inline-flex items-center"
              onMouseEnter={(e) => {
                e.stopPropagation();
                showTooltipFor(
                  e.currentTarget,
                  preferences.wifiConnected ? 'Wi-Fi: Campus-5G (Connected)' : 'Wi-Fi: Disconnected'
                );
              }}
              onMouseLeave={(e) => {
                if (e.currentTarget.parentElement) {
                  showTooltipFor(
                    e.currentTarget.parentElement,
                    `Quick Settings · Wi-Fi ${preferences.wifiConnected ? 'Connected' : 'Off'}`
                  );
                }
              }}
            >
              {preferences.wifiConnected ? (
                <Wifi className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 shrink-0 opacity-60" aria-hidden="true" />
              )}
            </span>

            <span
              className="hidden sm:inline-flex items-center"
              onMouseEnter={(e) => {
                e.stopPropagation();
                showTooltipFor(
                  e.currentTarget,
                  preferences.soundMuted ? 'Speakers: Muted' : 'Speakers: Audio On'
                );
              }}
              onMouseLeave={(e) => {
                if (e.currentTarget.parentElement) {
                  showTooltipFor(
                    e.currentTarget.parentElement,
                    `Quick Settings · Wi-Fi ${preferences.wifiConnected ? 'Connected' : 'Off'}`
                  );
                }
              }}
            >
              {preferences.soundMuted ? (
                <VolumeX className="w-3.5 h-3.5 shrink-0 opacity-60" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
            </span>

            <span
              className="inline-flex items-center gap-1 shrink-0"
              aria-hidden="true"
              onMouseEnter={(e) => {
                e.stopPropagation();
                showTooltipFor(
                  e.currentTarget,
                  `${batterySummary}${preferences.batterySaver ? ' (Eco active)' : ''}`
                );
              }}
              onMouseLeave={(e) => {
                if (e.currentTarget.parentElement) {
                  showTooltipFor(
                    e.currentTarget.parentElement,
                    `Quick Settings · Wi-Fi ${preferences.wifiConnected ? 'Connected' : 'Off'}`
                  );
                }
              }}
            >
              <BatteryIcon className="w-4 h-4" aria-hidden="true" />
              <span className="hidden xl:inline text-[11px] font-mono-tabular">
                {batteryPercent === null ? '—' : `${batteryPercent}%`}
              </span>
            </span>
          </button>

          {/* Digital Clock (updates every second) & Date */}
          <button
            type="button"
            onClick={() => {
              hideTooltip();
              setQuickSettingsOpen(false);
              setCalendarOpen((prev) => !prev);
            }}
            onMouseEnter={(e) => showTooltipFor(e.currentTarget, longDateStr)}
            onMouseLeave={hideTooltip}
            onFocus={(e) => showTooltipFor(e.currentTarget, longDateStr)}
            onBlur={hideTooltip}
            aria-expanded={calendarOpen}
            aria-label={`System Clock: ${timeStr}, ${dateStr}`}
            className="h-9 px-2 rounded-md text-right leading-tight font-mono-tabular shrink-0 cursor-pointer transition-colors hover:bg-black/6 dark:hover:bg-white/10"
            style={{
              backgroundColor: calendarOpen ? 'var(--accent-soft)' : 'transparent',
              color: 'var(--text-primary)',
            }}
          >
            <div className="text-[11px] font-semibold" data-testid="tray-clock-time">
              {timeStr}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {dateStr}
            </div>
          </button>

          {/* Far-right Show Desktop sliver */}
          <button
            type="button"
            onClick={() => {
              hideTooltip();
              setQuickSettingsOpen(false);
              setCalendarOpen(false);
              onShowDesktop();
            }}
            onMouseEnter={(e) => showTooltipFor(e.currentTarget, 'Show Desktop')}
            onMouseLeave={hideTooltip}
            onFocus={(e) => showTooltipFor(e.currentTarget, 'Show Desktop')}
            onBlur={hideTooltip}
            aria-label="Show Desktop"
            className="w-2.5 h-8 rounded-sm border-l cursor-pointer hover:bg-black/10 dark:hover:bg-white/10"
            style={{ borderColor: 'var(--border-hairline)' }}
          />
        </div>
      </footer>
    </>
  );
}
