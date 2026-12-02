import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Loader2, Maximize2, Minimize2, RotateCw, ShieldAlert } from 'lucide-react';
import type { GameItem } from '../types';
import { apiUrl } from '../utils/apiUrl';
import { fetchGameDocument } from '../utils/clientProxy';
import { gameDownloadHref } from '../utils/staticCatalog';

interface GameWindowContentProps {
  game: GameItem;
}

/**
 * A catalog game is a standalone HTML file on someone else's host (gn-math.github.io), and school filters
 * block that host, so framing it directly ends on Chrome's "Page is blocked" error. Instead of guessing
 * from a reachability probe whether the frame will be blocked, the file's bytes are read first — from the
 * host itself when it answers, else through the public relays — and the game runs from those bytes at our
 * own origin. The frame therefore never navigates to the filter's blocked address, and the only failure
 * this can report is a fetch that really failed, with the reasons the attempts gave.
 */
type FrameState =
  | { kind: 'loading' }
  | { kind: 'sameOrigin'; url: string }
  | { kind: 'document'; html: string; fetched: boolean }
  | { kind: 'failed'; reason: string };

function hostOf(url: string): string {
  try {
    return new URL(url, window.location.href).hostname;
  } catch {
    return '';
  }
}

export function GameWindowContent({ game }: GameWindowContentProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [frame, setFrame] = useState<FrameState>({ kind: 'loading' });

  const playUrl = game.htmlContent
    ? null
    : game.playUrl || apiUrl(`/api/games/${encodeURIComponent(game.id)}/play`);

  useEffect(() => {
    let cancelled = false;

    // Built-in games ship their HTML with the app.
    if (game.htmlContent) {
      setFrame({ kind: 'document', html: game.htmlContent, fetched: false });
      return;
    }

    if (!playUrl) {
      setFrame({ kind: 'failed', reason: 'This game has no play address.' });
      return;
    }

    // The server route for a game is on our own origin, so it can be framed as it is.
    let sameOrigin = false;
    try {
      sameOrigin = new URL(playUrl, window.location.href).origin === window.location.origin;
    } catch {
      sameOrigin = false;
    }
    if (sameOrigin) {
      setFrame({ kind: 'sameOrigin', url: playUrl });
      return;
    }

    setFrame({ kind: 'loading' });

    (async () => {
      try {
        const html = await fetchGameDocument(playUrl);
        if (!cancelled) setFrame({ kind: 'document', html, fetched: true });
      } catch (error) {
        if (cancelled) return;
        setFrame({
          kind: 'failed',
          reason:
            error instanceof Error
              ? error.message
              : `The game file could not be read from ${hostOf(playUrl)}.`,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [game.id, game.htmlContent, playUrl, reloadNonce]);

  const fetchedDownloadUrl = useMemo(
    () =>
      frame.kind === 'document' && frame.fetched
        ? URL.createObjectURL(new Blob([frame.html], { type: 'text/html' }))
        : null,
    [frame]
  );

  useEffect(() => {
    if (!fetchedDownloadUrl) return;
    return () => URL.revokeObjectURL(fetchedDownloadUrl);
  }, [fetchedDownloadUrl]);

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
    frame.kind === 'sameOrigin'
      ? { src: frame.url }
      : frame.kind === 'document'
      ? { srcDoc: frame.html }
      : null;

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
            href={fetchedDownloadUrl ?? gameDownloadHref(game)}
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
            // No sandbox: the game is our own document (a blob: or same-origin /api frame, or a srcDoc
            // built from the game file) and Chrome refuses to navigate a sandboxed frame to a blob: URL.
          />
        )}

        {frame.kind === 'loading' && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-3"
            role="status"
            aria-live="polite"
          >
            <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Opening {game.title}…
            </p>
          </div>
        )}

        {frame.kind === 'failed' && (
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
                  Could not read the game file
                </h2>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {game.title} loads from {hostOf(playUrl ?? '') || 'its own host'}, and neither that address
                nor the public relays returned it.
              </p>
              <p
                className="text-[11px] leading-relaxed break-words"
                style={{ color: 'var(--text-secondary)', opacity: 0.75 }}
              >
                {frame.reason}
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
