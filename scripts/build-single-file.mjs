// Builds umbreons-arcade.html: one file with the JS, CSS and cover art inlined, so it can be opened
// straight from disk or dropped on any host without a build step or a server.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const outFile = path.join(root, 'umbreons-arcade.html');

const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const build = spawnSync(process.execPath, [viteBin, 'build'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, VITE_STATIC: 'true', VITE_BASE_PATH: './' },
});

if (build.status !== 0) {
  console.error('vite build failed');
  process.exit(build.status ?? 1);
}

const assetsDir = path.join(distDir, 'assets');
const assets = fs.readdirSync(assetsDir);
const jsName = assets.find((file) => file.endsWith('.js'));
const cssName = assets.find((file) => file.endsWith('.css'));
if (!jsName || !cssName) {
  console.error('Build output is missing its JS or CSS bundle');
  process.exit(1);
}

let html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
let js = fs.readFileSync(path.join(assetsDir, jsName), 'utf8');
const css = fs.readFileSync(path.join(assetsDir, cssName), 'utf8');

// Public images are referenced by path; swap them for data URLs so the file has no side assets.
const coversDir = path.join(distDir, 'covers');
if (fs.existsSync(coversDir)) {
  for (const cover of fs.readdirSync(coversDir)) {
    const extension = path.extname(cover).toLowerCase();
    const mime =
      extension === '.png'
        ? 'image/png'
        : extension === '.webp'
          ? 'image/webp'
          : extension === '.svg'
            ? 'image/svg+xml'
            : 'image/jpeg';
    const dataUrl = `data:${mime};base64,${fs.readFileSync(path.join(coversDir, cover)).toString('base64')}`;
    js = js.split(`./covers/${cover}`).join(dataUrl).split(`/covers/${cover}`).join(dataUrl);
  }
}

// Inline scripts cannot contain a literal closing script tag, so escape every occurrence.
const inlineJs = js.replace(/<\/script/gi, '<\\/script');
const inlineCss = css.replace(/<\/style/gi, '<\\/style');

// Only the local bundle tags are removed; the Google Fonts stylesheet link is absolute and stays.
html = html
  .replace(/<script[^>]*\ssrc="[^"]*"[^>]*><\/script>\s*/gi, '')
  .replace(/<link[^>]*href="(?:\.\/)?assets\/[^"]*"[^>]*>\s*/gi, '');

// Replacer functions, not replacement strings: minified bundles contain `$&` and `` $` ``, which a
// string replacement would expand and corrupt.
html = html
  .replace('</head>', () => `  <style>\n${inlineCss}\n  </style>\n</head>`)
  .replace('</body>', () => `  <script type="module">\n${inlineJs}\n  </script>\n</body>`);

fs.writeFileSync(outFile, html, 'utf8');

// No external bundle or stylesheet tags may remain; the JS chunk's own dependency map is not a
// network reference, so it is checked by tag rather than by any "assets/…" string.
const leftoverScript = /<script[^>]*\ssrc=/i.test(html);
const leftoverCss = /<link[^>]*href="(?:\.\/)?assets\//i.test(html);
const mb = (fs.statSync(outFile).size / (1024 * 1024)).toFixed(2);
console.log(`wrote ${path.relative(root, outFile)} (${mb} MB)`);
if (leftoverScript || leftoverCss) {
  console.error('unresolved asset tags:', { leftoverScript, leftoverCss });
  process.exit(1);
}
