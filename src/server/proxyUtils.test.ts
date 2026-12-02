import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isRestrictedHost,
  normalizeSearchOrUrl,
  parseBingHtml,
  parseDuckDuckGoHtml,
  rewriteProxiedHtml,
  validateProxyTargetUrl,
} from './proxyUtils';

test('normalizeSearchOrUrl detects URLs vs search queries accurately', () => {
  assert.deepEqual(normalizeSearchOrUrl('https://example.com/test'), {
    type: 'url',
    value: 'https://example.com/test',
  });
  assert.deepEqual(normalizeSearchOrUrl('en.wikipedia.org/wiki/Calculus'), {
    type: 'url',
    value: 'https://en.wikipedia.org/wiki/Calculus',
  });
  assert.deepEqual(normalizeSearchOrUrl('example.com?q=hello'), {
    type: 'url',
    value: 'https://example.com?q=hello',
  });
  assert.deepEqual(normalizeSearchOrUrl('//en.wikipedia.org/wiki/Math'), {
    type: 'url',
    value: 'https://en.wikipedia.org/wiki/Math',
  });
  assert.deepEqual(normalizeSearchOrUrl('photosynthesis notes'), {
    type: 'search',
    value: 'photosynthesis notes',
  });
  assert.deepEqual(normalizeSearchOrUrl('calculus'), {
    type: 'search',
    value: 'calculus',
  });
});

test('isRestrictedHost blocks loopback, private ranges, and cloud metadata IPs', () => {
  assert.equal(isRestrictedHost('localhost'), true);
  assert.equal(isRestrictedHost('127.0.0.1'), true);
  assert.equal(isRestrictedHost('10.0.4.12'), true);
  assert.equal(isRestrictedHost('172.16.0.1'), true);
  assert.equal(isRestrictedHost('192.168.1.10'), true);
  assert.equal(isRestrictedHost('169.254.169.254'), true);
  assert.equal(isRestrictedHost('::1'), true);
  assert.equal(isRestrictedHost('metadata.google.internal'), true);

  assert.equal(isRestrictedHost('8.8.8.8'), false);
  assert.equal(isRestrictedHost('en.wikipedia.org'), false);
});

test('validateProxyTargetUrl handles bare domains, wrapped URLs, referers, and rejects restricted hosts', () => {
  assert.equal(validateProxyTargetUrl('file:///etc/passwd').ok, false);
  assert.equal(validateProxyTargetUrl('http://127.0.0.1:3000').ok, false);
  assert.equal(validateProxyTargetUrl('https://example.com/docs').ok, true);

  const bare = validateProxyTargetUrl('example.com/path');
  assert.equal(bare.ok, true);
  if (bare.ok) assert.equal(bare.url.toString(), 'https://example.com/path');

  const protoRel = validateProxyTargetUrl('//example.com/assets');
  assert.equal(protoRel.ok, true);
  if (protoRel.ok) assert.equal(protoRel.url.toString(), 'https://example.com/assets');

  const wrapped = validateProxyTargetUrl('/api/proxy?url=https%3A%2F%2Fexample.com%2Fnested');
  assert.equal(wrapped.ok, true);
  if (wrapped.ok) assert.equal(wrapped.url.toString(), 'https://example.com/nested');

  const relWithRef = validateProxyTargetUrl('/wiki/Calculus', 'https://en.wikipedia.org/wiki/Main_Page');
  assert.equal(relWithRef.ok, true);
  if (relWithRef.ok) assert.equal(relWithRef.url.toString(), 'https://en.wikipedia.org/wiki/Calculus');
});

test('parseDuckDuckGoHtml extracts decoded result links and snippets', () => {
  const sample = `
    <div class="result">
      <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FTriangle">Triangle - Wikipedia</a>
      <a class="result__snippet">Khan Academy&#x27;s triangle is a polygon with three corners.</a>
    </div>
  `;
  const parsed = parseDuckDuckGoHtml(sample);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'Triangle - Wikipedia');
  assert.equal(parsed[0].url, 'https://en.wikipedia.org/wiki/Triangle');
  assert.match(parsed[0].snippet, /Khan Academy's triangle/);
});

test('rewriteProxiedHtml rewrites relative links and strips frame-blocking CSP meta tags', () => {
  const html = `<html><head><meta http-equiv="Content-Security-Policy" content="frame-ancestors 'none'"><link rel="stylesheet" href="/style.css"></head><body><a href="/search?a=1&amp;b=2">Search</a></body></html>`;
  const out = rewriteProxiedHtml(html, 'https://example.com/home');
  assert.equal(/Content-Security-Policy/i.test(out), false);
  assert.match(out, /href="\/api\/proxy\?url=https%3A%2F%2Fexample\.com%2Fstyle\.css"/);
  assert.match(out, /href="\/api\/proxy\?url=https%3A%2F%2Fexample\.com%2Fsearch%3Fa%3D1%26b%3D2"/);
});

test('parseBingHtml decodes Bing ck/a redirect URLs and extracts snippets', () => {
  const encodedTarget = 'a1' + Buffer.from('https://poki.com/en/g/subway-surfers', 'utf8').toString('base64url');
  const sample = `
    <li class="b_algo">
      <h2><a href="https://www.bing.com/ck/a?!&&p=123&u=${encodedTarget}&ntb=1">Subway Surfers - Play Free on Poki</a></h2>
      <div class="b_caption"><p>Dash as fast as you can in this endless runner.</p></div>
    </li>
  `;
  const parsed = parseBingHtml(sample);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'Subway Surfers - Play Free on Poki');
  assert.equal(parsed[0].url, 'https://poki.com/en/g/subway-surfers');
  assert.match(parsed[0].snippet, /endless runner/);
});

test('rewriteProxiedHtml rewrites CSS url(), data-src, xlink:href, referrer meta, and skips youtube-nocookie embed', () => {
  const html = `<html><head><meta name="referrer" content="origin"><style>.ico{background:url(/icons/logo.svg)}</style></head><body><img data-src="/img/thumb.png"><svg><use xlink:href="/sprite.svg#play"/></svg><iframe data-no-proxy="1" src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe></body></html>`;
  const out = rewriteProxiedHtml(html, 'https://example.com/watch');
  assert.equal(/content="origin"/i.test(out), false);
  assert.match(out, /<meta name="referrer" content="unsafe-url"/);
  assert.match(out, /url\(\/api\/proxy\?url=https%3A%2F%2Fexample\.com%2Ficons%2Flogo\.svg\)/);
  assert.match(out, /data-src="\/api\/proxy\?url=https%3A%2F%2Fexample\.com%2Fimg%2Fthumb\.png"/);
  assert.match(out, /xlink:href="\/api\/proxy\?url=https%3A%2F%2Fexample\.com%2Fsprite\.svg%23play"/);
  assert.match(out, /src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ"/);
});
