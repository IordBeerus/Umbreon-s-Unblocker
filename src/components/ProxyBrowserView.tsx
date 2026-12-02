import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  Globe,
  Home,
  Loader2,
  Maximize2,
  Minimize2,
  MoreVertical,
  Plus,
  RotateCw,
  Search,
  Star,
  Wand2,
  X,
} from 'lucide-react';
import type { SearchResponse, SearchResult } from '../types';
import { apiUrl } from '../utils/apiUrl';
import { CLIENT_RELAY_ENABLED, fetchRelayedPage, youTubePlayerUrl } from '../utils/clientProxy';
import { extractYouTubeVideoId } from '../server/youtubeUtils';
import {
  activeUltravioletSession,
  defaultWispUrl,
  saveWispUrl,
  savedWispUrl,
  startUltraviolet,
  ultravioletUrl,
  type ProxyEngineName,
} from '../utils/ultraviolet';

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

interface EngineState {
  name: ProxyEngineName | 'starting';
  detail: string;
}

const BOOKMARKS_STORAGE_KEY = 'kestrel_proxy_bookmarks_v1';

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

/** YouTube keeps its own route: Ultraviolet mounts its app shell but its feed stays empty. */
function youTubeTarget(url: string | null): { videoId: string | null } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\.|^m\./, '');
    if (host !== 'youtube.com' && host !== 'youtu.be' && host !== 'youtube-nocookie.com') return null;
    return { videoId: extractYouTubeVideoId(parsed) };
  } catch {
    return null;
  }
}

function getHostnameLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Umbreon's rings, drawn as the console's mark. */
function RingMark({ size = 16 }: { size?: number }) {
  return (
    <svg
      className="uv-mark"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
    >
      <circle cx="12" cy="12" r="9.4" stroke="currentColor" strokeWidth="0.9" opacity="0.3" />
      <circle cx="12" cy="12" r="6" stroke="currentColor" strokeWidth="1.9" />
      <circle cx="12" cy="12" r="2.1" fill="currentColor" />
    </svg>
  );
}

function SiteFavicon({ url, size = 14 }: { url: string; size?: number }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url || failed) {
    return <Globe className="shrink-0" style={{ width: size, height: size }} aria-hidden="true" />;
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

const ENGINE_LABEL: Record<ProxyEngineName | 'starting', string> = {
  ultraviolet: 'Ultraviolet',
  server: 'Server proxy',
  relay: 'Public relay',
  starting: 'Linking',
};

const ENGINE_HINT: Record<ProxyEngineName | 'starting', string> = {
  ultraviolet: 'Service worker · encrypted transport',
  server: 'Fetched by the API host',
  relay: 'Read-only mirror through a CORS relay',
  starting: 'Handshaking with the transport',
};

const CONSOLE_CSS = `
.uv-shell{
  position:relative;display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;
  color:#e9e7f4;
  font-family:"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",sans-serif;
  background:
    radial-gradient(1100px 420px at 8% -12%, rgba(143,130,255,.26), transparent 62%),
    radial-gradient(900px 360px at 96% -6%, rgba(247,201,107,.16), transparent 58%),
    linear-gradient(180deg,#0a0a12,#07070c 70%);
}
.uv-shell *{box-sizing:border-box}
.uv-mono{font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace}

/* console bar */
.uv-console{display:flex;align-items:center;gap:10px;padding:9px 12px;border-bottom:1px solid rgba(255,255,255,.07)}
.uv-brand{display:flex;align-items:center;gap:8px;min-width:0}
.uv-mark{color:#f7c96b;filter:drop-shadow(0 0 7px rgba(247,201,107,.55));flex:0 0 auto}
.uv-brand-text{font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:#cfc9ea;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.uv-brand-text b{color:#f7c96b;font-weight:600}
.uv-badge{
  display:inline-flex;align-items:center;gap:6px;height:23px;padding:0 9px;border-radius:999px;
  font-size:9.5px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap;cursor:pointer;
  border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#b9b4cd;
  transition:border-color .16s ease, color .16s ease, background .16s ease;
}
.uv-badge[data-engine="ultraviolet"]{border-color:rgba(247,201,107,.5);background:rgba(247,201,107,.1);color:#f7c96b}
.uv-badge[data-engine="server"]{border-color:rgba(143,130,255,.5);background:rgba(143,130,255,.12);color:#b9b1ff}
.uv-badge:hover{border-color:rgba(255,255,255,.3)}
.uv-dot{width:5px;height:5px;border-radius:999px;background:currentColor;box-shadow:0 0 6px currentColor}
.uv-dot[data-pulse="true"]{animation:uv-pulse 1.1s ease-in-out infinite}
@keyframes uv-pulse{0%,100%{opacity:.25}50%{opacity:1}}

/* buttons */
.uv-btn{
  display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9px;
  border:1px solid transparent;background:transparent;color:#a9a4bd;cursor:pointer;
  transition:background .15s ease,color .15s ease,border-color .15s ease;
}
.uv-btn:hover:not(:disabled){background:rgba(255,255,255,.07);color:#f2f0f8}
.uv-btn:disabled{opacity:.32;cursor:default}
.uv-btn[data-tone="accent"]{color:#f7c96b;border-color:rgba(247,201,107,.34);background:rgba(247,201,107,.1)}
.uv-btn[data-tone="accent"]:hover{background:rgba(247,201,107,.18)}

/* tabs */
.uv-tabs{display:flex;align-items:flex-end;gap:5px;padding:7px 10px 0;overflow-x:auto;scrollbar-width:none}
.uv-tabs::-webkit-scrollbar{display:none}
.uv-tab{
  display:flex;align-items:center;gap:7px;height:31px;min-width:126px;max-width:212px;flex:0 1 190px;
  padding:0 8px 0 10px;border-radius:9px 9px 3px 3px;cursor:pointer;
  background:rgba(255,255,255,.032);border:1px solid rgba(255,255,255,.06);border-bottom-color:transparent;
  color:#9591a8;font-size:11.5px;transition:background .15s ease,color .15s ease,border-color .15s ease;
}
.uv-tab:hover{background:rgba(255,255,255,.06);color:#d8d4e6}
.uv-tab[data-active="true"]{
  background:linear-gradient(180deg,rgba(143,130,255,.22),rgba(143,130,255,.06));
  border-color:rgba(143,130,255,.42);color:#f2f0f8;
}
.uv-tab-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.uv-tab-close{
  margin-left:auto;display:inline-flex;align-items:center;justify-content:center;width:17px;height:17px;
  border-radius:999px;border:0;background:transparent;color:inherit;cursor:pointer;opacity:.6;flex:0 0 auto;
}
.uv-tab-close:hover{opacity:1;background:rgba(255,255,255,.14)}

/* omniline */
.uv-omni{display:flex;align-items:center;gap:7px;padding:8px 11px;border-bottom:1px solid rgba(255,255,255,.07)}
.uv-field{
  flex:1;min-width:0;display:flex;align-items:center;gap:8px;height:35px;padding:0 11px;border-radius:999px;
  background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.09);
  transition:border-color .16s ease,box-shadow .16s ease,background .16s ease;
}
.uv-field:hover{background:rgba(255,255,255,.06)}
.uv-field:focus-within{border-color:rgba(247,201,107,.55);box-shadow:0 0 0 3px rgba(247,201,107,.13);background:rgba(255,255,255,.07)}
.uv-input{flex:1;min-width:0;background:transparent;border:0;outline:none;color:#f2f0f8;font-size:12.5px}
.uv-input::placeholder{color:#7d7890}
.uv-lock{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:999px;flex:0 0 auto}
.uv-lock[data-secure="true"]{color:#f7c96b;background:rgba(247,201,107,.14)}
.uv-lock[data-secure="false"]{color:#8b86a0}

/* bookmarks */
.uv-bookmarks{display:flex;align-items:center;gap:6px;padding:7px 12px;overflow-x:auto;border-bottom:1px solid rgba(255,255,255,.05);scrollbar-width:none}
.uv-bookmarks::-webkit-scrollbar{display:none}
.uv-bookmark{
  display:inline-flex;align-items:center;gap:6px;height:25px;padding:0 9px;border-radius:7px;flex:0 0 auto;
  border:1px solid rgba(255,255,255,.07);background:rgba(255,255,255,.03);color:#b6b1c8;
  font-size:11px;cursor:pointer;white-space:nowrap;transition:background .15s ease,color .15s ease;
}
.uv-bookmark:hover{background:rgba(247,201,107,.14);color:#f7c96b;border-color:rgba(247,201,107,.3)}

/* progress */
.uv-progress{height:2px;background:rgba(255,255,255,.05);overflow:hidden;flex:0 0 auto}
.uv-progress i{display:block;height:100%;width:38%;border-radius:999px;
  background:linear-gradient(90deg,transparent,#f7c96b,#8f82ff,transparent);animation:uv-slide 1.15s ease-in-out infinite}
@keyframes uv-slide{0%{transform:translateX(-40%)}100%{transform:translateX(300%)}}

/* alert */
.uv-alert{
  margin:12px;padding:11px 13px;border-radius:11px;font-size:12px;line-height:1.55;
  border:1px solid rgba(248,113,113,.42);background:rgba(248,113,113,.1);color:#ffc9c9;
}

/* viewport */
.uv-viewport{flex:1;min-height:0;display:flex;background:#0b0b12}
.uv-frame{flex:1;width:100%;border:0;background:#fff}

/* start page */
.uv-ntp{flex:1;min-height:0;overflow-y:auto;padding:34px 20px 44px;display:flex;flex-direction:column;align-items:center}
.uv-ntp-inner{width:100%;max-width:660px;display:flex;flex-direction:column;gap:18px}
.uv-hero{display:flex;flex-direction:column;align-items:center;gap:9px;margin-bottom:4px;text-align:center}
.uv-hero h1{font-size:30px;line-height:1.1;font-weight:700;letter-spacing:-.025em;margin:0;color:#f4f2fb}
.uv-hero h1 em{font-style:normal;color:#f7c96b}
.uv-hero p{margin:0;font-size:11.5px;letter-spacing:.16em;text-transform:uppercase;color:#8f8aa4}
.uv-cta{display:flex;align-items:center;gap:9px;height:48px;padding:0 8px 0 15px;border-radius:999px;
  border:1px solid rgba(255,255,255,.11);background:rgba(255,255,255,.055);
  box-shadow:0 18px 44px -26px rgba(143,130,255,.75);transition:border-color .18s ease,box-shadow .18s ease}
.uv-cta:focus-within{border-color:rgba(247,201,107,.6);box-shadow:0 0 0 4px rgba(247,201,107,.12),0 18px 44px -26px rgba(143,130,255,.8)}
.uv-cta input{flex:1;min-width:0;background:transparent;border:0;outline:none;color:#f4f2fb;font-size:13.5px}
.uv-cta input::placeholder{color:#7d7890}
.uv-cta button{
  height:34px;padding:0 16px;border-radius:999px;border:0;cursor:pointer;flex:0 0 auto;
  font-size:11.5px;font-weight:600;letter-spacing:.04em;color:#151009;
  background:linear-gradient(180deg,#ffd98a,#f0b95a);transition:filter .15s ease,transform .15s ease;
}
.uv-cta button:hover{filter:brightness(1.06)}
.uv-cta button:disabled{opacity:.55;cursor:default}
.uv-chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
.uv-chip{
  display:inline-flex;align-items:center;gap:7px;height:31px;padding:0 12px;border-radius:999px;cursor:pointer;
  border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.035);color:#c3bed3;font-size:11.5px;
  transition:border-color .15s ease,color .15s ease,background .15s ease;
}
.uv-chip:hover{border-color:rgba(143,130,255,.55);background:rgba(143,130,255,.16);color:#e7e3f7}
.uv-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
.uv-card{
  padding:11px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.075);
  background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018));
}
.uv-card h2{margin:0 0 5px;font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:#8f8aa4;font-weight:500}
.uv-card b{display:block;font-size:12.5px;color:#eeebf7;font-weight:600}
.uv-card span{display:block;margin-top:3px;font-size:10.5px;line-height:1.45;color:#8f8aa4}
.uv-transport{display:flex;gap:7px;margin-top:9px}
.uv-transport input{
  flex:1;min-width:0;height:30px;padding:0 10px;border-radius:8px;font-size:11px;
  background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.1);color:#ded9ee;outline:none;
}
.uv-transport input:focus{border-color:rgba(247,201,107,.5)}
.uv-transport button{
  height:30px;padding:0 11px;border-radius:8px;cursor:pointer;font-size:11px;font-weight:600;
  border:1px solid rgba(247,201,107,.42);background:rgba(247,201,107,.14);color:#f7c96b;
}
.uv-transport button:hover{background:rgba(247,201,107,.22)}
.uv-foot{display:flex;align-items:center;justify-content:center;gap:7px;font-size:10.5px;color:#6f6a82;text-align:center}

/* results */
.uv-results{flex:1;min-height:0;overflow-y:auto;padding:22px 20px 40px}
.uv-results-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:11px;color:#8f8aa4;margin-bottom:16px}
.uv-results-list{display:flex;flex-direction:column;gap:12px;max-width:760px;margin:0 auto}
.uv-result{padding:13px 15px;border-radius:12px;border:1px solid rgba(255,255,255,.07);background:rgba(255,255,255,.028);transition:border-color .15s ease,background .15s ease}
.uv-result:hover{border-color:rgba(247,201,107,.32);background:rgba(247,201,107,.06)}
.uv-result-src{display:flex;align-items:center;gap:8px;font-size:11px;color:#8f8aa4;margin-bottom:6px}
.uv-result-src i{font-style:normal;color:#6f6a82;font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.uv-result a{display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:600;color:#f0edf9;text-decoration:none;text-align:left}
.uv-result a:hover{color:#f7c96b;text-decoration:underline}
.uv-result p{margin:5px 0 0;font-size:12px;line-height:1.6;color:#a9a4bd}
.uv-empty{padding:26px;border-radius:13px;border:1px dashed rgba(255,255,255,.14);text-align:center;color:#a9a4bd;font-size:12.5px}

@media (max-width:620px){
  .uv-grid{grid-template-columns:1fr}
  .uv-hero h1{font-size:24px}
  .uv-brand-text{display:none}
}
`;

export function ProxyBrowserView() {
  const [tabs, setTabs] = useState<BrowserTab[]>(() => [createEmptyTab('tab-1')]);
  const [activeTabId, setActiveTabId] = useState('tab-1');
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => loadSavedBookmarks());
  const [showBookmarksBar, setShowBookmarksBar] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [ntpQuery, setNtpQuery] = useState('');
  const [iframeLoading, setIframeLoading] = useState(false);
  const [engine, setEngine] = useState<EngineState>({
    name: 'starting',
    detail: ENGINE_HINT.starting,
  });
  const [wispDraft, setWispDraft] = useState(() => savedWispUrl());
  const [relayDocument, setRelayDocument] = useState<{
    url: string;
    html?: string;
    embedUrl?: string;
  } | null>(null);
  const openInProxyRef = useRef<(targetUrl: string) => void>(() => {});

  const updateTab = (tabId: string, updater: (tab: BrowserTab) => BrowserTab) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? updater(t) : t)));
  };

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const activeUrl =
    activeTab.historyIndex >= 0 ? activeTab.history[activeTab.historyIndex] : null;
  const isBookmarked = Boolean(activeUrl && bookmarks.some((b) => b.url === activeUrl));

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore storage errors
    }
  }, [bookmarks]);

  // Ultraviolet is the engine whenever the browser can host a service worker and a Wisp
  // transport answers. Otherwise the app keeps the API proxy (a server that fetches pages)
  // or, with no server at all, the public relay.
  useEffect(() => {
    let cancelled = false;
    setEngine({ name: 'starting', detail: ENGINE_HINT.starting });

    startUltraviolet(wispDraft).then(
      (session) => {
        if (cancelled) return;
        setEngine({ name: 'ultraviolet', detail: session.transport });
      },
      (error: unknown) => {
        if (cancelled) return;
        const reason = error instanceof Error ? error.message : 'Ultraviolet is unavailable here.';
        setEngine(
          CLIENT_RELAY_ENABLED
            ? { name: 'relay', detail: `${reason} Pages load through a public relay instead.` }
            : { name: 'server', detail: `${reason} Pages load through the API proxy instead.` }
        );
      }
    );

    return () => {
      cancelled = true;
    };
  }, [wispDraft]);

  useEffect(() => {
    if (activeTab.viewMode === 'browser' && activeUrl) {
      setIframeLoading(true);
      const timer = window.setTimeout(() => {
        setIframeLoading(false);
      }, 6000);
      return () => window.clearTimeout(timer);
    }
    setIframeLoading(false);
    return undefined;
  }, [activeTab.id, activeTab.viewMode, activeUrl, activeTab.reloadTick, engine.name]);

  // Without an API host the browser fetches the page through a public relay and renders it with srcDoc.
  useEffect(() => {
    const relayNeeded =
      CLIENT_RELAY_ENABLED &&
      (engine.name === 'relay' || Boolean(youTubeTarget(activeUrl))) &&
      !youTubeTarget(activeUrl)?.videoId;

    if (!relayNeeded || activeTab.viewMode !== 'browser' || !activeUrl) {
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
  }, [activeUrl, activeTab.id, activeTab.viewMode, activeTab.reloadTick, engine.name]);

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

  const applyWisp = () => {
    const next = wispDraft.trim() || defaultWispUrl();
    setWispDraft(next);
    saveWispUrl(next);
    setEngine({ name: 'starting', detail: 'Handshaking with the transport' });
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

  const canGoBack = activeTab.viewMode === 'browser' || activeTab.viewMode === 'results';
  const canGoForward =
    (activeTab.viewMode === 'ntp' && Boolean(activeTab.searchData || activeUrl)) ||
    (activeTab.viewMode === 'results' && Boolean(activeUrl)) ||
    activeTab.historyIndex < activeTab.history.length - 1;

  const remoteProxyUrl = activeUrl
    ? apiUrl(`/api/proxy?url=${encodeURIComponent(activeUrl)}`)
    : 'about:blank';

  const youTube = youTubeTarget(activeUrl);
  // A watch address plays through the player directly; YouTube's other pages are rebuilt by the
  // API (or rendered from the relayed page when there is no API host).
  const pageEngine: ProxyEngineName | 'starting' = youTube
    ? youTube.videoId
      ? 'server'
      : CLIENT_RELAY_ENABLED
        ? 'relay'
        : 'server'
    : engine.name;

  let frameSource: { src?: string; srcDoc?: string } = {};
  if (youTube?.videoId) {
    frameSource = { src: youTubePlayerUrl(youTube.videoId) };
  } else if (pageEngine === 'ultraviolet' && activeUrl) {
    try {
      frameSource = { src: ultravioletUrl(activeUrl) };
    } catch {
      frameSource = { src: 'about:blank' };
    }
  } else if (pageEngine === 'server') {
    frameSource = { src: remoteProxyUrl };
  } else if (pageEngine === 'relay' && relayDocument && relayDocument.url === activeUrl) {
    frameSource = relayDocument.embedUrl
      ? { src: relayDocument.embedUrl }
      : { srcDoc: relayDocument.html };
  }

  // Ultraviolet rewrites the page to run against this origin and needs storage, so its frame is
  // not sandboxed (the same thing its own client does). Relay documents keep the stricter frame.
  const frameSandbox =
    youTube?.videoId || pageEngine === 'ultraviolet' || (pageEngine === 'relay' && relayDocument?.embedUrl)
      ? undefined
      : 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock';

  const engineSession = activeUltravioletSession();

  return (
    <section className={`uv-shell ${isFullscreen ? 'fixed inset-0 z-50' : ''}`}>
      <style>{CONSOLE_CSS}</style>

      {/* Console bar */}
      <div className="uv-console">
        <div className="uv-brand">
          <RingMark size={17} />
          <span className="uv-brand-text uv-mono">
            Umbreon <b>//</b> Ultraviolet
          </span>
        </div>

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            className="uv-badge uv-mono"
            data-engine={engine.name}
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-label={`Proxy engine: ${ENGINE_LABEL[engine.name]}`}
            title={engine.detail}
          >
            <span className="uv-dot" data-pulse={engine.name === 'starting'} />
            {ENGINE_LABEL[engine.name]}
          </button>

          <button
            type="button"
            className="uv-btn"
            onClick={() => setIsFullscreen((value) => !value)}
            aria-label={isFullscreen ? 'Exit fullscreen console' : 'Fullscreen console'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          <button
            type="button"
            className="uv-btn"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-label="Console menu"
            title="Console menu"
          >
            <MoreVertical size={14} />
          </button>
        </div>
      </div>

      {/* Tab strip */}
      <div className="uv-tabs" role="tablist" aria-label="Browser tabs">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          const tabUrl = tab.history[tab.historyIndex];
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              data-active={isActive}
              tabIndex={0}
              className="uv-tab"
              onClick={() => setActiveTabId(tab.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') setActiveTabId(tab.id);
              }}
            >
              {tab.viewMode === 'browser' && tabUrl ? (
                <SiteFavicon url={tabUrl} size={12} />
              ) : (
                <RingMark size={12} />
              )}
              <span className="uv-tab-label">{tab.title}</span>
              <button
                type="button"
                className="uv-tab-close"
                onClick={(event) => {
                  event.stopPropagation();
                  closeTab(tab.id);
                }}
                aria-label={`Close tab ${tab.title}`}
              >
                <X size={10} />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={openNewTab}
          aria-label="New tab"
          title="New tab"
          className="uv-btn"
          style={{ width: 26, height: 26, marginBottom: 2 }}
        >
          <Plus size={13} />
        </button>
      </div>

      {/* Omniline */}
      <div className="uv-omni">
        <button
          type="button"
          className="uv-btn"
          onClick={goBack}
          disabled={!canGoBack}
          aria-label="Back"
          title="Back"
        >
          <ArrowLeft size={14} />
        </button>
        <button
          type="button"
          className="uv-btn"
          onClick={goForward}
          disabled={!canGoForward}
          aria-label="Forward"
          title="Forward"
        >
          <ArrowRight size={14} />
        </button>
        <button
          type="button"
          className="uv-btn"
          onClick={() => {
            if (activeTab.viewMode === 'browser' && activeUrl) {
              updateTab(activeTab.id, (tab) => ({ ...tab, reloadTick: tab.reloadTick + 1 }));
            } else if (activeTab.viewMode === 'results' && activeTab.searchData) {
              runSearchOrUrl(activeTab.searchData.query, activeTab.id);
            }
          }}
          disabled={activeTab.viewMode === 'ntp'}
          aria-label="Reload page"
          title="Reload"
        >
          <RotateCw size={13} />
        </button>

        <form onSubmit={handleOmniboxSubmit} className="uv-field">
          <span className="uv-lock" data-secure={engine.name === 'ultraviolet'}>
            {activeTab.viewMode === 'browser' ? (
              <RingMark size={12} />
            ) : (
              <Search size={12} />
            )}
          </span>
          <label htmlFor="proxy-omnibox" className="sr-only">
            Search or enter an address
          </label>
          <input
            id="proxy-omnibox"
            className="uv-input"
            type="text"
            value={activeTab.omnibox}
            onChange={(event) =>
              updateTab(activeTab.id, (tab) => ({ ...tab, omnibox: event.target.value }))
            }
            placeholder={
              CLIENT_RELAY_ENABLED ? 'Enter any address' : 'Search the web or enter an address'
            }
            spellCheck={false}
            autoComplete="off"
          />
          {activeTab.viewMode === 'browser' && activeUrl && (
            <button
              type="button"
              className="uv-btn"
              onClick={toggleBookmark}
              style={{ width: 24, height: 24 }}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
              title={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            >
              <Star
                size={12}
                fill={isBookmarked ? 'currentColor' : 'none'}
                style={{ color: isBookmarked ? '#f7c96b' : undefined }}
              />
            </button>
          )}
        </form>

        <button
          type="button"
          className="uv-btn"
          onClick={goHome}
          aria-label="New tab page"
          title="Start"
        >
          <Home size={14} />
        </button>
      </div>

      {showBookmarksBar && bookmarks.length > 0 && (
        <div className="uv-bookmarks">
          {bookmarks.map((bookmark) => (
            <button
              key={bookmark.url}
              type="button"
              className="uv-bookmark"
              onClick={() => openInProxy(bookmark.url)}
            >
              <SiteFavicon url={bookmark.url} size={12} />
              <span>{bookmark.label}</span>
            </button>
          ))}
        </div>
      )}

      {(activeTab.searching || iframeLoading) && (
        <div className="uv-progress" role="progressbar" aria-label="Loading page">
          <i />
        </div>
      )}

      {activeTab.searchError && (
        <div className="uv-alert" role="alert">
          {activeTab.searchError}
        </div>
      )}

      {/* Menu / engine panel */}
      {menuOpen && (
        <div className="absolute right-3 top-11 z-50 w-[264px] rounded-xl border border-white/10 bg-[#0d0d16] p-2 shadow-2xl">
          <p className="uv-mono px-2 pb-1 pt-0.5 text-[9px] uppercase tracking-[.18em] text-[#7d7890]">
            Engine
          </p>
          <div className="rounded-lg border border-white/8 bg-white/4 px-2.5 py-2">
            <p className="flex items-center gap-2 text-[12px] font-semibold text-[#eee9fa]">
              <RingMark size={12} />
              {ENGINE_LABEL[engine.name]}
            </p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-[#8f8aa4]">{engine.detail}</p>
            {engine.name === 'ultraviolet' && engineSession && (
              <p className="uv-mono mt-1 truncate text-[9.5px] text-[#6f6a82]" title={engineSession.wispUrl}>
                {engineSession.wispUrl}
              </p>
            )}
          </div>

          <div className="mt-1.5">
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11.5px] text-[#c3bed3] hover:bg-white/6"
              onClick={() => {
                openNewTab();
                setMenuOpen(false);
              }}
            >
              <span>New tab</span>
              <Plus size={12} />
            </button>
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11.5px] text-[#c3bed3] hover:bg-white/6"
              onClick={() => {
                setShowBookmarksBar((value) => !value);
                setMenuOpen(false);
              }}
            >
              <span>{showBookmarksBar ? 'Hide bookmarks bar' : 'Show bookmarks bar'}</span>
              <Boxes size={12} />
            </button>
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11.5px] text-[#c3bed3] hover:bg-white/6"
              onClick={() => {
                closeTab(activeTab.id);
                setMenuOpen(false);
              }}
            >
              <span>Close current tab</span>
              <X size={12} />
            </button>
          </div>
        </div>
      )}

      {menuOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} aria-hidden="true" />
      )}

      {/* Viewport */}
      {activeTab.viewMode === 'browser' && activeUrl ? (
        <div className="uv-viewport">
          <iframe
            key={`${activeTab.id}-${activeUrl}-${activeTab.reloadTick}-${pageEngine}`}
            title="Proxied page"
            {...frameSource}
            onLoad={() => setIframeLoading(false)}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-read; clipboard-write"
            allowFullScreen
            className="uv-frame"
            sandbox={frameSandbox}
          />
        </div>
      ) : activeTab.viewMode === 'results' && activeTab.searchData ? (
        <div className="uv-results" data-testid="proxy-results">
          <div className="uv-results-head">
            <span>
              {activeTab.searchData.results.length} results for{' '}
              <b className="text-[#e6e1f4]">&ldquo;{activeTab.searchData.query}&rdquo;</b> via{' '}
              {activeTab.searchData.engine}
            </span>
            {activeUrl && (
              <button
                type="button"
                className="uv-badge uv-mono"
                onClick={() => updateTab(activeTab.id, (tab) => ({ ...tab, viewMode: 'browser' }))}
              >
                <ArrowUpRight size={11} /> Open {getHostnameLabel(activeUrl)}
              </button>
            )}
          </div>

          <div className="uv-results-list">
            {activeTab.searchData.results.length === 0 ? (
              <div className="uv-empty">
                Nothing came back for that search. Try fewer words, or enter a domain such as
                en.wikipedia.org.
              </div>
            ) : (
              activeTab.searchData.results.map((item: SearchResult, index: number) => (
                <article key={`${item.url}-${index}`} className="uv-result">
                  <div className="uv-result-src">
                    <SiteFavicon url={item.url} size={13} />
                    <span>{getHostnameLabel(item.url)}</span>
                    <i>{item.displayUrl}</i>
                  </div>
                  <a
                    href={item.url}
                    onClick={(event) => {
                      event.preventDefault();
                      openInProxy(item.url);
                    }}
                  >
                    {item.title}
                    <ArrowUpRight size={12} style={{ color: '#f7c96b', flex: '0 0 auto' }} />
                  </a>
                  <p>{item.snippet}</p>
                </article>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="uv-ntp">
          <div className="uv-ntp-inner">
            <div className="uv-hero">
              <RingMark size={38} />
              <h1>
                The <em>Umbreon</em> console
              </h1>
              <p className="uv-mono">Ultraviolet · any address, one window</p>
            </div>

            <form onSubmit={handleNtpSubmit} className="uv-cta">
              <Search size={15} style={{ color: '#8f8aa4', flex: '0 0 auto' }} />
              <label htmlFor="chrome-ntp-search" className="sr-only">
                Search or enter an address
              </label>
              <input
                id="chrome-ntp-search"
                type="text"
                value={ntpQuery}
                onChange={(event) => setNtpQuery(event.target.value)}
                placeholder={
                  CLIENT_RELAY_ENABLED
                    ? 'Type an address, e.g. en.wikipedia.org'
                    : 'Search the web or type an address'
                }
                spellCheck={false}
                autoComplete="off"
              />
              <button type="submit" disabled={activeTab.searching}>
                {activeTab.searching ? 'Searching' : 'Go'}
              </button>
            </form>

            <div className="uv-chips">
              {(bookmarks.length > 0
                ? bookmarks.slice(0, 6)
                : [
                    { label: 'Wikipedia', url: 'https://en.wikipedia.org' },
                    { label: 'YouTube', url: 'https://www.youtube.com' },
                    { label: 'Reddit', url: 'https://www.reddit.com' },
                  ]
              ).map((shortcut) => (
                <button
                  key={shortcut.url}
                  type="button"
                  className="uv-chip"
                  onClick={() => openInProxy(shortcut.url)}
                >
                  <SiteFavicon url={shortcut.url} size={12} />
                  {shortcut.label}
                </button>
              ))}
            </div>

            <div className="uv-grid">
              <div className="uv-card">
                <h2>Engine</h2>
                <b className="flex items-center gap-1.5">
                  {engine.name === 'starting' ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <RingMark size={12} />
                  )}
                  {ENGINE_LABEL[engine.name]}
                </b>
                <span>{engine.detail}</span>
              </div>
              <div className="uv-card">
                <h2>Tabs</h2>
                <b>{tabs.length} open</b>
                <span>{bookmarks.length} bookmarked · every tab keeps its own history</span>
              </div>
              <div className="uv-card">
                <h2>Privacy</h2>
                <b className="flex items-center gap-1.5">
                  <Wand2 size={12} style={{ color: '#f7c96b' }} /> Origin masked
                </b>
                <span>Pages see the proxy address, and the transport is TLS end to end.</span>
              </div>
            </div>

            <div className="uv-card">
              <h2>Transport</h2>
              <span style={{ marginTop: 0 }}>
                Ultraviolet tunnels through a Wisp server. The default is{' '}
                <span className="uv-mono">{defaultWispUrl()}</span>; point the console at another one
                to roam.
              </span>
              <div className="uv-transport">
                <input
                  type="text"
                  value={wispDraft}
                  onChange={(event) => setWispDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') applyWisp();
                  }}
                  placeholder={defaultWispUrl()}
                  spellCheck={false}
                  aria-label="Wisp transport address"
                />
                <button type="button" onClick={applyWisp}>
                  Apply
                </button>
              </div>
            </div>

            <div className="uv-foot">
              <Globe size={11} />
              <span>Tabs, bookmarks and history are local to this browser.</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
