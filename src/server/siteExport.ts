import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export interface ZipFileEntry {
  name: string;
  data: Buffer;
}

const ALLOWED_ROOT_FILES = [
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'eslint.config.mjs',
  'index.html',
  'server.ts',
  'metadata.json',
  '.gitignore',
  '.env.example',
  'firebase-applet-config.json',
  'firebase-blueprint.json',
  'firestore.rules',
] as const;

const ALLOWED_SOURCE_DIRS = ['src', path.join('public', 'covers')] as const;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function isSensitiveFileName(fileName: string): boolean {
  const lower = path.basename(fileName).toLowerCase();
  if (lower === '.env.example') return false;
  if (lower === '.env' || lower.startsWith('.env.')) return true;
  if (/\.(pem|key|p12|pfx|crt|secret)$/i.test(lower)) return true;
  return false;
}

function collectDirectoryFiles(
  rootDir: string,
  relDir: string,
  out: ZipFileEntry[]
): void {
  const absDir = path.resolve(rootDir, relDir);
  if (!absDir.startsWith(rootDir + path.sep)) return;
  if (!fs.existsSync(absDir)) return;

  const stat = fs.lstatSync(absDir);
  if (stat.isSymbolicLink() || !stat.isDirectory()) return;

  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;

    const nextRel = path.join(relDir, entry.name);
    const nextAbs = path.resolve(rootDir, nextRel);
    if (!nextAbs.startsWith(rootDir + path.sep)) continue;

    if (entry.isDirectory()) {
      collectDirectoryFiles(rootDir, nextRel, out);
    } else if (entry.isFile()) {
      if (isSensitiveFileName(entry.name)) continue;
      const posixName = nextRel.split(path.sep).join('/');
      out.push({
        name: posixName,
        data: fs.readFileSync(nextAbs),
      });
    }
  }
}

export function collectSiteExportFiles(rootDir = process.cwd()): ZipFileEntry[] {
  const normalizedRoot = path.resolve(rootDir);
  const files: ZipFileEntry[] = [];

  for (const relFile of ALLOWED_ROOT_FILES) {
    if (isSensitiveFileName(relFile)) continue;
    const absFile = path.resolve(normalizedRoot, relFile);
    if (!absFile.startsWith(normalizedRoot + path.sep)) continue;
    if (!fs.existsSync(absFile)) continue;
    const stat = fs.lstatSync(absFile);
    if (stat.isSymbolicLink() || !stat.isFile()) continue;
    files.push({
      name: relFile,
      data: fs.readFileSync(absFile),
    });
  }

  for (const relDir of ALLOWED_SOURCE_DIRS) {
    collectDirectoryFiles(normalizedRoot, relDir, files);
  }

  return files;
}

export function createZipBuffer(entries: readonly ZipFileEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });
    const crc = computeCrc32(uncompressed);

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // compression method: deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compressed);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // compression method: deflate
    centralHeader.writeUInt16LE(0, 12); // mod time
    centralHeader.writeUInt16LE(0, 14); // mod date
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // central dir start disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export function buildSiteSourceZip(rootDir = process.cwd()): {
  buffer: Buffer;
  fileCount: number;
} {
  const files = collectSiteExportFiles(rootDir);
  return {
    buffer: createZipBuffer(files),
    fileCount: files.length,
  };
}
