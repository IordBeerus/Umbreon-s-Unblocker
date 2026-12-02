/**
 * Ultraviolet engine.
 *
 * Ultraviolet proxies a page inside a service worker: the viewport navigates to
 * `<base>/uv/service/<encoded address>`, the worker intercepts that navigation and every
 * request the page makes, and forwards them through a Wisp transport to a server that
 * fetches them for the browser. That means it only works where
 *
 *   1. the page is served over http(s) from an origin, so a service worker can control it
 *      (a `file://` document or the single-file build cannot), and
 *   2. a Wisp transport answers. `server.local.ts` mounts one at /wisp/ on the same
 *      origin, so a self-hosted or locally running build is fully proxied; a static host
 *      such as GitHub Pages has no server, and there the app keeps using the API proxy or
 *      the public relay instead.
 */

// The single-file build uses a relative base ("./"), which is meaningless for the
// origin-absolute paths a service worker needs, so it is treated as the site root.
const RAW_BASE = import.meta.env.BASE_URL || '/';
const BASE_URL = RAW_BASE.startsWith('.') ? '/' : RAW_BASE.replace(/\/*$/, '/');

/** Directory the Ultraviolet files are served from. */
export const UV_DIR = `${BASE_URL}uv/`;

/** Path prefix the service worker intercepts. Must stay inside the worker's scope. */
export const UV_SERVICE_PREFIX = `${UV_DIR}service/`;

const WISP_PATH = `${BASE_URL}wisp/`;

export const WISP_STORAGE_KEY = 'uv_wisp_url_v1';

export type ProxyEngineName = 'ultraviolet' | 'server' | 'relay';

export interface UltravioletSession {
  /** Wisp endpoint the worker tunnels through. */
  wispUrl: string;
  /** Short human-readable transport description for the UI. */
  transport: string;
}

interface UltravioletGlobal {
  codec: { xor: { encode(url: string): string; decode(value: string): string } };
  version?: string;
}

interface BareMuxGlobal {
  BareMuxConnection: new (worker?: string) => {
    setTransport(path: string, options: unknown[], transferables?: Transferable[]): Promise<void>;
    getTransport(): Promise<string>;
  };
}

declare global {
  interface Window {
    Ultraviolet?: UltravioletGlobal;
    BareMux?: BareMuxGlobal;
  }
}

let session: UltravioletSession | null = null;
// The bare-mux connection owns the MessagePort the service worker asks for, so it has to
// outlive the component that started it.
let connection: InstanceType<BareMuxGlobal['BareMuxConnection']> | null = null;

const loadedScripts = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  const existing = loadedScripts.get(src);
  if (existing) return existing;

  const promise = new Promise<void>((resolve, reject) => {
    const element = document.createElement('script');
    element.src = src;
    element.async = true;
    element.onload = () => resolve();
    element.onerror = () => {
      loadedScripts.delete(src);
      reject(new Error(`Could not load ${src}`));
    };
    document.head.appendChild(element);
  });

  loadedScripts.set(src, promise);
  return promise;
}

/** The Wisp server this site serves itself, unless the user points the app somewhere else. */
export function defaultWispUrl(): string {
  const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${window.location.host}${WISP_PATH}`;
}

export function savedWispUrl(): string {
  try {
    return localStorage.getItem(WISP_STORAGE_KEY) || defaultWispUrl();
  } catch {
    return defaultWispUrl();
  }
}

export function saveWispUrl(url: string): void {
  try {
    localStorage.setItem(WISP_STORAGE_KEY, url);
  } catch {
    // storage is optional
  }
}

/** A Wisp endpoint is a WebSocket, so the only honest readiness check is a handshake. */
function probeWisp(url: string, timeoutMs = 4000): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    let socket: WebSocket | null = null;

    const finish = (reachable: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        // already closing
      }
      resolve(reachable);
    };

    const timer = window.setTimeout(() => finish(false), timeoutMs);

    try {
      socket = new WebSocket(url);
      socket.onopen = () => finish(true);
      socket.onclose = () => finish(false);
      socket.onerror = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

/**
 * `navigator.serviceWorker.ready` waits for a worker controlling the *page*, and this worker
 * is scoped to the proxy prefix, so it would never resolve. Watch the registration instead.
 */
function waitForActivation(
  registration: ServiceWorkerRegistration,
  timeoutMs = 8000
): Promise<void> {
  const worker = registration.active ?? registration.installing ?? registration.waiting;
  if (!worker || worker.state === 'activated') return Promise.resolve();

  return new Promise<void>((resolve) => {
    const finish = () => {
      window.clearTimeout(timer);
      worker.removeEventListener('statechange', onStateChange);
      resolve();
    };
    const onStateChange = () => {
      if (worker.state === 'activated' || worker.state === 'redundant') finish();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    worker.addEventListener('statechange', onStateChange);
  });
}

function normalizeWispUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return defaultWispUrl();
  if (/^wss?:\/\//i.test(trimmed)) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/^http/i, 'ws');
  const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${trimmed}`;
}

/**
 * Boots Ultraviolet and its transport, or throws with the reason it cannot run here.
 * Resolves once the service worker is registered and the transport is set, which is the
 * point at which viewport navigations start going through it.
 */
export function startUltraviolet(rawWispUrl?: string): Promise<UltravioletSession> {
  const trimmed = rawWispUrl ?? savedWispUrl();
  // A second boot (a remount, or an overlapping request) would open a parallel worker
  // connection and race the first one, so identical requests share one attempt.
  if (booting && booting.wispUrl === trimmed) return booting.promise;

  const promise = bootUltraviolet(rawWispUrl).catch((error: unknown) => {
    booting = null;
    throw error;
  });
  booting = { wispUrl: trimmed, promise };
  return promise;
}

let booting: { wispUrl: string; promise: Promise<UltravioletSession> } | null = null;

async function bootUltraviolet(rawWispUrl?: string): Promise<UltravioletSession> {
  if (typeof window === 'undefined') throw new Error('Ultraviolet needs a browser window.');
  if (window.location.protocol === 'file:') {
    throw new Error('A file:// page cannot host a service worker.');
  }
  if (!('serviceWorker' in navigator)) {
    throw new Error('This browser has no service worker support.');
  }

  const wispUrl = normalizeWispUrl(rawWispUrl ?? savedWispUrl());

  // Probe before registering anything: a static host inherits these files but has no
  // transport, and a registered worker with nothing behind it is worse than none.
  if (!(await probeWisp(wispUrl))) {
    throw new Error(`No Ultraviolet transport answered at ${wispUrl}`);
  }

  await loadScript(`${UV_DIR}uv.bundle.js`);
  await loadScript(`${UV_DIR}uv.config.js`);
  await loadScript(`${UV_DIR}baremux.js`);

  const ultraviolet = window.Ultraviolet;
  const bareMux = window.BareMux;
  if (!ultraviolet || !bareMux) throw new Error('The Ultraviolet bundle did not load.');

  const registration = await navigator.serviceWorker.register(`${UV_DIR}sw.js`, { scope: UV_DIR });
  await waitForActivation(registration);

  connection = new bareMux.BareMuxConnection(`${UV_DIR}baremux-worker.js`);
  // Wisp v2 requires a subprotocol handshake that a plain WebSocket upgrade omits, and
  // the bundled server then falls back to v1, so both sides are pinned to v1 explicitly.
  await connection.setTransport(`${UV_DIR}epoxy.mjs`, [{ wisp: wispUrl, wisp_v2: false }]);

  session = {
    wispUrl,
    transport: `Epoxy over Wisp${ultraviolet.version ? ` · v${ultraviolet.version}` : ''}`,
  };
  return session;
}

/** Where the viewport points to have the service worker proxy `target`. */
export function ultravioletUrl(target: string): string {
  const codec = window.Ultraviolet?.codec?.xor;
  if (!codec) throw new Error('Ultraviolet is not running.');
  return `${UV_SERVICE_PREFIX}${codec.encode(target)}`;
}

export function activeUltravioletSession(): UltravioletSession | null {
  return session;
}
