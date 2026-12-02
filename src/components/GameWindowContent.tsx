import { useEffect, useRef, useState } from 'react';
import { Download, Maximize2, Minimize2, RotateCw } from 'lucide-react';
import type { GameItem } from '../types';
import { apiUrl } from '../utils/apiUrl';
import { gameDownloadHref } from '../utils/staticCatalog';

interface GameWindowContentProps {
  game: GameItem;
}

export function GameWindowContent({ game }: GameWindowContentProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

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
            href={gameDownloadHref(game)}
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
        <iframe
          key={`${game.id}-${reloadNonce}`}
          ref={iframeRef}
          title={game.title}
          {...(game.htmlContent
            ? { srcDoc: game.htmlContent }
            : { src: game.playUrl || apiUrl(`/api/games/${encodeURIComponent(game.id)}/play`) })}
          className="w-full h-full border-0"
          allow="fullscreen; autoplay; gamepad"
          allowFullScreen
          // No sandbox: games are self-contained first-party HTML (blob: or same-origin /api), and
          // Chrome refuses to navigate a sandboxed frame to a blob: URL, leaving it on about:blank.
        />
      </div>
    </div>
  );
}
