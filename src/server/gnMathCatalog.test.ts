import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyGnMathCategory,
  inferCoverContentType,
  mapZonesToEntries,
  resolveGnMathSafeAssetName,
  sanitizeGnMathHtml,
} from './gnMathCatalog';

test('resolveGnMathSafeAssetName strips placeholder prefix and rejects traversal', () => {
  assert.equal(resolveGnMathSafeAssetName('{HTML_URL}/0-fix2.html', '{HTML_URL}/'), '0-fix2.html');
  assert.equal(resolveGnMathSafeAssetName('{COVER_URL}/194-m.png', '{COVER_URL}/'), '194-m.png');
  assert.equal(resolveGnMathSafeAssetName('{HTML_URL}/../secret.html', '{HTML_URL}/'), null);
  assert.equal(resolveGnMathSafeAssetName('https://discord.gg/invite', '{HTML_URL}/'), null);
});

test('classifyGnMathCategory maps special tags and titles cleanly', () => {
  assert.equal(classifyGnMathCategory("Five Nights at Freddy's", ['port']), 'Ports');
  assert.equal(classifyGnMathCategory('Vex 1', ['flash']), 'Flash');
  assert.equal(classifyGnMathCategory('Super Mario 64', ['emulator', 'n64']), 'Retro');
  assert.equal(classifyGnMathCategory('2048 Cupcakes'), 'Puzzle');
  assert.equal(classifyGnMathCategory('Bloons TD 5'), 'Strategy');
  assert.equal(classifyGnMathCategory('Minecraft 1.12.2'), 'Action');
  assert.equal(classifyGnMathCategory('Slope'), 'Arcade');
});

test('mapZonesToEntries converts gn-math zones into GameItem entries with cover proxy URLs', () => {
  const entries = mapZonesToEntries([
    {
      id: -1,
      name: '[!] SUGGEST GAMES',
      cover: '{COVER_URL}/dc.png',
      url: 'https://discord.gg/abc',
    },
    {
      id: 0,
      name: 'Bowmasters',
      cover: '{COVER_URL}/0.png',
      url: '{HTML_URL}/0-fix2.html',
      author: 'Playgendary',
      featured: true,
    },
    {
      id: 1,
      name: 'OvO',
      cover: '{COVER_URL}/1.png',
      url: '{HTML_URL}/1-fix2.html',
    },
  ]);

  assert.equal(entries.length, 2);
  assert.equal(entries[0].item.id, 'gn-0');
  assert.equal(entries[0].item.source, 'gnmath');
  assert.equal(entries[0].item.featured, true);
  assert.equal(entries[0].item.coverUrl, '/api/gnmath/cover/0.png');
  assert.equal(entries[0].htmlFile, '0-fix2.html');
  assert.equal(entries[1].item.id, 'gn-1');
  assert.equal(entries[1].item.coverUrl, '/api/gnmath/cover/1.png');
});

test('sanitizeGnMathHtml removes leading gtag script without harming game HTML', () => {
  const raw =
    '<script async src="https://www.googletagmanager.com/gtag/js?id=G-L7856P3VNT"></script>' +
    '<script>window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag(\'js\', new Date()); gtag(\'config\', \'G-L7856P3VNT\');</script>' +
    '<!DOCTYPE html><html><head><base href="https://cdn.jsdelivr.net/gh/example/game/"></head><body><canvas></canvas></body></html>';

  const clean = sanitizeGnMathHtml(raw);
  assert.doesNotMatch(clean, /googletagmanager\.com\/gtag/i);
  assert.match(clean, /^<!DOCTYPE html>/);
  assert.match(clean, /<base href="https:\/\/cdn\.jsdelivr\.net\/gh\/example\/game\/">/);
});

test('inferCoverContentType picks correct image MIME types', () => {
  assert.equal(inferCoverContentType('0.png'), 'image/png');
  assert.equal(inferCoverContentType('cover.jpg'), 'image/jpeg');
  assert.equal(inferCoverContentType('art.webp'), 'image/webp');
});
