import path from 'node:path';
import express from 'express';
import { server as wisp } from '@mercuryworkshop/wisp-js/server';
import { extractProxyTargetFromReferer } from './src/server/proxyUtils';
import { app } from './server';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  // Route relative dynamic script/resource requests originating inside a proxied iframe back through /api/proxy
  app.use((req, res, next) => {
    const refTarget = extractProxyTargetFromReferer(
      typeof req.headers.referer === 'string' ? req.headers.referer : undefined
    );
    const isInternalPath =
      req.path === '/' ||
      req.path.startsWith('/api/') ||
      req.path.startsWith('/@') ||
      req.path.startsWith('/node_modules/') ||
      req.path.startsWith('/__vite') ||
      req.path.startsWith('/uv/') ||
      req.path.startsWith('/wisp');
    if (refTarget && !isInternalPath) {
      try {
        const abs = new URL(req.originalUrl, refTarget).toString();
        res.redirect(307, `/api/proxy?url=${encodeURIComponent(abs)}`);
        return;
      } catch {
        // fall through
      }
    }
    next();
  });

  if (!isProduction) {
    // Serve a WebSocket-free @vite/client stub since HMR is disabled behind the Cloud Run proxy
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1d' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Umbreons Arcade server listening on http://localhost:${PORT}`);
  });
  httpServer.requestTimeout = 0;
  httpServer.headersTimeout = 120_000;

  // Ultraviolet tunnels every proxied request through a Wisp server. Serving one from the
  // same origin means the browser proxy needs no third-party host. Static deployments
  // (GitHub Pages) have no server, so there the app falls back to its API proxy/relay.
  httpServer.on('upgrade', (req, socket, head) => {
    const target = req.url || '';
    if (!target.startsWith('/wisp')) {
      socket.destroy();
      return;
    }
    wisp.routeRequest(req, socket, head);
  });
}

void startServer();
