import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { GameCategory } from '../types';
import { HTML_SIGNATURE_RE, MAX_UPLOAD_BYTES, validateUploadMetadata } from './gameStore';

export const CHUNK_MAX_BYTES = 16 * 1024 * 1024; // 16 MB per chunk (safely under 32 MiB ingress limits)
const SESSION_TTL_MS = 45 * 60 * 1000; // 45 minutes

export interface UploadSession {
  id: string;
  ownerUid: string;
  title: string;
  category: GameCategory;
  description: string;
  controls: string;
  coverUrl: string;
  coverMode: string;
  tempFilePath: string;
  expectedBytes: number;
  receivedBytes: number;
  headSample: Buffer;
  createdAt: number;
  updatedAt: number;
}

export class ChunkedUploadManager {
  private readonly sessions = new Map<string, UploadSession>();
  private readonly uploadsDir: string;

  constructor(uploadsDir: string) {
    this.uploadsDir = uploadsDir;
  }

  private ensureDir(): void {
    try {
      if (!fs.existsSync(this.uploadsDir)) {
        fs.mkdirSync(this.uploadsDir, { recursive: true });
      }
    } catch {
      // Read-only deployment filesystem: the upload request reports the failure itself.
    }
  }

  cleanupExpired(now = Date.now()): void {
    for (const [id, session] of this.sessions.entries()) {
      if (now - session.updatedAt > SESSION_TTL_MS) {
        this.abortSession(id);
      }
    }
  }

  createSession(input: {
    ownerUid: string;
    title: string;
    category?: string;
    description?: string;
    controls?: string;
    coverUrl?: string;
    coverMode?: string;
    totalBytes: number;
  }): { ok: true; session: UploadSession } | { ok: false; status: number; error: string } {
    this.cleanupExpired();

    const meta = validateUploadMetadata({
      title: input.title,
      category: input.category,
      description: input.description,
      controls: input.controls,
    });
    if (!meta.ok) {
      return { ok: false, status: 400, error: meta.error };
    }

    if (!Number.isFinite(input.totalBytes) || input.totalBytes <= 0) {
      return { ok: false, status: 400, error: 'HTML game content is required.' };
    }
    if (input.totalBytes > MAX_UPLOAD_BYTES) {
      return { ok: false, status: 413, error: 'HTML file exceeds the 600 MB limit.' };
    }

    this.ensureDir();
    const id = crypto.randomBytes(12).toString('hex');
    const tempFilePath = path.join(this.uploadsDir, `.tmp-chunk-${id}.html`);
    fs.writeFileSync(tempFilePath, Buffer.alloc(0));

    const now = Date.now();
    const session: UploadSession = {
      id,
      ownerUid: input.ownerUid,
      title: meta.title,
      category: meta.category,
      description: meta.description,
      controls: meta.controls,
      coverUrl: (input.coverUrl || '').trim(),
      coverMode: (input.coverMode || 'auto').trim().toLowerCase(),
      tempFilePath,
      expectedBytes: input.totalBytes,
      receivedBytes: 0,
      headSample: Buffer.alloc(0),
      createdAt: now,
      updatedAt: now,
    };

    this.sessions.set(id, session);
    return { ok: true, session };
  }

  appendChunk(
    uploadId: string,
    ownerUid: string,
    offset: number,
    chunk: Buffer
  ): { ok: true; receivedBytes: number } | { ok: false; status: number; error: string } {
    const session = this.sessions.get(uploadId);
    if (!session || session.ownerUid !== ownerUid) {
      return { ok: false, status: 404, error: 'Upload session not found or expired.' };
    }

    if (chunk.length === 0) {
      return { ok: true, receivedBytes: session.receivedBytes };
    }
    if (chunk.length > CHUNK_MAX_BYTES) {
      return { ok: false, status: 413, error: 'Upload chunk exceeds maximum chunk size.' };
    }
    if (!Number.isFinite(offset) || offset < 0) {
      return { ok: false, status: 400, error: 'Invalid chunk offset.' };
    }

    // Allow exact idempotent retry of the immediately preceding chunk or sequential append
    if (offset > session.receivedBytes) {
      return {
        ok: false,
        status: 409,
        error: `Unexpected chunk offset ${offset}; expected ${session.receivedBytes}.`,
      };
    }

    const nextEnd = offset + chunk.length;
    if (nextEnd > MAX_UPLOAD_BYTES) {
      this.abortSession(uploadId);
      return { ok: false, status: 413, error: 'HTML file exceeds the 600 MB limit.' };
    }

    const fd = fs.openSync(session.tempFilePath, 'r+');
    try {
      let written = 0;
      while (written < chunk.length) {
        written += fs.writeSync(fd, chunk, written, chunk.length - written, offset + written);
      }
    } finally {
      fs.closeSync(fd);
    }

    if (offset === 0 || session.headSample.length < 32768) {
      const needed = 32768 - offset;
      if (needed > 0 && offset <= session.headSample.length) {
        const prefix = session.headSample.subarray(0, offset);
        const slice = chunk.subarray(0, needed);
        session.headSample = Buffer.concat([prefix, slice]);
      }
    }

    if (nextEnd > session.receivedBytes) {
      session.receivedBytes = nextEnd;
    }
    session.updatedAt = Date.now();
    return { ok: true, receivedBytes: session.receivedBytes };
  }

  finalizeSession(
    uploadId: string,
    ownerUid: string
  ): { ok: true; session: UploadSession } | { ok: false; status: number; error: string } {
    const session = this.sessions.get(uploadId);
    if (!session || session.ownerUid !== ownerUid) {
      return { ok: false, status: 404, error: 'Upload session not found or expired.' };
    }

    this.sessions.delete(uploadId);

    if (session.receivedBytes <= 0) {
      this.unlinkTemp(session.tempFilePath);
      return { ok: false, status: 400, error: 'HTML game content is required.' };
    }

    if (session.receivedBytes > MAX_UPLOAD_BYTES) {
      this.unlinkTemp(session.tempFilePath);
      return { ok: false, status: 413, error: 'HTML file exceeds the 600 MB limit.' };
    }

    const headText = session.headSample.toString('utf8');
    if (!HTML_SIGNATURE_RE.test(headText)) {
      this.unlinkTemp(session.tempFilePath);
      return { ok: false, status: 400, error: 'File does not appear to contain valid HTML content.' };
    }

    return { ok: true, session };
  }

  abortSession(uploadId: string): void {
    const session = this.sessions.get(uploadId);
    if (!session) return;
    this.sessions.delete(uploadId);
    this.unlinkTemp(session.tempFilePath);
  }

  private unlinkTemp(tempFilePath: string): void {
    try {
      if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);
    } catch {
      // ignore cleanup error
    }
  }
}
