export interface YouTubeVideoItem {
  id: string;
  title: string;
  author: string;
  views?: string;
  duration?: string;
  thumbnail: string;
}

/**
 * Extracts a 11-character YouTube video ID from watch, shorts, embed, live, or youtu.be URLs.
 */
export function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  if (host === 'youtu.be') {
    const seg = url.pathname.replace(/^\/+/, '').split('/')[0];
    return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
  }

  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') {
    return null;
  }

  if (url.pathname === '/watch') {
    const v = url.searchParams.get('v')?.trim() || '';
    return /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
  }

  const pathMatch = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
  return pathMatch ? pathMatch[1] : null;
}

function readRunsText(obj: unknown): string {
  if (!obj || typeof obj !== 'object') return '';
  const rec = obj as Record<string, unknown>;
  if (typeof rec.simpleText === 'string') return rec.simpleText;
  if (Array.isArray(rec.runs)) {
    return rec.runs
      .map((r) => (r && typeof r === 'object' && typeof (r as { text?: unknown }).text === 'string' ? (r as { text: string }).text : ''))
      .join('');
  }
  return '';
}

function pickThumbnail(obj: unknown, videoId: string): string {
  if (obj && typeof obj === 'object') {
    const thumbs = (obj as { thumbnails?: Array<{ url?: string }> }).thumbnails;
    if (Array.isArray(thumbs) && thumbs.length > 0) {
      const last = thumbs[thumbs.length - 1]?.url;
      if (typeof last === 'string' && last.startsWith('http')) {
        return last;
      }
    }
  }
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * Parses video cards (home, search results, or related videos) out of YouTube's `ytInitialData` JSON blob.
 */
export function parseYouTubeInitialDataVideos(html: string, limit = 24): YouTubeVideoItem[] {
  const match =
    html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/) ||
    html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);

  if (!match) return [];

  let data: unknown;
  try {
    data = JSON.parse(match[1]);
  } catch {
    return [];
  }

  const seen = new Set<string>();
  const videos: YouTubeVideoItem[] = [];

  const pushVideo = (v: Record<string, unknown>) => {
    const id = typeof v.videoId === 'string' ? v.videoId : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(id) || seen.has(id)) return;
    const title = readRunsText(v.title);
    if (!title) return;
    seen.add(id);

    const author =
      readRunsText(v.ownerText) ||
      readRunsText(v.longBylineText) ||
      readRunsText(v.shortBylineText) ||
      'YouTube Creator';
    const views = readRunsText(v.shortViewCountText) || readRunsText(v.viewCountText);
    const duration = readRunsText(v.lengthText);
    const thumbnail = pickThumbnail(v.thumbnail, id);

    videos.push({
      id,
      title,
      author,
      views: views || undefined,
      duration: duration || undefined,
      thumbnail,
    });
  };

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || videos.length >= limit) return;
    if (Array.isArray(node)) {
      for (const item of node) {
        if (videos.length >= limit) break;
        walk(item);
      }
      return;
    }

    const rec = node as Record<string, unknown>;
    if (rec.videoRenderer && typeof rec.videoRenderer === 'object') {
      pushVideo(rec.videoRenderer as Record<string, unknown>);
    }
    if (rec.compactVideoRenderer && typeof rec.compactVideoRenderer === 'object') {
      pushVideo(rec.compactVideoRenderer as Record<string, unknown>);
    }
    if (rec.gridVideoRenderer && typeof rec.gridVideoRenderer === 'object') {
      pushVideo(rec.gridVideoRenderer as Record<string, unknown>);
    }

    for (const val of Object.values(rec)) {
      if (videos.length >= limit) break;
      if (val && typeof val === 'object') {
        walk(val);
      }
    }
  };

  walk(data);
  return videos;
}

export interface YouTubeWatchMetadata {
  title: string;
  author: string;
  views?: string;
  description?: string;
}

export function extractYouTubeWatchMetadata(html: string): YouTubeWatchMetadata | null {
  const playerMatch = html.match(/var\s+ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});<\/script>/);
  if (playerMatch) {
    try {
      const parsed = JSON.parse(playerMatch[1]) as {
        videoDetails?: {
          title?: string;
          author?: string;
          viewCount?: string;
          shortDescription?: string;
        };
      };
      const vd = parsed.videoDetails;
      if (vd?.title) {
        const viewNum = vd.viewCount ? Number(vd.viewCount) : NaN;
        const formattedViews = Number.isFinite(viewNum)
          ? `${viewNum.toLocaleString('en-US')} views`
          : undefined;
        return {
          title: vd.title,
          author: vd.author || 'YouTube Creator',
          views: formattedViews,
          description: vd.shortDescription,
        };
      }
    } catch {
      // fall through to meta tags
    }
  }

  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    return {
      title: titleMatch[1].replace(/\s*-\s*YouTube\s*$/i, '').trim() || 'YouTube Video',
      author: 'YouTube Creator',
    };
  }
  return null;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const YOUTUBE_HEADER = (query = '') => `
<header style="position:sticky;top:0;z-index:20;background:#0f0f0f;border-bottom:1px solid #272727;padding:10px 18px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
  <a href="https://www.youtube.com/" style="display:inline-flex;align-items:center;gap:8px;text-decoration:none;color:#f1f1f1;font-weight:700;font-size:17px;letter-spacing:-0.02em;flex-shrink:0;">
    <svg width="28" height="20" viewBox="0 0 28 20" aria-hidden="true">
      <rect width="28" height="20" rx="5" fill="#FF0000"/>
      <polygon points="11,5 20,10 11,15" fill="#FFFFFF"/>
    </svg>
    <span>YouTube</span>
  </a>
  <form action="https://www.youtube.com/results" method="get" style="flex:1;max-width:540px;display:flex;align-items:center;">
    <input
      type="text"
      name="search_query"
      value="${escapeHtml(query)}"
      placeholder="Search YouTube"
      style="flex:1;min-width:0;height:38px;padding:0 16px;border-radius:999px 0 0 999px;border:1px solid #303030;background:#121212;color:#f1f1f1;font-size:14px;outline:none;"
    />
    <button
      type="submit"
      aria-label="Search YouTube"
      style="height:38px;padding:0 18px;border-radius:0 999px 999px 0;border:1px solid #303030;border-left:0;background:#222222;color:#f1f1f1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <circle cx="11" cy="11" r="7"/>
        <path d="m20 20-3.5-3.5"/>
      </svg>
    </button>
  </form>
</header>`;

export function renderYouTubeHomeOrSearchHtml(options: {
  query?: string;
  videos: YouTubeVideoItem[];
}): string {
  const { query = '', videos } = options;

  const cards =
    videos.length === 0
      ? `<div style="padding:40px 20px;border:1px solid #272727;border-radius:14px;background:#181818;text-align:center;color:#aaaaaa;">
          <p style="margin:0 0 8px;font-size:15px;font-weight:600;color:#f1f1f1;">No videos matched your search</p>
          <p style="margin:0;font-size:13px;">Try searching for a video title, creator, or topic above.</p>
        </div>`
      : videos
          .map(
            (v) => `
      <a href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" style="text-decoration:none;color:inherit;display:flex;flex-direction:column;gap:10px;">
        <div style="position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#202020;">
          <img src="${escapeHtml(v.thumbnail)}" alt="${escapeHtml(v.title)}" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block;" />
          ${
            v.duration
              ? `<span style="position:absolute;right:8px;bottom:8px;padding:2px 6px;border-radius:4px;background:rgba(0,0,0,0.82);color:#fff;font-size:11px;font-weight:600;font-variant-numeric:tabular-nums;">${escapeHtml(v.duration)}</span>`
              : ''
          }
        </div>
        <div style="min-width:0;">
          <div style="font-size:14px;font-weight:600;line-height:1.35;color:#f1f1f1;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtml(
            v.title
          )}</div>
          <div style="margin-top:4px;font-size:12px;color:#aaaaaa;">${escapeHtml(v.author)}${
              v.views ? ` · ${escapeHtml(v.views)}` : ''
            }</div>
        </div>
      </a>`
          )
          .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${query ? `${escapeHtml(query)} - YouTube` : 'YouTube'}</title>
</head>
<body style="margin:0;background:#0f0f0f;color:#f1f1f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  ${YOUTUBE_HEADER(query)}
  <main style="max-width:1280px;margin:0 auto;padding:20px 18px 40px;">
    ${
      query
        ? `<div style="margin-bottom:16px;font-size:13px;color:#aaaaaa;">Results for <strong style="color:#f1f1f1;">${escapeHtml(
            query
          )}</strong></div>`
        : `<div style="margin-bottom:16px;font-size:13px;color:#aaaaaa;">Recommended &amp; Trending Videos</div>`
    }
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:20px 16px;">
      ${cards}
    </div>
  </main>
</body>
</html>`;
}

export function renderYouTubeWatchHtml(options: {
  videoId: string;
  title: string;
  author: string;
  views?: string;
  description?: string;
  streamUrl?: string | null;
  relatedVideos: YouTubeVideoItem[];
}): string {
  const { videoId, title, author, views, description, streamUrl, relatedVideos } = options;
  const embedSrc = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    videoId
  )}?autoplay=1&rel=0&modestbranding=1`;

  const hasDirectStream = Boolean(streamUrl);

  const playerMarkup = hasDirectStream
    ? `
      <video
        id="kestrel-yt-video"
        controls
        autoplay
        playsinline
        preload="metadata"
        src="${escapeHtml(streamUrl!)}"
        style="width:100%;height:100%;display:block;background:#000;"
      ></video>
      <iframe
        id="kestrel-yt-embed"
        data-no-proxy="1"
        title="${escapeHtml(title)}"
        referrerpolicy="strict-origin-when-cross-origin"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        style="display:none;width:100%;height:100%;border:0;"
      ></iframe>`
    : `
      <div id="kestrel-yt-loading" style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#09090b;color:#d4d4d8;font-size:13px;z-index:1;">
        <span>Loading video player...</span>
      </div>
      <iframe
        id="kestrel-yt-embed"
        data-no-proxy="1"
        data-embed-src="${escapeHtml(embedSrc)}"
        title="${escapeHtml(title)}"
        referrerpolicy="strict-origin-when-cross-origin"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        style="position:relative;z-index:2;width:100%;height:100%;border:0;display:block;background:transparent;"
      ></iframe>`;

  const relatedHtml = relatedVideos
    .map(
      (v) => `
    <a href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" style="display:flex;gap:10px;text-decoration:none;color:inherit;align-items:flex-start;">
      <div style="position:relative;width:148px;aspect-ratio:16/9;border-radius:8px;overflow:hidden;background:#202020;flex-shrink:0;">
        <img src="${escapeHtml(v.thumbnail)}" alt="${escapeHtml(v.title)}" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block;" />
        ${
          v.duration
            ? `<span style="position:absolute;right:5px;bottom:5px;padding:1px 5px;border-radius:3px;background:rgba(0,0,0,0.82);color:#fff;font-size:10px;font-weight:600;">${escapeHtml(v.duration)}</span>`
            : ''
        }
      </div>
      <div style="min-width:0;">
        <div style="font-size:13px;font-weight:600;line-height:1.3;color:#f1f1f1;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtml(
          v.title
        )}</div>
        <div style="margin-top:4px;font-size:11px;color:#aaaaaa;">${escapeHtml(v.author)}</div>
        ${v.views ? `<div style="font-size:11px;color:#888888;">${escapeHtml(v.views)}</div>` : ''}
      </div>
    </a>`
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(title)} - YouTube</title>
</head>
<body style="margin:0;background:#0f0f0f;color:#f1f1f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  ${YOUTUBE_HEADER('')}
  <main style="max-width:1360px;margin:0 auto;padding:18px;display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start;">
    <div style="flex:1 1 640px;min-width:0;">
      <div style="position:relative;width:100%;aspect-ratio:16/9;border-radius:14px;overflow:hidden;background:#000;box-shadow:0 8px 30px rgba(0,0,0,0.5);">
        ${playerMarkup}
      </div>

      <div style="margin-top:14px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
        <div>
          <h1 style="margin:0;font-size:19px;font-weight:700;line-height:1.3;color:#f1f1f1;">${escapeHtml(
            title
          )}</h1>
          <div style="margin-top:6px;font-size:13px;color:#aaaaaa;">
            <strong style="color:#f1f1f1;font-weight:600;">${escapeHtml(author)}</strong>${
    views ? ` · ${escapeHtml(views)}` : ''
  }
          </div>
        </div>
        ${
          hasDirectStream
            ? `<div style="display:flex;gap:8px;">
                <button type="button" id="btn-stream-mode" style="padding:7px 12px;border-radius:999px;border:1px solid #3f3f3f;background:#f1f1f1;color:#0f0f0f;font-size:12px;font-weight:600;cursor:pointer;">Proxy Stream</button>
                <button type="button" id="btn-embed-mode" style="padding:7px 12px;border-radius:999px;border:1px solid #3f3f3f;background:#222222;color:#f1f1f1;font-size:12px;font-weight:600;cursor:pointer;">Embed Player</button>
              </div>`
            : `<span style="padding:5px 10px;border-radius:999px;background:#222222;border:1px solid #303030;font-size:11px;color:#aaaaaa;">Privacy Embed Player</span>`
        }
      </div>

      ${
        description
          ? `<div style="margin-top:14px;padding:12px 14px;border-radius:12px;background:#181818;font-size:13px;line-height:1.5;color:#d4d4d4;white-space:pre-line;max-height:180px;overflow-y:auto;">${escapeHtml(
              description
            )}</div>`
          : ''
      }
    </div>

    <aside style="flex:0 1 360px;width:100%;display:flex;flex-direction:column;gap:12px;">
      <div style="font-size:14px;font-weight:700;color:#f1f1f1;">Up Next</div>
      ${relatedHtml || '<div style="font-size:13px;color:#888888;">Search above to browse more videos.</div>'}
    </aside>
  </main>
  <script>
    (function() {
      var video = document.getElementById('kestrel-yt-video');
      var embed = document.getElementById('kestrel-yt-embed');
      var loading = document.getElementById('kestrel-yt-loading');
      var btnStream = document.getElementById('btn-stream-mode');
      var btnEmbed = document.getElementById('btn-embed-mode');
      var embedUrl = ${JSON.stringify(embedSrc)};

      if (embed) {
        embed.addEventListener('load', function() {
          if (loading) loading.style.display = 'none';
        });
        if (!video && embed.getAttribute('data-embed-src')) {
          setTimeout(function() {
            if (!embed.src) {
              embed.src = embedUrl;
            }
          }, 0);
          setTimeout(function() {
            if (loading && loading.style.display !== 'none') {
              loading.innerHTML = '<span>Video player blocked or slow on this network.</span>';
            }
          }, 8000);
        }
      }

      if (btnEmbed && btnStream && video && embed) {
        btnEmbed.addEventListener('click', function() {
          video.pause();
          video.style.display = 'none';
          if (!embed.src) embed.src = embedUrl;
          embed.style.display = 'block';
          btnEmbed.style.background = '#f1f1f1';
          btnEmbed.style.color = '#0f0f0f';
          btnStream.style.background = '#222222';
          btnStream.style.color = '#f1f1f1';
        });
        btnStream.addEventListener('click', function() {
          embed.style.display = 'none';
          video.style.display = 'block';
          video.play().catch(function(){});
          btnStream.style.background = '#f1f1f1';
          btnStream.style.color = '#0f0f0f';
          btnEmbed.style.background = '#222222';
          btnEmbed.style.color = '#f1f1f1';
        });
      }
    })();
  </script>
</body>
</html>`;
}
