import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Globe,
  Home,
  Lock,
  Maximize2,
  Minimize2,
  MoreVertical,
  Plus,
  RotateCw,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { SearchResponse, SearchResult } from '../types';
import { apiUrl } from '../utils/apiUrl';
import { CLIENT_RELAY_ENABLED, fetchRelayedPage } from '../utils/clientProxy';

interface BookmarkItem {
  label: string;
  url: string;
}

interface BrowserTab {
  id: string;
  title: string;
  omnibox: string;
  history: string[];
  historyIndex: number;
  viewMode: 'ntp' | 'results' | 'browser';
  searchData: SearchResponse | null;
  searchError: string | null;
  searching: boolean;
  reloadTick: number;
}

const BOOKMARKS_STORAGE_KEY = 'kestrel_proxy_bookmarks_v1';

const SHORTCUT_COLORS = ['#1a73e8', '#0f9d58', '#f4b400', '#db4437', '#6366f1'];

function loadSavedBookmarks(): BookmarkItem[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is BookmarkItem =>
            Boolean(item && typeof item.label === 'string' && typeof item.url === 'string')
        );
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function createEmptyTab(id: string): BrowserTab {
  return {
    id,
    title: 'New Tab',
    omnibox: '',
    history: [],
    historyIndex: -1,
    viewMode: 'ntp',
    searchData: null,
    searchError: null,
    searching: false,
    reloadTick: 0,
  };
}

function getHostnameLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function SiteFavicon({ url, size = 14 }: { url: string; size?: number }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url || failed) {
    return (
      <Globe
        className="shrink-0"
        style={{ width: size, height: size, color: 'var(--accent)' }}
        aria-hidden="true"
      />
    );
  }

  const iconSrc = CLIENT_RELAY_ENABLED
    ? `https://icons.duckduckgo.com/ip3/${getHostnameLabel(url)}.ico`
    : apiUrl(`/api/favicon?url=${encodeURIComponent(url)}`);

  return (
    <img
      src={iconSrc}
      alt=""
      width={size}
      height={size}
      onError={() => setFailed(true)}
      className="shrink-0 rounded-sm object-contain"
      style={{ width: size, height: size }}
    />
  );
}

export function ProxyBrowserView() {
  const [tabs, setTabs] = useState<BrowserTab[]>(() => [createEmptyTab('tab-1')]);
  const [activeTabId, setActiveTabId] = useState('tab-1');
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => loadSavedBookmarks());
  const [showBookmarksBar, setShowBookmarksBar] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [ntpQuery, setNtpQuery] = useState('');
  const [iframeLoading, setIframeLoading] = useState(false);
  const [relayDocument, setRelayDocument] = useState<{
    url: string;
    html?: string;
    embedUrl?: string;
  } | null>(null);
  const openInProxyRef = useRef<(targetUrl: string) => void>(() => {});

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore storage errors
    }
  }, [bookmarks]);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const activeUrl =
    activeTab.historyIndex >= 0 ? activeTab.history[activeTab.historyIndex] : null;
  const isBookmarked = Boolean(activeUrl && bookmarks.some((b) => b.url === activeUrl));

  useEffect(() => {
    if (activeTab.viewMode === 'browser' && activeUrl) {
      setIframeLoading(true);
      const timer = window.setTimeout(() => {
        setIframeLoading(false);
      }, 6000);
      return () => window.clearTimeout(timer);
    } else {
      setIframeLoading(false);
    }
  }, [activeTab.id, activeTab.viewMode, activeUrl, activeTab.reloadTick]);

  // Without an API host the browser fetches the page through a public relay and renders it with srcDoc.
  useEffect(() => {
    if (!CLIENT_RELAY_ENABLED || activeTab.viewMode !== 'browser' || !activeUrl) {
      setRelayDocument(null);
      return;
    }

    let cancelled = false;
    setRelayDocument(null);
    setIframeLoading(true);

    fetchRelayedPage(activeUrl)
      .then((page) => {
        if (cancelled) return;
        setRelayDocument({ url: activeUrl, html: page.html, embedUrl: page.embedUrl });
        setIframeLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setIframeLoading(false);
        updateTab(activeTab.id, (tab) => ({
          ...tab,
          searchError:
            error instanceof Error ? error.message : 'The page could not be fetched through a relay.',
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [activeUrl, activeTab.id, activeTab.viewMode, activeTab.reloadTick]);

  const updateTab = (tabId: string, updater: (tab: BrowserTab) => BrowserTab) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? updater(t) : t)));
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        event.data &&
        event.data.type === 'kestrel-proxy-navigate' &&
        typeof event.data.url === 'string'
      ) {
        const nextUrl = event.data.url;
        if (CLIENT_RELAY_ENABLED) {
          // Nothing rewrites links in a relayed document, so the app relays the next address itself.
          openInProxyRef.current(nextUrl);
          return;
        }
        setTabs((prev) =>
          prev.map((t) =>
            t.id === activeTabId
              ? { ...t, omnibox: nextUrl, title: getHostnameLabel(nextUrl) }
              : t
          )
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTabId]);

  const openNewTab = () => {
    const nextId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setTabs((prev) => [...prev, createEmptyTab(nextId)]);
    setActiveTabId(nextId);
    setNtpQuery('');
  };

  const closeTab = (tabId: string) => {
    if (tabs.length === 1) {
      const fresh = createEmptyTab(`tab-${Date.now()}`);
      setTabs([fresh]);
      setActiveTabId(fresh.id);
      return;
    }
    const idx = tabs.findIndex((t) => t.id === tabId);
    const remaining = tabs.filter((t) => t.id !== tabId);
    setTabs(remaining);
    if (activeTabId === tabId) {
      const nextTab = remaining[Math.max(0, idx - 1)] ?? remaining[0];
      setActiveTabId(nextTab.id);
    }
  };

  const openInProxy = (targetUrl: string, tabId = activeTab.id) => {
    let clean = targetUrl.trim().replace(/^["']+|["']+$/g, '');
    if (clean.includes('/api/proxy?')) {
      try {
        const inner = new URL(clean, window.location.origin).searchParams.get('url');
        if (inner) clean = inner.trim();
      } catch {
        // ignore
      }
    }
    if (clean.startsWith('//')) {
      clean = `https:${clean}`;
    } else if (!/^https?:\/\//i.test(clean)) {
      clean = `https://${clean}`;
    }
    clean = clean.replace(/^(https?:)\/{3,}/i, '$1//');

    try {
      clean = new URL(clean).toString();
    } catch {
      updateTab(tabId, (tab) => ({
        ...tab,
        searchError: `Invalid URL format: "${targetUrl}"`,
      }));
      return;
    }

    updateTab(tabId, (tab) => {
      const sliced = tab.history.slice(0, tab.historyIndex + 1);
      const nextHistory =
        sliced[sliced.length - 1] === clean ? sliced : [...sliced, clean];
      return {
        ...tab,
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
        omnibox: clean,
        title: getHostnameLabel(clean),
        viewMode: 'browser',
        searchError: null,
      };
    });
  };

  useEffect(() => {
    openInProxyRef.current = openInProxy;
  });

  const runSearchOrUrl = async (rawInput: string, tabId = activeTab.id) => {
    const q = rawInput.trim();
    if (!q) return;

    if (CLIENT_RELAY_ENABLED) {
      // A standalone build has no search endpoint, but any address still loads through the relay.
      const looksLikeAddress =
        /^[a-z][a-z0-9+.-]*:\/\//i.test(q) || /^[\w-]+(\.[\w-]+)+([/:?#]|$)/.test(q);
      if (looksLikeAddress) {
        openInProxy(q, tabId);
        return;
      }
      updateTab(tabId, (tab) => ({
        ...tab,
        searching: false,
        searchError:
          'Web search needs the proxy API host. This standalone build opens site addresses instead — try en.wikipedia.org.',
      }));
      return;
    }

    updateTab(tabId, (tab) => ({
      ...tab,
      omnibox: q,
      searching: true,
      searchError: null,
    }));

    try {
      const res = await fetch(apiUrl(`/api/search?q=${encodeURIComponent(q)}`));
      const data = (await res.json()) as SearchResponse & { error?: string };
      if (!res.ok) {
        updateTab(tabId, (tab) => ({
          ...tab,
          searching: false,
          searchError: data.error || 'Search failed.',
        }));
        return;
      }

      if (data.directUrl) {
        updateTab(tabId, (tab) => ({
          ...tab,
          searching: false,
          searchData: data,
        }));
        openInProxy(data.directUrl, tabId);
        return;
      }

      updateTab(tabId, (tab) => ({
        ...tab,
        searching: false,
        searchData: data,
        viewMode: 'results',
        title: `${q} - Search`,
      }));
    } catch {
      updateTab(tabId, (tab) => ({
        ...tab,
        searching: false,
        searchError: 'Unable to reach proxy search backend.',
      }));
    }
  };

  const handleOmniboxSubmit = (e: FormEvent) => {
    e.preventDefault();
    runSearchOrUrl(activeTab.omnibox, activeTab.id);
  };

  const handleNtpSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!ntpQuery.trim()) return;
    runSearchOrUrl(ntpQuery, activeTab.id);
    setNtpQuery('');
  };

  const goBack = () => {
    if (activeTab.viewMode === 'browser' && activeTab.historyIndex > 0) {
      updateTab(activeTab.id, (tab) => {
        const nextIdx = tab.historyIndex - 1;
        const nextUrl = tab.history[nextIdx];
        return {
          ...tab,
          historyIndex: nextIdx,
          omnibox: nextUrl,
          title: getHostnameLabel(nextUrl),
          viewMode: 'browser',
        };
      });
    } else if (activeTab.viewMode === 'browser' && activeTab.searchData) {
      updateTab(activeTab.id, (tab) => ({
        ...tab,
        viewMode: 'results',
        omnibox: tab.searchData?.query || '',
        title: `${tab.searchData?.query || 'Search'} - Search`,
      }));
    } else if (activeTab.viewMode !== 'ntp') {
      updateTab(activeTab.id, (tab) => ({
        ...tab,
        viewMode: 'ntp',
        omnibox: '',
        title: 'New Tab',
      }));
    }
  };

  const goForward = () => {
    if (activeTab.viewMode === 'ntp' && activeTab.searchData) {
      updateTab(activeTab.id, (tab) => ({
        ...tab,
        viewMode: 'results',
        omnibox: tab.searchData?.query || '',
        title: `${tab.searchData?.query || 'Search'} - Search`,
      }));
      return;
    }
    if (activeTab.viewMode === 'results' && activeUrl) {
      updateTab(activeTab.id, (tab) => ({
        ...tab,
        viewMode: 'browser',
        omnibox: activeUrl,
        title: getHostnameLabel(activeUrl),
      }));
      return;
    }
    if (activeTab.historyIndex < activeTab.history.length - 1) {
      updateTab(activeTab.id, (tab) => {
        const nextIdx = tab.historyIndex + 1;
        const nextUrl = tab.history[nextIdx];
        return {
          ...tab,
          historyIndex: nextIdx,
          omnibox: nextUrl,
          title: getHostnameLabel(nextUrl),
          viewMode: 'browser',
        };
      });
    }
  };

  const goHome = () => {
    updateTab(activeTab.id, (tab) => ({
      ...tab,
      viewMode: 'ntp',
      omnibox: '',
      title: 'New Tab',
      searchError: null,
    }));
    setNtpQuery('');
  };

  const toggleBookmark = () => {
    if (!activeUrl) return;
    if (isBookmarked) {
      setBookmarks((prev) => prev.filter((b) => b.url !== activeUrl));
    } else {
      setBookmarks((prev) => [
        ...prev,
        { label: getHostnameLabel(activeUrl), url: activeUrl },
      ]);
    }
  };

  const canGoBack =
    activeTab.viewMode === 'browser' ||
    activeTab.viewMode === 'results';
  const canGoForward =
    (activeTab.viewMode === 'ntp' && Boolean(activeTab.searchData || activeUrl)) ||
    (activeTab.viewMode === 'results' && Boolean(activeUrl)) ||
    activeTab.historyIndex < activeTab.history.length - 1;

  return (
    <section
      className={`flex-1 flex flex-col min-h-0 ${
        isFullscreen ? 'fixed inset-0 z-50 w-screen h-screen' : ''
      }`}
      style={{ backgroundColor: 'var(--bg-surface)' }}
    >
      {/* Chrome Tab Strip */}
      <div
        className="px-2 pt-2 flex items-end gap-1 overflow-x-auto shrink-0 select-none"
        style={{ backgroundColor: 'var(--bg-subtle)' }}
        role="tablist"
        aria-label="Browser Tabs"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTabId(tab.id)}
              className={`group relative h-9 min-w-[130px] max-w-[220px] flex-1 px-3 rounded-t-xl flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                isActive ? '' : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={{
                backgroundColor: isActive ? 'var(--bg-surface)' : 'transparent',
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                {tab.viewMode === 'browser' && tab.historyIndex >= 0 && tab.history[tab.historyIndex] ? (
                  <SiteFavicon url={tab.history[tab.historyIndex]} size={14} />
                ) : (
                  <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                )}
                <span className="text-xs font-medium truncate">{tab.title}</span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
                aria-label={`Close tab ${tab.title}`}
                className="w-5 h-5 rounded-full inline-flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/15 shrink-0 cursor-pointer"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={openNewTab}
          aria-label="New Tab"
          title="New Tab"
          className="w-8 h-8 mb-0.5 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer hover:bg-black/8 dark:hover:bg-white/10"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Chrome Navigation & Pill Omnibox Toolbar */}
      <div
        className="px-2.5 py-2 border-b flex items-center gap-1.5 sm:gap-2 shrink-0 relative"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={goBack}
            disabled={!canGoBack}
            aria-label="Proxy Back"
            title="Back"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed hover:bg-black/6 dark:hover:bg-white/10 transition-colors"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={goForward}
            disabled={!canGoForward}
            aria-label="Proxy Forward"
            title="Forward"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed hover:bg-black/6 dark:hover:bg-white/10 transition-colors"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeTab.viewMode === 'browser' && activeUrl) {
                updateTab(activeTab.id, (tab) => ({ ...tab, reloadTick: tab.reloadTick + 1 }));
              } else if (activeTab.viewMode === 'results' && activeTab.searchData) {
                runSearchOrUrl(activeTab.searchData.query, activeTab.id);
              }
            }}
            disabled={activeTab.viewMode === 'ntp'}
            aria-label="Reload proxied page"
            title="Reload"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed hover:bg-black/6 dark:hover:bg-white/10 transition-colors"
            style={{ color: 'var(--text-primary)' }}
          >
            <RotateCw
              className={`w-3.5 h-3.5 ${activeTab.searching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={goHome}
            aria-label="Home (New Tab)"
            title="Home"
            className="hidden sm:inline-flex w-8 h-8 rounded-full items-center justify-center cursor-pointer hover:bg-black/6 dark:hover:bg-white/10 transition-colors"
            style={{ color: 'var(--text-primary)' }}
          >
            <Home className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Chrome Material You Rounded Omnibox */}
        <form onSubmit={handleOmniboxSubmit} className="flex-1 min-w-0">
          <div
            className="h-9 px-3 rounded-full border flex items-center gap-2 focus-within:ring-2 focus-within:ring-[var(--accent)] transition-shadow"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'transparent',
            }}
          >
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: activeTab.viewMode === 'browser' ? '#16a34a' : 'var(--text-muted)',
              }}
              title={activeTab.viewMode === 'browser' ? 'Server-side Proxied Connection' : 'Search'}
            >
              {activeTab.viewMode === 'browser' ? (
                <Lock className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Search className="w-3 h-3" aria-hidden="true" />
              )}
            </span>

            <label htmlFor="proxy-omnibox" className="sr-only">
              Search query or URL
            </label>
            <input
              id="proxy-omnibox"
              type="text"
              value={activeTab.omnibox}
              onChange={(e) =>
                updateTab(activeTab.id, (tab) => ({ ...tab, omnibox: e.target.value }))
              }
              placeholder="Search Google or type a URL (e.g. en.wikipedia.org)"
              className="w-full bg-transparent text-xs sm:text-sm outline-none min-w-0"
              style={{ color: 'var(--text-primary)' }}
            />

            {activeTab.viewMode === 'browser' && activeUrl && (
              <button
                type="button"
                onClick={toggleBookmark}
                aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark this tab'}
                title={isBookmarked ? 'Remove bookmark' : 'Bookmark this tab'}
                className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-black/8 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                style={{ color: isBookmarked ? 'var(--accent)' : 'var(--text-muted)' }}
              >
                <Star
                  className="w-3.5 h-3.5"
                  fill={isBookmarked ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>
        </form>

        {/* Chrome Right Action Cluster */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            aria-label={isFullscreen ? 'Exit Proxy Fullscreen' : 'Fullscreen Proxy Viewport'}
            title={isFullscreen ? 'Exit Expand' : 'Expand Chrome'}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer hover:bg-black/6 dark:hover:bg-white/10"
            style={{ color: 'var(--text-secondary)' }}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-label="Chrome Menu"
            title="Customize and control browser"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer hover:bg-black/6 dark:hover:bg-white/10"
            style={{ color: 'var(--text-secondary)' }}
          >
            <MoreVertical className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Chrome 3-Dot Overflow Menu */}
        {menuOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setMenuOpen(false)}
              aria-hidden="true"
            />
            <div
              role="menu"
              aria-label="Chrome Menu"
              className="absolute right-2.5 top-12 z-50 w-56 p-1.5 rounded-xl border shadow-xl"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  openNewTab();
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer flex items-center justify-between"
              >
                <span>New tab</span>
                <span style={{ color: 'var(--text-muted)' }}>Ctrl+T</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowBookmarksBar((b) => !b);
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer flex items-center justify-between"
              >
                <span>{showBookmarksBar ? 'Hide bookmarks bar' : 'Show bookmarks bar'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  goHome();
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                Return to New Tab Page
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeTab(activeTab.id);
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                Close current tab
              </button>
            </div>
          </>
        )}
      </div>

      {/* Chrome Bookmarks Bar (shown only when user has saved bookmarks) */}
      {showBookmarksBar && bookmarks.length > 0 && (
        <div
          className="px-3 py-1.5 border-b flex items-center gap-1.5 overflow-x-auto shrink-0"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          {bookmarks.map((bm) => (
            <button
              key={bm.url}
              type="button"
              onClick={() => openInProxy(bm.url)}
              className="px-2.5 py-1 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SiteFavicon url={bm.url} size={13} />
              <span>{bm.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Chrome Top Progress Indicator */}
      {(activeTab.searching || iframeLoading) && (
        <div
          className="h-0.5 w-full overflow-hidden shrink-0"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
          role="progressbar"
          aria-label="Loading page"
        >
          <div
            className="h-full w-1/2 animate-pulse"
            style={{ backgroundColor: 'var(--accent)' }}
          />
        </div>
      )}

      {/* Search / Network Error Alert */}
      {activeTab.searchError && (
        <div
          role="alert"
          className="mx-4 mt-4 p-3.5 rounded-xl border text-xs sm:text-sm"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: '#dc2626',
            color: '#dc2626',
          }}
        >
          {activeTab.searchError}
        </div>
      )}

      {/* Tab Content Area */}
      {activeTab.viewMode === 'browser' && activeUrl ? (
        <div className="flex-1 min-h-0 flex flex-col bg-white">
          <iframe
            key={`${activeTab.id}-${activeUrl}-${activeTab.reloadTick}`}
            title="Proxied Web Viewport"
            {...(CLIENT_RELAY_ENABLED
              ? relayDocument && relayDocument.url === activeUrl
                ? relayDocument.embedUrl
                  ? { src: relayDocument.embedUrl }
                  : { srcDoc: relayDocument.html }
                : {}
              : { src: apiUrl(`/api/proxy?url=${encodeURIComponent(activeUrl)}`) })}
            onLoad={() => setIframeLoading(false)}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            className="w-full flex-1 border-0"
            sandbox={
              CLIENT_RELAY_ENABLED && relayDocument?.embedUrl
                ? undefined
                : 'allow-scripts allow-same-origin allow-forms allow-popups allow-pointer-lock allow-modals'
            }
          />
        </div>
      ) : activeTab.viewMode === 'results' && activeTab.searchData ? (
        /* Google-Style SERP Layout */
        <div className="flex-1 overflow-y-auto" data-testid="proxy-results">
          <div
            className="px-6 py-2.5 border-b flex items-center justify-between gap-4 text-xs"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
          >
            <div className="flex items-center gap-5">
              <span
                className="font-semibold pb-1 border-b-2"
                style={{ color: 'var(--accent)', borderColor: 'var(--accent)' }}
              >
                All
              </span>
              {activeUrl && (
                <button
                  type="button"
                  onClick={() => updateTab(activeTab.id, (t) => ({ ...t, viewMode: 'browser' }))}
                  className="hover:underline cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Open Viewport ({getHostnameLabel(activeUrl)})
                </button>
              )}
            </div>
            <span>
              {activeTab.searchData.results.length} results for &ldquo;{activeTab.searchData.query}&rdquo; via{' '}
              {activeTab.searchData.engine}
            </span>
          </div>

          <div className="max-w-3xl px-6 py-5 space-y-6">
            {activeTab.searchData.results.length === 0 ? (
              <div
                className="p-8 rounded-2xl border text-center"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Your search did not return any results.
                </p>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Try a simpler keyword or enter a domain directly (for example: en.wikipedia.org).
                </p>
              </div>
            ) : (
              activeTab.searchData.results.map((item: SearchResult, idx: number) => (
                <article key={`${item.url}-${idx}`} className="group">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                      aria-hidden="true"
                    >
                      <SiteFavicon url={item.url} size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                        {getHostnameLabel(item.url)}
                      </p>
                      <p className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--text-muted)' }}>
                        {item.displayUrl}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openInProxy(item.url)}
                    className="mt-1.5 text-left text-lg font-medium hover:underline cursor-pointer block"
                    style={{ color: '#1a73e8' }}
                  >
                    {item.title}
                  </button>

                  <p className="mt-1 text-sm leading-relaxed line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                    {item.snippet}
                  </p>
                </article>
              ))
            )}
          </div>
        </div>
      ) : (
        /* Chrome New Tab Page */
        <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center px-6 py-10">
          {/* 4-Color Google-Styled Brand Wordmark */}
          <h1
            aria-label="Umbreons Search"
            className="text-4xl sm:text-5xl font-bold tracking-tight select-none mb-7"
          >
            <span style={{ color: '#4285F4' }}>U</span>
            <span style={{ color: '#EA4335' }}>m</span>
            <span style={{ color: '#FBBC05' }}>b</span>
            <span style={{ color: '#4285F4' }}>r</span>
            <span style={{ color: '#34A853' }}>e</span>
            <span style={{ color: '#EA4335' }}>o</span>
            <span style={{ color: '#4285F4' }}>n</span>
            <span style={{ color: '#34A853' }}>s</span>
          </h1>

          {/* Centered Chrome New Tab Search Bar */}
          <form onSubmit={handleNtpSubmit} className="w-full max-w-xl">
            <div
              className="h-12 px-4 rounded-full border flex items-center gap-3 shadow-sm hover:shadow-md focus-within:shadow-md transition-shadow"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              <label htmlFor="chrome-ntp-search" className="sr-only">
                Search the web or type a URL
              </label>
              <input
                id="chrome-ntp-search"
                type="text"
                value={ntpQuery}
                onChange={(e) => setNtpQuery(e.target.value)}
                placeholder={
                  CLIENT_RELAY_ENABLED
                    ? 'Type a site address (e.g. en.wikipedia.org)'
                    : 'Search the web or type a URL'
                }
                className="w-full bg-transparent text-sm outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              <button
                type="submit"
                disabled={activeTab.searching}
                className="px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer shrink-0 disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                {activeTab.searching ? 'Searching...' : 'Search'}
              </button>
            </div>
          </form>

          {/* User-saved Quick Shortcut Tiles (only when user bookmarks exist) */}
          {bookmarks.length > 0 && (
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3 w-full max-w-xl">
              {bookmarks.slice(0, 5).map((bm, i) => (
                <button
                  key={bm.url}
                  type="button"
                  onClick={() => openInProxy(bm.url)}
                  className="w-24 p-3 rounded-xl flex flex-col items-center gap-2.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <span
                    className="w-11 h-11 rounded-full flex items-center justify-center text-white text-sm font-bold shadow-sm"
                    style={{ backgroundColor: SHORTCUT_COLORS[i % SHORTCUT_COLORS.length] }}
                  >
                    {bm.label.slice(0, 1)}
                  </span>
                  <span
                    className="text-xs font-medium truncate w-full text-center"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {bm.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
