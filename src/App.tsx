import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Activity, EyeOff, Gamepad2, Palette, Play, Settings, Shield, Upload } from 'lucide-react';
import { CloakPanel } from './components/CloakPanel';
import { DecoyScreen } from './components/DecoyScreen';
import { DesktopContextMenu } from './components/DesktopContextMenu';
import { DesktopWallpaper } from './components/DesktopWallpaper';
import { GamesView } from './components/GamesView';
import { GameWindowContent } from './components/GameWindowContent';
import { ProxyBrowserView } from './components/ProxyBrowserView';
import { StartMenu, type AppWindowId } from './components/StartMenu';
import { SystemSettingsView, type DesktopPreferences } from './components/SystemSettingsView';
import { Taskbar, type TaskbarWindowItem } from './components/Taskbar';
import { TaskManagerView } from './components/TaskManagerView';
import { ThemesView } from './components/ThemesView';
import { UploadGameView } from './components/UploadGameView';
import { WindowFrame } from './components/WindowFrame';
import { isOwnerAccount } from './constants/owner';
import {
  auth,
  removeOwnerGameRecord,
  signInOwnerWithGoogle,
  signOutOwner,
} from './firebase';
import type { CloakSettings, GameItem, ThemeId, ThemeSettings } from './types';
import { applyCloakToDocument, DEFAULT_CLOAK_SETTINGS, resolveCloakTarget } from './utils/cloaker';
import {
  DEFAULT_DESKTOP_ICON_ORDER,
  DESKTOP_ICON_ORDER_KEY,
  normalizeIconOrder,
  reorderDesktopIcons,
} from './utils/desktopOrder';
import { apiUrl, HAS_REMOTE_API, resolveApiGameAssets } from './utils/apiUrl';
import { IS_STATIC_BUILD, loadStaticCatalog } from './utils/staticCatalog';
import { applyThemeToDocument } from './utils/themes';

const THEME_STORAGE_KEY = 'kestrel_theme_v1';
const CLOAK_STORAGE_KEY = 'kestrel_cloak_v1';
const DESKTOP_PREFS_KEY = 'kestrel_desktop_prefs_v1';

const DEFAULT_DESKTOP_PREFS: DesktopPreferences = {
  showDesktopIcons: true,
  showClockSeconds: true,
  taskbarAlign: 'center',
  wifiConnected: true,
  soundMuted: false,
  batterySaver: false,
};

interface OpenWindowState {
  id: string;
  kind: AppWindowId | 'game';
  title: string;
  game?: GameItem;
  minimized: boolean;
  maximized: boolean;
  initialRect: { x: number; y: number; width: number; height: number };
}

function loadSavedTheme(): ThemeSettings {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ThemeSettings>;
      if (parsed.themeId) {
        return {
          themeId: parsed.themeId,
          customAccent: parsed.customAccent ?? null,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { themeId: 'paper', customAccent: null };
}

function loadSavedCloak(): CloakSettings {
  try {
    const raw = localStorage.getItem(CLOAK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CloakSettings>;
      return { ...DEFAULT_CLOAK_SETTINGS, ...parsed };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_CLOAK_SETTINGS;
}

function loadSavedDesktopPrefs(): DesktopPreferences {
  try {
    const raw = localStorage.getItem(DESKTOP_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DesktopPreferences>;
      return { ...DEFAULT_DESKTOP_PREFS, ...parsed };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_DESKTOP_PREFS;
}

function loadSavedIconOrder(): string[] {
  try {
    const raw = localStorage.getItem(DESKTOP_ICON_ORDER_KEY);
    if (raw) {
      return normalizeIconOrder(JSON.parse(raw));
    }
  } catch {
    // ignore storage errors
  }
  return [...DEFAULT_DESKTOP_ICON_ORDER];
}

const APP_WINDOW_DEFS: Record<
  AppWindowId,
  { title: string; rect: { x: number; y: number; width: number; height: number } }
> = {
  games: {
    title: 'Games Explorer',
    rect: { x: 148, y: 34, width: 1080, height: 730 },
  },
  proxy: {
    title: 'Chrome — Proxy Browser',
    rect: { x: 190, y: 52, width: 1040, height: 720 },
  },
  upload: {
    title: 'Upload HTML5 Game',
    rect: { x: 250, y: 74, width: 780, height: 670 },
  },
  themes: {
    title: 'Personalization — Themes',
    rect: { x: 220, y: 64, width: 920, height: 680 },
  },
  settings: {
    title: 'System Settings',
    rect: { x: 210, y: 54, width: 940, height: 680 },
  },
  taskmgr: {
    title: 'Task Manager',
    rect: { x: 230, y: 66, width: 820, height: 580 },
  },
  cloak: {
    title: 'Tab Cloaking & Privacy',
    rect: { x: 300, y: 80, width: 660, height: 640 },
  },
};

function getWindowIcon(kind: OpenWindowState['kind'] | string): ReactNode {
  switch (kind) {
    case 'games':
      return <Gamepad2 className="w-4 h-4" aria-hidden="true" />;
    case 'proxy':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#4285F4" />
          <path d="M12 2a10 10 0 0 1 8.66 5H12a5 5 0 0 0-4.33 2.5L4.34 4.72A9.97 9.97 0 0 1 12 2Z" fill="#EA4335" />
          <path d="M3.34 7a10 10 0 0 0 4.33 13.66L12 17a5 5 0 0 1-4.33-7.5L3.34 7Z" fill="#34A853" />
          <path d="M12 7h8.66a10 10 0 0 1-13 13.66L12 17a5 5 0 0 0 0-10Z" fill="#FBBC05" />
          <circle cx="12" cy="12" r="4.5" fill="#ffffff" />
          <circle cx="12" cy="12" r="3.4" fill="#1A73E8" />
        </svg>
      );
    case 'upload':
      return <Upload className="w-4 h-4" aria-hidden="true" />;
    case 'themes':
      return <Palette className="w-4 h-4" aria-hidden="true" />;
    case 'settings':
      return <Settings className="w-4 h-4" aria-hidden="true" />;
    case 'taskmgr':
      return <Activity className="w-4 h-4" aria-hidden="true" />;
    case 'cloak':
      return <Shield className="w-4 h-4" aria-hidden="true" />;
    case 'game':
    default:
      return <Play className="w-4 h-4" aria-hidden="true" />;
  }
}

export default function App() {
  const [games, setGames] = useState<GameItem[]>([]);
  const [loadingGames, setLoadingGames] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [themeSettings, setThemeSettings] = useState<ThemeSettings>(() => loadSavedTheme());
  const [cloakSettings, setCloakSettings] = useState<CloakSettings>(() => loadSavedCloak());
  const [desktopPrefs, setDesktopPrefs] = useState<DesktopPreferences>(() => loadSavedDesktopPrefs());
  const [panicActive, setPanicActive] = useState(false);
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [desktopRefreshing, setDesktopRefreshing] = useState(false);
  const [selectedIconIds, setSelectedIconIds] = useState<string[]>([]);
  const [iconOrder, setIconOrder] = useState<string[]>(() => loadSavedIconOrder());
  const [draggedIconId, setDraggedIconId] = useState<string | null>(null);
  const [dragOverIconId, setDragOverIconId] = useState<string | null>(null);
  const recentlyDraggedRef = useRef(false);
  const [marqueeDrag, setMarqueeDrag] = useState<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    additive: boolean;
    baseSelected: string[];
  } | null>(null);
  const iconRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const isOwner = Boolean(authUser && isOwnerAccount(authUser.email, authUser.emailVerified));

  // The desktop starts empty: the game library opens from its icon, the Start menu or the
  // context menu instead of covering the desktop on every visit.
  const [windows, setWindows] = useState<OpenWindowState[]>([]);
  const [focusOrder, setFocusOrder] = useState<string[]>([]);
  const [openedAtById, setOpenedAtById] = useState<Record<string, number>>({});

  // Windows keyboard habits: Alt+Tab cycles the open windows, Alt+F4 closes the focused one.
  const [windowSwitcher, setWindowSwitcher] = useState<{ ids: string[]; index: number } | null>(null);
  const windowSwitcherRef = useRef<{ ids: string[]; index: number } | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user || !isOwnerAccount(user.email, user.emailVerified)) {
        setWindows((prev) => prev.filter((w) => w.id !== 'app-upload'));
        setFocusOrder((prev) => prev.filter((id) => id !== 'app-upload'));
      }
    });
    return () => unsubscribe();
  }, []);

  const handleSignInOwner = useCallback(async () => {
    setAuthError(null);
    try {
      await signInOwnerWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed or was cancelled.';
      setAuthError(message);
    }
  }, []);

  const handleSignOutOwner = useCallback(async () => {
    setAuthError(null);
    try {
      await signOutOwner();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to sign out.';
      setAuthError(message);
    }
  }, []);

  const fetchGames = useCallback(async () => {
    setLoadingGames(true);
    try {
      let nextGames: GameItem[] | null = null;
      if (!IS_STATIC_BUILD || HAS_REMOTE_API) {
        try {
          const res = await fetch(apiUrl('/api/games'));
          if (res.ok) {
            const data = (await res.json()) as { games: GameItem[] };
            nextGames = (data.games || []).map(resolveApiGameAssets);
          }
        } catch {
          // A serverless host has no /api — fall back to the bundled catalog below.
        }
      }
      if (!nextGames) {
        nextGames = await loadStaticCatalog();
      }
      setGames(nextGames);
    } finally {
      setLoadingGames(false);
    }
  }, []);

  const handleRefreshDesktop = useCallback(() => {
    setDesktopRefreshing(true);
    fetchGames();
    setTimeout(() => {
      setDesktopRefreshing(false);
    }, 120);
  }, [fetchGames]);

  useEffect(() => {
    fetchGames();
  }, [fetchGames]);

  useEffect(() => {
    applyThemeToDocument(themeSettings);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(themeSettings));
    } catch {
      // ignore
    }
  }, [themeSettings]);

  useEffect(() => {
    applyCloakToDocument(cloakSettings);
    try {
      localStorage.setItem(CLOAK_STORAGE_KEY, JSON.stringify(cloakSettings));
    } catch {
      // ignore
    }
  }, [cloakSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(DESKTOP_PREFS_KEY, JSON.stringify(desktopPrefs));
    } catch {
      // ignore
    }
  }, [desktopPrefs]);

  useEffect(() => {
    try {
      localStorage.setItem(DESKTOP_ICON_ORDER_KEY, JSON.stringify(iconOrder));
    } catch {
      // ignore
    }
  }, [iconOrder]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!cloakSettings.panicKey) return;
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (isEditable) return;

      if (e.key === cloakSettings.panicKey) {
        e.preventDefault();
        setPanicActive((prev) => {
          const next = !prev;
          if (next && !cloakSettings.enabled) {
            setCloakSettings((c) => ({ ...c, enabled: true }));
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cloakSettings.panicKey, cloakSettings.enabled]);

  const focusWindow = useCallback((id: string) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, minimized: false } : w)));
    setFocusOrder((prev) => [...prev.filter((x) => x !== id), id]);
  }, []);

  const openAppWindow = useCallback(
    (appId: AppWindowId) => {
      if (appId === 'upload' && (!isOwner || IS_STATIC_BUILD)) return;
      const winId = `app-${appId}`;
      setWindows((prev) => {
        const existing = prev.find((w) => w.id === winId);
        if (existing) {
          return prev.map((w) => (w.id === winId ? { ...w, minimized: false } : w));
        }
        const def = APP_WINDOW_DEFS[appId];
        return [
          ...prev,
          {
            id: winId,
            kind: appId,
            title: def.title,
            minimized: false,
            maximized: false,
            initialRect: def.rect,
          },
        ];
      });
      setOpenedAtById((prev) => (prev[winId] ? prev : { ...prev, [winId]: Date.now() }));
      setFocusOrder((prev) => [...prev.filter((x) => x !== winId), winId]);
    },
    [isOwner]
  );

  const launchGameWindow = useCallback((game: GameItem) => {
    const winId = `game-${game.id}`;
    setWindows((prev) => {
      const existing = prev.find((w) => w.id === winId);
      if (existing) {
        return prev.map((w) => (w.id === winId ? { ...w, minimized: false, game } : w));
      }
      const offset = (prev.length % 4) * 26;
      return [
        ...prev,
        {
          id: winId,
          kind: 'game',
          title: game.title,
          game,
          minimized: false,
          maximized: false,
          initialRect: { x: 180 + offset, y: 42 + offset, width: 960, height: 680 },
        },
      ];
    });
    setOpenedAtById((prev) => (prev[winId] ? prev : { ...prev, [winId]: Date.now() }));
    setFocusOrder((prev) => [...prev.filter((x) => x !== winId), winId]);
  }, []);

  const minimizeWindow = useCallback((id: string) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, minimized: true } : w)));
  }, []);

  const toggleMaximizeWindow = useCallback((id: string) => {
    setWindows((prev) => prev.map((w) => (w.id === id ? { ...w, maximized: !w.maximized } : w)));
  }, []);

  const closeWindow = useCallback((id: string) => {
    setWindows((prev) => prev.filter((w) => w.id !== id));
    setFocusOrder((prev) => prev.filter((x) => x !== id));
    setOpenedAtById((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const forceCloseAllGames = useCallback(() => {
    setWindows((prev) => prev.filter((w) => w.kind !== 'game'));
    setFocusOrder((prev) => prev.filter((id) => !id.startsWith('game-')));
    setOpenedAtById((prev) => {
      const next: Record<string, number> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith('game-')) next[k] = v;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onTaskMgrShortcut = (ev: KeyboardEvent) => {
      if (ev.ctrlKey && ev.shiftKey && ev.key === 'Escape') {
        ev.preventDefault();
        openAppWindow('taskmgr');
      }
    };
    window.addEventListener('keydown', onTaskMgrShortcut);
    return () => window.removeEventListener('keydown', onTaskMgrShortcut);
  }, [openAppWindow]);

  useEffect(() => {
    windowSwitcherRef.current = windowSwitcher;
  }, [windowSwitcher]);

  /** Most recently used first, which is the order Alt+Tab cycles through. */
  const windowRecencyOrder = useCallback(() => {
    const known = new Set(windows.map((w) => w.id));
    const recent = [...focusOrder].reverse().filter((id) => known.has(id));
    for (const win of windows) {
      if (!recent.includes(win.id)) recent.push(win.id);
    }
    return recent;
  }, [windows, focusOrder]);

  useEffect(() => {
    const commitSwitcher = () => {
      const current = windowSwitcherRef.current;
      windowSwitcherRef.current = null;
      setWindowSwitcher(null);
      if (!current) return;
      const id = current.ids[current.index];
      if (id) focusWindow(id);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Tab' && ev.altKey) {
        ev.preventDefault();
        const order = windowRecencyOrder();
        if (order.length === 0) return;
        setWindowSwitcher((prev) => {
          if (!prev) return { ids: order, index: order.length > 1 ? 1 : 0 };
          const step = ev.shiftKey ? -1 : 1;
          const ids = order.length === prev.ids.length ? order : prev.ids;
          return { ids, index: ((prev.index + step) % ids.length + ids.length) % ids.length };
        });
        return;
      }
      if (ev.key === 'F4' && ev.altKey) {
        ev.preventDefault();
        const topId = focusOrder[focusOrder.length - 1];
        if (topId) closeWindow(topId);
      }
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.key === 'Alt') commitSwitcher();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', commitSwitcher);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', commitSwitcher);
    };
  }, [windowRecencyOrder, focusOrder, focusWindow, closeWindow]);

  const handleTaskbarWindowClick = useCallback(
    (id: string) => {
      const win = windows.find((w) => w.id === id);
      if (!win) return;
      const topId = focusOrder[focusOrder.length - 1];
      if (!win.minimized && topId === id) {
        minimizeWindow(id);
      } else {
        focusWindow(id);
      }
    },
    [windows, focusOrder, minimizeWindow, focusWindow]
  );

  const handleDeleteGame = async (id: string) => {
    if (!authUser || !isOwner) return;
    const idToken = await authUser.getIdToken();
    const res = await fetch(apiUrl(`/api/games/${encodeURIComponent(id)}`), {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (res.ok) {
      try {
        await removeOwnerGameRecord(id);
      } catch (firestoreErr) {
        console.warn('Metadata delete skipped:', firestoreErr);
      }
      setGames((prev) => prev.filter((g) => g.id !== id));
      closeWindow(`game-${id}`);
    }
  };

  const handleDesktopContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-window-id], footer, [role="dialog"], [role="menu"]')) {
      return;
    }
    e.preventDefault();
    setStartMenuOpen(false);
    setContextMenuPos({ x: e.clientX, y: e.clientY });
  };

  const handleDesktopPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        '[data-window-id], [data-desktop-icon], footer, [role="dialog"], [role="menu"]'
      )
    ) {
      return;
    }

    setContextMenuPos(null);
    setStartMenuOpen(false);
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    const baseSelected = additive ? selectedIconIds : [];
    if (!additive) {
      setSelectedIconIds([]);
    }

    setMarqueeDrag({
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
      additive,
      baseSelected,
    });
  };

  const marqueeMetaRef = useRef<{
    startX: number;
    startY: number;
    additive: boolean;
    baseSelected: string[];
  } | null>(null);

  if (marqueeDrag) {
    marqueeMetaRef.current = {
      startX: marqueeDrag.startX,
      startY: marqueeDrag.startY,
      additive: marqueeDrag.additive,
      baseSelected: marqueeDrag.baseSelected,
    };
  } else {
    marqueeMetaRef.current = null;
  }

  const isMarqueeActive = marqueeDrag !== null;

  useEffect(() => {
    if (!isMarqueeActive) return;

    const handlePointerMove = (ev: globalThis.PointerEvent) => {
      const meta = marqueeMetaRef.current;
      if (!meta) return;

      const maxY = Math.max(0, window.innerHeight - 48);
      const clampedX = Math.max(0, Math.min(window.innerWidth, ev.clientX));
      const clampedY = Math.max(0, Math.min(maxY, ev.clientY));

      setMarqueeDrag((prev) =>
        prev ? { ...prev, currentX: clampedX, currentY: clampedY } : null
      );

      const left = Math.min(meta.startX, clampedX);
      const right = Math.max(meta.startX, clampedX);
      const top = Math.min(meta.startY, clampedY);
      const bottom = Math.max(meta.startY, clampedY);

      if (Math.max(right - left, bottom - top) <= 4) {
        return;
      }

      const hitIds: string[] = [];
      for (const [id, el] of Object.entries(iconRefs.current)) {
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const intersects = !(
          rect.right < left ||
          rect.left > right ||
          rect.bottom < top ||
          rect.top > bottom
        );
        if (intersects) {
          hitIds.push(id);
        }
      }

      if (meta.additive) {
        const merged = Array.from(new Set([...meta.baseSelected, ...hitIds]));
        setSelectedIconIds(merged);
      } else {
        setSelectedIconIds(hitIds);
      }
    };

    const stopDragging = () => {
      setMarqueeDrag(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);
    window.addEventListener('blur', stopDragging);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopDragging);
      window.removeEventListener('pointercancel', stopDragging);
      window.removeEventListener('blur', stopDragging);
    };
  }, [isMarqueeActive]);

  useEffect(() => {
    const handleClearOnEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setSelectedIconIds([]);
        setMarqueeDrag(null);
      }
    };
    window.addEventListener('keydown', handleClearOnEscape);
    return () => window.removeEventListener('keydown', handleClearOnEscape);
  }, []);

  const handleSelectThemeId = (themeId: ThemeId) => {
    setThemeSettings((prev) => ({ ...prev, themeId }));
  };

  if (panicActive) {
    const { preset } = resolveCloakTarget({ ...cloakSettings, enabled: true });
    return <DecoyScreen preset={preset} onRestore={() => setPanicActive(false)} />;
  }

  const topFocusedId = focusOrder[focusOrder.length - 1];
  const taskbarWindows: TaskbarWindowItem[] = windows.map((w) => ({
    id: w.id,
    title: w.title,
    icon: getWindowIcon(w.kind),
    minimized: w.minimized,
    focused: !w.minimized && w.id === topFocusedId,
  }));

  const allDesktopIcons: Array<{
    id: string;
    label: string;
    icon: ReactNode;
    color: string;
    ownerOnly?: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'games',
      label: 'Games',
      icon: <Gamepad2 className="w-6 h-6" aria-hidden="true" />,
      color: '#0067c0',
      onClick: () => openAppWindow('games'),
    },
    {
      id: 'proxy',
      label: 'Chrome Proxy',
      icon: (
        <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#4285F4" />
          <path d="M12 2a10 10 0 0 1 8.66 5H12a5 5 0 0 0-4.33 2.5L4.34 4.72A9.97 9.97 0 0 1 12 2Z" fill="#EA4335" />
          <path d="M3.34 7a10 10 0 0 0 4.33 13.66L12 17a5 5 0 0 1-4.33-7.5L3.34 7Z" fill="#34A853" />
          <path d="M12 7h8.66a10 10 0 0 1-13 13.66L12 17a5 5 0 0 0 0-10Z" fill="#FBBC05" />
          <circle cx="12" cy="12" r="4.5" fill="#ffffff" />
          <circle cx="12" cy="12" r="3.4" fill="#1A73E8" />
        </svg>
      ),
      color: '#ffffff',
      onClick: () => openAppWindow('proxy'),
    },
    {
      id: 'upload',
      label: 'Upload HTML',
      icon: <Upload className="w-6 h-6" aria-hidden="true" />,
      color: '#059669',
      ownerOnly: true,
      onClick: () => openAppWindow('upload'),
    },
    {
      id: 'themes',
      label: 'Personalize',
      icon: <Palette className="w-6 h-6" aria-hidden="true" />,
      color: '#4f46e5',
      onClick: () => openAppWindow('themes'),
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="w-6 h-6" aria-hidden="true" />,
      color: '#475569',
      onClick: () => openAppWindow('settings'),
    },
    {
      id: 'taskmgr',
      label: 'Task Manager',
      icon: <Activity className="w-6 h-6" aria-hidden="true" />,
      color: '#0f766e',
      onClick: () => openAppWindow('taskmgr'),
    },
    {
      id: 'cloak',
      label: 'Tab Cloak',
      icon: <Shield className="w-6 h-6" aria-hidden="true" />,
      color: '#d97706',
      onClick: () => openAppWindow('cloak'),
    },
    {
      id: 'panic',
      label: 'Study Mode',
      icon: <EyeOff className="w-6 h-6" aria-hidden="true" />,
      color: '#334155',
      onClick: () => {
        setCloakSettings((c) => ({ ...c, enabled: true }));
        setPanicActive(true);
      },
    },
  ];
  const visibleIconMap = new Map(
    allDesktopIcons
      .filter((item) => !item.ownerOnly || (isOwner && !IS_STATIC_BUILD))
      .map((item) => [item.id, item] as const)
  );
  const desktopIcons = iconOrder
    .map((id) => visibleIconMap.get(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const isDarkWallpaper =
    themeSettings.themeId === 'slate' ||
    themeSettings.themeId === 'midnight' ||
    themeSettings.themeId === 'nordic';

  const marqueeBox = marqueeDrag
    ? {
        left: Math.min(marqueeDrag.startX, marqueeDrag.currentX),
        top: Math.min(marqueeDrag.startY, marqueeDrag.currentY),
        width: Math.abs(marqueeDrag.currentX - marqueeDrag.startX),
        height: Math.abs(marqueeDrag.currentY - marqueeDrag.startY),
      }
    : null;
  const showMarqueeBox = Boolean(
    marqueeBox && Math.max(marqueeBox.width, marqueeBox.height) > 4
  );

  return (
    <div
      data-testid="windows-desktop-surface"
      onPointerDown={handleDesktopPointerDown}
      onContextMenu={handleDesktopContextMenu}
      className="relative w-screen h-screen overflow-hidden select-none"
    >
      <DesktopWallpaper themeId={themeSettings.themeId} customAccent={themeSettings.customAccent} />

      {/* Desktop Shortcut Icons Grid */}
      {desktopPrefs.showDesktopIcons && (
        <nav
          aria-label="Desktop Shortcuts"
          onDragOver={(e) => {
            if (draggedIconId) e.preventDefault();
          }}
          className={`relative z-10 p-3.5 flex flex-col flex-wrap content-start gap-2 w-fit max-h-[calc(100vh-56px)] transition-opacity duration-75 ${
            desktopRefreshing ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {desktopIcons.map((shortcut) => {
            const isSelected = selectedIconIds.includes(shortcut.id);
            const isDragged = draggedIconId === shortcut.id;
            const isDropTarget = dragOverIconId === shortcut.id && draggedIconId !== shortcut.id;

            return (
              <button
                key={shortcut.id}
                ref={(el) => {
                  iconRefs.current[shortcut.id] = el;
                }}
                type="button"
                draggable
                data-desktop-icon={shortcut.id}
                data-selected={isSelected ? 'true' : 'false'}
                data-dragging={isDragged ? 'true' : 'false'}
                data-drop-target={isDropTarget ? 'true' : 'false'}
                aria-pressed={isSelected}
                onDragStart={(e) => {
                  setContextMenuPos(null);
                  setStartMenuOpen(false);
                  setDraggedIconId(shortcut.id);
                  setSelectedIconIds([shortcut.id]);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', shortcut.id);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (draggedIconId && draggedIconId !== shortcut.id && dragOverIconId !== shortcut.id) {
                    setDragOverIconId(shortcut.id);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverIconId === shortcut.id) {
                    setDragOverIconId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const sourceId = draggedIconId || e.dataTransfer.getData('text/plain');
                  if (sourceId && sourceId !== shortcut.id) {
                    setIconOrder((prev) => reorderDesktopIcons(prev, sourceId, shortcut.id));
                    setSelectedIconIds([sourceId]);
                    recentlyDraggedRef.current = true;
                    setTimeout(() => {
                      recentlyDraggedRef.current = false;
                    }, 180);
                  }
                  setDraggedIconId(null);
                  setDragOverIconId(null);
                }}
                onDragEnd={() => {
                  setDraggedIconId(null);
                  setDragOverIconId(null);
                  recentlyDraggedRef.current = true;
                  setTimeout(() => {
                    recentlyDraggedRef.current = false;
                  }, 120);
                }}
                onClick={() => {
                  if (recentlyDraggedRef.current) return;
                  setSelectedIconIds([shortcut.id]);
                  shortcut.onClick();
                }}
                className={`w-22 py-1.5 px-1.5 rounded-lg flex flex-col items-center gap-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-white transition-all ${
                  isDragged ? 'opacity-45 scale-95' : ''
                } ${
                  isDropTarget
                    ? 'ring-2 ring-[var(--accent)] bg-white/30 dark:bg-white/15'
                    : isSelected
                    ? isDarkWallpaper
                      ? 'bg-white/20 ring-1 ring-white/60 shadow-sm'
                      : 'bg-sky-500/20 ring-1 ring-sky-600/65 shadow-sm'
                    : 'hover:bg-white/25 dark:hover:bg-white/10 hover:ring-1 hover:ring-white/35'
                }`}
              >
                <span
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-md pointer-events-none"
                  style={{ backgroundColor: shortcut.color }}
                >
                  {shortcut.icon}
                </span>
                <span
                  className="text-[11px] font-semibold text-center leading-tight px-1 rounded pointer-events-none"
                  style={{
                    color: isDarkWallpaper ? '#f8fafc' : '#0f172a',
                    textShadow: isDarkWallpaper
                      ? '0 1px 3px rgba(0,0,0,0.85)'
                      : '0 1px 2px rgba(255,255,255,0.85)',
                  }}
                >
                  {shortcut.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Windows-style Desktop Selection Marquee */}
      {showMarqueeBox && marqueeBox && (
        <div
          data-testid="desktop-marquee"
          aria-hidden="true"
          className="fixed z-15 pointer-events-none rounded-[2px] border"
          style={{
            left: `${marqueeBox.left}px`,
            top: `${marqueeBox.top}px`,
            width: `${marqueeBox.width}px`,
            height: `${marqueeBox.height}px`,
            borderColor: 'var(--accent)',
            backgroundColor: 'color-mix(in srgb, var(--accent) 22%, transparent)',
          }}
        />
      )}

      {/* Open Application & Game Windows */}
      <main aria-label="Windows Workspace">
        {windows.map((win) => {
          if (win.minimized) return null;
          const orderIndex = focusOrder.indexOf(win.id);
          const zIndex = 20 + (orderIndex >= 0 ? orderIndex : 0);
          const isFocused = win.id === topFocusedId;

          return (
            <WindowFrame
              key={win.id}
              id={win.id}
              title={win.title}
              icon={getWindowIcon(win.kind)}
              zIndex={zIndex}
              isFocused={isFocused}
              isMaximized={win.maximized}
              initialRect={win.initialRect}
              onFocus={() => focusWindow(win.id)}
              onMinimize={() => minimizeWindow(win.id)}
              onToggleMaximize={() => toggleMaximizeWindow(win.id)}
              onClose={() => closeWindow(win.id)}
            >
              {win.kind === 'games' && (
                <GamesView
                  games={games}
                  loading={loadingGames}
                  isOwner={isOwner}
                  onPlayGame={launchGameWindow}
                  onDeleteGame={handleDeleteGame}
                  onNavigateUpload={() => openAppWindow('upload')}
                />
              )}

              {win.kind === 'proxy' && <ProxyBrowserView />}

              {win.kind === 'upload' && isOwner && (
                <UploadGameView
                  authUser={authUser}
                  authReady={authReady}
                  isOwner={isOwner}
                  authError={authError}
                  onSignIn={handleSignInOwner}
                  onSignOut={handleSignOutOwner}
                  onGameUploaded={(newGame) => {
                    setGames((prev) => [resolveApiGameAssets(newGame), ...prev]);
                  }}
                  onPlayGame={launchGameWindow}
                />
              )}

              {win.kind === 'themes' && (
                <ThemesView settings={themeSettings} onChange={setThemeSettings} />
              )}

              {win.kind === 'settings' && (
                <SystemSettingsView
                  preferences={desktopPrefs}
                  onChangePreferences={setDesktopPrefs}
                  themeSettings={themeSettings}
                  onChangeTheme={setThemeSettings}
                  cloakSettings={cloakSettings}
                  onChangeCloak={setCloakSettings}
                  onTriggerPanic={() => {
                    setCloakSettings((c) => ({ ...c, enabled: true }));
                    setPanicActive(true);
                  }}
                  onRefreshDesktop={handleRefreshDesktop}
                  gamesCount={games.length}
                  authUser={authUser}
                  isOwner={isOwner}
                  authError={authError}
                  onSignIn={handleSignInOwner}
                  onSignOut={handleSignOutOwner}
                  onOpenUpload={() => openAppWindow('upload')}
                />
              )}

              {win.kind === 'taskmgr' && (
                <TaskManagerView
                  windows={windows.map((w) => ({
                    id: w.id,
                    kind: w.kind,
                    title: w.title,
                    minimized: w.minimized,
                    maximized: w.maximized,
                    sizeBytes: w.game?.sizeBytes,
                  }))}
                  focusOrder={focusOrder}
                  openedAtById={openedAtById}
                  getIcon={getWindowIcon}
                  onFocusWindow={focusWindow}
                  onForceCloseWindow={closeWindow}
                  onForceCloseAllGames={forceCloseAllGames}
                />
              )}

              {win.kind === 'cloak' && (
                <CloakPanel
                  settings={cloakSettings}
                  onChange={setCloakSettings}
                  onTriggerPanic={() => {
                    setCloakSettings((c) => ({ ...c, enabled: true }));
                    setPanicActive(true);
                  }}
                />
              )}

              {win.kind === 'game' && win.game && <GameWindowContent game={win.game} />}
            </WindowFrame>
          );
        })}
      </main>

      <DesktopContextMenu
        position={contextMenuPos}
        themeSettings={themeSettings}
        showDesktopIcons={desktopPrefs.showDesktopIcons}
        taskbarAlign={desktopPrefs.taskbarAlign}
        onClose={() => setContextMenuPos(null)}
        onRefreshDesktop={handleRefreshDesktop}
        onSelectTheme={handleSelectThemeId}
        onOpenPersonalize={() => openAppWindow('themes')}
        onOpenSettings={() => openAppWindow('settings')}
        onOpenTaskManager={() => openAppWindow('taskmgr')}
        onOpenGames={() => openAppWindow('games')}
        onOpenProxy={() => openAppWindow('proxy')}
        onToggleDesktopIcons={() =>
          setDesktopPrefs((prev) => ({ ...prev, showDesktopIcons: !prev.showDesktopIcons }))
        }
        onToggleTaskbarAlign={() =>
          setDesktopPrefs((prev) => ({
            ...prev,
            taskbarAlign: prev.taskbarAlign === 'center' ? 'left' : 'center',
          }))
        }
        onTriggerStudyMode={() => {
          setCloakSettings((c) => ({ ...c, enabled: true }));
          setPanicActive(true);
        }}
      />

      {/* Alt+Tab window switcher */}
      {windowSwitcher && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center pointer-events-none p-4">
          <div
            role="dialog"
            aria-label="Switch windows"
            className="rounded-2xl border p-3 flex items-center gap-2 max-w-[min(92vw,880px)] overflow-x-auto backdrop-blur-xl"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.35)',
            }}
          >
            {windowSwitcher.ids.map((id, index) => {
              const win = windows.find((w) => w.id === id);
              if (!win) return null;
              const active = index === windowSwitcher.index;
              return (
                <div
                  key={id}
                  data-switcher-active={active ? 'true' : 'false'}
                  className="w-40 shrink-0 rounded-lg border px-3 py-2.5 flex flex-col gap-1.5"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                    borderColor: active ? 'var(--accent)' : 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span
                    className="w-4 h-4 flex items-center justify-center"
                    style={{ color: 'var(--accent)' }}
                  >
                    {getWindowIcon(win.kind)}
                  </span>
                  <span className="text-xs font-semibold leading-tight line-clamp-2">
                    {win.title}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <StartMenu
        open={startMenuOpen}
        games={games}
        isOwner={isOwner}
        taskbarAlign={desktopPrefs.taskbarAlign}
        onClose={() => setStartMenuOpen(false)}
        onOpenWindow={openAppWindow}
        onLaunchGame={launchGameWindow}
        onTriggerPanic={() => {
          setCloakSettings((c) => ({ ...c, enabled: true }));
          setPanicActive(true);
        }}
      />

      <Taskbar
        startOpen={startMenuOpen}
        onToggleStart={() => {
          setContextMenuPos(null);
          setStartMenuOpen((o) => !o);
        }}
        windows={taskbarWindows}
        onClickWindow={handleTaskbarWindowClick}
        cloakEnabled={cloakSettings.enabled}
        onOpenCloak={() => openAppWindow('cloak')}
        onToggleCloak={() => setCloakSettings((c) => ({ ...c, enabled: !c.enabled }))}
        onOpenSettings={() => openAppWindow('settings')}
        onOpenPersonalize={() => openAppWindow('themes')}
        onShowDesktop={() => setWindows((prev) => prev.map((w) => ({ ...w, minimized: true })))}
        preferences={desktopPrefs}
        onChangePreferences={setDesktopPrefs}
        isDarkTheme={isDarkWallpaper}
        onToggleLightDark={() =>
          handleSelectThemeId(isDarkWallpaper ? 'paper' : 'slate')
        }
      />
    </div>
  );
}
