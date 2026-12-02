# Umbreon's Arcade

A desktop-in-the-browser game portal: a fake OS shell with a wallpaper, taskbar and draggable windows
that hosts an HTML5 game library, a built-in web proxy with its own search, tab cloaking, themes and an
owner-only upload pipeline.

## Features

- **Game library** — categories (Arcade, Puzzle, Strategy, Action, Ports, Flash, Retro, Custom), seven
  built-in titles (Prism Drift, 2048 Classic, Void Mines, Orbit Snake, Brick Breaker, Hexa Memory,
  TCG Card Shop Simulator), plus the [gn-math](https://github.com/gn-math) HTML and cover catalogs
  fetched server-side and cached for 30 minutes.
- **Proxy browser** — `/api/proxy` fetches a page, validates and rewrites its markup (links, forms, CSS
  `url()`, `srcset`, meta referrer) and streams it into the window, so relative sub-resources keep
  routing back through the proxy.
- **Search** — `/api/search` parses DuckDuckGo's HTML endpoint with a Bing fallback, and `/api/proxy`
  swaps Google's homepage and search results for consent-free rendered versions.
- **YouTube** — watch pages are re-rendered with `youtube-nocookie` embeds; home, search, shorts and
  feed pages are rendered from `ytInitialData`.
- **Tab cloaking** — rewrite the document title and favicon to a decoy, or show a full decoy screen.
- **Themes** — five presets (paper, slate, midnight, matcha, nordic) plus custom accent colours.
- **Task manager** — synthetic process list derived from the open windows (stable PIDs, memory shares,
  uptime).
- **Owner-only uploads** — import a self-contained `.html` game up to 600 MB, either as one streamed
  request or in 16 MB chunks with retries; optional cover search/fetch.
- **Site export** — `/api/export/site.zip` rebuilds the project's own source archive (allowlisted files,
  secrets and caches excluded).

## Stack

| Layer | Choice |
| --- | --- |
| UI | React 19, `motion`, `lucide-react`, Tailwind CSS 4 |
| Build | Vite 8 (+ `@tailwindcss/vite`, `@vitejs/plugin-react`) |
| Server | Express 4 running TypeScript directly through `tsx` |
| Auth / data | Firebase Authentication (Google popup) + Firestore |
| AI Studio metadata | `metadata.json`, `.env.example` |

## Getting started

Requires Node 20 or newer (verified on Node 24.19.0).

```bash
npm install --legacy-peer-deps
npm run dev
```

Open <http://localhost:3000>.

> `npm install` without `--legacy-peer-deps` fails with `ERESOLVE`: `package.json` pins
> `esbuild ^0.25.0` as a dev dependency while Vite 8 declares an optional peer of `esbuild ^0.27 || ^0.28`.
> The legacy-peer-deps install resolves cleanly — `npm run lint` and the test suite both pass after it.

Production:

```bash
npm run build     # vite build -> dist/
npm start         # NODE_ENV=production tsx server.ts
```

### Deploying to GitHub Pages

`.github/workflows/deploy-pages.yml` builds a static site on every push to `main` and publishes it with
GitHub's Pages actions. The build sets `VITE_STATIC=true` (the app skips `/api` and uses the bundled
catalog) and `VITE_BASE_PATH=/<repo>/` (Pages serves the site from a sub-path).

One-time setting: **Settings → Pages → Build and deployment → Source: GitHub Actions**. While the source
is a branch, Pages serves the repo's own `index.html`, whose `/src/main.tsx` entry is never built — that is
the blank page.

What the static build can and cannot do:

| Works on Pages | Needs the Node server (`npm run dev` / `npm start`) |
| --- | --- |
| Desktop shell, window manager, themes, cloaking, task manager | Proxy browser, search and favicon proxy |
| Built-in HTML5 games (bundled into the build) | Owner uploads and deletes |
| gn-math catalog, fetched from the browser (880+ games) | Site source export (`/api/export/site.zip`) |

Built-in games play from inline blob URLs and gn-math games load from `gn-math.github.io`, with covers
from `raw.githubusercontent.com`, so no server is involved.

### Environment

`.env` is optional and is loaded by the server through `dotenv`.

| Variable | Used by | Notes |
| --- | --- | --- |
| `PORT` | `server.ts` | Defaults to `3000`. `PORT=0` asks the OS for a free port. |
| `NODE_ENV` | `server.ts` | `production` serves `dist/`; anything else mounts Vite in middleware mode. |
| `DISABLE_HMR` | `vite.config.ts` | Set to `true` to disable file watching. |
| `APP_URL`, `GEMINI_API_KEY` | — | Listed in `.env.example` as AI Studio placeholders; the current code does not read them. |

### Firebase and the owner account

`firebase-applet-config.json` holds the public web config (project id, app id, web API key, auth domain).
The server uses its `projectId` to verify Firebase ID tokens against Google's
`securetoken` JWKS in `src/server/firebaseAuth.ts`, so uploads and site export require a signed-in,
email-verified owner.

The owner identity is hardcoded in two places — update both to transfer ownership:

- `src/constants/owner.ts` → `OWNER_EMAIL`
- `firestore.rules` → `isOwner()`

`firestore.rules` is default-deny and only opens the `ownerGames` collection to the verified owner;
`firebase-blueprint.json` describes that document shape.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Express + Vite middleware with the app on `PORT` |
| `npm run build` | Client bundle into `dist/` |
| `npm run preview` | `vite preview` against `dist/` |
| `npm start` | Production server (`NODE_ENV=production`) |
| `npm run lint` | `tsc --noEmit` type check |
| `npm run clean` | Remove `dist/` and `server.js` |

## API

| Route | Purpose |
| --- | --- |
| `GET /api/health` | Liveness probe |
| `GET /api/games` | Uploaded, built-in and gn-math catalog games |
| `POST /api/games` · `DELETE /api/games/:id` | Owner game records |
| `POST /api/games/upload` | Owner single-shot HTML upload (max 600 MB) |
| `POST /api/games/upload/start` · `…/:uploadId/chunk` · `…/:uploadId/finish` · `DELETE …/:uploadId` | Chunked upload (16 MB chunks) |
| `GET /api/games/:id/play` · `GET /api/games/:id/download` | Serve / download a game's HTML |
| `GET /api/games/cover-search` · `GET /api/uploads/cover/:file` · `GET /api/gnmath/cover/:file` | Cover discovery and delivery |
| `GET /api/search` | DuckDuckGo HTML with a Bing fallback, or a direct URL |
| `ALL /api/proxy` | Rewriting proxy (also renders Google and YouTube pages) |
| `GET /api/favicon` | Cached favicon proxy for the shell |
| `GET /api/export/site.zip` | Owner-only source archive download |

## Tests

Tests use Node's built-in runner with `tsx`:

```bash
node --import tsx --test "src/**/*.test.ts"
```

40 tests currently pass, covering the proxy rewriter and search parsers, YouTube parsing, the game
store, chunked uploads, cover fetching, the gn-math catalog, site export allowlisting, owner token
verification, cloaker targets, desktop icon ordering, themes and process metrics.

## Layout

```
server.ts                  Express app, Vite middleware, all routes
src/App.tsx                Desktop shell and window manager
src/components/            Taskbar, window frame, proxy browser, themes, task manager, uploads
src/server/                Game store, upload sessions, proxy/search/YouTube helpers, auth, export
src/utils/                 Cloaker, themes, desktop order, process metrics
public/covers/             Bundled cover art
firestore.rules            Default-deny rules, owner-only ownerGames
firebase-blueprint.json    Firestore entity schema
metadata.json              AI Studio app metadata
```

Runtime data lives in `.data/` (`games.json`, `uploads/`, `upload-covers/`) and is git-ignored.

## Notes

- The proxy and search features parse third-party HTML, so an upstream redesign or a datacenter-IP
  challenge can break them until the parsers are updated.
- In development the server answers `/@vite/client` with a WebSocket-free stub, so hot module reload is
  intentionally inactive; reload the page after edits.
- Both the upload endpoints and the site export respond `401`/`403` without a valid owner ID token.
