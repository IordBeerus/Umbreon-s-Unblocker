import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  extractTitleFromHtml,
  GameStore,
  MAX_UPLOAD_BYTES,
  slugifyTitle,
  validateGameUpload,
} from './gameStore';

test('slugifyTitle produces clean filenames for .html downloads', () => {
  assert.equal(slugifyTitle('Prism Drift! (v2)'), 'prism-drift-v2');
  assert.equal(slugifyTitle('   '), 'custom-game');
});

test('extractTitleFromHtml reads <title> tag', () => {
  assert.equal(extractTitleFromHtml('<html><head><title>Space Runner</title></head></html>'), 'Space Runner');
  assert.equal(extractTitleFromHtml('<div>no title</div>'), null);
});

test('validateGameUpload rejects empty or non-HTML inputs', () => {
  assert.equal(validateGameUpload({ title: '', html: '<html></html>' }).ok, false);
  assert.equal(validateGameUpload({ title: 'Test', html: 'just plain text' }).ok, false);
  assert.equal(validateGameUpload({ title: 'Test', html: '<!doctype html><html><body>Hi</body></html>' }).ok, true);
});

test('MAX_UPLOAD_BYTES is configured to 600 MB and rejects oversized files', () => {
  assert.equal(MAX_UPLOAD_BYTES, 600 * 1024 * 1024);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kestrel-limit-'));
  try {
    const store = new GameStore(tmpDir);
    const tempFilePath = path.join(store.getUploadsDir(), 'tmp-oversized.html');
    fs.writeFileSync(tempFilePath, '<!doctype html><html></html>', 'utf8');

    const rejected = store.registerUploadedGameFile({
      title: 'Too Big Game',
      tempFilePath,
      sizeBytes: MAX_UPLOAD_BYTES + 1,
    });
    assert.equal(rejected.ok, false);
    if (!rejected.ok) {
      assert.match(rejected.error, /600 MB/);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GameStore persists uploaded games and removes them cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kestrel-test-'));
  try {
    const store = new GameStore(tmpDir);
    const initialCount = store.listGames().length;
    assert.ok(initialCount >= 6);

    const added = store.addUploadedGame({
      title: 'Mini Clicker',
      category: 'Arcade',
      html: '<!doctype html><html><body><button>Click</button></body></html>',
    });
    assert.equal(added.ok, true);
    if (!added.ok) return;

    assert.equal(store.listGames().length, initialCount + 1);
    const fetched = store.getGameHtml(added.game.id);
    assert.ok(fetched);
    assert.equal(fetched.item.title, 'Mini Clicker');
    assert.match(fetched.html, /<button>Click<\/button>/);

    // Also verify streamed file registration and getGameFileInfo
    const tempFilePath = path.join(store.getUploadsDir(), 'tmp-stream.html');
    const sampleHtml = '<!doctype html><html><body><canvas></canvas></body></html>';
    fs.writeFileSync(tempFilePath, sampleHtml, 'utf8');
    const streamed = store.registerUploadedGameFile({
      title: 'Streamed Archive Game',
      category: 'Custom',
      tempFilePath,
      sizeBytes: Buffer.byteLength(sampleHtml, 'utf8'),
    });
    assert.equal(streamed.ok, true);
    if (!streamed.ok) return;

    const info = store.getGameFileInfo(streamed.game.id);
    assert.ok(info);
    assert.equal(info.item.title, 'Streamed Archive Game');
    assert.equal(fs.existsSync(info.filePath), true);

    const coverFile = `${streamed.game.id}.png`;
    const coverPath = path.join(store.getUploadCoversDir(), coverFile);
    fs.writeFileSync(coverPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const updatedWithCover = store.setUploadedGameCover(streamed.game.id, {
      coverFile,
      coverUrl: `/api/uploads/cover/${coverFile}`,
    });
    assert.equal(updatedWithCover?.coverUrl, `/api/uploads/cover/${coverFile}`);
    assert.ok(store.getUploadedCoverAsset(coverFile));

    assert.equal(store.deleteUploadedGame(added.game.id), true);
    assert.equal(store.deleteUploadedGame(streamed.game.id), true);
    assert.equal(fs.existsSync(coverPath), false);
    assert.equal(store.listGames().length, initialCount);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GameStore includes TCG Card Shop Simulator WebGL port with cover and playUrl', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kestrel-tcg-'));
  try {
    const store = new GameStore(tmpDir);
    const tcg = store.listGames().find((g) => g.id === 'tcg-card-shop-simulator');
    assert.ok(tcg);
    assert.equal(tcg.title, 'TCG Card Shop Simulator');
    assert.equal(tcg.category, 'Ports');
    assert.equal(tcg.featured, true);
    assert.equal(tcg.coverUrl, '/covers/tcg-card-shop-simulator.jpg');
    assert.equal(tcg.playUrl, 'https://iordbeerus.github.io/TGC-CARD-GAME/');

    const htmlEntry = store.getGameHtml('tcg-card-shop-simulator');
    assert.ok(htmlEntry);
    assert.match(htmlEntry.html, /https:\/\/iordbeerus\.github\.io\/TGC-CARD-GAME\//);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

