import type { GameItem } from '../types';

/**
 * Origin of the Express API.
 *
 * Empty by default, which keeps every `/api/...` call same-origin (local `npm run dev`, or a Node host
 * that also serves the built site). A static host such as GitHub Pages builds the frontend only, so it
 * sets `VITE_API_BASE` to the API deployment (for example a Vercel URL) and the proxy, search, favicon
 * and game endpoints then run against that host.
 */
export const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '');

export const HAS_REMOTE_API = API_BASE.length > 0;

export function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

/** API responses carry root-relative asset paths; point them at the API origin when it is remote. */
export function resolveApiAssetUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  return url.startsWith('/api/') ? apiUrl(url) : url;
}

export function resolveApiGameAssets(game: GameItem): GameItem {
  return {
    ...game,
    coverUrl: resolveApiAssetUrl(game.coverUrl),
    playUrl: resolveApiAssetUrl(game.playUrl),
  };
}
