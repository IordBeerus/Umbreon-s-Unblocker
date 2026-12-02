import { HAS_REMOTE_API } from './apiUrl';
import {
  extractYouTubeVideoId,
  parseYouTubeInitialDataVideos,
  renderYouTubeHomeOrSearchHtml,
} from '../server/youtubeUtils';
import { IS_STATIC_BUILD } from './staticCatalog';

/**
 * A static build (the single-file HTML, GitHub Pages) has no Express host to proxy through. When it was
 * also built without `VITE_API_BASE` there is no remote API either, so the app fetches pages itself
 * through public CORS relays and renders the answer with `srcDoc`.
 */
export const CLIENT_RELAY_ENABLED = IS_STATIC_BUILD && !HAS_REMOTE_API;

/**
 * Public relays are slow: allorigins needs ~20 s on some origins, and a relay that hangs must not block
 * the next one.
 */
const RELAY_TIMEOUT_MS = 10000;

/** Prefix form of the primary relay, also used inside relayed pages to rewrite their own requests. */
const RELAY_PREFIX = 'https://cors-get-proxy.sirjosh.workers.dev/?url=';

const corsGetProxyRelay = (target: string) => `${RELAY_PREFIX}${encodeURIComponent(target)}`;
const corsfixRelay = (target: string) => `https://proxy.corsfix.com/?${target}`;
const allOriginsRelay = (target: string) =>
  `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`;
const codeTabsRelay = (target: string) =>
  `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(target)}`;

/**
 * Free CORS relays rot: corsfix now answers 403, allorigins 500/522 and codetabs 522, so the working
 * relay goes first and the old ones stay behind it in case they recover (or the first one rate-limits).
 */
function relayBuilders(): ((target: string) => string)[] {
  // corsfix takes the address unencoded but only answers requests carrying a real Origin, which a
  // file:// page cannot send, so it is skipped there.
  const fromDisk = typeof window !== 'undefined' && window.location.protocol === 'file:';
  return fromDisk
    ? [corsGetProxyRelay, allOriginsRelay, codeTabsRelay]
    : [corsGetProxyRelay, corsfixRelay, allOriginsRelay, codeTabsRelay];
}

/**
 * Runs inside the relayed page. There is no server rewriting its links, so clicks and GET form
 * submissions are resolved against the base and handed back to the app, which relays the next address.
 */
const NAVIGATE_SHIM = [
  '(function () {',
  '  function post(url) {',
  '    try { window.parent.postMessage({ type: "kestrel-proxy-navigate", url: String(url) }, "*"); }',
  '    catch (error) { /* ignore */ }',
  '  }',
  '  var RELAY = " + JSON.stringify(RELAY_PREFIX) + ";',
  '  function relayedAddress(raw) {',
  '    try {',
  '      var abs = new URL(raw, document.baseURI);',
  '      if (abs.origin !== new URL(document.baseURI).origin) return null;',
  '      if (abs.protocol !== "http:" && abs.protocol !== "https:") return null;',
  '      return RELAY + encodeURIComponent(abs.toString());',
  '    } catch (error) { return null; }',
  '  }',
  '  if (typeof window.fetch === "function") {',
  '    var nativeFetch = window.fetch;',
  '    window.fetch = function (input, init) {',
  '      try {',
  '        if (typeof input === "string") {',
  '          var viaRelay = relayedAddress(input);',
  '          if (viaRelay) input = viaRelay;',
  '        } else if (input && typeof input.url === "string") {',
  '          var viaRelayRequest = relayedAddress(input.url);',
  '          if (viaRelayRequest) input = new Request(viaRelayRequest, input);',
  '        }',
  '      } catch (error) { /* ignore */ }',
  '      return nativeFetch.call(window, input, init);',
  '    };',
  '  }',
  '  if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {',
  '    var nativeOpen = window.XMLHttpRequest.prototype.open;',
  '    window.XMLHttpRequest.prototype.open = function (method, address) {',
  '      var args = Array.prototype.slice.call(arguments);',
  '      var viaRelayXhr = typeof address === "string" ? relayedAddress(address) : null;',
  '      if (viaRelayXhr) args[1] = viaRelayXhr;',
  '      return nativeOpen.apply(this, args);',
  '    };',
  '  }',
  '  document.addEventListener("click", function (event) {',
  '    var anchor = event.target && event.target.closest ? event.target.closest("a[href]") : null;',
  '    if (!anchor) return;',
  '    var href = anchor.getAttribute("href") || "";',
  '    if (!href || href.charAt(0) === "#" || href.toLowerCase().indexOf("javascript:") === 0) return;',
  '    event.preventDefault();',
  '    try { post(new URL(href, document.baseURI).toString()); } catch (error) { /* ignore */ }',
  '  }, true);',
  '  document.addEventListener("submit", function (event) {',
  '    var form = event.target;',
  '    if (!form || String(form.method).toLowerCase() !== "get") return;',
  '    event.preventDefault();',
  '    try {',
  '      var url = new URL(form.getAttribute("action") || document.baseURI, document.baseURI);',
  '      url.search = new URLSearchParams(new FormData(form)).toString();',
  '      post(url.toString());',
  '    } catch (error) { /* ignore */ }',
  '  }, true);',
  '})();',
].join('\n');

function looksLikeHtml(body: string): boolean {
  return /<html|<body|<!doctype/i.test(body.slice(0, 2000));
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/**
 * Prepares relayed HTML for `srcDoc`: a `<base>` so relative assets resolve against the real site, the
 * navigation shim, and no `Content-Security-Policy` meta (it would block the injected inline script).
 */
export function buildRelayDocument(
  html: string,
  baseUrl: string,
  options: { navigateShim?: boolean } = {}
): string {
  const baseTag = `<base href="${escapeAttribute(baseUrl)}">`;
  let doc = html.replace(/<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi, '');

  if (/<head[^>]*>/i.test(doc)) {
    doc = doc.replace(/<head[^>]*>/i, (match) => `${match}\n${baseTag}`);
  } else {
    doc = `<head>${baseTag}</head>${doc}`;
  }

  if (options.navigateShim === false) return doc;

  const shim = `<script>${NAVIGATE_SHIM}<` + `/script>`;
  if (/<\/body>/i.test(doc)) return doc.replace(/<\/body>/i, () => `${shim}</body>`);
  return doc + shim;
}

/**
 * Reads a page's source: the address itself when it allows CORS (GitHub Pages always does), otherwise
 * the public relays. Throws with the per-attempt reasons when nothing answered.
 */
export async function fetchThroughRelays(target: string): Promise<string> {
  const problems: string[] = [];
  const relayAttempts = relayBuilders().map((build) => {
    const url = build(target);
    return { host: hostOf(url), url };
  });
  // A site that allows CORS answers directly; free relays answer with transient 5xx, so the first one
  // is retried once at the end.
  const attempts = [
    { host: hostOf(target), url: target },
    ...relayAttempts,
    ...relayAttempts.slice(0, 1),
  ];

  for (const { host, url: relayUrl } of attempts) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), RELAY_TIMEOUT_MS);
      let response: Response;
      try {
        response = await fetch(relayUrl, {
          headers: { Accept: 'text/html,application/xhtml+xml,*/*' },
          signal: controller.signal,
        });
      } finally {
        window.clearTimeout(timer);
      }
      if (!response.ok) {
        problems.push(`${host}: HTTP ${response.status}`);
        continue;
      }
      const body = await response.text();
      if (body.trim().length < 64) {
        problems.push(`${host}: empty response`);
        continue;
      }
      return body;
    } catch (error) {
      problems.push(`${host}: ${error instanceof Error ? error.message : 'network error'}`);
    }
  }

  throw new Error(`No public relay could fetch this page (${problems.join('; ')}).`);
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return 'relay';
  }
}

function youTubeHost(url: URL): boolean {
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  return host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com';
}

/**
 * The deployed site's player page: a plain https origin for YouTube, which refuses to play an embed whose
 * own page is a `file://` document or `http://127.0.0.1` ("error 153", "This video is unavailable").
 */
const PUBLIC_PLAYER_URL = 'https://iordbeerus.github.io/Umbreon-s-Unblocker/player.html';

export function youTubePlayerUrl(videoId: string): string {
  const params = 'autoplay=1&rel=0&modestbranding=1';
  const embed = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params}`;

  const { protocol, hostname } = window.location;
  const playableOrigin = (protocol === 'http:' || protocol === 'https:') && hostname !== '127.0.0.1';
  if (playableOrigin) return embed;

  return `${PUBLIC_PLAYER_URL}?v=${encodeURIComponent(videoId)}`;
}

/**
 * YouTube cannot be relayed as-is (its page needs its own scripts and a logged-in, unblocked origin), so a
 * watch address plays through the youtube-nocookie player in the viewport itself, and browse/search pages
 * are rebuilt into the app's own results page, whose links and search box come back through the shim.
 */
async function fetchYouTubePage(url: URL): Promise<RelayedPage> {
  const videoId = extractYouTubeVideoId(url);

  if (videoId) {
    // Loaded as the viewport's own src: an embed nested in a sandboxed srcDoc frame is refused by YouTube.
    return { embedUrl: youTubePlayerUrl(videoId) };
  }

  const query = url.pathname === '/results' ? (url.searchParams.get('search_query') || '').trim() : '';
  const resultsUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    query || 'trending'
  )}&hl=en&gl=US`;

  // A channel, playlist or home page carries its own `ytInitialData`; only /results needs the search URL.
  const lookups = url.pathname === '/results' ? [resultsUrl] : [url.toString(), resultsUrl];
  let videos: ReturnType<typeof parseYouTubeInitialDataVideos> = [];
  for (const lookup of lookups) {
    try {
      videos = parseYouTubeInitialDataVideos(await fetchThroughRelays(lookup), 24);
    } catch {
      videos = [];
    }
    if (videos.length > 0) break;
  }

  // Through the shim as well, so card clicks and the search box relay the next page instead of
  // navigating the sandboxed frame.
  return { html: buildRelayDocument(renderYouTubeHomeOrSearchHtml({ query, videos }), url.toString()) };
}

/**
 * Reads a standalone game file so the game can run from our own origin. Nothing is assumed about why a
 * frame might fail: the bytes are either fetched (from the host itself when it allows CORS, else through
 * the relays) or the call throws with the real reasons. A game is not a browsable page, so it gets the
 * `<base>` but not the navigation shim.
 */
export async function fetchGameDocument(target: string): Promise<string> {
  const body = await fetchThroughRelays(target);
  if (!looksLikeHtml(body)) {
    throw new Error(`${hostOf(target)} answered with something that is not an HTML page.`);
  }
  return buildRelayDocument(body, target, { navigateShim: false });
}

export interface RelayedPage {
  /** Ready-to-render document; the component puts it in `srcDoc`. */
  html?: string;
  /** A player/embed address the viewport navigates to directly. */
  embedUrl?: string;
}

const IMAGE_ADDRESS = /\.(png|jpe?g|gif|webp|svg|ico|bmp|avif)(\?.*)?$/i;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A plain page for responses that are not HTML (JSON, text, an image) and for relay failures. */
function simplePage(title: string, inner: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(
    title
  )}</title><style>body{margin:0;padding:20px;font:14px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;background:#fff;color:#111}pre{white-space:pre-wrap;word-break:break-word;margin:0}.note{color:#666;font-size:12px;margin:0 0 12px}a{color:#1a73e8}</style></head><body>${inner}</body></html>`;
}

export async function fetchRelayedPage(target: string): Promise<RelayedPage> {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    throw new Error(`Not a valid address: ${target}`);
  }

  if (youTubeHost(url)) return fetchYouTubePage(url);

  if (IMAGE_ADDRESS.test(url.pathname + url.search)) {
    const imagePage = simplePage(
      url.hostname,
      `<p class="note">Image from ${escapeHtml(url.hostname)}</p><img src="${escapeAttribute(
        target
      )}" alt="" style="max-width:100%;height:auto">`
    );
    return { html: buildRelayDocument(imagePage, target) };
  }

  let body: string;
  try {
    body = await fetchThroughRelays(target);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'The relay request failed.';
    const failurePage = simplePage(
      `Could not load ${url.hostname}`,
      `<p class="note">This address could not be fetched through the public relays.</p><p>${escapeHtml(
        reason
      )}</p><p><a href="${escapeAttribute(target)}">Try again</a></p>`
    );
    return { html: buildRelayDocument(failurePage, target) };
  }

  if (!looksLikeHtml(body)) {
    const textPage = simplePage(
      url.hostname,
      `<p class="note">${escapeHtml(url.hostname + url.pathname)} &middot; not an HTML page</p><pre>${escapeHtml(
        body.slice(0, 200000)
      )}</pre>`
    );
    return { html: buildRelayDocument(textPage, target) };
  }

  return { html: buildRelayDocument(body, target) };
}
