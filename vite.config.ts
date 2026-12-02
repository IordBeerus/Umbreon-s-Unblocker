import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {ultravioletFiles} from './scripts/ultraviolet-files.mjs';

/**
 * Serves the Ultraviolet proxy from /uv/ in development and emits it into the build.
 *
 * These are large vendor bundles read straight out of node_modules. They have to live on
 * this origin for the service worker to control them, and keeping them out of public/
 * keeps them out of version control while still shipping with every build.
 */
function ultravioletAssets(): Plugin {
  let files: ReturnType<typeof ultravioletFiles> = [];
  const load = () => {
    if (files.length === 0) files = ultravioletFiles();
    return files;
  };

  return {
    name: 'umbreon-ultraviolet',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        const match = load().find((file) => pathname === `/uv/${file.name}`);
        if (!match) {
          next();
          return;
        }
        res.setHeader(
          'Content-Type',
          pathname.endsWith('.js') || pathname.endsWith('.mjs')
            ? 'application/javascript; charset=utf-8'
            : 'application/octet-stream'
        );
        // A cached copy of an older Ultraviolet/bare-mux pair would talk a different transport
        // protocol than the service worker, so always hand the browser the current one.
        res.setHeader('Cache-Control', 'no-store');
        res.end(match.body);
      });
    },
    generateBundle() {
      for (const file of load()) {
        this.emitFile({type: 'asset', fileName: `uv/${file.name}`, source: file.body});
      }
    },
  };
}

export default defineConfig(() => {
  return {
    // GitHub Pages serves the site from /<repo>/, so the deploy workflow sets
    // VITE_BASE_PATH. Local dev and server builds keep the root base.
    base: process.env.VITE_BASE_PATH || '/',
    plugins: [
      react(),
      tailwindcss(),
      ultravioletAssets(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
