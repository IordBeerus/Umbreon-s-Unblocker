import { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Gamepad2,
  Globe,
  Monitor,
  Palette,
  RefreshCw,
  Settings,
} from 'lucide-react';
import type { ThemeId, ThemeSettings } from '../types';
import { THEME_PRESETS } from '../utils/themes';

interface DesktopContextMenuProps {
  position: { x: number; y: number } | null;
  themeSettings: ThemeSettings;
  showDesktopIcons: boolean;
  taskbarAlign: 'center' | 'left';
  onClose: () => void;
  onRefreshDesktop: () => void;
  onSelectTheme: (themeId: ThemeId) => void;
  onOpenPersonalize: () => void;
  onOpenSettings: () => void;
  onOpenTaskManager: () => void;
  onOpenGames: () => void;
  onOpenProxy: () => void;
  onToggleDesktopIcons: () => void;
  onToggleTaskbarAlign: () => void;
  onTriggerStudyMode: () => void;
}

export function DesktopContextMenu({
  position,
  themeSettings,
  showDesktopIcons,
  taskbarAlign,
  onClose,
  onRefreshDesktop,
  onSelectTheme,
  onOpenPersonalize,
  onOpenSettings,
  onOpenTaskManager,
  onOpenGames,
  onOpenProxy,
  onToggleDesktopIcons,
  onToggleTaskbarAlign,
  onTriggerStudyMode,
}: DesktopContextMenuProps) {
  const [themeSubmenuOpen, setThemeSubmenuOpen] = useState(false);

  useEffect(() => {
    setThemeSubmenuOpen(false);
  }, [position]);

  useEffect(() => {
    if (!position) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [position, onClose]);

  if (!position) return null;

  const menuWidth = 244;
  const menuHeight = 392;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

  const clampedX = Math.max(8, Math.min(position.x, vw - menuWidth - 8));
  const clampedY = Math.max(8, Math.min(position.y, vh - menuHeight - 56));
  const flipSubmenuLeft = clampedX + menuWidth + 220 > vw;

  const menuItemClass =
    'w-full px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2.5 text-left text-xs font-medium cursor-pointer transition-colors hover:bg-black/6 dark:hover:bg-white/10';

  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
        aria-hidden="true"
      />

      <div
        role="menu"
        aria-label="Desktop Context Menu"
        className="fixed z-50 w-[244px] p-1.5 rounded-xl border backdrop-blur-xl select-none"
        style={{
          left: `${clampedX}px`,
          top: `${clampedY}px`,
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
          color: 'var(--text-primary)',
          boxShadow: '0 18px 46px rgba(0, 0, 0, 0.28)',
        }}
      >
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onRefreshDesktop();
            onClose();
          }}
          className={menuItemClass}
        >
          <span className="flex items-center gap-2.5">
            <RefreshCw className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <span>Refresh</span>
          </span>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            F5
          </span>
        </button>

        {/* Change Theme with Submenu */}
        <div
          className="relative"
          onMouseEnter={() => setThemeSubmenuOpen(true)}
          onMouseLeave={() => setThemeSubmenuOpen(false)}
        >
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={themeSubmenuOpen}
            onClick={() => setThemeSubmenuOpen(true)}
            className={menuItemClass}
          >
            <span className="flex items-center gap-2.5">
              <Palette className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>Change theme</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          </button>

          {themeSubmenuOpen && (
            <div
              role="menu"
              aria-label="Theme Presets"
              className={`absolute top-0 w-52 p-1.5 rounded-xl border backdrop-blur-xl z-50 ${
                flipSubmenuLeft ? 'right-full mr-1' : 'left-full ml-1'
              }`}
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
                boxShadow: '0 16px 38px rgba(0, 0, 0, 0.25)',
              }}
            >
              {THEME_PRESETS.map((preset) => {
                const active = themeSettings.themeId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      onSelectTheme(preset.id);
                      onClose();
                    }}
                    className={menuItemClass}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full border shrink-0"
                        style={{
                          backgroundColor: preset.bgCanvas,
                          borderColor: preset.defaultAccent,
                          boxShadow: `inset 0 0 0 2px ${preset.defaultAccent}`,
                        }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{preset.name}</span>
                    </span>
                    {active && (
                      <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onOpenPersonalize();
            onClose();
          }}
          className={menuItemClass}
        >
          <span className="flex items-center gap-2.5">
            <Palette className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            <span>Personalize</span>
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onOpenSettings();
            onClose();
          }}
          className={menuItemClass}
        >
          <span className="flex items-center gap-2.5">
            <Settings className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            <span>Display & system settings</span>
          </span>
        </button>

        <div className="my-1 border-t" style={{ borderColor: 'var(--border-hairline)' }} />

        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={showDesktopIcons}
          onClick={() => {
            onToggleDesktopIcons();
            onClose();
          }}
          className={menuItemClass}
        >
          <span className="flex items-center gap-2.5">
            <Eye className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            <span>Show desktop icons</span>
          </span>
          {showDesktopIcons && (
            <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onToggleTaskbarAlign();
            onClose();
          }}
          className={menuItemClass}
        >
          <span className="flex items-center gap-2.5">
            <Monitor className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            <span>Taskbar: {taskbarAlign === 'center' ? 'Centered' : 'Left-aligned'}</span>
          </span>
        </button>

        <div className="my-1 border-t" style={{ borderColor: 'var(--border-hairline)' }} />

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onOpenGames();
            onClose();
          }}
          className={menuItemClass}
        >
          <span className="flex items-center gap-2.5">
            <Gamepad2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            <span>Open Games Explorer</span>
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onOpenProxy();
            onClose();
          }}
          className={menuItemClass}
        >
          <span className="flex items-center gap-2.5">
            <Globe className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            <span>Open Chrome Proxy</span>
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onOpenTaskManager();
            onClose();
          }}
          className={menuItemClass}
        >
          <span className="flex items-center gap-2.5">
            <Activity className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            <span>Open Task Manager</span>
          </span>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Ctrl+Shift+Esc
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onTriggerStudyMode();
            onClose();
          }}
          className={menuItemClass}
        >
          <span className="flex items-center gap-2.5">
            <EyeOff className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            <span>Switch to Study Decoy</span>
          </span>
        </button>
      </div>
    </>
  );
}
