import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  ArrowDownUp,
  Cpu,
  Focus,
  HardDrive,
  Search,
  XCircle,
} from 'lucide-react';
import {
  buildProcessList,
  formatMemoryMb,
  formatUptime,
  type ProcessEntry,
  type ProcessWindowInput,
} from '../utils/processMetrics';

interface TaskManagerViewProps {
  windows: ProcessWindowInput[];
  focusOrder: string[];
  openedAtById: Record<string, number>;
  getIcon: (kind: string) => ReactNode;
  onFocusWindow: (id: string) => void;
  onForceCloseWindow: (id: string) => void;
  onForceCloseAllGames: () => void;
}

type SortKey = 'memory' | 'name' | 'status' | 'uptime' | 'pid';
type FilterTab = 'all' | 'apps' | 'games';

interface PerformanceWithMemory extends Performance {
  memory?: {
    usedJSHeapSize: number;
    jsHeapSizeLimit: number;
    totalJSHeapSize: number;
  };
}

function getBrowserHeapMb(): number | null {
  if (typeof performance === 'undefined') return null;
  const perf = performance as PerformanceWithMemory;
  if (!perf.memory || typeof perf.memory.usedJSHeapSize !== 'number') return null;
  return Math.round((perf.memory.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
}

export function TaskManagerView({
  windows,
  focusOrder,
  openedAtById,
  getIcon,
  onFocusWindow,
  onForceCloseWindow,
  onForceCloseAllGames,
}: TaskManagerViewProps) {
  const [tick, setTick] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [sortKey, setSortKey] = useState<SortKey>('memory');
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTick((t) => t + 1);
      setNowMs(Date.now());
    }, 1500);
    return () => window.clearInterval(timer);
  }, []);

  const processes = useMemo(
    () => buildProcessList(windows, focusOrder, openedAtById, nowMs, tick),
    [windows, focusOrder, openedAtById, nowMs, tick]
  );

  const totalMemoryMb = useMemo(
    () => processes.reduce((sum, p) => sum + p.memoryMb, 0),
    [processes]
  );
  const browserHeapMb = useMemo(() => {
    // Re-read on each live tick when Chromium exposes performance.memory
    void tick;
    return getBrowserHeapMb();
  }, [tick]);

  const gameProcessCount = useMemo(
    () => processes.filter((p) => p.kind === 'game').length,
    [processes]
  );

  const visibleProcesses = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = processes.filter((proc) => {
      if (filterTab === 'games' && proc.kind !== 'game') return false;
      if (filterTab === 'apps' && proc.kind === 'game') return false;
      if (!q) return true;
      return (
        proc.title.toLowerCase().includes(q) ||
        proc.typeLabel.toLowerCase().includes(q) ||
        String(proc.pid).includes(q)
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'memory':
          cmp = a.memoryMb - b.memoryMb;
          break;
        case 'name':
          cmp = a.title.localeCompare(b.title);
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status);
          break;
        case 'uptime':
          cmp = a.uptimeSec - b.uptimeSec;
          break;
        case 'pid':
          cmp = a.pid - b.pid;
          break;
      }
      return sortAsc ? cmp : -cmp;
    });

    return sorted;
  }, [processes, query, filterTab, sortKey, sortAsc]);

  const activeSelection: ProcessEntry | null = useMemo(() => {
    if (selectedId) {
      const found = visibleProcesses.find((p) => p.id === selectedId);
      if (found) return found;
    }
    return visibleProcesses[0] ?? null;
  }, [visibleProcesses, selectedId]);

  const handleSort = (nextKey: SortKey) => {
    if (sortKey === nextKey) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(nextKey);
      setSortAsc(nextKey === 'name');
    }
  };

  const renderStatusDotColor = (status: ProcessEntry['status']) => {
    if (status === 'Focused') return '#16a34a';
    if (status === 'Minimized') return '#d97706';
    return 'var(--accent)';
  };

  return (
    <div
      data-testid="task-manager-view"
      className="flex flex-col h-full min-h-0"
      style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
    >
      {/* Top Summary Strip */}
      <div
        className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-4 shrink-0"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2.5">
            <Activity className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <div>
              <p className="text-[11px] uppercase tracking-wider font-medium" style={{ color: 'var(--text-muted)' }}>
                Active Processes
              </p>
              <p
                data-testid="taskmgr-process-count"
                className="text-base font-semibold tabular-nums leading-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {processes.length}
              </p>
            </div>
          </div>

          <div className="h-7 w-px hidden sm:block" style={{ backgroundColor: 'var(--border-hairline)' }} />

          <div className="flex items-center gap-2.5">
            <HardDrive className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <div>
              <p className="text-[11px] uppercase tracking-wider font-medium" style={{ color: 'var(--text-muted)' }}>
                Window Memory
              </p>
              <p
                data-testid="taskmgr-total-memory"
                className="text-base font-semibold tabular-nums leading-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {formatMemoryMb(totalMemoryMb)}
              </p>
            </div>
          </div>

          {browserHeapMb !== null && (
            <>
              <div className="h-7 w-px hidden sm:block" style={{ backgroundColor: 'var(--border-hairline)' }} />
              <div className="flex items-center gap-2.5">
                <Cpu className="w-4 h-4 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider font-medium" style={{ color: 'var(--text-muted)' }}>
                    JS Heap
                  </p>
                  <p className="text-base font-semibold tabular-nums leading-tight" style={{ color: 'var(--text-primary)' }}>
                    {formatMemoryMb(browserHeapMb)}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="inline-flex rounded-md border p-0.5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
            role="tablist"
            aria-label="Process category filter"
          >
            {([
              { id: 'all', label: `All (${processes.length})` },
              { id: 'apps', label: `Apps (${processes.length - gameProcessCount})` },
              { id: 'games', label: `Games (${gameProcessCount})` },
            ] as const).map((tab) => {
              const active = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilterTab(tab.id)}
                  className="px-2.5 py-1 text-xs font-medium rounded cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'transparent',
                    color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
            <label htmlFor="taskmgr-search" className="sr-only">
              Filter processes
            </label>
            <input
              id="taskmgr-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter processes or PID..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-md border outline-none w-48 sm:w-56"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>
      </div>

      {/* Process Table */}
      <div className="flex-1 min-h-0 overflow-auto">
        {visibleProcesses.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center">
            <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              No matching open processes
            </p>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Open an app or clear your filter to inspect running windows.
            </p>
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead
              className="sticky top-0 z-10 border-b text-[11px] uppercase tracking-wider"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-muted)',
              }}
            >
              <tr>
                <th className="py-2.5 pl-4 pr-3 font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    <span>Process</span>
                    <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">
                  <button
                    type="button"
                    onClick={() => handleSort('pid')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    <span>PID</span>
                    <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-2.5 px-3 font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('status')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    <span>Status</span>
                    <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-2.5 px-3 font-semibold hidden md:table-cell">
                  <button
                    type="button"
                    onClick={() => handleSort('uptime')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    <span>Uptime</span>
                    <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('memory')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:underline ml-auto"
                  >
                    <span>Memory</span>
                    <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-2.5 pl-3 pr-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
              {visibleProcesses.map((proc) => {
                const isSelected = activeSelection?.id === proc.id;
                return (
                  <tr
                    key={proc.id}
                    data-process-row={proc.id}
                    onClick={() => setSelectedId(proc.id)}
                    className="h-11 transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isSelected
                        ? 'color-mix(in srgb, var(--accent) 10%, transparent)'
                        : 'transparent',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <td className="py-2 pl-4 pr-3 min-w-[180px]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 border"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-hairline)',
                            color: 'var(--accent)',
                          }}
                        >
                          {getIcon(proc.kind)}
                        </span>
                        <div className="min-w-0">
                          <p
                            className="text-xs font-semibold truncate max-w-[240px]"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {proc.title}
                          </p>
                          <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                            {proc.typeLabel}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td
                      className="py-2 px-3 text-xs tabular-nums hidden sm:table-cell"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {proc.pid}
                    </td>

                    <td className="py-2 px-3 text-xs whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: renderStatusDotColor(proc.status) }}
                          aria-hidden="true"
                        />
                        <span>{proc.status}</span>
                      </span>
                    </td>

                    <td
                      className="py-2 px-3 text-xs tabular-nums hidden md:table-cell"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {formatUptime(proc.uptimeSec)}
                    </td>

                    <td className="py-2 px-3 text-right">
                      <div className="inline-flex flex-col items-end gap-1 min-w-[84px]">
                        <span
                          data-testid={`process-memory-${proc.id}`}
                          className="text-xs font-semibold tabular-nums"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {formatMemoryMb(proc.memoryMb)}
                        </span>
                        <div
                          className="w-20 h-1 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--bg-subtle)' }}
                          aria-hidden="true"
                        >
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.max(4, Math.min(100, proc.memorySharePct))}%`,
                              backgroundColor: 'var(--accent)',
                            }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="py-2 pl-3 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onFocusWindow(proc.id);
                          }}
                          aria-label={`Switch to ${proc.title}`}
                          title="Bring window to front"
                          className="px-2 py-1 text-[11px] font-medium rounded border cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                          style={{
                            borderColor: 'var(--border-hairline)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          Focus
                        </button>
                        <button
                          type="button"
                          data-testid={`end-task-${proc.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onForceCloseWindow(proc.id);
                          }}
                          aria-label={`End task ${proc.title}`}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer transition-colors hover:bg-[#dc2626] hover:text-white hover:border-[#dc2626]"
                          style={{
                            borderColor: 'color-mix(in srgb, #dc2626 40%, var(--border-hairline))',
                            color: '#dc2626',
                          }}
                        >
                          End task
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Bottom Task Manager Action Bar */}
      <div
        className="px-4 py-2.5 border-t flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="text-xs min-w-0 truncate" style={{ color: 'var(--text-secondary)' }}>
          {activeSelection ? (
            <span>
              Selected: <strong style={{ color: 'var(--text-primary)' }}>{activeSelection.title}</strong>{' '}
              <span className="tabular-nums">
                ({formatMemoryMb(activeSelection.memoryMb)} · {activeSelection.memorySharePct}% of active windows)
              </span>
            </span>
          ) : (
            <span>Select a running window to focus or force close.</span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {gameProcessCount > 0 && (
            <button
              type="button"
              onClick={onForceCloseAllGames}
              className="px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              Close all games ({gameProcessCount})
            </button>
          )}

          <button
            type="button"
            disabled={!activeSelection}
            onClick={() => activeSelection && onFocusWindow(activeSelection.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <Focus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Switch to</span>
          </button>

          <button
            type="button"
            data-testid="taskmgr-end-selected"
            disabled={!activeSelection}
            onClick={() => activeSelection && onForceCloseWindow(activeSelection.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            style={{
              backgroundColor: '#dc2626',
              color: '#ffffff',
            }}
          >
            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>End task</span>
          </button>
        </div>
      </div>
    </div>
  );
}
