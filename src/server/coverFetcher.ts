import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import type { GameItem } from '../types';
import type { GnMathCatalog } from './gnMathCatalog';
import { inferCoverContentType } from './gnMathCatalog';
import { isRestrictedHost, validateProxyTargetUrl } from './proxyUtils';

export type CoverCandidateSource = 'gnmath' | 'steam' | 'bing' | 'wikipedia';

export interface CoverSearchCandidate {
  url: string;
  source: CoverCandidateSource;
}

const MAX_COVER_BYTES = 5 * 1024 * 1024;
const MIN_COVER_BYTES = 350;
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export function normalizeTitleTokens(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

export function isMatchingSteamTitle(query: string, candidateName: string): boolean {
  const qNorm = query.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const cNorm = candidateName.toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (!qNorm || !cNorm) return false;
  if (qNorm === cNorm || cNorm.includes(qNorm) || qNorm.includes(cNorm)) {
    return true;
  }

  const qTokens = normalizeTitleTokens(query);
  const cTokens = new Set(normalizeTitleTokens(candidateName));
  if (qTokens.length === 0) return false;
  const matched = qTokens.filter((t) => cTokens.has(t)).length;
  return matched >= Math.max(1, Math.ceil(qTokens.length * 0.7));
}

export function parseBingImageCandidates(html: string, maxResults = 8): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const regex = /&quot;murl&quot;:&quot;(https?:\/\/[^&]+?(?:&amp;[^&]+?)*)&quot;/g;

  for (const match of html.matchAll(regex)) {
    const raw = match[1]
      .replace(/&amp;/g, '&')
      .replace(/\\u002f/gi, '/')
      .trim();
    if (!raw || seen.has(raw)) continue;
    const check = validateProxyTargetUrl(raw);
    if (!check.ok) continue;
    seen.add(raw);
    urls.push(raw);
    if (urls.length >= maxResults) break;
  }

  return urls;
}

export function extFromCoverType(contentType: string, rawUrl: string): string {
  const lowerType = contentType.toLowerCase();
  if (lowerType.includes('image/jpeg') || lowerType.includes('image/jpg')) return '.jpg';
  if (lowerType.includes('image/webp')) return '.webp';
  if (lowerType.includes('image/png')) return '.png';
  if (lowerType.includes('image/gif')) return '.gif';
  if (lowerType.includes('image/avif')) return '.avif';

  try {
    const ext = path.extname(new URL(rawUrl, 'http://localhost').pathname).toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'].includes(ext)) {
      return ext === '.jpeg' ? '.jpg' : ext;
    }
  } catch {
    // ignore URL parse error
  }
  return '.jpg';
}

async function fetchSteamCoverCandidates(query: string): Promise<CoverSearchCandidate[]> {
  try {
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(
      query
    )}&l=english&cc=US`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(3500),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      items?: Array<{ id?: number; name?: string; tiny_image?: string }>;
    };
    const results: CoverSearchCandidate[] = [];
    for (const item of data.items ?? []) {
      if (!item?.id || !item.name) continue;
      if (!isMatchingSteamTitle(query, item.name)) continue;
      results.push({
        url: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.id}/header.jpg`,
        source: 'steam',
      });
      if (item.tiny_image) {
        results.push({ url: item.tiny_image, source: 'steam' });
      }
      if (results.length >= 3) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function fetchBingCoverCandidates(query: string): Promise<CoverSearchCandidate[]> {
  try {
    const searchTerms = /\bgame\b/i.test(query) ? `${query} cover art` : `${query} game cover art`;
    const url = `https://www.bing.com/images/search?q=${encodeURIComponent(
      searchTerms
    )}&form=HDRSC2&first=1`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    return parseBingImageCandidates(html, 6).map((imgUrl) => ({
      url: imgUrl,
      source: 'bing',
    }));
  } catch {
    return [];
  }
}

async function fetchWikipediaCoverCandidates(query: string): Promise<CoverSearchCandidate[]> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      `${query} video game`
    )}&gsrlimit=4&prop=pageimages&piprop=thumbnail&pithumbsize=640&format=json`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'UmbreonsArcade/1.0' },
      signal: AbortSignal.timeout(3500),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      query?: { pages?: Record<string, { thumbnail?: { source?: string } }> };
    };
    const pages = Object.values(data.query?.pages ?? {});
    return pages
      .map((p) => p?.thumbnail?.source)
      .filter((src): src is string => Boolean(src))
      .slice(0, 3)
      .map((src) => ({ url: src, source: 'wikipedia' }));
  } catch {
    return [];
  }
}

export function findMatchingGnMathCovers(
  query: string,
  gnMathGames: GameItem[] = []
): CoverSearchCandidate[] {
  const cleanQuery = query.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!cleanQuery || gnMathGames.length === 0) return [];

  const exact: CoverSearchCandidate[] = [];
  const partial: CoverSearchCandidate[] = [];

  for (const game of gnMathGames) {
    if (!game.coverUrl) continue;
    const cleanTitle = game.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!cleanTitle) continue;
    if (cleanTitle === cleanQuery) {
      exact.push({ url: game.coverUrl, source: 'gnmath' });
    } else if (
      cleanQuery.length >= 4 &&
      (cleanTitle.startsWith(cleanQuery) || cleanQuery.startsWith(cleanTitle))
    ) {
      partial.push({ url: game.coverUrl, source: 'gnmath' });
    }
  }

  return [...exact, ...partial].slice(0, 2);
}

export async function searchOnlineCoverCandidates(
  title: string,
  options?: { gnMathGames?: GameItem[]; limit?: number }
): Promise<CoverSearchCandidate[]> {
  const trimmed = title.trim();
  if (!trimmed) return [];

  const limit = options?.limit ?? 8;
  const gnMatches = findMatchingGnMathCovers(trimmed, options?.gnMathGames);

  const [steamResults, bingResults, wikiResults] = await Promise.all([
    fetchSteamCoverCandidates(trimmed),
    fetchBingCoverCandidates(trimmed),
    fetchWikipediaCoverCandidates(trimmed),
  ]);

  const combined = [...gnMatches, ...steamResults, ...bingResults, ...wikiResults];
  const deduped: CoverSearchCandidate[] = [];
  const seen = new Set<string>();

  for (const item of combined) {
    if (!item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    deduped.push(item);
    if (deduped.length >= limit) break;
  }

  return deduped;
}

export async function downloadSafeCoverImage(
  imageUrl: string
): Promise<{ buffer: Buffer; contentType: string; ext: string } | null> {
  const check = validateProxyTargetUrl(imageUrl);
  if (!check.ok) return null;

  try {
    const resolved = await dns.lookup(check.url.hostname);
    if (isRestrictedHost(resolved.address)) {
      return null;
    }

    const resp = await fetch(check.url.toString(), {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(6000),
    });

    if (!resp.ok) return null;

    const finalCheck = validateProxyTargetUrl(resp.url || check.url.toString());
    if (!finalCheck.ok) return null;

    const rawContentType = resp.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || '';
    if (!rawContentType.startsWith('image/') || rawContentType === 'image/svg+xml') {
      return null;
    }

    const contentLen = Number(resp.headers.get('content-length'));
    if (Number.isFinite(contentLen) && contentLen > MAX_COVER_BYTES) {
      return null;
    }

    const buffer = Buffer.from(await resp.arrayBuffer());
    if (buffer.length < MIN_COVER_BYTES || buffer.length > MAX_COVER_BYTES) {
      return null;
    }

    const ext = extFromCoverType(rawContentType, finalCheck.url.toString());
    return { buffer, contentType: rawContentType, ext };
  } catch {
    return null;
  }
}

export async function resolveAndCacheUploadedCover(params: {
  title: string;
  gameId: string;
  coversDir: string;
  preferredUrl?: string | null;
  gnMathCatalog?: GnMathCatalog;
}): Promise<{ coverFile: string; coverUrl: string } | null> {
  const { title, gameId, coversDir, preferredUrl, gnMathCatalog } = params;
  if (!fs.existsSync(coversDir)) {
    fs.mkdirSync(coversDir, { recursive: true });
  }

  const trySaveAsset = async (
    candidateUrl: string
  ): Promise<{ coverFile: string; coverUrl: string } | null> => {
    if (candidateUrl.startsWith('/api/gnmath/cover/') && gnMathCatalog) {
      const assetFile = decodeURIComponent(
        candidateUrl.slice('/api/gnmath/cover/'.length).split('?')[0]
      );
      const asset = await gnMathCatalog.getCoverAsset(assetFile);
      if (!asset || asset.buffer.length < MIN_COVER_BYTES) return null;
      const ext = extFromCoverType(asset.contentType || inferCoverContentType(assetFile), assetFile);
      const coverFile = `${gameId}${ext}`;
      fs.writeFileSync(path.join(coversDir, coverFile), asset.buffer);
      return {
        coverFile,
        coverUrl: `/api/uploads/cover/${encodeURIComponent(coverFile)}`,
      };
    }

    const downloaded = await downloadSafeCoverImage(candidateUrl);
    if (!downloaded) return null;

    const coverFile = `${gameId}${downloaded.ext}`;
    fs.writeFileSync(path.join(coversDir, coverFile), downloaded.buffer);
    return {
      coverFile,
      coverUrl: `/api/uploads/cover/${encodeURIComponent(coverFile)}`,
    };
  };

  if (preferredUrl && preferredUrl.trim()) {
    const preferredSaved = await trySaveAsset(preferredUrl.trim());
    if (preferredSaved) return preferredSaved;
  }

  const gnMathGames = gnMathCatalog ? await gnMathCatalog.listGames().catch(() => []) : [];
  const candidates = await searchOnlineCoverCandidates(title, {
    gnMathGames,
    limit: 6,
  });

  for (const candidate of candidates) {
    const saved = await trySaveAsset(candidate.url);
    if (saved) return saved;
  }

  return null;
}
