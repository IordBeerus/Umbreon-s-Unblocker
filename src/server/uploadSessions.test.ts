import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GameStore, MAX_UPLOAD_BYTES } from './gameStore';
import { ChunkedUploadManager } from './uploadSessions';

test('ChunkedUploadManager assembles sequential chunks, supports retries, and registers game file', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chunk-test-'));
  try {
    const store = new GameStore(tmpDir);
    const manager = new ChunkedUploadManager(store.getUploadsDir());

    const part1 = Buffer.from('<!doctype html><html><head><title>Big Game</title></head>', 'utf8');
    const part2 = Buffer.from('<body><canvas id="c"></canvas></body></html>', 'utf8');
    const total = part1.length + part2.length;

    const started = manager.createSession({
      ownerUid: 'owner-1',
      title: 'Big Game',
      category: 'Arcade',
      totalBytes: total,
    });
    assert.equal(started.ok, true);
    if (!started.ok) return;

    // Wrong owner cannot append or finalize
    const badOwner = manager.appendChunk(started.session.id, 'other-uid', 0, part1);
    assert.equal(badOwner.ok, false);

    // Append chunk 1, retry chunk 1 at offset 0 idempotently, then append chunk 2
    assert.deepEqual(manager.appendChunk(started.session.id, 'owner-1', 0, part1), {
      ok: true,
      receivedBytes: part1.length,
    });
    assert.deepEqual(manager.appendChunk(started.session.id, 'owner-1', 0, part1), {
      ok: true,
      receivedBytes: part1.length,
    });
    assert.deepEqual(manager.appendChunk(started.session.id, 'owner-1', part1.length, part2), {
      ok: true,
      receivedBytes: total,
    });

    const finalized = manager.finalizeSession(started.session.id, 'owner-1');
    assert.equal(finalized.ok, true);
    if (!finalized.ok) return;

    const registered = store.registerUploadedGameFile({
      title: finalized.session.title,
      category: finalized.session.category,
      description: finalized.session.description,
      controls: finalized.session.controls,
      tempFilePath: finalized.session.tempFilePath,
      sizeBytes: finalized.session.receivedBytes,
    });
    assert.equal(registered.ok, true);
    if (!registered.ok) return;

    const loaded = store.getGameHtml(registered.game.id);
    assert.ok(loaded);
    assert.equal(loaded.item.sizeBytes, total);
    assert.equal(loaded.html, part1.toString('utf8') + part2.toString('utf8'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ChunkedUploadManager rejects files above 600 MB', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chunk-limit-'));
  try {
    const manager = new ChunkedUploadManager(tmpDir);
    const tooBig = manager.createSession({
      ownerUid: 'owner-1',
      title: 'Too Large',
      totalBytes: MAX_UPLOAD_BYTES + 1,
    });
    assert.equal(tooBig.ok, false);
    if (!tooBig.ok) {
      assert.equal(tooBig.status, 413);
    }

    const justUnder = manager.createSession({
      ownerUid: 'owner-1',
      title: 'Allowed 400MB Game',
      totalBytes: 400 * 1024 * 1024,
    });
    assert.equal(justUnder.ok, true);
    if (justUnder.ok) {
      manager.abortSession(justUnder.session.id);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
