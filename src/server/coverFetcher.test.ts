import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extFromCoverType,
  findMatchingGnMathCovers,
  isMatchingSteamTitle,
  parseBingImageCandidates,
} from './coverFetcher';
import type { GameItem } from '../types';

test('isMatchingSteamTitle matches exact and token-overlapping game titles without false positives', () => {
  assert.equal(isMatchingSteamTitle('Hollow Knight', 'Hollow Knight'), true);
  assert.equal(isMatchingSteamTitle('Geometry Dash', 'Geometry Dash'), true);
  assert.equal(isMatchingSteamTitle('2048', 'Call of Duty'), false);
});

test('parseBingImageCandidates extracts decoded HTTP/HTTPS image URLs and ignores unsafe targets', () => {
  const sampleHtml = `
    <a m="{&quot;murl&quot;:&quot;https://example.com/slope.jpg&amp;w=600&quot;}"></a>
    <a m="{&quot;murl&quot;:&quot;http://127.0.0.1/secret.png&quot;}"></a>
    <a m="{&quot;murl&quot;:&quot;https://cdn.site.org/cover.webp&quot;}"></a>
  `;
  const parsed = parseBingImageCandidates(sampleHtml);
  assert.deepEqual(parsed, [
    'https://example.com/slope.jpg&w=600',
    'https://cdn.site.org/cover.webp',
  ]);
});

test('extFromCoverType selects appropriate file extension from content type or URL', () => {
  assert.equal(extFromCoverType('image/png', 'https://example.com/img'), '.png');
  assert.equal(extFromCoverType('image/webp', 'https://example.com/img'), '.webp');
  assert.equal(extFromCoverType('application/octet-stream', 'https://example.com/art.png?v=1'), '.png');
  assert.equal(extFromCoverType('image/jpeg', 'https://example.com/img'), '.jpg');
});

test('findMatchingGnMathCovers prioritizes exact matches from gn-math catalog', () => {
  const catalog: GameItem[] = [
    {
      id: 'gn-1',
      title: 'Slope',
      slug: 'slope',
      category: 'Arcade',
      description: 'Slope game',
      controls: 'Keyboard',
      source: 'gnmath',
      accentColor: '#0067c0',
      artVariant: 'custom',
      coverUrl: '/api/gnmath/cover/1.png',
      sizeBytes: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  assert.deepEqual(findMatchingGnMathCovers('Slope', catalog), [
    { url: '/api/gnmath/cover/1.png', source: 'gnmath' },
  ]);
});
