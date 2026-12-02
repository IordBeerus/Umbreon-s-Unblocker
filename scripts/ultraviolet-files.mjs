// The Ultraviolet proxy and the pieces its service worker needs, read straight out of
// node_modules and served from this origin. A service worker can only be registered from
// the origin it controls, and Ultraviolet rewrites proxied pages to load its client bundle
// from that same origin, so these cannot come from a CDN.
//
// `vite.config.ts` exposes them at /uv/ in development and emits them into the build, which
// keeps the vendor bundles out of version control.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const copies = [
  ['@titaniumnetwork-dev/ultraviolet/dist/uv.bundle.js', 'uv.bundle.js'],
  ['@titaniumnetwork-dev/ultraviolet/dist/uv.client.js', 'uv.client.js'],
  ['@titaniumnetwork-dev/ultraviolet/dist/uv.handler.js', 'uv.handler.js'],
  ['@titaniumnetwork-dev/ultraviolet/dist/uv.sw.js', 'uv.sw.js'],
  ['@mercuryworkshop/bare-mux/dist/worker.js', 'baremux-worker.js'],
  ['@mercuryworkshop/bare-mux/dist/index.js', 'baremux.js'],
  ['@mercuryworkshop/epoxy-transport/dist/index.mjs', 'epoxy.mjs'],
];

// Generated rather than copied because Ultraviolet's stock files hard-code absolute paths.
// `dir` is resolved from whichever script is executing, so the same files work under "/"
// (local server) or "/Umbreon-s-Unblocker/" (GitHub Pages) and inside the service worker,
// where there is no `document` and `self.location` already points at the worker script.
const configJsSource = `/* global Ultraviolet */
(function () {
  var here =
    (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) ||
    self.location.href;
  var dir = new URL('./', here).pathname;
  self.__uv$config = {
    prefix: dir + 'service/',
    encodeUrl: Ultraviolet.codec.xor.encode,
    decodeUrl: Ultraviolet.codec.xor.decode,
    handler: dir + 'uv.handler.js',
    client: dir + 'uv.client.js',
    bundle: dir + 'uv.bundle.js',
    config: dir + 'uv.config.js',
    sw: dir + 'uv.sw.js',
  };
})();
`;

const serviceWorkerSource = `/* global UVServiceWorker, __uv$config */
importScripts('uv.bundle.js', 'uv.config.js', 'uv.sw.js');

const ultraviolet = new UVServiceWorker();

self.addEventListener('fetch', (event) => {
  event.respondWith(ultraviolet.route(event) ? ultraviolet.fetch(event) : fetch(event.request));
});
`;

/** Every file the app serves from /uv/, in the order they are read. */
export function ultravioletFiles() {
  const files = copies.map(([from, name]) => {
    const source = path.join(root, 'node_modules', from);
    if (!fs.existsSync(source)) {
      throw new Error(`Ultraviolet is missing ${from} — run npm install first.`);
    }
    return { name, body: fs.readFileSync(source) };
  });

  return [
    ...files,
    { name: 'uv.config.js', body: configJsSource },
    { name: 'sw.js', body: serviceWorkerSource },
  ];
}
