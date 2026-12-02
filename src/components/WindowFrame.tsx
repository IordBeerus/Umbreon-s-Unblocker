import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';

interface WindowFrameProps {
  id: string;
  title: string;
  icon: ReactNode;
  zIndex: number;
  isFocused: boolean;
  isMaximized: boolean;
  initialRect: { x: number; y: number; width: number; height: number };
  toolbarActions?: ReactNode;
  onFocus: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  children: ReactNode;
}

export function WindowFrame({
  id,
  title,
  icon,
  zIndex,
  isFocused,
  isMaximized,
  initialRect,
  toolbarActions,
  onFocus,
  onMinimize,
  onToggleMaximize,
  onClose,
  children,
}: WindowFrameProps) {
  const [pos, setPos] = useState({ x: initialRect.x, y: initialRect.y });
  const dragState = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragState.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const maxX = Math.max(0, window.innerWidth - 220);
      const maxY = Math.max(0, window.innerHeight - 96);
      setPos({
        x: Math.max(-160, Math.min(maxX, drag.origX + dx)),
        y: Math.max(0, Math.min(maxY, drag.origY + dy)),
      });
    };

    const onPointerUp = () => {
      dragState.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isMaximized) return;
    if ((e.target as HTMLElement).closest('button, a, input, select')) return;
    onFocus();
    dragState.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  return (
    <section
      data-window-id={id}
      aria-label={title}
      onPointerDown={onFocus}
      className={`flex flex-col overflow-hidden transition-shadow duration-150 ${
        isMaximized
          ? 'fixed top-0 left-0 right-0 bottom-12 rounded-none border-0'
          : 'fixed rounded-xl border max-md:!top-0 max-md:!left-0 max-md:!right-0 max-md:!bottom-12 max-md:!w-full max-md:!h-[calc(100vh-3rem)] max-md:!rounded-none max-md:!border-0'
      }`}
      style={{
        zIndex,
        backgroundColor: 'var(--bg-surface)',
        borderColor: isFocused ? 'var(--accent)' : 'var(--border-hairline)',
        boxShadow: isFocused
          ? '0 22px 55px rgba(0, 0, 0, 0.28)'
          : '0 10px 28px rgba(0, 0, 0, 0.16)',
        ...(isMaximized
          ? {}
          : {
              left: `${pos.x}px`,
              top: `${pos.y}px`,
              width: `min(${initialRect.width}px, calc(100vw - 24px))`,
              height: `min(${initialRect.height}px, calc(100vh - 68px))`,
            }),
      }}
    >
      {/* Windows 11 Title Bar */}
      <div
        onPointerDown={startDrag}
        onDoubleClick={onToggleMaximize}
        className="h-10 px-3 flex items-center justify-between gap-3 border-b select-none shrink-0"
        style={{
          backgroundColor: 'var(--window-titlebar)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-4 h-4 flex items-center justify-center shrink-0" style={{ color: 'var(--accent)' }}>
            {icon}
          </span>
          <h2
            className="text-xs font-semibold truncate"
            style={{ color: isFocused ? 'var(--text-primary)' : 'var(--text-muted)' }}
          >
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {toolbarActions}

          <button
            type="button"
            onClick={onMinimize}
            aria-label={`Minimize ${title}`}
            title="Minimize"
            className="w-8 h-7 inline-flex items-center justify-center rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleMaximize}
            aria-label={isMaximized ? `Restore ${title}` : `Maximize ${title}`}
            title={isMaximized ? 'Restore Down' : 'Maximize'}
            className="hidden md:inline-flex w-8 h-7 items-center justify-center rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            {isMaximized ? (
              <Copy className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Square className="w-3 h-3" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            title="Close"
            className="w-8 h-7 inline-flex items-center justify-center rounded hover:bg-[#c42b1c] hover:text-white cursor-pointer transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Window Content */}
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
        {children}
      </div>
    </section>
  );
}
