import { useMemo, useState } from 'react';
import { Activity, EyeOff, Gamepad2, Globe, Palette, Search, Settings, Shield, Upload, User } from 'lucide-react';
import type { GameItem } from '../types';

export type AppWindowId = 'games' | 'proxy' | 'upload' | 'themes' | 'cloak' | 'settings' | 'taskmgr';

interface StartMenuProps {
  open: boolean;
  games: GameItem[];
  isOwner: boolean;
  taskbarAlign?: 'center' | 'left';
  onClose: () => void;
  onOpenWindow: (id: AppWindowId) => void;
  onLaunchGame: (game: GameItem) => void;
  onTriggerPanic: () => void;
}

const PINNED_APPS: Array<{ id: AppWindowId; label: string; icon: typeof Gamepad2; color: string }> = [
  { id: 'games', label: 'Games Explorer', icon: Gamepad2, color: '#0067c0' },
  { id: 'proxy', label: 'Chrome Proxy', icon: Globe, color: '#1a73e8' },
  { id: 'upload', label: 'Upload HTML', icon: Upload, color: '#059669' },
  { id: 'themes', label: 'Personalize', icon: Palette, color: '#4f46e5' },
  { id: 'settings', label: 'Settings', icon: Settings, color: '#475569' },
  { id: 'taskmgr', label: 'Task Manager', icon: Activity, color: '#0f766e' },
  { id: 'cloak', label: 'Tab Cloak', icon: Shield, color: '#d97706' },
];

export function StartMenu({
  open,
  games,
  isOwner,
  taskbarAlign = 'center',
  onClose,
  onOpenWindow,
  onLaunchGame,
  onTriggerPanic,
}: StartMenuProps) {
  const [query, setQuery] = useState('');

  const matchedGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return games.slice(0, 6);
    return games.filter((g) => g.title.toLowerCase().includes(q) || g.category.toLowerCase().includes(q)).slice(0, 6);
  }, [games, query]);

  const matchedApps = useMemo(() => {
    const visibleApps = isOwner ? PINNED_APPS : PINNED_APPS.filter((a) => a.id !== 'upload');
    const q = query.trim().toLowerCase();
    if (!q) return visibleApps;
    return visibleApps.filter((a) => a.label.toLowerCase().includes(q));
  }, [query, isOwner]);

  if (!open) return null;

  return (
    <>
      {/* Backdrop click closes Start Menu */}
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />

      <div
        role="dialog"
        aria-label="Start Menu"
        className={`fixed bottom-14 left-3 z-50 w-[min(540px,calc(100vw-24px))] rounded-xl border overflow-hidden backdrop-blur-xl ${
          taskbarAlign === 'center' ? 'sm:left-1/2 sm:-translate-x-1/2' : 'sm:left-3'
        }`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.34)',
        }}
      >
        <div className="p-5 space-y-5">
          {/* Start Search */}
          <div className="relative">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
            <label htmlFor="start-menu-search" className="sr-only">
              Search apps and games
            </label>
            <input
              id="start-menu-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type here to search apps and games..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-full border outline-none"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {/* Pinned Apps */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                Pinned
              </h2>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {matchedApps.map((app) => {
                const Icon = app.icon;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => {
                      onOpenWindow(app.id);
                      onClose();
                    }}
                    className="p-2.5 rounded-lg flex flex-col items-center gap-2 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors"
                  >
                    <span
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: app.color }}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <span className="text-[11px] font-medium text-center leading-tight" style={{ color: 'var(--text-primary)' }}>
                      {app.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recommended Games */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                Quick Launch Games
              </h2>
              <button
                type="button"
                onClick={() => {
                  onOpenWindow('games');
                  onClose();
                }}
                className="text-xs font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                All Games
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {matchedGames.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    onLaunchGame(g);
                    onClose();
                  }}
                  className="px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-left hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {g.coverUrl ? (
                      <img
                        src={g.coverUrl}
                        alt=""
                        className="w-7 h-7 rounded-md object-cover shrink-0"
                        loading="lazy"
                      />
                    ) : (
                      <span
                        className="w-7 h-7 rounded-md flex items-center justify-center text-white text-xs font-bold shrink-0"
                        style={{ backgroundColor: g.accentColor }}
                      >
                        {g.title.slice(0, 1)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                        {g.title}
                      </p>
                      <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {g.category}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Start Menu Footer Bar */}
        <div
          className="px-5 py-3 border-t flex items-center justify-between"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="w-7 h-7 rounded-full flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              <User className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              Umbreons Arcade
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onTriggerPanic();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Study Decoy</span>
          </button>
        </div>
      </div>
    </>
  );
}
