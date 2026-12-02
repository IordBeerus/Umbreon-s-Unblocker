# Umbreon's Arcade

A desktop-in-the-browser game portal: a fake OS shell with a wallpaper, taskbar and draggable windows
that hosts an HTML5 game library, a built-in web proxy with its own search, tab cloaking, themes and an
owner-only upload pipeline.

## Features

- **Game library** — categories (Arcade, Puzzle, Strategy, Action, Ports, Flash, Retro, Custom), seven
  built-in titles (Prism Drift, 2048 Classic, Void Mines, Orbit Snake, Brick Breaker, Hexa Memory,
  TCG Card Shop Simulator), plus the [gn-math](https://github.com/gn-math) HTML and cover catalogs
  fetched server-side and cached for 30 minutes.
- **Proxy browser** — the console runs [Ultraviolet](https://github.com/titaniumnetwork-dev/Ultraviolet):
  a service worker intercepts every request a proxied page makes and tunnels it through Wisp, so pages
  load with their own scripts, styles and XHR instead of being rewritten by this server. When the browser
  cannot host a service worker (or no transport answers) it falls back to `/api/proxy`, which rewrites
  markup (links, forms, CSS `url()`, `srcset`, meta referrer) and streams it into the window.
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
npm install
npm run dev
```

Open <http://localhost:3000>.

> The `esbuild` dev dependency is pinned to `^0.28.0` to match the optional peer range Vite 8 declares.
> An older `^0.25.0` pin made plain `npm install` fail with `ERESOLVE` on Vercel and in CI, before any
> build step ran.

Production:

```bash
npm run build     # vite build -> dist/
npm start         # NODE_ENV=production tsx server.ts
```

### Deployment

One Express codebase, two deployable halves:

- **API** — `api/index.ts` exports the Express app as a Vercel Node function, and `vercel.json` builds the
  Vite client into `dist` while routing `/api/*` to that function.
- **Frontend** — any static host. `VITE_API_BASE` points the client at a deployed API; when it is empty,
  every `/api/...` call stays same-origin, which is what `npm run dev` and a single Node host need.

`npm run dev` runs `server.local.ts`, which adds the Vite middleware and the HTTP listener on top of the
same app Vercel serves.

#### Vercel

Import the repository and deploy — `vercel.json` supplies the install command, build command, output
directory and the `/api/*` rewrite, so the proxy, search, favicon, games and export routes all run there.

Vercel's Node functions cap request and response bodies at 4.5 MB and have a per-plan execution timeout, so
the largest proxied media and the 600 MB upload path are not a good fit there.

#### Proxy engine

The proxy window is an Ultraviolet console (`src/components/ProxyBrowserView.tsx`, styled by its own
`uv-` sheet). `vite.config.ts` serves the Ultraviolet bundle, its bare-mux worker and the Epoxy transport
from `/uv/` in development and emits them into every build, read out of `node_modules` rather than
committed (`scripts/ultraviolet-files.mjs`). Ultraviolet rewrites pages to load its client from this
origin, so it must be served from here.

A service worker cannot fetch anything by itself, so the page needs a transport:

| Host | Engine | Why |
| --- | --- | --- |
| `npm run dev` · `npm start` (this Express server) | Ultraviolet over Wisp at `/wisp/` | `server.local.ts` mounts `@mercuryworkshop/wisp-js` on the same HTTP server |
| Static site with `VITE_API_BASE` | `/api/proxy` | No server of its own to run a transport, so the API fetches the page |
| Single file, or static site without an API | Public CORS relay | No service worker (`file://`) and no API host |

`src/utils/ultraviolet.ts` probes the transport with a WebSocket handshake before registering anything,
so a host without one keeps using the fallback instead of handing back a broken worker. The console
shows which engine is live and accepts another Wisp address (kept in `localStorage`) for a build served
from a static host. Versions are pinned to the pairs the transport interface expects:
Ultraviolet 3 with bare-mux 2 and Epoxy 2 (Epoxy 3 speaks the newer `proxy-transports` interface).

YouTube keeps its own route: Ultraviolet loads YouTube's app shell but its feed stays empty, so a
watch/shorts/`youtu.be` address plays through the `youtube-nocookie` player and browse/search pages are
served by `/api/proxy` (or the relayed grid on a static build).

#### Single file

`npm run build:single` writes `umbreons-arcade.html`: the JS, CSS and cover art inlined into one file that
runs straight from disk (`file://`), from a USB stick, or from any static host, with no build step and no
side assets. It is the same static build as GitHub Pages: built-in games, the gn-math catalog and the proxy
window all work without a server. Ultraviolet cannot run there — a `file://` document cannot register a
service worker — so the console reports the relay engine and its pages come through the public relays.

With no `VITE_API_BASE`, the proxy window relays pages through public CORS proxies
(`proxy.corsfix.com`, `api.allorigins.win`) instead of `/api/proxy`, renders the answer with `srcDoc` and a
`<base>` so relative assets resolve, and sends link clicks and GET form submits back to the app to relay
the next page (`src/utils/clientProxy.ts`). Free relays are slow and occasionally rate-limited, so a page
can take a few seconds or fail with a message in the window; the search results page still needs the API
host, and a bare domain in the address bar opens the site directly.

YouTube is handled separately in this mode because its page cannot be relayed: a watch/shorts/you tu.be
address plays through the youtube-nocookie player in the viewport, and search or browse pages are rebuilt
from the relayed `ytInitialData` into the app's own video grid, whose cards and search box relay the next
page. The player needs a real http(s) origin with a referrer: YouTube answers `error 153` / "This video is
unavailable" for `file://` pages and for `http://127.0.0.1`, so serve it (for example
`python -m http.server`) and browse it on `http://localhost` while testing.

Set `VITE_API_BASE` to use the real proxy instead:

```bash
VITE_API_BASE=https://your-app.vercel.app npm run build:single
```

In this build the built-in games are rendered from their inline HTML via `srcDoc`; `blob:` URLs are not
navigable inside a sandboxed frame in Chromium, which previously left the game window blank.

#### GitHub Pages

`.github/workflows/deploy-pages.yml` builds the static client and publishes it with GitHub's Pages actions.
Set the repository variable **`VITE_API_BASE`** (Settings → Secrets and variables → Actions → Variables) to
the Vercel URL, e.g. `https://umbreon-s-unblocker.vercel.app`, and the Pages site calls that API directly —
the server reflects the caller's `Origin`, so the proxy, search and favicon work cross-origin.

Without `VITE_API_BASE` the static build stays self-contained: the desktop, themes, cloaking and game
library work (built-in games from blob URLs, gn-math from `gn-math.github.io`), and the proxy window says
it needs an API host.

The workflow also needs **Settings → Pages → Source: GitHub Actions**; while the source is a branch, Pages
serves the repo's own `index.html`, whose `/src/main.tsx` entry is never built.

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
| `npm run build:single` | One self-contained `umbreons-arcade.html` |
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
| `WS /wisp/` | Wisp transport for the Ultraviolet console (`server.local.ts`, not on serverless) |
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
