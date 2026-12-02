import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildSiteSourceZip,
  collectSiteExportFiles,
  isSensitiveFileName,
} from './siteExport';

test('isSensitiveFileName blocks secret env and key files while allowing .env.example', () => {
  assert.equal(isSensitiveFileName('.env'), true);
  assert.equal(isSensitiveFileName('.env.local'), true);
  assert.equal(isSensitiveFileName('private.pem'), true);
  assert.equal(isSensitiveFileName('service.key'), true);
  assert.equal(isSensitiveFileName('.env.example'), false);
  assert.equal(isSensitiveFileName('server.ts'), false);
});

test('collectSiteExportFiles includes allowlisted source files and excludes secrets and caches', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'umbreon-zip-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'package.json'), '{"name":"test"}');
    fs.writeFileSync(path.join(tmpDir, '.env'), 'SECRET=12345');
    fs.writeFileSync(path.join(tmpDir, '.env.example'), 'SECRET=');
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'src', 'App.tsx'), 'export default function App() {}');
    fs.writeFileSync(path.join(tmpDir, 'src', '.env.local'), 'LEAK=1');
    fs.mkdirSync(path.join(tmpDir, '.data'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, '.data', 'cache.json'), '{}');

    const files = collectSiteExportFiles(tmpDir);
    const names = files.map((f) => f.name);

    assert.ok(names.includes('package.json'));
    assert.ok(names.includes('.env.example'));
    assert.ok(names.includes('src/App.tsx'));
    assert.ok(!names.includes('.env'));
    assert.ok(!names.includes('src/.env.local'));
    assert.ok(!names.some((n) => n.startsWith('.data')));

    const { buffer, fileCount } = buildSiteSourceZip(tmpDir);
    assert.equal(fileCount, 3);
    // Standard PKZIP local file header signature PK\x03\x04
    assert.equal(buffer.readUInt32LE(0), 0x04034b50);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
