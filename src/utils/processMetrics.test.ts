import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProcessList,
  computeStablePid,
  formatMemoryMb,
  formatUptime,
} from './processMetrics';

test('computeStablePid is deterministic and stays within expected range', () => {
  const pidA = computeStablePid('app-games');
  const pidB = computeStablePid('app-games');
  const pidC = computeStablePid('app-proxy');

  assert.equal(pidA, pidB);
  assert.notEqual(pidA, pidC);
  assert.ok(pidA >= 1024 && pidA < 10000);
});

test('buildProcessList computes status, memory shares, and uptime accurately', () => {
  const now = 1_700_000_065_000;
  const processes = buildProcessList(
    [
      {
        id: 'app-games',
        kind: 'games',
        title: 'Games Explorer',
        minimized: false,
        maximized: false,
      },
      {
        id: 'app-proxy',
        kind: 'proxy',
        title: 'Chrome — Proxy Browser',
        minimized: true,
        maximized: false,
      },
      {
        id: 'game-heavy',
        kind: 'game',
        title: 'Heavy Arcade Game',
        minimized: false,
        maximized: true,
        sizeBytes: 40 * 1024 * 1024,
      },
    ],
    ['app-proxy', 'app-games', 'game-heavy'],
    {
      'app-games': now - 65_000,
      'app-proxy': now - 12_000,
      'game-heavy': now - 5_000,
    },
    now,
    2
  );

  assert.equal(processes.length, 3);
  assert.equal(processes[0].status, 'Running');
  assert.equal(processes[0].uptimeSec, 65);
  assert.equal(processes[1].status, 'Minimized');
  assert.equal(processes[2].status, 'Focused');

  // Heavy game window with large size should report more memory than minimized proxy
  assert.ok(processes[2].memoryMb > processes[1].memoryMb);

  const shareTotal = processes.reduce((sum, p) => sum + p.memorySharePct, 0);
  assert.ok(Math.abs(shareTotal - 100) <= 0.3);
});

test('formatMemoryMb and formatUptime render compact human-readable values', () => {
  assert.equal(formatMemoryMb(142.34), '142.3 MB');
  assert.equal(formatUptime(9), '9s');
  assert.equal(formatUptime(125), '2m 5s');
  assert.equal(formatUptime(3725), '1h 2m');
});
