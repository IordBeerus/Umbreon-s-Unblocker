import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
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

type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
type SnapTarget = 'maximize' | 'left' | 'right';

interface DragState {
  kind: 'move' | 'resize';
  direction: ResizeDirection;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  origWidth: number;
  origHeight: number;
}

const MIN_WIDTH = 360;
const MIN_HEIGHT = 240;
const TASKBAR_HEIGHT = 48;
/** How close to a screen edge the title bar has to be dragged before it snaps, as Windows does. */
const SNAP_EDGE = 8;

const RESIZE_HANDLES: Array<{ direction: ResizeDirection; className: string }> = [
  { direction: 'n', className: 'left-4 right-4 top-0 h-1.5 cursor-ns-resize' },
  { direction: 's', className: 'left-4 right-4 bottom-0 h-1.5 cursor-ns-resize' },
  { direction: 'w', className: 'top-4 bottom-4 left-0 w-1.5 cursor-ew-resize' },
  { direction: 'e', className: 'top-4 bottom-4 right-0 w-1.5 cursor-ew-resize' },
  { direction: 'nw', className: 'left-0 top-0 w-3.5 h-3.5 cursor-nwse-resize' },
  { direction: 'ne', className: 'right-0 top-0 w-3.5 h-3.5 cursor-nesw-resize' },
  { direction: 'sw', className: 'left-0 bottom-0 w-3.5 h-3.5 cursor-nesw-resize' },
  { direction: 'se', className: 'right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize' },
];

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
  const [size, setSize] = useState({ width: initialRect.width, height: initialRect.height });
  const [interacting, setInteracting] = useState(false);
  const [snapTarget, setSnapTarget] = useState<SnapTarget | null>(null);
  const dragState = useRef<DragState | null>(null);
  const boundsRef = useRef({ pos, size });
  /**
   * The bounds to come back to when a maximized window is restored — the pre-maximize position and size,
   * which is the snapped half when the window was snapped before maximizing, as Windows does.
   */
  const restoreBounds = useRef<{ pos: { x: number; y: number }; size: { width: number; height: number } } | null>(
    null
  );

  useEffect(() => {
    boundsRef.current = { pos, size };
  }, [pos, size]);

  useEffect(() => {
    if (isMaximized) {
      if (!restoreBounds.current) {
        restoreBounds.current = { pos: boundsRef.current.pos, size: boundsRef.current.size };
      }
      return;
    }
    if (restoreBounds.current) {
      const saved = restoreBounds.current;
      restoreBounds.current = null;
      setPos(saved.pos);
      setSize(saved.size);
    }
  }, [isMaximized]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragState.current;
      if (!drag) return;

      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;

      if (drag.kind === 'resize') {
        let width = drag.origWidth;
        let height = drag.origHeight;
        let x = drag.origX;
        let y = drag.origY;

        if (drag.direction.includes('e')) width = drag.origWidth + dx;
        if (drag.direction.includes('s')) height = drag.origHeight + dy;
        if (drag.direction.includes('w')) {
          width = drag.origWidth - dx;
          x = drag.origX + dx;
        }
        if (drag.direction.includes('n')) {
          height = drag.origHeight - dy;
          y = drag.origY + dy;
        }

        if (width < MIN_WIDTH) {
          if (drag.direction.includes('w')) x = drag.origX + drag.origWidth - MIN_WIDTH;
          width = MIN_WIDTH;
        }
        if (height < MIN_HEIGHT) {
          if (drag.direction.includes('n')) y = drag.origY + drag.origHeight - MIN_HEIGHT;
          height = MIN_HEIGHT;
        }

        setPos({ x, y: Math.max(0, y) });
        setSize({ width, height });
        return;
      }

      const maxX = Math.max(0, window.innerWidth - 220);
      const maxY = Math.max(0, window.innerHeight - 96);
      setPos({
        x: Math.max(-160, Math.min(maxX, drag.origX + dx)),
        y: Math.max(0, Math.min(maxY, drag.origY + dy)),
      });

      if (e.clientY <= SNAP_EDGE) setSnapTarget('maximize');
      else if (e.clientX <= SNAP_EDGE) setSnapTarget('left');
      else if (e.clientX >= window.innerWidth - SNAP_EDGE) setSnapTarget('right');
      else setSnapTarget(null);
    };

    const onPointerUp = (e: PointerEvent) => {
      const drag = dragState.current;
      dragState.current = null;
      setInteracting(false);
      setSnapTarget(null);
      if (!drag || drag.kind !== 'move') return;

      const snapped: SnapTarget | null =
        e.clientY <= SNAP_EDGE
          ? 'maximize'
          : e.clientX <= SNAP_EDGE
          ? 'left'
          : e.clientX >= window.innerWidth - SNAP_EDGE
          ? 'right'
          : null;

      const availableHeight = Math.max(MIN_HEIGHT, window.innerHeight - TASKBAR_HEIGHT);

      if (snapped === 'maximize') {
        if (!isMaximized) {
          // The drag moved the window towards the top edge; keep the bounds it started from (the snapped
          // half) so restoring comes back there instead of where the pointer stopped.
          const start = {
            pos: { x: drag.origX, y: drag.origY },
            size: { width: drag.origWidth, height: drag.origHeight },
          };
          restoreBounds.current = start;
          setPos(start.pos);
          setSize(start.size);
          onToggleMaximize();
        }
      } else if (snapped === 'left') {
        setPos({ x: 0, y: 0 });
        setSize({ width: Math.floor(window.innerWidth / 2), height: availableHeight });
      } else if (snapped === 'right') {
        const width = Math.ceil(window.innerWidth / 2);
        setPos({ x: window.innerWidth - width, y: 0 });
        setSize({ width, height: availableHeight });
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [isMaximized, onToggleMaximize]);

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isMaximized) return;
    if ((e.target as HTMLElement).closest('button, a, input, select')) return;
    onFocus();
    dragState.current = {
      kind: 'move',
      direction: 'n',
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      origWidth: size.width,
      origHeight: size.height,
    };
    setInteracting(true);
  };

  const startResize = (direction: ResizeDirection) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isMaximized) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus();
    dragState.current = {
      kind: 'resize',
      direction,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      origWidth: size.width,
      origHeight: size.height,
    };
    setInteracting(true);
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
              width: `min(${size.width}px, calc(100vw - 24px))`,
              height: `min(${size.height}px, calc(100vh - 68px))`,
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

      {/* Edge and corner resize grips, hidden while maximized */}
      {!isMaximized &&
        RESIZE_HANDLES.map(({ direction, className }) => (
          <div
            key={direction}
            role="presentation"
            data-resize-handle={direction}
            onPointerDown={startResize(direction)}
            className={`absolute z-20 hidden md:block ${className}`}
          />
        ))}

      {/* Keeps pointer events on the window while dragging over an iframe or canvas */}
      {interacting && <div className="absolute inset-0 z-30" aria-hidden="true" />}

      {/* Windows-style snap preview, drawn over every window */}
      {snapTarget &&
        createPortal(
          <div
            aria-hidden="true"
            className="fixed pointer-events-none rounded-lg z-[9999]"
            style={{
              top: 0,
              left: snapTarget === 'right' ? `${Math.ceil(window.innerWidth / 2)}px` : 0,
              width: snapTarget === 'maximize' ? '100vw' : '50vw',
              height: `calc(100vh - ${TASKBAR_HEIGHT}px)`,
              backgroundColor: 'color-mix(in srgb, var(--accent) 20%, transparent)',
              border: '1px solid var(--accent)',
            }}
          />,
          document.body
        )}
    </section>
  );
}
