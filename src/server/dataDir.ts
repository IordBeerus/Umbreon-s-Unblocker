import os from 'node:os';
import path from 'node:path';

/**
 * Directory for runtime data (uploaded games, gn-math caches).
 *
 * `DATA_DIR` wins when set. Serverless hosts mount the deployment read-only and only the temp directory
 * is writable, so Vercel falls back to `os.tmpdir()` — that data is per-instance and disappears on cold
 * starts, which is why uploads need a persistent host or a bucket.
 */
export function resolveDataDir(override?: string): string {
  const configured = override?.trim() || process.env.DATA_DIR?.trim();
  if (configured) return path.resolve(configured);
  if (process.env.VERCEL) return path.join(os.tmpdir(), 'umbreons-arcade');
  return path.resolve(process.cwd(), '.data');
}
