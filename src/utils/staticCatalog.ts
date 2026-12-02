import { BUILTIN_GAMES } from '../server/builtinGames';
import { apiUrl } from './apiUrl';
import type { GameCategory, GameItem } from '../types';

/**
 * True when the app was built for a static host (GitHub Pages) where the
 * Express server and its /api routes do not exist.
 */
export const IS_STATIC_BUILD = import.meta.env.VITE_STATIC === 'true';

const BASE_URL = import.meta.env.BASE_URL;
const CATALOG_DATE = '2026-01-01T00:00:00.000Z';

const GNMATH_ZONES_URL = 'https://raw.githubusercontent.com/gn-math/assets/main/zones.json';
const GNMATH_HTML_BASE = 'https://gn-math.github.io/html/';
// raw.githubusercontent serves these with an image/* content type (its Pages host 404s).
const GNMATH_COVERS_BASE = 'https://raw.githubusercontent.com/gn-math/covers/main/';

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

/** Prefix a root-relative asset path with the deployment base (`/Umbreon-s-Unblocker/` on Pages). */
export function withBasePath(pathname: string): string {
  if (!pathname.startsWith('/') || pathname.startsWith('//')) return pathname;
  return `${BASE_URL.replace(/\/+$/, '')}${pathname}`;
}

const playBlobUrls = new Map<string, string>();

function htmlBlobUrl(id: string, html: string): string {
  const existing = playBlobUrls.get(id);
  if (existing) return existing;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  playBlobUrls.set(id, url);
  return url;
}

export function builtinGames(): GameItem[] {
  return BUILTIN_GAMES.map((game) => ({
    id: game.id,
    title: game.title,
    slug: game.slug,
    category: game.category,
    description: game.description,
    controls: game.controls,
    source: 'builtin',
    accentColor: game.accentColor,
    artVariant: game.artVariant,
    coverUrl: game.coverUrl ? withBasePath(game.coverUrl) : undefined,
    playUrl: game.playUrl ?? htmlBlobUrl(game.id, game.html),
    htmlContent: game.html,
    author: game.author,
    featured: game.featured,
    sizeBytes: game.sizeBytes ?? 0,
    createdAt: CATALOG_DATE,
  }));
}

interface RawGnMathZone {
  id: number;
  name?: string;
  cover?: string;
  url?: string;
  author?: string;
  special?: string[];
  featured?: boolean;
}

const SAFE_ASSET_NAME_RE = /^[a-zA-Z0-9._-]+$/;

function resolveAssetName(raw: string | undefined, prefix: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith(prefix)) return null;
  const candidate = trimmed.slice(prefix.length).replace(/^\/+/, '');
  if (!candidate || candidate.includes('/') || candidate.includes('\\') || candidate.includes('..')) {
    return null;
  }
  return SAFE_ASSET_NAME_RE.test(candidate) ? candidate : null;
}

function classifyGnMathCategory(name: string, special?: string[]): GameCategory {
  const tags = (special ?? []).map((tag) => tag.toLowerCase());
  if (tags.includes('flash') || tags.includes('fnf')) return 'Flash';
  if (tags.some((tag) => ['emulator', 'n64', 'gba', 'nds', 'nes', 'psx', 'dos'].includes(tag))) {
    return 'Retro';
  }
  if (tags.includes('port')) return 'Ports';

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
    /\b(fnaf|freddy|shooter|gun|shot|sniper|zombie|combat|fight|stick|ultrakill|buckshot|doom|quake|gta|minecraft|bendy|granny|baldi|repo|drift|moto|kart|drive|rush|assassin)\b/.test(
      lower
    )
  ) {
    return 'Action';
  }
  return 'Arcade';
}

export function mapZonesToGames(zones: RawGnMathZone[]): GameItem[] {
  const games: GameItem[] = [];
  const seenIds = new Set<string>();

  for (const zone of zones) {
    if (typeof zone?.id !== 'number' || zone.id < 0) continue;
    const title = (zone.name || '').trim();
    if (!title) continue;

    const htmlFile = resolveAssetName(zone.url, '{HTML_URL}/');
    if (!htmlFile) continue;

    const id = `gn-${zone.id}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const coverFile = resolveAssetName(zone.cover, '{COVER_URL}/');
    const category = classifyGnMathCategory(title, zone.special);
    const author = zone.author?.trim() || undefined;
    const specialNote =
      zone.special && zone.special.length > 0 ? ` (${zone.special.join(', ')})` : '';

    games.push({
      id,
      title,
      slug: `gn-${zone.id}`,
      category,
      description: author
        ? `By ${author}${specialNote} — playable HTML5 game from gn-math/html.`
        : `Playable HTML5 release${specialNote} from gn-math/html.`,
      controls: 'Keyboard / Mouse',
      source: 'gnmath',
      accentColor: CATEGORY_ACCENTS[category],
      artVariant: 'custom',
      coverUrl: coverFile ? `${GNMATH_COVERS_BASE}${encodeURIComponent(coverFile)}` : undefined,
      playUrl: `${GNMATH_HTML_BASE}${encodeURIComponent(htmlFile)}`,
      author,
      featured: Boolean(zone.featured),
      sizeBytes: 0,
      createdAt: CATALOG_DATE,
    });
  }

  return games;
}

/**
 * Catalog for static hosting: the bundled built-in games plus the gn-math
 * catalog fetched straight from the browser.
 */
export async function loadStaticCatalog(): Promise<GameItem[]> {
  const builtin = builtinGames();
  try {
    const res = await fetch(GNMATH_ZONES_URL, { headers: { Accept: 'application/json' } });
    if (!res.ok) return builtin;
    const zones = (await res.json()) as RawGnMathZone[];
    if (!Array.isArray(zones)) return builtin;
    return [...builtin, ...mapZonesToGames(zones)];
  } catch {
    return builtin;
  }
}

/** Download target for a game: its own play URL when self-contained, else the server route. */
export function gameDownloadHref(game: GameItem): string {
  return game.playUrl ?? apiUrl(`/api/games/${encodeURIComponent(game.id)}/download`);
}
