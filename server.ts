import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import express from 'express';
import dotenv from 'dotenv';
import {
  GameStore,
  HTML_SIGNATURE_RE,
  MAX_UPLOAD_BYTES,
  validateUploadMetadata,
} from './src/server/gameStore';
import {
  resolveAndCacheUploadedCover,
  searchOnlineCoverCandidates,
} from './src/server/coverFetcher';
import { CHUNK_MAX_BYTES, ChunkedUploadManager } from './src/server/uploadSessions';
import { GnMathCatalog } from './src/server/gnMathCatalog';
import { verifyFirebaseOwnerRequest } from './src/server/firebaseAuth';
import { buildSiteSourceZip } from './src/server/siteExport';
import {
  extractProxyTargetFromReferer,
  isRestrictedHost,
  normalizeSearchOrUrl,
  parseBingHtml,
  parseDuckDuckGoHtml,
  renderProxyGoogleHomeHtml,
  renderProxySerpHtml,
  rewriteProxiedHtml,
  validateProxyTargetUrl,
} from './src/server/proxyUtils';
import {
  extractYouTubeVideoId,
  parseYouTubeInitialDataVideos,
  renderYouTubeHomeOrSearchHtml,
  renderYouTubeWatchHtml,
} from './src/server/youtubeUtils';
import type { SearchResult } from './src/types';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
const gameStore = new GameStore();
const gnMathCatalog = new GnMathCatalog();
const uploadManager = new ChunkedUploadManager(gameStore.getUploadsDir());

function decodeUploadHeader(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

app.disable('x-powered-by');

// Stream raw .html uploads up to 600 MB directly to disk before JSON body parsing (owner-only)
app.post('/api/games/upload', async (req, res) => {
  const authCheck = await verifyFirebaseOwnerRequest(req.headers.authorization);
  if (!authCheck.ok) {
    req.resume();
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const meta = validateUploadMetadata({
    title: decodeUploadHeader(req.headers['x-game-title']),
    category: decodeUploadHeader(req.headers['x-game-category']),
    description: decodeUploadHeader(req.headers['x-game-description']),
    controls: decodeUploadHeader(req.headers['x-game-controls']),
  });
  if (!meta.ok) {
    req.resume();
    res.status(400).json({ error: meta.error });
    return;
  }

  const declaredLength = Number(req.headers['content-length']);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_UPLOAD_BYTES) {
    req.resume();
    res.status(413).json({ error: 'HTML file exceeds the 600 MB limit.' });
    return;
  }

  const tempFilePath = path.join(
    gameStore.getUploadsDir(),
    `.tmp-${crypto.randomBytes(8).toString('hex')}.html`
  );
  const writeStream = fs.createWriteStream(tempFilePath);
  const headChunks: Buffer[] = [];
  let headBytes = 0;
  let receivedBytes = 0;
  let settled = false;

  const cleanupTemp = () => {
    try {
      if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);
    } catch {
      // ignore cleanup failure
    }
  };

  const failUpload = (status: number, error: string) => {
    if (settled) return;
    settled = true;
    req.unpipe(writeStream);
    writeStream.destroy();
    cleanupTemp();
    if (!res.headersSent) {
      res.status(status).json({ error });
    }
  };

  req.on('aborted', () => {
    failUpload(499, 'Upload aborted.');
  });

  req.on('error', () => {
    failUpload(400, 'Upload stream interrupted.');
  });

  writeStream.on('error', () => {
    failUpload(500, 'Failed to write uploaded game to disk.');
  });

  req.on('data', (chunk: Buffer) => {
    if (settled) return;
    receivedBytes += chunk.length;
    if (receivedBytes > MAX_UPLOAD_BYTES) {
      failUpload(413, 'HTML file exceeds the 600 MB limit.');
      req.destroy();
      return;
    }
    if (headBytes < 32768) {
      const slice = chunk.subarray(0, 32768 - headBytes);
      headChunks.push(slice);
      headBytes += slice.length;
    }
    const ok = writeStream.write(chunk);
    if (!ok) {
      req.pause();
    }
  });

  writeStream.on('drain', () => {
    if (!settled) req.resume();
  });

  req.on('end', () => {
    if (settled) return;
    writeStream.end();
  });

  const preferredCoverUrl = decodeUploadHeader(req.headers['x-game-cover-url']).trim();
  const coverMode = decodeUploadHeader(req.headers['x-game-cover-mode']).trim().toLowerCase();

  writeStream.on('finish', async () => {
    if (settled) return;
    settled = true;

    if (receivedBytes === 0) {
      cleanupTemp();
      res.status(400).json({ error: 'HTML game content is required.' });
      return;
    }

    const headSample = Buffer.concat(headChunks).toString('utf8');
    if (!HTML_SIGNATURE_RE.test(headSample)) {
      cleanupTemp();
      res.status(400).json({ error: 'File does not appear to contain valid HTML content.' });
      return;
    }

    const result = gameStore.registerUploadedGameFile({
      title: meta.title,
      category: meta.category,
      description: meta.description,
      controls: meta.controls,
      tempFilePath,
      sizeBytes: receivedBytes,
    });

    if (!result.ok) {
      cleanupTemp();
      res.status(400).json({ error: result.error });
      return;
    }

    let finalGame = result.game;
    if (coverMode !== 'none') {
      try {
        const cachedCover = await resolveAndCacheUploadedCover({
          title: meta.title,
          gameId: result.game.id,
          coversDir: gameStore.getUploadCoversDir(),
          preferredUrl: preferredCoverUrl || null,
          gnMathCatalog,
        });
        if (cachedCover) {
          finalGame =
            gameStore.setUploadedGameCover(result.game.id, cachedCover) ?? finalGame;
        }
      } catch {
        // Fallback cleanly to geometric artwork if online cover lookup fails
      }
    }

    res.status(201).json({ game: finalGame });
  });
});

// Receive a binary chunk (<= 16 MB) for a chunked upload session before JSON parsing (owner-only)
app.post('/api/games/upload/:uploadId/chunk', async (req, res) => {
  const authCheck = await verifyFirebaseOwnerRequest(req.headers.authorization);
  if (!authCheck.ok) {
    req.resume();
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const uploadId = req.params.uploadId;
  const offset = Number(req.headers['x-chunk-offset']);
  if (!Number.isFinite(offset) || offset < 0) {
    req.resume();
    res.status(400).json({ error: 'Invalid chunk offset header.' });
    return;
  }

  const declaredLen = Number(req.headers['content-length']);
  if (Number.isFinite(declaredLen) && declaredLen > CHUNK_MAX_BYTES) {
    req.resume();
    res.status(413).json({ error: 'Upload chunk exceeds maximum allowed chunk size.' });
    return;
  }

  const chunks: Buffer[] = [];
  let total = 0;
  let aborted = false;

  req.on('data', (buf: Buffer) => {
    if (aborted) return;
    total += buf.length;
    if (total > CHUNK_MAX_BYTES) {
      aborted = true;
      req.destroy();
      if (!res.headersSent) {
        res.status(413).json({ error: 'Upload chunk exceeds maximum allowed chunk size.' });
      }
      return;
    }
    chunks.push(buf);
  });

  req.on('error', () => {
    if (!aborted && !res.headersSent) {
      aborted = true;
      res.status(400).json({ error: 'Chunk stream interrupted.' });
    }
  });

  req.on('end', () => {
    if (aborted) return;
    const result = uploadManager.appendChunk(
      uploadId,
      authCheck.uid,
      offset,
      Buffer.concat(chunks)
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, receivedBytes: result.receivedBytes });
  });
});

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Initialize a chunked upload session for files up to 600 MB (owner-only)
app.post('/api/games/upload/start', async (req, res) => {
  const authCheck = await verifyFirebaseOwnerRequest(req.headers.authorization);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const { title, category, description, controls, coverUrl, coverMode, totalBytes } = req.body ?? {};
  const result = uploadManager.createSession({
    ownerUid: authCheck.uid,
    title: typeof title === 'string' ? title : '',
    category: typeof category === 'string' ? category : undefined,
    description: typeof description === 'string' ? description : undefined,
    controls: typeof controls === 'string' ? controls : undefined,
    coverUrl: typeof coverUrl === 'string' ? coverUrl : undefined,
    coverMode: typeof coverMode === 'string' ? coverMode : undefined,
    totalBytes: typeof totalBytes === 'number' ? totalBytes : Number(totalBytes),
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  res.status(201).json({
    uploadId: result.session.id,
    maxBytes: MAX_UPLOAD_BYTES,
  });
});

// Finalize a chunked upload session, register the game, and fetch cover art (owner-only)
app.post('/api/games/upload/:uploadId/finish', async (req, res) => {
  const authCheck = await verifyFirebaseOwnerRequest(req.headers.authorization);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const finalized = uploadManager.finalizeSession(req.params.uploadId, authCheck.uid);
  if (!finalized.ok) {
    res.status(finalized.status).json({ error: finalized.error });
    return;
  }

  const session = finalized.session;
  const registered = gameStore.registerUploadedGameFile({
    title: session.title,
    category: session.category,
    description: session.description,
    controls: session.controls,
    tempFilePath: session.tempFilePath,
    sizeBytes: session.receivedBytes,
  });

  if (!registered.ok) {
    try {
      if (fs.existsSync(session.tempFilePath)) fs.unlinkSync(session.tempFilePath);
    } catch {
      // ignore
    }
    res.status(400).json({ error: registered.error });
    return;
  }

  let finalGame = registered.game;
  if (session.coverMode !== 'none') {
    try {
      const cachedCover = await resolveAndCacheUploadedCover({
        title: session.title,
        gameId: registered.game.id,
        coversDir: gameStore.getUploadCoversDir(),
        preferredUrl: session.coverUrl || null,
        gnMathCatalog,
      });
      if (cachedCover) {
        finalGame =
          gameStore.setUploadedGameCover(registered.game.id, cachedCover) ?? finalGame;
      }
    } catch {
      // Fallback cleanly to geometric artwork
    }
  }

  res.status(201).json({ game: finalGame });
});

// Abort/clean up a chunked upload session (owner-only)
app.delete('/api/games/upload/:uploadId', async (req, res) => {
  const authCheck = await verifyFirebaseOwnerRequest(req.headers.authorization);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }
  uploadManager.abortSession(req.params.uploadId);
  res.json({ ok: true });
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Download full site source archive as a .zip (owner-only)
app.get('/api/export/site.zip', async (req, res) => {
  const authCheck = await verifyFirebaseOwnerRequest(req.headers.authorization);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  try {
    const { buffer } = buildSiteSourceZip(process.cwd());
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="umbreons-arcade-site.zip"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  } catch {
    res.status(500).json({ error: 'Failed to assemble site ZIP archive.' });
  }
});

// List uploaded, featured built-in, featured gn-math, built-in, and gn-math/html catalog games
app.get('/api/games', async (_req, res) => {
  const localGames = gameStore.listGames();
  const uploaded = localGames.filter((g) => g.source === 'uploaded');
  const featuredBuiltins = localGames.filter((g) => g.source === 'builtin' && g.featured);
  const otherBuiltins = localGames.filter((g) => g.source === 'builtin' && !g.featured);
  const gnGames = await gnMathCatalog.listGames();
  const featuredGn = gnGames.filter((g) => g.featured);
  const otherGn = gnGames.filter((g) => !g.featured);
  res.json({
    games: [...uploaded, ...featuredBuiltins, ...featuredGn, ...otherBuiltins, ...otherGn],
  });
});

// Search online cover art candidates for an uploaded game title (owner-only)
app.get('/api/games/cover-search', async (req, res) => {
  const authCheck = await verifyFirebaseOwnerRequest(req.headers.authorization);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!query) {
    res.json({ candidates: [] });
    return;
  }

  const gnMathGames = await gnMathCatalog.listGames().catch(() => []);
  const rawCandidates = await searchOnlineCoverCandidates(query, {
    gnMathGames,
    limit: 8,
  });

  const candidates = rawCandidates.map((c) => ({
    url: c.url,
    source: c.source,
    previewUrl: c.url.startsWith('/api/')
      ? c.url
      : `/api/proxy?url=${encodeURIComponent(c.url)}`,
  }));

  res.json({ candidates });
});

// Upload a new HTML5 game (owner-only)
app.post('/api/games', async (req, res) => {
  const authCheck = await verifyFirebaseOwnerRequest(req.headers.authorization);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const { title, category, description, controls, html, coverUrl, coverMode } = req.body ?? {};
  const result = gameStore.addUploadedGame({
    title: typeof title === 'string' ? title : '',
    category: typeof category === 'string' ? category : undefined,
    description: typeof description === 'string' ? description : undefined,
    controls: typeof controls === 'string' ? controls : undefined,
    html: typeof html === 'string' ? html : '',
  });

  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  let finalGame = result.game;
  const preferredUrl = typeof coverUrl === 'string' ? coverUrl.trim() : '';
  const skipCover = typeof coverMode === 'string' && coverMode.toLowerCase() === 'none';

  if (!skipCover) {
    try {
      const cachedCover = await resolveAndCacheUploadedCover({
        title: result.game.title,
        gameId: result.game.id,
        coversDir: gameStore.getUploadCoversDir(),
        preferredUrl: preferredUrl || null,
        gnMathCatalog,
      });
      if (cachedCover) {
        finalGame =
          gameStore.setUploadedGameCover(result.game.id, cachedCover) ?? finalGame;
      }
    } catch {
      // Fallback cleanly to geometric artwork if online cover lookup fails
    }
  }

  res.status(201).json({ game: finalGame });
});

// Delete a user-uploaded game (owner-only)
app.delete('/api/games/:id', async (req, res) => {
  const authCheck = await verifyFirebaseOwnerRequest(req.headers.authorization);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const deleted = gameStore.deleteUploadedGame(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Uploaded game not found or cannot be deleted.' });
    return;
  }
  res.json({ ok: true });
});

// Serve cached online cover images for owner-uploaded games
app.get('/api/uploads/cover/:file', (req, res) => {
  const asset = gameStore.getUploadedCoverAsset(req.params.file);
  if (!asset) {
    res.status(404).send('Cover not found.');
    return;
  }
  res.setHeader('Content-Type', asset.contentType);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(asset.buffer);
});

// Proxy & disk-cache cover art from gn-math/covers
app.get('/api/gnmath/cover/:file', async (req, res) => {
  const asset = await gnMathCatalog.getCoverAsset(req.params.file);
  if (!asset) {
    res.status(404).send('Cover not found.');
    return;
  }
  res.setHeader('Content-Type', asset.contentType);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(asset.buffer);
});

// Serve playable HTML5 game inline (streams large uploaded files directly from disk)
app.get('/api/games/:id/play', async (req, res) => {
  const uploadedFile = gameStore.getGameFileInfo(req.params.id);
  if (uploadedFile) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.sendFile(uploadedFile.filePath);
    return;
  }

  const found =
    gameStore.getGameHtml(req.params.id) ?? (await gnMathCatalog.getGameHtml(req.params.id));
  if (!found) {
    res.status(404).send('Game not found.');
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(found.html);
});

// Download standalone .html game file (streams large uploaded files directly from disk)
app.get('/api/games/:id/download', async (req, res) => {
  const uploadedFile = gameStore.getGameFileInfo(req.params.id);
  if (uploadedFile) {
    const filename = `${uploadedFile.item.slug}.html`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.sendFile(uploadedFile.filePath);
    return;
  }

  const found =
    gameStore.getGameHtml(req.params.id) ?? (await gnMathCatalog.getGameHtml(req.params.id));
  if (!found) {
    res.status(404).json({ error: 'Game not found.' });
    return;
  }
  const filename = `${found.item.slug}.html`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(found.html);
});

async function runWebSearch(rawQuery: string): Promise<{ engine: string; results: SearchResult[] }> {
  let results: SearchResult[] = [];
  let engine = 'DuckDuckGo Proxy';

  try {
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(rawQuery)}&kl=us-en`;
    const response = await fetch(ddgUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(6500),
    });

    if (response.ok) {
      const html = await response.text();
      results = parseDuckDuckGoHtml(html);
    }
  } catch {
    // Fallback handled below
  }

  // Tier 2 fallback: Bing web search (resilient when DuckDuckGo challenges cloud IPs)
  if (results.length === 0) {
    try {
      engine = 'Bing Web Proxy';
      const bingUrl = `https://www.bing.com/search?q=${encodeURIComponent(rawQuery)}&setlang=en-US&cc=US`;
      const bingResp = await fetch(bingUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(7000),
      });
      if (bingResp.ok) {
        const bingHtml = await bingResp.text();
        results = parseBingHtml(bingHtml);
      }
    } catch {
      // Fallback handled below
    }
  }

  // Tier 3 fallback: Wikipedia OpenSearch
  if (results.length === 0) {
    try {
      engine = 'Wikipedia Knowledge Proxy';
      const wikiUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        rawQuery
      )}&limit=10&namespace=0&format=json`;
      const wikiResp = await fetch(wikiUrl, {
        headers: { 'User-Agent': 'KestrelPortal/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (wikiResp.ok) {
        const data = (await wikiResp.json()) as [string, string[], string[], string[]];
        const titles = data[1] || [];
        const descriptions = data[2] || [];
        const links = data[3] || [];
        results = titles
          .map((title, idx) => ({
            title,
            url: links[idx] || '',
            displayUrl: (links[idx] || '').replace(/^https?:\/\//i, ''),
            snippet: descriptions[idx] || `Encyclopedia entry for ${title}.`,
          }))
          .filter((r) => Boolean(r.url));
      }
    } catch {
      // ignore fallback failure
    }
  }

  return { engine, results };
}

// Proxy search engine endpoint
app.get('/api/search', async (req, res) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!rawQuery) {
    res.status(400).json({ error: 'Search query is required.' });
    return;
  }

  const normalized = normalizeSearchOrUrl(rawQuery);
  if (normalized.type === 'url') {
    res.json({
      query: rawQuery,
      engine: 'Direct URL',
      directUrl: normalized.value,
      results: [
        {
          title: normalized.value,
          url: normalized.value,
          displayUrl: normalized.value.replace(/^https?:\/\//i, ''),
          snippet: 'Open this address directly inside the built-in proxy viewport.',
        },
      ],
    });
    return;
  }

  const { engine, results } = await runWebSearch(rawQuery);

  res.json({
    query: rawQuery,
    engine,
    results,
  });
});

const faviconCache = new Map<string, { contentType: string; data: Buffer }>();
const YT_CONSENT_COOKIE = 'SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg; PREF=hl=en&gl=US';

async function resolveYouTubeDirectStream(videoId: string): Promise<{
  streamUrl: string | null;
  title?: string;
  author?: string;
  description?: string;
  views?: string;
}> {
  try {
    const resp = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent':
          'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: 'ANDROID_VR',
            clientVersion: '1.56.21',
            androidSdkVersion: 32,
            hl: 'en',
            gl: 'US',
          },
        },
      }),
      signal: AbortSignal.timeout(4500),
    });

    if (!resp.ok) return { streamUrl: null };
    const data = (await resp.json()) as {
      playabilityStatus?: { status?: string };
      streamingData?: { formats?: Array<{ url?: string; mimeType?: string }> };
      videoDetails?: {
        title?: string;
        author?: string;
        shortDescription?: string;
        viewCount?: string;
      };
    };

    const rawFormat =
      data.streamingData?.formats?.find((f) => f.url && f.mimeType?.includes('video/mp4')) ||
      data.streamingData?.formats?.find((f) => Boolean(f.url));

    let streamUrl: string | null = null;
    if (data.playabilityStatus?.status === 'OK' && rawFormat?.url) {
      streamUrl = `/api/proxy?url=${encodeURIComponent(rawFormat.url)}`;
    }

    const viewNum = data.videoDetails?.viewCount ? Number(data.videoDetails.viewCount) : NaN;
    return {
      streamUrl,
      title: data.videoDetails?.title,
      author: data.videoDetails?.author,
      description: data.videoDetails?.shortDescription,
      views: Number.isFinite(viewNum) ? `${viewNum.toLocaleString('en-US')} views` : undefined,
    };
  } catch {
    return { streamUrl: null };
  }
}

// Site favicon proxy with memory caching for Chrome Proxy tabs, bookmarks, and SERP cards
app.get('/api/favicon', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const rawDomain = typeof req.query.domain === 'string' ? req.query.domain.trim() : '';

  let hostname = '';
  if (rawUrl) {
    const check = validateProxyTargetUrl(rawUrl);
    if (check.ok) hostname = check.url.hostname.toLowerCase();
  } else if (rawDomain) {
    const check = validateProxyTargetUrl(rawDomain);
    if (check.ok) hostname = check.url.hostname.toLowerCase();
  }

  if (!hostname || isRestrictedHost(hostname)) {
    res.status(404).end();
    return;
  }

  const cached = faviconCache.get(hostname);
  if (cached) {
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(cached.data);
    return;
  }

  const candidates = [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`,
    `https://${hostname}/favicon.ico`,
  ];

  for (const candidate of candidates) {
    try {
      const upstream = await fetch(candidate, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(4000),
      });
      if (!upstream.ok) continue;
      const contentType = upstream.headers.get('content-type') || 'image/png';
      if (!contentType.startsWith('image/')) continue;
      const data = Buffer.from(await upstream.arrayBuffer());
      if (data.length === 0) continue;

      if (faviconCache.size >= 300) {
        const firstKey = faviconCache.keys().next().value;
        if (firstKey) faviconCache.delete(firstKey);
      }
      faviconCache.set(hostname, { contentType, data });
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(data);
      return;
    } catch {
      // try next candidate
    }
  }

  res.status(404).end();
});

// Web proxy endpoint (supports GET and POST form submissions)
app.all('/api/proxy', async (req, res) => {
  const refererTarget = extractProxyTargetFromReferer(
    typeof req.headers.referer === 'string' ? req.headers.referer : undefined
  );

  let rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl && refererTarget) {
    try {
      const target = new URL(refererTarget);
      for (const [k, v] of Object.entries(req.query)) {
        if (k !== 'url' && typeof v === 'string') {
          target.searchParams.set(k, v);
        }
      }
      rawUrl = target.toString();
    } catch {
      // ignore fallback parse error
    }
  }

  const check = validateProxyTargetUrl(rawUrl, refererTarget);
  if (!check.ok) {
    res
      .status(400)
      .send(
        `<body style="font-family:sans-serif;padding:24px;color:#0f172a;background:#f8fafc"><h3>Proxy Blocked</h3><p>${check.error.replace(/</g, '&lt;')}</p></body>`
      );
    return;
  }

  for (const [k, v] of Object.entries(req.query)) {
    if (k !== 'url' && typeof v === 'string') {
      check.url.searchParams.set(k, v);
    }
  }

  try {
    // Resolve hostname to verify it doesn't map to a private/metadata IP
    const resolved = await dns.lookup(check.url.hostname);
    if (isRestrictedHost(resolved.address)) {
      res.status(403).send('Access to private network targets is blocked.');
      return;
    }

    const isGoogleHost = /(^|\.)google\.[a-z.]+$/i.test(check.url.hostname);
    const isGoogleConsent = check.url.hostname.toLowerCase() === 'consent.google.com';
    const isDuckDuckGoHost = /(^|\.)duckduckgo\.com$/i.test(check.url.hostname);
    const cleanHost = check.url.hostname.toLowerCase().replace(/^www\.|^m\./, '');
    const isYouTubeHost =
      cleanHost === 'youtube.com' ||
      cleanHost === 'youtu.be' ||
      cleanHost === 'youtube-nocookie.com';
    const bodyQuery =
      req.body && typeof req.body === 'object' && typeof (req.body as Record<string, unknown>).q === 'string'
        ? ((req.body as Record<string, unknown>).q as string).trim()
        : '';
    const searchQuery = check.url.searchParams.get('q')?.trim() || bodyQuery;

    // Handle YouTube watch/shorts/embed, search, and browse routes cleanly without triggering botguard or loading hangs
    if (isYouTubeHost && req.method === 'GET') {
      const ytHeaders = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: YT_CONSENT_COOKIE,
      };
      const videoId = extractYouTubeVideoId(check.url);
      if (videoId) {
        const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
          `https://www.youtube.com/watch?v=${videoId}`
        )}&format=json`;

        const [playerInfo, oembedData] = await Promise.all([
          resolveYouTubeDirectStream(videoId),
          fetch(oembedUrl, { signal: AbortSignal.timeout(3500) })
            .then((r) => (r.ok ? (r.json() as Promise<{ title?: string; author_name?: string }>) : null))
            .catch(() => null),
        ]);

        const resolvedTitle = playerInfo.title || oembedData?.title || 'YouTube Video';
        const resolvedAuthor = playerInfo.author || oembedData?.author_name || 'YouTube Creator';

        // Load clean Up Next recommendations fast via search results
        let relatedVideos: ReturnType<typeof parseYouTubeInitialDataVideos> = [];
        try {
          const recQuery =
            resolvedTitle !== 'YouTube Video'
              ? resolvedTitle
              : 'trending gaming music videos';
          const recResp = await fetch(
            `https://www.youtube.com/results?search_query=${encodeURIComponent(recQuery)}&hl=en&gl=US`,
            { headers: ytHeaders, signal: AbortSignal.timeout(4500) }
          );
          if (recResp.ok) {
            relatedVideos = parseYouTubeInitialDataVideos(await recResp.text(), 14);
          }
        } catch {
          // optional recommendations
        }

        const watchRendered = renderYouTubeWatchHtml({
          videoId,
          title: resolvedTitle,
          author: resolvedAuthor,
          views: playerInfo.views,
          description: playerInfo.description,
          streamUrl: playerInfo.streamUrl,
          relatedVideos: relatedVideos.filter((v) => v.id !== videoId),
        });
        const html = rewriteProxiedHtml(
          watchRendered,
          `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
        );
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
        return;
      }

      const isYouTubePagePath =
        check.url.pathname === '/' ||
        check.url.pathname === '/results' ||
        check.url.pathname === '/shorts' ||
        check.url.pathname.startsWith('/feed') ||
        check.url.pathname.startsWith('/@') ||
        check.url.pathname.startsWith('/channel/') ||
        check.url.pathname.startsWith('/c/') ||
        check.url.pathname.startsWith('/gaming') ||
        check.url.pathname.startsWith('/playlist');

      if (isYouTubePagePath) {
        let ytQuery = check.url.searchParams.get('search_query')?.trim() || '';
        if (!ytQuery && check.url.pathname.startsWith('/@')) {
          ytQuery = check.url.pathname.slice(2).split('/')[0] || '';
        } else if (!ytQuery && check.url.pathname === '/gaming') {
          ytQuery = 'gaming';
        }

        const ytTarget = ytQuery
          ? new URL(`https://www.youtube.com/results?search_query=${encodeURIComponent(ytQuery)}&hl=en&gl=US`)
          : new URL(check.url.toString());
        ytTarget.searchParams.set('hl', 'en');
        ytTarget.searchParams.set('gl', 'US');

        const ytResp = await fetch(ytTarget.toString(), {
          headers: ytHeaders,
          signal: AbortSignal.timeout(6500),
        }).catch(() => null);

        let videos =
          ytResp && ytResp.ok ? parseYouTubeInitialDataVideos(await ytResp.text(), 24) : [];

        if (videos.length === 0) {
          const fallbackQuery = ytQuery || 'trending gaming music videos';
          const fallbackResp = await fetch(
            `https://www.youtube.com/results?search_query=${encodeURIComponent(fallbackQuery)}&hl=en&gl=US`,
            { headers: ytHeaders, signal: AbortSignal.timeout(6500) }
          ).catch(() => null);
          if (fallbackResp && fallbackResp.ok) {
            videos = parseYouTubeInitialDataVideos(await fallbackResp.text(), 24);
          }
        }

        const rendered = renderYouTubeHomeOrSearchHtml({ query: ytQuery, videos });
        const html = rewriteProxiedHtml(rendered, check.url.toString());
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
        return;
      }
    }

    // Google's /search page serves an empty JS-retry challenge to proxies; serve real search results directly
    if (isGoogleHost && check.url.pathname === '/search' && searchQuery) {
      const { engine, results } = await runWebSearch(searchQuery);
      const html = rewriteProxiedHtml(
        renderProxySerpHtml(searchQuery, engine, results),
        check.url.toString()
      );
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
      return;
    }

    // Serve a clean, consent-free Google-compatible homepage to avoid regional consent overlays and 404 /xjs scripts
    if (
      isGoogleConsent ||
      (isGoogleHost && (check.url.pathname === '/' || check.url.pathname === '/webhp') && !searchQuery)
    ) {
      const html = rewriteProxiedHtml(renderProxyGoogleHomeHtml(), 'https://www.google.com/');
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
      return;
    }

    const upstreamHeaders: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      Accept: req.headers.accept || '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
    };

    if (typeof req.headers.range === 'string') {
      upstreamHeaders.Range = req.headers.range;
    }

    if (isGoogleHost || isYouTubeHost) {
      upstreamHeaders.Cookie = YT_CONSENT_COOKIE;
    }

    const controller = new AbortController();
    const connectTimer = setTimeout(() => {
      controller.abort(new DOMException('Upstream request timed out.', 'TimeoutError'));
    }, 15000);

    const onClientClose = () => {
      clearTimeout(connectTimer);
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    res.on('close', onClientClose);

    const fetchOptions: RequestInit = {
      method: req.method === 'POST' ? 'POST' : 'GET',
      headers: upstreamHeaders,
      redirect: 'follow',
      signal: controller.signal,
    };

    if (req.method === 'POST') {
      if (req.is('application/json') && req.body) {
        upstreamHeaders['Content-Type'] = 'application/json';
        fetchOptions.body = JSON.stringify(req.body);
      } else if (req.body && typeof req.body === 'object') {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(req.body as Record<string, unknown>)) {
          if (typeof v === 'string') params.set(k, v);
        }
        upstreamHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
        fetchOptions.body = params.toString();
      }
    }

    let upstream: Response;
    try {
      upstream = await fetch(check.url.toString(), fetchOptions);
    } finally {
      clearTimeout(connectTimer);
    }

    // Validate post-redirect host
    const finalCheck = validateProxyTargetUrl(upstream.url || check.url.toString());
    if (!finalCheck.ok) {
      res.status(403).send('Redirect target blocked.');
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    res.status(upstream.status);
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Proxy-Target', finalCheck.url.toString());

    if (contentType.includes('text/html')) {
      const text = await upstream.text();
      const isGoogleChallenge =
        isGoogleHost &&
        (text.includes('httpservice/retry/enablejs') ||
          text.includes('/sorry/index') ||
          text.includes('consent.google.com'));
      const isDdgChallenge =
        isDuckDuckGoHost &&
        (upstream.status === 202 ||
          text.includes('bots use DuckDuckGo') ||
          text.includes('anomaly-modal'));

      if ((isGoogleChallenge || isDdgChallenge) && searchQuery) {
        const { engine, results } = await runWebSearch(searchQuery);
        const fallbackHtml = rewriteProxiedHtml(
          renderProxySerpHtml(searchQuery, engine, results),
          finalCheck.url.toString()
        );
        res.status(200).send(fallbackHtml);
        return;
      }
      const rewritten = rewriteProxiedHtml(text, finalCheck.url.toString());
      res.send(rewritten);
      return;
    }

    if (contentType.includes('text/css')) {
      const css = await upstream.text();
      const rewrittenCss = css
        .replace(/url\((["']?)([^)"']+)\1\)/gi, (full, q: string, assetUrl: string) => {
          if (assetUrl.startsWith('data:') || assetUrl.startsWith('#')) return full;
          try {
            const abs = new URL(assetUrl, finalCheck.url.toString()).toString();
            return `url(${q}/api/proxy?url=${encodeURIComponent(abs)}${q})`;
          } catch {
            return full;
          }
        })
        .replace(/@import\s+(["'])([^"']+)\1/gi, (full, q: string, importUrl: string) => {
          try {
            const abs = new URL(importUrl, finalCheck.url.toString()).toString();
            return `@import ${q}/api/proxy?url=${encodeURIComponent(abs)}${q}`;
          } catch {
            return full;
          }
        });
      res.send(rewrittenCss);
      return;
    }

    for (const h of ['content-range', 'accept-ranges', 'content-length']) {
      const val = upstream.headers.get(h);
      if (val) res.setHeader(h, val);
    }

    if (upstream.body) {
      const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeReadableStream);
      nodeStream.on('error', () => {
        if (!res.writableEnded) {
          res.end();
        }
      });
      res.on('error', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
      return;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.send(buffer);
  } catch (err) {
    if (res.headersSent) {
      if (!res.writableEnded) res.end();
      return;
    }
    const message = err instanceof Error ? err.message : 'Upstream fetch failed.';
    res.status(502).send(
      `<body style="font-family:sans-serif;padding:32px;color:#0f172a;background:#f8fafc">
        <h2 style="margin-bottom:8px">Unable to reach target site</h2>
        <p style="color:#475569;font-size:14px">${message.replace(/</g, '&lt;')}</p>
      </body>`
    );
  }
});

async function startServer() {
  // Route relative dynamic script/resource requests originating inside a proxied iframe back through /api/proxy
  app.use((req, res, next) => {
    const refTarget = extractProxyTargetFromReferer(
      typeof req.headers.referer === 'string' ? req.headers.referer : undefined
    );
    const isInternalPath =
      req.path === '/' ||
      req.path.startsWith('/api/') ||
      req.path.startsWith('/@') ||
      req.path.startsWith('/node_modules/') ||
      req.path.startsWith('/__vite');
    if (refTarget && !isInternalPath) {
      try {
        const abs = new URL(req.originalUrl, refTarget).toString();
        res.redirect(307, `/api/proxy?url=${encodeURIComponent(abs)}`);
        return;
      } catch {
        // fall through
      }
    }
    next();
  });

  if (!isProduction) {
    // Serve a WebSocket-free @vite/client stub since HMR is disabled behind the Cloud Run proxy
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1d' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Umbreons Arcade server listening on http://localhost:${PORT}`);
  });
  httpServer.requestTimeout = 0;
  httpServer.headersTimeout = 120_000;
}

startServer();
