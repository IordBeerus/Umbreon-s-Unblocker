import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Loader2, Maximize2, Minimize2, RotateCw, ShieldAlert } from 'lucide-react';
import type { GameItem } from '../types';
import { apiUrl } from '../utils/apiUrl';
import { fetchRelayedPage } from '../utils/clientProxy';
import { gameDownloadHref } from '../utils/staticCatalog';

interface GameWindowContentProps {
  game: GameItem;
}

/**
 * School filters block the game catalog's host (gn-math.github.io) by address, and the frame then shows
 * Chrome's "Page is blocked" error instead of the game. Every catalog game is a self-contained HTML file,
 * so when its host cannot be reached the same file is fetched through a public relay and rendered from
 * `srcDoc`, which makes the game come from our own origin and never from the blocked address.
 */
type FrameState =
  | { kind: 'probing' }
  | { kind: 'direct'; url: string }
  | { kind: 'relaying' }
  | { kind: 'relayed'; html: string }
  | { kind: 'blocked' };

const PROBE_TIMEOUT_MS = 6000;

async function hostAnswers(url: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    try {
      // no-cors answers whether the address is reachable at all; the frame does the real loading. The
      // range keeps the probe from downloading a whole game file.
      await fetch(url, {
        mode: 'no-cors',
        cache: 'no-store',
        headers: { Range: 'bytes=0-1' },
        signal: controller.signal,
      });
      return true;
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

export function GameWindowContent({ game }: GameWindowContentProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [frame, setFrame] = useState<FrameState>({ kind: 'probing' });

  const playUrl = game.htmlContent
    ? null
    : game.playUrl || apiUrl(`/api/games/${encodeURIComponent(game.id)}/play`);

  useEffect(() => {
    let cancelled = false;

    if (!playUrl) {
      setFrame({ kind: 'direct', url: '' });
      return;
    }

    let sameOrigin = false;
    try {
      sameOrigin = new URL(playUrl, window.location.href).origin === window.location.origin;
    } catch {
      sameOrigin = false;
    }

    if (sameOrigin) {
      setFrame({ kind: 'direct', url: playUrl });
      return;
    }

    setFrame({ kind: 'probing' });

    (async () => {
      if (await hostAnswers(playUrl)) {
        if (!cancelled) setFrame({ kind: 'direct', url: playUrl });
        return;
      }
      if (cancelled) return;

      setFrame({ kind: 'relaying' });
      try {
        const relayed = await fetchRelayedPage(playUrl);
        if (cancelled) return;
        if (relayed.html) {
          setFrame({ kind: 'relayed', html: relayed.html });
        } else if (relayed.embedUrl) {
          setFrame({ kind: 'direct', url: relayed.embedUrl });
        } else {
          setFrame({ kind: 'blocked' });
        }
      } catch {
        if (!cancelled) setFrame({ kind: 'blocked' });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [playUrl, reloadNonce]);

  const relayedDownloadUrl = useMemo(
    () =>
      frame.kind === 'relayed'
        ? URL.createObjectURL(new Blob([frame.html], { type: 'text/html' }))
        : null,
    [frame]
  );

  useEffect(() => {
    if (!relayedDownloadUrl) return;
    return () => URL.revokeObjectURL(relayedDownloadUrl);
  }, [relayedDownloadUrl]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      iframeRef.current?.focus();
    }, 100);
    return () => clearTimeout(t);
  }, [game.id, reloadNonce]);

  const toggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        setIsFullscreen(false);
      }
      return;
    }

    if (el.requestFullscreen) {
      try {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } catch {
        setIsFullscreen((prev) => !prev);
      }
    } else {
      setIsFullscreen((prev) => !prev);
    }
  };

  const frameSource =
    frame.kind === 'direct'
      ? game.htmlContent
        ? { srcDoc: game.htmlContent }
        : { src: frame.url }
      : frame.kind === 'relayed'
      ? { srcDoc: frame.html }
      : null;

  const blockedHost = (() => {
    try {
      return new URL(playUrl ?? '', window.location.href).hostname;
    } catch {
      return '';
    }
  })();

  return (
    <div
      ref={stageRef}
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      className={`flex-1 flex flex-col min-h-0 ${
        isFullscreen ? 'fixed inset-0 z-50 w-screen h-screen bg-black' : ''
      }`}
    >
      {/* Game Action Bar */}
      <div
        className="h-11 px-3 flex items-center justify-between gap-3 border-b shrink-0"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <span className="hidden sm:inline text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
          {game.controls}
        </span>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            aria-label={`Reload ${game.title}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reload</span>
          </button>

          <a
            href={relayedDownloadUrl ?? gameDownloadHref(game)}
            download={`${game.slug}.html`}
            aria-label={`Download ${game.title} HTML file`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download .html</span>
          </a>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Exit Fullscreen</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 bg-black relative min-h-0">
        {frameSource && (
          <iframe
            key={`${game.id}-${reloadNonce}-${frame.kind}`}
            ref={iframeRef}
            title={game.title}
            {...frameSource}
            className="w-full h-full border-0"
            allow="fullscreen; autoplay; gamepad"
            allowFullScreen
            // No sandbox: games are self-contained HTML (a blob: or same-origin /api frame, or a relayed
            // srcDoc) and Chrome refuses to navigate a sandboxed frame to a blob: URL.
          />
        )}

        {(frame.kind === 'probing' || frame.kind === 'relaying') && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-3"
            role="status"
            aria-live="polite"
          >
            <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {frame.kind === 'probing'
                ? `Opening ${game.title}…`
                : `${game.title}'s host is blocked here — loading it through a relay…`}
            </p>
          </div>
        )}

        {frame.kind === 'blocked' && (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div
              className="max-w-md w-full rounded-xl border p-5 flex flex-col gap-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  This network blocks the game's host
                </h2>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {game.title} loads from {blockedHost || 'its own host'}, which Chrome is refusing here, and no
                public relay could fetch it either. Open the Chrome Proxy window and load that address
                through the proxy instead.
              </p>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Try again</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
