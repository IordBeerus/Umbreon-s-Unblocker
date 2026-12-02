import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Download, LogIn, LogOut, Monitor, Palette, RefreshCw, Shield, Sliders, Upload } from 'lucide-react';
import type { CloakSettings, ThemeSettings } from '../types';
import { apiUrl } from '../utils/apiUrl';
import { getThemePreset } from '../utils/themes';
import { CloakPanel } from './CloakPanel';
import { ThemesView } from './ThemesView';

export interface DesktopPreferences {
  showDesktopIcons: boolean;
  showClockSeconds: boolean;
  taskbarAlign: 'center' | 'left';
  wifiConnected: boolean;
  soundMuted: boolean;
  batterySaver: boolean;
}

interface SystemSettingsViewProps {
  preferences: DesktopPreferences;
  onChangePreferences: (next: DesktopPreferences) => void;
  themeSettings: ThemeSettings;
  onChangeTheme: (next: ThemeSettings) => void;
  cloakSettings: CloakSettings;
  onChangeCloak: (next: CloakSettings) => void;
  onTriggerPanic: () => void;
  onRefreshDesktop: () => void;
  gamesCount: number;
  authUser: User | null;
  isOwner: boolean;
  authError: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenUpload: () => void;
}

type SettingsTab = 'system' | 'personalization' | 'privacy';

export function SystemSettingsView({
  preferences,
  onChangePreferences,
  themeSettings,
  onChangeTheme,
  cloakSettings,
  onChangeCloak,
  onTriggerPanic,
  onRefreshDesktop,
  gamesCount,
  authUser,
  isOwner,
  authError,
  onSignIn,
  onSignOut,
  onOpenUpload,
}: SystemSettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('system');
  const [signingIn, setSigningIn] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const activePreset = getThemePreset(themeSettings.themeId);

  const handleDownloadSiteZip = async () => {
    if (!authUser || !isOwner || downloadingZip) return;
    setDownloadingZip(true);
    setZipError(null);
    try {
      const idToken = await authUser.getIdToken();
      const res = await fetch(apiUrl('/api/export/site.zip'), {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || 'Could not download site archive.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'umbreons-arcade-site.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setZipError(err instanceof Error ? err.message : 'Failed to download site ZIP.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const navItems: Array<{ id: SettingsTab; label: string; icon: typeof Monitor }> = [
    { id: 'system', label: 'System', icon: Monitor },
    { id: 'personalization', label: 'Personalization', icon: Palette },
    { id: 'privacy', label: 'Privacy & Cloak', icon: Shield },
  ];

  const togglePref = (key: keyof DesktopPreferences) => {
    if (key === 'taskbarAlign') {
      onChangePreferences({
        ...preferences,
        taskbarAlign: preferences.taskbarAlign === 'center' ? 'left' : 'center',
      });
      return;
    }
    onChangePreferences({
      ...preferences,
      [key]: !preferences[key],
    });
  };

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0">
      {/* Windows 11 Settings Left Navigation Rail */}
      <aside
        className="w-full md:w-56 p-3 border-b md:border-b-0 md:border-r shrink-0 flex md:flex-col gap-1 overflow-x-auto"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="hidden md:flex items-center gap-2.5 px-2.5 py-2 mb-2">
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            <Sliders className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
              Umbreons Arcade
            </p>
            <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              Workstation Settings
            </p>
          </div>
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className="relative px-3 py-2 rounded-lg flex items-center gap-2.5 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
              style={{
                backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <Icon
                className="w-4 h-4 shrink-0"
                style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </aside>

      {/* Main Settings Content Pane */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {activeTab === 'system' && (
          <section className="p-5 sm:p-6 max-w-4xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b" style={{ borderColor: 'var(--border-hairline)' }}>
              <div>
                <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  System
                </h1>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Configure desktop workspace behavior, taskbar alignment, and system tray controls.
                </p>
              </div>
              <button
                type="button"
                onClick={onRefreshDesktop}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap self-start cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Refresh Desktop</span>
              </button>
            </div>

            {/* Device Overview Strip */}
            <div
              className="p-4 rounded-xl border grid grid-cols-1 sm:grid-cols-3 gap-4"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Environment
                </p>
                <p className="mt-0.5 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Umbreons Windows Desktop
                </p>
              </div>
              <div>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Active Theme
                </p>
                <p className="mt-0.5 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {activePreset.name}
                </p>
              </div>
              <div>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Installed Library
                </p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {gamesCount} HTML5 Games
                </p>
              </div>
            </div>

            {/* Windows Settings Toggle Rows */}
            <div className="space-y-2.5">
              <div
                className="p-4 rounded-xl border flex items-center justify-between gap-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div>
                  <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Show desktop icons
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Display quick-launch application shortcuts along the left edge of your wallpaper.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={preferences.showDesktopIcons}
                  onClick={() => togglePref('showDesktopIcons')}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                  style={{
                    backgroundColor: preferences.showDesktopIcons ? 'var(--accent)' : 'var(--bg-subtle)',
                    color: preferences.showDesktopIcons ? 'var(--accent-contrast)' : 'var(--text-primary)',
                  }}
                >
                  {preferences.showDesktopIcons ? 'On' : 'Off'}
                </button>
              </div>

              <div
                className="p-4 rounded-xl border flex items-center justify-between gap-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div>
                  <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Show seconds in system tray clock
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Update the taskbar digital clock every second with tabular numerals.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={preferences.showClockSeconds}
                  onClick={() => togglePref('showClockSeconds')}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                  style={{
                    backgroundColor: preferences.showClockSeconds ? 'var(--accent)' : 'var(--bg-subtle)',
                    color: preferences.showClockSeconds ? 'var(--accent-contrast)' : 'var(--text-primary)',
                  }}
                >
                  {preferences.showClockSeconds ? 'On' : 'Off'}
                </button>
              </div>

              <div
                className="p-4 rounded-xl border flex items-center justify-between gap-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div>
                  <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Taskbar alignment
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Choose Windows 11 centered layout or classic Windows left-aligned Start menu.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => togglePref('taskbarAlign')}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {preferences.taskbarAlign === 'center' ? 'Center' : 'Left'}
                </button>
              </div>

              <div
                className="p-4 rounded-xl border flex items-center justify-between gap-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div>
                  <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Simulated Wi-Fi & Power Status
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Toggle network indicator and battery saver mode shown in the taskbar system tray.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => togglePref('wifiConnected')}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: preferences.wifiConnected ? 'var(--accent)' : 'var(--bg-subtle)',
                      color: preferences.wifiConnected ? 'var(--accent-contrast)' : 'var(--text-primary)',
                    }}
                  >
                    Wi-Fi: {preferences.wifiConnected ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePref('batterySaver')}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer"
                    style={{
                      backgroundColor: preferences.batterySaver ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Eco: {preferences.batterySaver ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              <div
                className="p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div>
                  <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Account
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {authUser
                      ? `Signed in as ${authUser.email || 'Google user'}`
                      : 'Sign in with Google for site administrator access.'}
                  </p>
                  {authError && (
                    <p className="text-xs mt-1" style={{ color: '#dc2626' }}>
                      {authError}
                    </p>
                  )}
                  {zipError && (
                    <p className="text-xs mt-1" style={{ color: '#dc2626' }}>
                      {zipError}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isOwner && (
                    <>
                      <button
                        type="button"
                        disabled={downloadingZip}
                        onClick={() => void handleDownloadSiteZip()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-60"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{downloadingZip ? 'Preparing ZIP...' : 'Download Site (.zip)'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={onOpenUpload}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-contrast)',
                        }}
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Upload HTML</span>
                      </button>
                    </>
                  )}
                  {!authUser ? (
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={async () => {
                        setSigningIn(true);
                        try {
                          await onSignIn();
                        } finally {
                          setSigningIn(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-60"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{signingIn ? 'Signing in...' : 'Sign in'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onSignOut()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'personalization' && (
          <ThemesView settings={themeSettings} onChange={onChangeTheme} />
        )}

        {activeTab === 'privacy' && (
          <CloakPanel
            settings={cloakSettings}
            onChange={onChangeCloak}
            onTriggerPanic={onTriggerPanic}
          />
        )}
      </div>
    </div>
  );
}
