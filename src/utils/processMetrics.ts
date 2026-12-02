export type ProcessStatus = 'Focused' | 'Running' | 'Minimized';

export interface ProcessWindowInput {
  id: string;
  kind: string;
  title: string;
  minimized: boolean;
  maximized: boolean;
  sizeBytes?: number;
}

export interface ProcessEntry {
  id: string;
  pid: number;
  kind: string;
  title: string;
  typeLabel: string;
  status: ProcessStatus;
  memoryMb: number;
  memorySharePct: number;
  uptimeSec: number;
}

const BASE_MEMORY_MB: Record<string, number> = {
  proxy: 148.4,
  games: 94.2,
  game: 112.0,
  upload: 64.6,
  themes: 46.8,
  settings: 44.2,
  cloak: 38.5,
  taskmgr: 34.0,
};

const TYPE_LABELS: Record<string, string> = {
  games: 'App',
  proxy: 'Browser',
  upload: 'Owner Tool',
  themes: 'System',
  settings: 'System',
  cloak: 'Privacy',
  taskmgr: 'System Tool',
  game: 'Game Process',
};

export function computeStablePid(windowId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < windowId.length; i += 1) {
    hash ^= windowId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return 1024 + (Math.abs(hash) % 8800);
}

export function estimateProcessMemoryMb(win: ProcessWindowInput, tick = 0): number {
  const base = BASE_MEMORY_MB[win.kind] ?? 42.0;
  const gamePayloadBonus =
    win.kind === 'game' && typeof win.sizeBytes === 'number' && win.sizeBytes > 0
      ? Math.min(260, (win.sizeBytes / (1024 * 1024)) * 1.4)
      : 0;

  let multiplier = 1;
  if (win.minimized) {
    multiplier = 0.72;
  } else if (win.maximized) {
    multiplier = 1.12;
  }

  const pid = computeStablePid(win.id);
  const delta = (((pid + tick) % 7) - 3) * 0.65;
  const raw = (base + gamePayloadBonus) * multiplier + delta;
  return Math.max(18.0, Math.round(raw * 10) / 10);
}

export function buildProcessList(
  windows: readonly ProcessWindowInput[],
  focusOrder: readonly string[],
  openedAtById: Record<string, number>,
  nowMs: number,
  tick = 0
): ProcessEntry[] {
  const topFocusedId = focusOrder[focusOrder.length - 1];

  const preliminary = windows.map((win) => {
    const status: ProcessStatus = win.minimized
      ? 'Minimized'
      : win.id === topFocusedId
      ? 'Focused'
      : 'Running';
    const openedAt = openedAtById[win.id] ?? nowMs;
    const uptimeSec = Math.max(0, Math.floor((nowMs - openedAt) / 1000));
    const memoryMb = estimateProcessMemoryMb(win, tick);

    return {
      id: win.id,
      pid: computeStablePid(win.id),
      kind: win.kind,
      title: win.title,
      typeLabel: TYPE_LABELS[win.kind] ?? 'App',
      status,
      memoryMb,
      uptimeSec,
    };
  });

  const totalMemoryMb = preliminary.reduce((sum, item) => sum + item.memoryMb, 0);

  return preliminary.map((item) => ({
    ...item,
    memorySharePct:
      totalMemoryMb > 0 ? Math.round((item.memoryMb / totalMemoryMb) * 1000) / 10 : 0,
  }));
}

export function formatMemoryMb(mb: number): string {
  return `${mb.toFixed(1)} MB`;
}

export function formatUptime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}
