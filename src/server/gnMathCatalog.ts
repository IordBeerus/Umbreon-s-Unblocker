import fs from 'node:fs';
import path from 'node:path';
import type { GameCategory, GameItem } from '../types';
import { resolveDataDir } from './dataDir';
import { slugifyTitle } from './gameStore';

export const GNMATH_ZONES_URL = 'https://raw.githubusercontent.com/gn-math/assets/main/zones.json';
export const GNMATH_HTML_BASE = 'https://raw.githubusercontent.com/gn-math/html/main/';
export const GNMATH_COVERS_BASE = 'https://raw.githubusercontent.com/gn-math/covers/main/';
const GNMATH_HTML_TREE_URL = 'https://api.github.com/repos/gn-math/html/git/trees/main';

const CATALOG_TTL_MS = 30 * 60 * 1000; // 30 minutes
const SAFE_ASSET_NAME_RE = /^[a-zA-Z0-9._-]+$/;

export interface RawGnMathZone {
  id: number;
  name?: string;
  cover?: string;
  url?: string;
  author?: string;
  authorLink?: string;
  special?: string[];
  featured?: boolean;
}

export interface GnMathCatalogEntry {
  item: GameItem;
  htmlFile: string;
  coverFile: string | null;
}

const CATEGORY_ACCENTS: Record<GameCategory, string> = {
  Action: '#dc2626',
  Arcade: '#0067c0',
  Puzzle: '#d97706',
  Strategy: '#059669',
  Ports: '#7c3aed',
  Flash: '#ea580c',
  Retro: '#0891b2',
  Custom: '#4f46e5',
};

export function resolveGnMathSafeAssetName(rawPath: string | undefined, placeholderPrefix: string): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith(placeholderPrefix)) return null;
  const candidate = trimmed.slice(placeholderPrefix.length).replace(/^\/+/, '');
  if (!candidate || candidate.includes('/') || candidate.includes('\\') || candidate.includes('..')) {
    return null;
  }
  return SAFE_ASSET_NAME_RE.test(candidate) ? candidate : null;
}

export function classifyGnMathCategory(name: string, special?: string[]): GameCategory {
  const tags = (special ?? []).map((t) => t.toLowerCase());
  if (tags.includes('flash') || tags.includes('fnf')) {
    return 'Flash';
  }
  if (
    tags.some((t) =>
      ['emulator', 'n64', 'gba', 'nds', 'nes', 'psx', 'dos'].includes(t)
    )
  ) {
    return 'Retro';
  }
  if (tags.includes('port')) {
    return 'Ports';
  }

  const lower = name.toLowerCase();
  if (
    /\b(2048|tetris|puzzle|sudoku|mines|chess|checkers|word|block|merge|match|solitaire|mahjong|nonogram|maze|unblock|cut the rope|brain)\b/.test(
      lower
    )
  ) {
    return 'Puzzle';
  }
  if (
    /\b(bloons|btd|tower|defense|tycoon|clicker|idle|factory|empire|kingdom|civilization|papa|cooking|manager|polytopia|craft|war|age of)\b/.test(
      lower
    )
  ) {
    return 'Strategy';
  }
  if (
    /\b(fnaf|freddy|shooter|gun|shot|sniper|zombie|combat|fight|stick|ultrakill|buckshot|doom|quake|gta|minecraft|bendy|granny|baldi|repo|drift|moto|kart|drive|rush|assassin|doom)\b/.test(
      lower
    )
  ) {
    return 'Action';
  }

  return 'Arcade';
}

export function sanitizeGnMathHtml(rawHtml: string): string {
  // Remove leading Google Analytics tracking tags injected at the top of gn-math/html files
  return rawHtml
    .replace(/<script[^>]+src=["']https:\/\/www\.googletagmanager\.com\/gtag\/js[^"']*["'][^>]*><\/script>/gi, '')
    .replace(
      /<script>\s*window\.dataLayer\s*=\s*window\.dataLayer\s*\|\|\s*\[\]\s*;[\s\S]*?gtag\(\s*['"]config['"]\s*,\s*['"]G-[A-Z0-9]+['"]\s*\)\s*;?\s*<\/script>/gi,
      ''
    )
    .trimStart();
}

export function inferCoverContentType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.svg':
      return 'image/svg+xml';
    case '.avif':
      return 'image/avif';
    default:
      return 'image/png';
  }
}

export function mapZonesToEntries(zones: RawGnMathZone[]): GnMathCatalogEntry[] {
  const entries: GnMathCatalogEntry[] = [];
  const seenIds = new Set<string>();

  for (const z of zones) {
    if (typeof z?.id !== 'number' || z.id < 0) continue;
    const title = (z.name || '').trim();
    if (!title) continue;

    const htmlFile = resolveGnMathSafeAssetName(z.url, '{HTML_URL}/');
    if (!htmlFile) continue;

    const id = `gn-${z.id}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const coverFile = resolveGnMathSafeAssetName(z.cover, '{COVER_URL}/');
    const category = classifyGnMathCategory(title, z.special);
    const author = z.author?.trim() || undefined;
    const specialNote =
      z.special && z.special.length > 0 ? ` (${z.special.join(', ')})` : '';
    const description = author
      ? `By ${author}${specialNote} — playable HTML5 game from gn-math/html.`
      : `Playable HTML5 release${specialNote} from gn-math/html.`;

    entries.push({
      htmlFile,
      coverFile,
      item: {
        id,
        title,
        slug: slugifyTitle(title),
        category,
        description,
        controls: 'Keyboard / Mouse',
        source: 'gnmath',
        accentColor: CATEGORY_ACCENTS[category],
        artVariant: 'custom',
        coverUrl: coverFile ? `/api/gnmath/cover/${encodeURIComponent(coverFile)}` : undefined,
        author,
        featured: Boolean(z.featured),
        sizeBytes: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    });
  }

  return entries;
}

export class GnMathCatalog {
  private readonly baseDir: string;
  private readonly zonesCacheFile: string;
  private readonly htmlCacheDir: string;
  private readonly coverCacheDir: string;

  private entries: GnMathCatalogEntry[] = [];
  private byId = new Map<string, GnMathCatalogEntry>();
  private lastLoadedAt = 0;
  private inFlightCatalog: Promise<GnMathCatalogEntry[]> | null = null;
  private readonly inFlightHtml = new Map<string, Promise<string | null>>();
  private readonly inFlightCovers = new Map<
    string,
    Promise<{ buffer: Buffer; contentType: string } | null>
  >();

  constructor(baseDir = resolveDataDir()) {
    this.baseDir = baseDir;
    this.zonesCacheFile = path.join(this.baseDir, 'gnmath-zones.json');
    this.htmlCacheDir = path.join(this.baseDir, 'gnmath-html');
    this.coverCacheDir = path.join(this.baseDir, 'gnmath-covers');
  }

  private ensureDirs(): void {
    try {
      if (!fs.existsSync(this.baseDir)) fs.mkdirSync(this.baseDir, { recursive: true });
      if (!fs.existsSync(this.htmlCacheDir)) fs.mkdirSync(this.htmlCacheDir, { recursive: true });
      if (!fs.existsSync(this.coverCacheDir)) fs.mkdirSync(this.coverCacheDir, { recursive: true });
    } catch {
      // Read-only deployment filesystem: serve without a disk cache instead of failing the request.
    }
  }

  private setEntries(entries: GnMathCatalogEntry[]): void {
    this.entries = entries;
    this.byId = new Map(entries.map((entry) => [entry.item.id, entry]));
    this.lastLoadedAt = Date.now();
  }

  private readDiskZones(): RawGnMathZone[] | null {
    try {
      if (!fs.existsSync(this.zonesCacheFile)) return null;
      const raw = fs.readFileSync(this.zonesCacheFile, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private async fetchZonesFromUpstream(): Promise<RawGnMathZone[] | null> {
    try {
      const resp = await fetch(GNMATH_ZONES_URL, {
        headers: { 'User-Agent': 'KestrelArcade/1.0' },
        signal: AbortSignal.timeout(9000),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data) && data.length > 0) {
          this.ensureDirs();
          fs.writeFileSync(this.zonesCacheFile, JSON.stringify(data), 'utf8');
          return data as RawGnMathZone[];
        }
      }
    } catch {
      // Fallback to GitHub HTML tree if zones.json is unavailable
    }

    try {
      const treeResp = await fetch(GNMATH_HTML_TREE_URL, {
        headers: { 'User-Agent': 'KestrelArcade/1.0' },
        signal: AbortSignal.timeout(9000),
      });
      if (!treeResp.ok) return null;
      const treeData = (await treeResp.json()) as {
        tree?: Array<{ type: string; path: string }>;
      };
      const items = (treeData.tree ?? [])
        .filter((e) => e.type === 'blob' && /^\d+.*\.html$/i.test(e.path))
        .map((e): RawGnMathZone => {
          const idMatch = e.path.match(/^(\d+)/);
          const id = idMatch ? Number(idMatch[1]) : 0;
          return {
            id,
            name: `Game #${id}`,
            url: `{HTML_URL}/${e.path}`,
            cover: `{COVER_URL}/${id}.png`,
          };
        });
      return items.length > 0 ? items : null;
    } catch {
      return null;
    }
  }

  async loadCatalog(forceRefresh = false): Promise<GnMathCatalogEntry[]> {
    const isFresh =
      !forceRefresh &&
      this.entries.length > 0 &&
      Date.now() - this.lastLoadedAt < CATALOG_TTL_MS;
    if (isFresh) {
      return this.entries;
    }

    if (this.inFlightCatalog) {
      return this.inFlightCatalog;
    }

    this.inFlightCatalog = (async () => {
      // Seed from disk immediately if memory is empty so requests never stall unnecessarily
      if (this.entries.length === 0) {
        const diskZones = this.readDiskZones();
        if (diskZones) {
          this.setEntries(mapZonesToEntries(diskZones));
        }
      }

      const freshZones = await this.fetchZonesFromUpstream();
      if (freshZones) {
        const mapped = mapZonesToEntries(freshZones);
        if (mapped.length > 0) {
          this.setEntries(mapped);
        }
      }

      return this.entries;
    })().finally(() => {
      this.inFlightCatalog = null;
    });

    return this.inFlightCatalog;
  }

  async listGames(): Promise<GameItem[]> {
    const entries = await this.loadCatalog();
    return entries.map((entry) => {
      const cachedPath = path.join(this.htmlCacheDir, entry.htmlFile);
      let sizeBytes = entry.item.sizeBytes;
      if (sizeBytes === 0 && fs.existsSync(cachedPath)) {
        try {
          sizeBytes = fs.statSync(cachedPath).size;
        } catch {
          sizeBytes = 0;
        }
      }
      return sizeBytes !== entry.item.sizeBytes
        ? { ...entry.item, sizeBytes }
        : entry.item;
    });
  }

  async getGameHtml(id: string): Promise<{ item: GameItem; html: string } | null> {
    if (!id.startsWith('gn-')) return null;
    await this.loadCatalog();
    const entry = this.byId.get(id);
    if (!entry) return null;

    this.ensureDirs();
    const cachedPath = path.join(this.htmlCacheDir, entry.htmlFile);
    if (fs.existsSync(cachedPath)) {
      const html = fs.readFileSync(cachedPath, 'utf8');
      return {
        item: { ...entry.item, sizeBytes: Buffer.byteLength(html, 'utf8') },
        html,
      };
    }

    let pending = this.inFlightHtml.get(entry.htmlFile);
    if (!pending) {
      pending = (async () => {
        try {
          const resp = await fetch(`${GNMATH_HTML_BASE}${encodeURIComponent(entry.htmlFile)}`, {
            headers: { 'User-Agent': 'KestrelArcade/1.0' },
            signal: AbortSignal.timeout(15000),
          });
          if (!resp.ok) return null;
          const rawHtml = await resp.text();
          if (!rawHtml.trim()) return null;
          const sanitized = sanitizeGnMathHtml(rawHtml);
          fs.writeFileSync(cachedPath, sanitized, 'utf8');
          return sanitized;
        } catch {
          return null;
        }
      })().finally(() => {
        this.inFlightHtml.delete(entry.htmlFile);
      });
      this.inFlightHtml.set(entry.htmlFile, pending);
    }

    const html = await pending;
    if (!html) return null;

    return {
      item: { ...entry.item, sizeBytes: Buffer.byteLength(html, 'utf8') },
      html,
    };
  }

  async getCoverAsset(
    rawFileName: string
  ): Promise<{ buffer: Buffer; contentType: string } | null> {
    const cleanName = path.basename(rawFileName).trim();
    if (!cleanName || !SAFE_ASSET_NAME_RE.test(cleanName)) {
      return null;
    }

    this.ensureDirs();
    const cachedPath = path.join(this.coverCacheDir, cleanName);
    if (fs.existsSync(cachedPath)) {
      return {
        buffer: fs.readFileSync(cachedPath),
        contentType: inferCoverContentType(cleanName),
      };
    }

    let pending = this.inFlightCovers.get(cleanName);
    if (!pending) {
      pending = (async () => {
        try {
          const resp = await fetch(`${GNMATH_COVERS_BASE}${encodeURIComponent(cleanName)}`, {
            headers: { 'User-Agent': 'KestrelArcade/1.0' },
            signal: AbortSignal.timeout(10000),
          });
          if (!resp.ok) return null;
          const arrayBuf = await resp.arrayBuffer();
          const buffer = Buffer.from(arrayBuf);
          if (buffer.length === 0) return null;
          fs.writeFileSync(cachedPath, buffer);
          const contentType =
            resp.headers.get('content-type')?.split(';')[0].trim() ||
            inferCoverContentType(cleanName);
          return { buffer, contentType };
        } catch {
          return null;
        }
      })().finally(() => {
        this.inFlightCovers.delete(cleanName);
      });
      this.inFlightCovers.set(cleanName, pending);
    }

    return pending;
  }
}
