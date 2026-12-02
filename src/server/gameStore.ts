import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { GameCategory, GameItem } from '../types';
import { BUILTIN_GAMES } from './builtinGames';
import { inferCoverContentType } from './gnMathCatalog';
import { resolveDataDir } from './dataDir';

const ALLOWED_CATEGORIES: GameCategory[] = ['Arcade', 'Puzzle', 'Strategy', 'Action', 'Custom'];
export const MAX_UPLOAD_BYTES = 600 * 1024 * 1024; // 600 MB
export const HTML_SIGNATURE_RE = /<html|<body|<canvas|<script|<div|<!doctype/i;
const SAFE_COVER_FILE_RE = /^[a-zA-Z0-9._-]+$/;

export interface UploadedGameMeta extends GameItem {
  fileName: string;
  coverFile?: string;
}

export interface UploadGameMetadataInput {
  title: string;
  category?: string;
  description?: string;
  controls?: string;
}

export interface UploadGameInput extends UploadGameMetadataInput {
  html: string;
}

export function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'custom-game';
}

export function extractTitleFromHtml(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return null;
  const cleaned = match[1].replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 80) || null;
}

export function validateUploadMetadata(input: UploadGameMetadataInput): {
  ok: true;
  title: string;
  category: GameCategory;
  description: string;
  controls: string;
} | { ok: false; error: string } {
  const title = (input.title || '').trim();
  if (!title) {
    return { ok: false, error: 'Game title is required.' };
  }
  if (title.length > 80) {
    return { ok: false, error: 'Game title must be 80 characters or fewer.' };
  }

  const rawCat = (input.category || 'Custom').trim() as GameCategory;
  const category = ALLOWED_CATEGORIES.includes(rawCat) ? rawCat : 'Custom';
  const description = (input.description || 'User-uploaded standalone HTML5 game.').trim().slice(0, 220);
  const controls = (input.controls || 'Keyboard / Mouse').trim().slice(0, 80);

  return { ok: true, title, category, description, controls };
}

export function validateGameUpload(input: UploadGameInput): {
  ok: true;
  title: string;
  category: GameCategory;
  description: string;
  controls: string;
  html: string;
} | { ok: false; error: string } {
  const meta = validateUploadMetadata(input);
  if (!meta.ok) return meta;

  const html = (input.html || '').trim();
  if (!html) {
    return { ok: false, error: 'HTML game content is required.' };
  }
  if (Buffer.byteLength(html, 'utf8') > MAX_UPLOAD_BYTES) {
    return { ok: false, error: 'HTML file exceeds the 600 MB limit.' };
  }
  if (!HTML_SIGNATURE_RE.test(html)) {
    return { ok: false, error: 'File does not appear to contain valid HTML content.' };
  }

  return { ...meta, html };
}

export class GameStore {
  private readonly dataDir: string;
  private readonly uploadsDir: string;
  private readonly uploadCoversDir: string;
  private readonly indexFile: string;

  constructor(baseDir = resolveDataDir()) {
    this.dataDir = baseDir;
    this.uploadsDir = path.join(this.dataDir, 'uploads');
    this.uploadCoversDir = path.join(this.dataDir, 'upload-covers');
    this.indexFile = path.join(this.dataDir, 'games.json');
  }

  private ensureDirs(): void {
    try {
      if (!fs.existsSync(this.dataDir)) fs.mkdirSync(this.dataDir, { recursive: true });
      if (!fs.existsSync(this.uploadsDir)) fs.mkdirSync(this.uploadsDir, { recursive: true });
      if (!fs.existsSync(this.uploadCoversDir)) fs.mkdirSync(this.uploadCoversDir, { recursive: true });
    } catch {
      // Read-only deployment filesystem: fail the upload request, not module import.
    }
  }

  getUploadsDir(): string {
    this.ensureDirs();
    return this.uploadsDir;
  }

  getUploadCoversDir(): string {
    this.ensureDirs();
    return this.uploadCoversDir;
  }

  private readUploadedIndex(): UploadedGameMeta[] {
    this.ensureDirs();
    if (!fs.existsSync(this.indexFile)) return [];
    try {
      const raw = fs.readFileSync(this.indexFile, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeUploadedIndex(items: UploadedGameMeta[]): void {
    this.ensureDirs();
    fs.writeFileSync(this.indexFile, JSON.stringify(items, null, 2), 'utf8');
  }

  listGames(): GameItem[] {
    const builtins: GameItem[] = BUILTIN_GAMES.map((g) => ({
      id: g.id,
      title: g.title,
      slug: g.slug,
      category: g.category,
      description: g.description,
      controls: g.controls,
      source: 'builtin',
      accentColor: g.accentColor,
      artVariant: g.artVariant,
      ...(g.coverUrl ? { coverUrl: g.coverUrl } : {}),
      ...(g.playUrl ? { playUrl: g.playUrl } : {}),
      ...(g.author ? { author: g.author } : {}),
      ...(g.featured ? { featured: g.featured } : {}),
      sizeBytes: typeof g.sizeBytes === 'number' ? g.sizeBytes : Buffer.byteLength(g.html, 'utf8'),
      createdAt: '2026-01-01T00:00:00.000Z',
    }));

    const uploaded = this.readUploadedIndex().map(
      ({ fileName: _fn, coverFile: _cf, ...meta }) => meta
    );
    return [...uploaded, ...builtins];
  }

  getGameFileInfo(id: string): { item: GameItem; filePath: string } | null {
    const uploaded = this.readUploadedIndex().find((g) => g.id === id);
    if (!uploaded) return null;

    const filePath = path.join(this.uploadsDir, path.basename(uploaded.fileName));
    if (!fs.existsSync(filePath)) return null;

    const { fileName: _fn, coverFile: _cf, ...item } = uploaded;
    return { item, filePath };
  }

  getGameHtml(id: string): { item: GameItem; html: string } | null {
    const builtin = BUILTIN_GAMES.find((g) => g.id === id);
    if (builtin) {
      return {
        item: {
          id: builtin.id,
          title: builtin.title,
          slug: builtin.slug,
          category: builtin.category,
          description: builtin.description,
          controls: builtin.controls,
          source: 'builtin',
          accentColor: builtin.accentColor,
          artVariant: builtin.artVariant,
          ...(builtin.coverUrl ? { coverUrl: builtin.coverUrl } : {}),
          ...(builtin.playUrl ? { playUrl: builtin.playUrl } : {}),
          ...(builtin.author ? { author: builtin.author } : {}),
          ...(builtin.featured ? { featured: builtin.featured } : {}),
          sizeBytes:
            typeof builtin.sizeBytes === 'number'
              ? builtin.sizeBytes
              : Buffer.byteLength(builtin.html, 'utf8'),
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        html: builtin.html,
      };
    }

    const uploaded = this.getGameFileInfo(id);
    if (!uploaded) return null;

    const html = fs.readFileSync(uploaded.filePath, 'utf8');
    return { item: uploaded.item, html };
  }

  addUploadedGame(input: UploadGameInput): { ok: true; game: GameItem } | { ok: false; error: string } {
    const validated = validateGameUpload(input);
    if (!validated.ok) return validated;

    this.ensureDirs();
    const id = `up-${crypto.randomBytes(5).toString('hex')}`;
    const slug = slugifyTitle(validated.title);
    const fileName = `${id}.html`;
    const filePath = path.join(this.uploadsDir, fileName);

    fs.writeFileSync(filePath, validated.html, 'utf8');

    const record: UploadedGameMeta = {
      id,
      title: validated.title,
      slug,
      category: validated.category,
      description: validated.description,
      controls: validated.controls,
      source: 'uploaded',
      accentColor: '#4f46e5',
      artVariant: 'custom',
      sizeBytes: Buffer.byteLength(validated.html, 'utf8'),
      createdAt: new Date().toISOString(),
      fileName,
    };

    const existing = this.readUploadedIndex();
    this.writeUploadedIndex([record, ...existing]);

    const { fileName: _fn, ...game } = record;
    return { ok: true, game };
  }

  registerUploadedGameFile(input: UploadGameMetadataInput & {
    tempFilePath: string;
    sizeBytes: number;
  }): { ok: true; game: GameItem } | { ok: false; error: string } {
    const meta = validateUploadMetadata(input);
    if (!meta.ok) return meta;

    if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
      return { ok: false, error: 'HTML game content is required.' };
    }
    if (input.sizeBytes > MAX_UPLOAD_BYTES) {
      return { ok: false, error: 'HTML file exceeds the 600 MB limit.' };
    }

    this.ensureDirs();
    const id = `up-${crypto.randomBytes(5).toString('hex')}`;
    const slug = slugifyTitle(meta.title);
    const fileName = `${id}.html`;
    const finalPath = path.join(this.uploadsDir, fileName);

    fs.renameSync(input.tempFilePath, finalPath);

    const record: UploadedGameMeta = {
      id,
      title: meta.title,
      slug,
      category: meta.category,
      description: meta.description,
      controls: meta.controls,
      source: 'uploaded',
      accentColor: '#4f46e5',
      artVariant: 'custom',
      sizeBytes: input.sizeBytes,
      createdAt: new Date().toISOString(),
      fileName,
    };

    const existing = this.readUploadedIndex();
    this.writeUploadedIndex([record, ...existing]);

    const { fileName: _fn, coverFile: _cf, ...game } = record;
    return { ok: true, game };
  }

  setUploadedGameCover(
    id: string,
    cover: { coverUrl: string; coverFile?: string }
  ): GameItem | null {
    const existing = this.readUploadedIndex();
    const idx = existing.findIndex((g) => g.id === id);
    if (idx === -1) return null;

    const updated: UploadedGameMeta = {
      ...existing[idx],
      coverUrl: cover.coverUrl,
      coverFile: cover.coverFile,
    };
    const next = [...existing];
    next[idx] = updated;
    this.writeUploadedIndex(next);

    const { fileName: _fn, coverFile: _cf, ...game } = updated;
    return game;
  }

  getUploadedCoverAsset(rawFileName: string): { buffer: Buffer; contentType: string } | null {
    const cleanName = path.basename(rawFileName).trim();
    if (!cleanName || !SAFE_COVER_FILE_RE.test(cleanName)) {
      return null;
    }

    this.ensureDirs();
    const filePath = path.join(this.uploadCoversDir, cleanName);
    if (!fs.existsSync(filePath)) return null;

    return {
      buffer: fs.readFileSync(filePath),
      contentType: inferCoverContentType(cleanName),
    };
  }

  deleteUploadedGame(id: string): boolean {
    const existing = this.readUploadedIndex();
    const target = existing.find((g) => g.id === id);
    if (!target) return false;

    const filePath = path.join(this.uploadsDir, path.basename(target.fileName));
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    if (target.coverFile) {
      const coverPath = path.join(this.uploadCoversDir, path.basename(target.coverFile));
      if (fs.existsSync(coverPath)) {
        fs.unlinkSync(coverPath);
      }
    }

    const next = existing.filter((g) => g.id !== id);
    this.writeUploadedIndex(next);
    return true;
  }
}
