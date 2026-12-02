import net from 'node:net';
import type { SearchResult } from '../types';

export interface NormalizedTarget {
  type: 'url' | 'search';
  value: string;
}

/**
 * Unwraps accidental nested `/api/proxy?url=...` wrappers and normalizes protocol-relative URLs.
 */
export function unwrapProxyTarget(rawInput: string): string {
  let current = rawInput.trim().replace(/^["']+|["']+$/g, '');

  for (let depth = 0; depth < 3; depth += 1) {
    if (current.startsWith('/api/proxy?')) {
      try {
        const u = new URL(current, 'http://localhost');
        const inner = u.searchParams.get('url');
        if (inner) {
          current = inner.trim();
          continue;
        }
      } catch {
        break;
      }
    }
    if (/^https?:\/\/[^/]+\/api\/proxy\?/i.test(current)) {
      try {
        const u = new URL(current);
        const inner = u.searchParams.get('url');
        if (inner) {
          current = inner.trim();
          continue;
        }
      } catch {
        break;
      }
    }
    break;
  }

  if (current.startsWith('//')) {
    current = `https:${current}`;
  }

  // Collapse extra slashes after scheme (e.g. https:////example.com -> https://example.com)
  current = current.replace(/^(https?:)\/{3,}/i, '$1//');

  return current;
}

/**
 * Determines if user input looks like a URL/domain or a web search query.
 */
export function normalizeSearchOrUrl(rawInput: string): NormalizedTarget {
  const trimmed = unwrapProxyTarget(rawInput);
  if (!trimmed) {
    return { type: 'search', value: '' };
  }

  // Explicit scheme
  if (/^https?:\/\//i.test(trimmed)) {
    return { type: 'url', value: trimmed };
  }

  // Contains whitespace -> definitely a search query
  if (/\s/.test(trimmed)) {
    return { type: 'search', value: trimmed };
  }

  // Looks like a domain (e.g. example.com, en.wikipedia.org/wiki/Test, example.com?q=1)
  const domainPattern = /^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(:\d+)?([/?#].*)?$/;
  if (domainPattern.test(trimmed)) {
    return { type: 'url', value: `https://${trimmed}` };
  }

  return { type: 'search', value: trimmed };
}

/**
 * Checks if an IPv4 or IPv6 address or hostname targets a private/loopback/link-local network (SSRF guard).
 */
export function isRestrictedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return true;

  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }

  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (ipType === 6) {
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice('::ffff:'.length);
      return isRestrictedHost(mapped);
    }
    return false;
  }

  return false;
}

export function extractProxyTargetFromReferer(refererHeader?: string): string | undefined {
  if (!refererHeader) return undefined;
  try {
    const refUrl = new URL(refererHeader);
    if (refUrl.pathname === '/api/proxy') {
      const target = refUrl.searchParams.get('url');
      if (target) {
        return unwrapProxyTarget(target);
      }
    }
  } catch {
    // ignore malformed referer
  }
  return undefined;
}

export function validateProxyTargetUrl(
  rawUrl: string,
  refererTarget?: string
): { ok: true; url: URL } | { ok: false; error: string } {
  let candidate = unwrapProxyTarget(rawUrl);

  if (!candidate && refererTarget) {
    candidate = refererTarget;
  } else if (candidate.startsWith('/') && refererTarget) {
    try {
      candidate = new URL(candidate, refererTarget).toString();
    } catch {
      // fall through to URL parser
    }
  } else if (
    candidate &&
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate) &&
    /^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(:\d+)?([/?#].*)?$/.test(candidate)
  ) {
    candidate = `https://${candidate}`;
  } else if (candidate && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate) && refererTarget) {
    try {
      candidate = new URL(candidate, refererTarget).toString();
    } catch {
      // fall through
    }
  }

  if (!candidate) {
    return { ok: false, error: 'Missing target URL. Enter a web address in the omnibox.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTP and HTTPS URLs are supported.' };
  }

  if (isRestrictedHost(parsed.hostname)) {
    return { ok: false, error: 'Access to local or private network addresses is blocked.' };
  }

  return { ok: true, url: parsed };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)));
}

function stripTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

/**
 * Extracts clean SearchResult entries from DuckDuckGo HTML endpoint markup.
 */
export function parseDuckDuckGoHtml(html: string): SearchResult[] {
  const results: SearchResult[] = [];
  const titleRegex = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;

  const titles: Array<{ href: string; title: string; index: number }> = [];
  let match: RegExpExecArray | null;

  while ((match = titleRegex.exec(html)) !== null) {
    let href = decodeHtmlEntities(match[1]);
    if (href.includes('uddg=')) {
      try {
        const u = new URL(href.startsWith('//') ? `https:${href}` : href);
        const target = u.searchParams.get('uddg');
        if (target) href = target;
      } catch {
        // ignore parse error
      }
    } else if (href.startsWith('//')) {
      href = `https:${href}`;
    }

    const title = stripTags(match[2]);
    if (title && /^https?:\/\//i.test(href)) {
      titles.push({ href, title, index: match.index });
    }
  }

  const snippets: Array<{ text: string; index: number }> = [];
  while ((match = snippetRegex.exec(html)) !== null) {
    const raw = match[1] ?? match[2] ?? '';
    snippets.push({ text: stripTags(raw), index: match.index });
  }

  for (let i = 0; i < titles.length && results.length < 15; i++) {
    const item = titles[i];
    const nextIndex = i + 1 < titles.length ? titles[i + 1].index : Infinity;
    const matchedSnippet = snippets.find((s) => s.index > item.index && s.index < nextIndex);

    let displayUrl = item.href;
    try {
      const parsed = new URL(item.href);
      displayUrl = `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`;
    } catch {
      // keep raw
    }

    results.push({
      title: item.title,
      url: item.href,
      displayUrl,
      snippet: matchedSnippet?.text || 'No preview description available.',
    });
  }

  return results;
}

/**
 * Extracts clean SearchResult entries from Bing web search HTML, decoding Bing `ck/a` redirect tokens.
 */
export function parseBingHtml(html: string): SearchResult[] {
  const results: SearchResult[] = [];
  const blockRegex = /<li[^>]*class="[^"]*\bb_algo\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
  let blockMatch: RegExpExecArray | null;

  while ((blockMatch = blockRegex.exec(html)) !== null && results.length < 15) {
    const block = blockMatch[1];
    const linkMatch = block.match(/<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;

    let href = decodeHtmlEntities(linkMatch[1]);
    if (href.includes('bing.com/ck/a')) {
      try {
        const u = new URL(href);
        const encoded = u.searchParams.get('u');
        if (encoded && encoded.startsWith('a1')) {
          const b64 = encoded.slice(2).replace(/-/g, '+').replace(/_/g, '/');
          const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
          const decoded = Buffer.from(padded, 'base64').toString('utf8');
          if (/^https?:\/\//i.test(decoded)) {
            href = decoded;
          }
        }
      } catch {
        // ignore decode error
      }
    }

    const title = stripTags(linkMatch[2]);
    if (!title || !/^https?:\/\//i.test(href)) continue;

    const snippetMatch =
      block.match(/<div[^>]*class="[^"]*b_caption[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i) ||
      block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const snippet = snippetMatch ? stripTags(snippetMatch[1]) : 'No preview description available.';

    let displayUrl = href;
    try {
      const parsed = new URL(href);
      displayUrl = `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`;
    } catch {
      // keep raw
    }

    results.push({
      title,
      url: href,
      displayUrl,
      snippet: snippet || 'No preview description available.',
    });
  }

  return results;
}

/**
 * Renders a Google-style proxied SERP HTML document when an upstream search engine serves a JS/bot challenge inside /api/proxy.
 */
export function renderProxySerpHtml(query: string, engine: string, results: SearchResult[]): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const itemsHtml =
    results.length === 0
      ? `<div style="padding:32px;border:1px solid #e2e8f0;border-radius:12px;text-align:center;color:#475569">No web results were found for <strong>${esc(
          query
        )}</strong>.</div>`
      : results
          .map(
            (r) => `
      <article style="margin-bottom:24px;">
        <div style="display:flex;align-items:center;gap:8px;font-size:12px;color:#475569;margin-bottom:4px;">
          <img src="/api/favicon?url=${encodeURIComponent(
            r.url
          )}" alt="" width="16" height="16" style="border-radius:4px;flex-shrink:0;object-fit:contain;" onerror="this.style.display='none'" />
          <span>${esc(r.displayUrl)}</span>
        </div>
        <a href="/api/proxy?url=${encodeURIComponent(
          r.url
        )}" style="font-size:18px;font-weight:600;color:#1a73e8;text-decoration:none;display:inline-block;margin-bottom:4px;">${esc(
              r.title
            )}</a>
        <p style="margin:0;font-size:14px;line-height:1.5;color:#334155;">${esc(r.snippet)}</p>
      </article>`
          )
          .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(query)} - Search</title>
</head>
<body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#ffffff;color:#0f172a;">
  <header style="padding:16px 24px;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
    <strong style="font-size:20px;letter-spacing:-0.02em;"><span style="color:#4285F4">K</span><span style="color:#EA4335">e</span><span style="color:#FBBC05">s</span><span style="color:#4285F4">t</span><span style="color:#34A853">r</span><span style="color:#EA4335">e</span><span style="color:#4285F4">l</span></strong>
    <form action="https://www.google.com/search" method="get" style="flex:1;max-width:560px;display:flex;gap:8px;">
      <input type="text" name="q" value="${esc(
        query
      )}" style="flex:1;padding:10px 16px;border:1px solid #cbd5e1;border-radius:999px;font-size:14px;outline:none;" />
      <button type="submit" style="padding:10px 18px;border:0;border-radius:999px;background:#1a73e8;color:#fff;font-weight:600;font-size:13px;cursor:pointer;">Search</button>
    </form>
  </header>
  <main style="max-width:740px;padding:20px 24px 48px;">
    <div style="font-size:12px;color:#64748b;margin-bottom:20px;">Showing ${
      results.length
    } results via ${esc(engine)}</div>
    ${itemsHtml}
  </main>
</body>
</html>`;
}

/**
 * Renders a fast, consent-free Google-compatible search homepage when browsing google.com inside the proxy.
 */
export function renderProxyGoogleHomeHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Google</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#ffffff;color:#0f172a;padding:24px;box-sizing:border-box;">
  <h1 aria-label="Google" style="margin:0 0 28px;font-size:64px;font-weight:700;letter-spacing:-0.04em;user-select:none;">
    <span style="color:#4285F4">G</span><span style="color:#EA4335">o</span><span style="color:#FBBC05">o</span><span style="color:#4285F4">g</span><span style="color:#34A853">l</span><span style="color:#EA4335">e</span>
  </h1>
  <form action="https://www.google.com/search" method="get" style="width:100%;max-width:580px;display:flex;flex-direction:column;align-items:center;gap:20px;">
    <div style="width:100%;display:flex;align-items:center;border:1px solid #dfe1e5;border-radius:999px;padding:6px 16px;box-shadow:0 1px 6px rgba(32,33,36,0.12);box-sizing:border-box;background:#fff;">
      <input
        type="text"
        name="q"
        aria-label="Search"
        placeholder="Search Google or enter a query"
        autofocus
        style="width:100%;border:0;outline:none;font-size:16px;padding:8px 4px;background:transparent;color:#0f172a;"
      />
    </div>
    <div style="display:flex;gap:12px;">
      <button type="submit" style="padding:10px 20px;border:1px solid #f8f9fa;border-radius:6px;background:#f8f9fa;color:#3c4043;font-size:14px;font-weight:500;cursor:pointer;">Google Search</button>
    </div>
  </form>
</body>
</html>`;
}

/**
 * Rewrites HTML from a proxied website so links, forms, images, and stylesheets resolve through /api/proxy.
 */
export function rewriteProxiedHtml(html: string, baseUrl: string, proxyPrefix = '/api/proxy?url='): string {
  // Respect <base href="..."> when present before stripping <base>
  let effectiveBase = baseUrl;
  const baseMatch = html.match(/<base[^>]+href\s*=\s*(["']?)([^"'\s>]+)\1/i);
  if (baseMatch && baseMatch[2]) {
    try {
      effectiveBase = new URL(decodeHtmlEntities(baseMatch[2]), baseUrl).toString();
    } catch {
      // keep baseUrl
    }
  }

  const resolveUrl = (raw: string): string | null => {
    const trimmed = decodeHtmlEntities(raw).trim();
    if (
      !trimmed ||
      trimmed.startsWith('#') ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('javascript:') ||
      trimmed.startsWith('mailto:') ||
      trimmed.startsWith('tel:') ||
      trimmed === '/api/proxy' ||
      trimmed.startsWith('/api/proxy?') ||
      trimmed.startsWith('/api/favicon') ||
      trimmed.startsWith('https://www.youtube-nocookie.com/embed/') ||
      trimmed.startsWith(proxyPrefix)
    ) {
      return null;
    }
    try {
      const resolved = new URL(trimmed, effectiveBase);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
      return `${proxyPrefix}${encodeURIComponent(resolved.toString())}`;
    } catch {
      return null;
    }
  };

  // Strip frame-busting meta tags, CSP meta tags, restrictive referrer policies, and <base>
  let out = html
    .replace(/<meta[^>]+http-equiv=["']?(?:Content-Security-Policy|X-Frame-Options)["']?[^>]*>/gi, '')
    .replace(/<meta[^>]+name=["']?referrer["']?[^>]*>/gi, '')
    .replace(/<base[^>]*>/gi, '');

  // Rewrite meta refresh redirects so they stay in the proxy
  out = out.replace(
    /(<meta[^>]+http-equiv=["']?refresh["']?[^>]+content\s*=\s*["'][^"']*?url=)([^"';>\s]+)([^"']*["'][^>]*>)/gi,
    (full, before: string, target: string, after: string) => {
      const proxied = resolveUrl(target);
      return proxied ? `${before}${proxied}${after}` : full;
    }
  );

  // Rewrite href, src, action, poster, xlink:href, and common lazy-image data-* attributes
  out = out.replace(
    /\b(href|src|action|poster|xlink:href|data-src|data-lazy-src|data-original)\s*=\s*(["'])([^"']+)\2/gi,
    (full, attr: string, quote: string, val: string) => {
      const proxied = resolveUrl(val);
      if (!proxied) return full;
      return `${attr}=${quote}${proxied}${quote}`;
    }
  );

  // Rewrite CSS url(...) inside inline <style> blocks and style="" attributes so CSS icons & backgrounds load
  out = out.replace(/url\((["']?)([^)"']+)\1\)/gi, (full, q: string, assetUrl: string) => {
    const proxied = resolveUrl(assetUrl);
    if (!proxied) return full;
    return `url(${q}${proxied}${q})`;
  });

  // Rewrite srcset attributes
  out = out.replace(
    /\bsrcset\s*=\s*(["'])([^"']+)\1/gi,
    (_full, quote: string, val: string) => {
      const rewrittenEntries = val
        .split(',')
        .map((entry) => {
          const trimmed = entry.trim();
          if (!trimmed) return trimmed;
          const spaceIdx = trimmed.search(/\s/);
          const candidateUrl = spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
          const descriptor = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx);
          const proxied = resolveUrl(candidateUrl);
          return proxied ? `${proxied}${descriptor}` : trimmed;
        })
        .join(', ');
      return `srcset=${quote}${rewrittenEntries}${quote}`;
    }
  );

  // Inject referrer preservation + navigation, form-submission, dynamic asset, and relative fetch bridge
  const bridgeScript = `
<meta name="referrer" content="unsafe-url" />
<script data-kestrel-proxy="1">
(function() {
  try {
    var base = ${JSON.stringify(effectiveBase)};
    var prefix = ${JSON.stringify(proxyPrefix)};

    function toProxiedUrl(rawUrl) {
      if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
      var trimmed = rawUrl.trim();
      if (
        !trimmed ||
        trimmed.startsWith('#') ||
        trimmed.startsWith('data:') ||
        trimmed.startsWith('blob:') ||
        trimmed.startsWith('javascript:') ||
        trimmed.startsWith('mailto:') ||
        trimmed.startsWith('tel:') ||
        trimmed.startsWith(prefix) ||
        trimmed.startsWith('/api/games') ||
        trimmed.startsWith('/api/search') ||
        trimmed.startsWith('/api/favicon') ||
        trimmed.startsWith('https://www.youtube-nocookie.com/embed/')
      ) {
        return rawUrl;
      }
      try {
        var abs = new URL(trimmed, base);
        if (abs.protocol === 'http:' || abs.protocol === 'https:') {
          if (abs.origin === window.location.origin) {
            if (abs.pathname.startsWith('/api/proxy')) {
              return abs.pathname + abs.search;
            }
            if (abs.pathname.startsWith('/api/')) {
              return abs.pathname + abs.search;
            }
            var rebased = new URL(abs.pathname + abs.search + abs.hash, base);
            return prefix + encodeURIComponent(rebased.toString());
          }
          return prefix + encodeURIComponent(abs.toString());
        }
      } catch (_) {}
      return rawUrl;
    }

    function unwrapTarget(raw) {
      try {
        var u = new URL(raw, window.location.origin);
        if (u.pathname === '/api/proxy' && u.searchParams.get('url')) {
          return u.searchParams.get('url');
        }
      } catch (_) {}
      try {
        return new URL(raw || base, base).toString();
      } catch (_) {
        return base;
      }
    }

    window.parent.postMessage({ type: 'kestrel-proxy-navigate', url: base, title: document.title }, '*');

    document.addEventListener('click', function(e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      var href = a.getAttribute('href') || '';
      if (href.startsWith('#') || href.startsWith('javascript:')) return;
      if (a.target === '_blank') a.removeAttribute('target');
      if (!href.startsWith(prefix)) {
        var proxied = toProxiedUrl(href);
        if (proxied && proxied.startsWith(prefix)) {
          e.preventDefault();
          window.location.href = proxied;
        }
      }
    }, true);

    // Prevent GET <form> submissions from erasing the ?url= query param
    document.addEventListener('submit', function(e) {
      var form = e.target;
      if (!form || form.tagName !== 'FORM') return;
      var method = (form.getAttribute('method') || 'get').toLowerCase();
      var rawAction = form.getAttribute('action') || base;
      var targetAction = unwrapTarget(rawAction);
      if (method === 'get') {
        e.preventDefault();
        try {
          var targetUrl = new URL(targetAction, base);
          var fd = new FormData(form);
          fd.forEach(function(value, key) {
            if (typeof value === 'string') {
              targetUrl.searchParams.set(key, value);
            }
          });
          window.location.href = prefix + encodeURIComponent(targetUrl.toString());
        } catch (_) {}
      }
    }, true);

    // Keep dynamically assigned img/script/link/iframe icons & assets routed through /api/proxy
    try {
      var origSetAttr = Element.prototype.setAttribute;
      Element.prototype.setAttribute = function(name, value) {
        if (
          typeof name === 'string' &&
          typeof value === 'string' &&
          !this.hasAttribute('data-no-proxy')
        ) {
          var lower = name.toLowerCase();
          if (lower === 'src' || lower === 'href' || lower === 'xlink:href' || lower === 'poster') {
            value = toProxiedUrl(value);
          }
        }
        return origSetAttr.call(this, name, value);
      };
    } catch (_) {}

    function wrapUrlSetter(Ctor, prop) {
      try {
        if (!Ctor || !Ctor.prototype) return;
        var desc = Object.getOwnPropertyDescriptor(Ctor.prototype, prop);
        if (!desc || typeof desc.set !== 'function' || !desc.configurable) return;
        var origSet = desc.set;
        Object.defineProperty(Ctor.prototype, prop, {
          configurable: true,
          enumerable: desc.enumerable,
          get: desc.get,
          set: function(val) {
            if (typeof val === 'string' && !(this.hasAttribute && this.hasAttribute('data-no-proxy'))) {
              val = toProxiedUrl(val);
            }
            return origSet.call(this, val);
          }
        });
      } catch (_) {}
    }

    wrapUrlSetter(window.HTMLImageElement, 'src');
    wrapUrlSetter(window.HTMLScriptElement, 'src');
    wrapUrlSetter(window.HTMLLinkElement, 'href');
    wrapUrlSetter(window.HTMLSourceElement, 'src');

    if (typeof window.fetch === 'function') {
      var origFetch = window.fetch.bind(window);
      window.fetch = function(input, init) {
        if (typeof input === 'string') {
          input = toProxiedUrl(input);
        } else if (input && typeof input.url === 'string') {
          var nextUrl = toProxiedUrl(input.url);
          if (nextUrl !== input.url) {
            input = new Request(nextUrl, input);
          }
        }
        return origFetch(input, init);
      };
    }

    if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
      var origOpen = window.XMLHttpRequest.prototype.open;
      window.XMLHttpRequest.prototype.open = function(method, url) {
        var args = Array.prototype.slice.call(arguments);
        if (typeof url === 'string') {
          args[1] = toProxiedUrl(url);
        }
        return origOpen.apply(this, args);
      };
    }

    var origWindowOpen = window.open;
    window.open = function(url, target, features) {
      if (typeof url === 'string' && url) {
        var proxied = toProxiedUrl(url);
        if (proxied && proxied.startsWith(prefix)) {
          window.location.href = proxied;
          return window;
        }
      }
      return origWindowOpen ? origWindowOpen.call(window, url, target, features) : null;
    };
  } catch (_) {}
})();
</script>`;

  if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, `${bridgeScript}</head>`);
  } else if (/<\/body>/i.test(out)) {
    out = out.replace(/<\/body>/i, `${bridgeScript}</body>`);
  } else {
    out = `${bridgeScript}${out}`;
  }

  return out;
}
