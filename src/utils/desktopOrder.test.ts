import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DESKTOP_ICON_ORDER,
  normalizeIconOrder,
  reorderDesktopIcons,
} from './desktopOrder';

test('normalizeIconOrder preserves valid saved order and appends missing defaults', () => {
  const result = normalizeIconOrder(['settings', 'games', 'unknown', 'settings']);
  assert.deepEqual(result, [
    'settings',
    'games',
    'proxy',
    'upload',
    'themes',
    'taskmgr',
    'cloak',
    'panic',
  ]);
  assert.deepEqual(normalizeIconOrder(null), [...DEFAULT_DESKTOP_ICON_ORDER]);
});

test('reorderDesktopIcons moves dragged icon to target position cleanly', () => {
  const base = ['games', 'proxy', 'themes', 'settings'];
  assert.deepEqual(reorderDesktopIcons(base, 'settings', 'games'), [
    'settings',
    'games',
    'proxy',
    'themes',
  ]);
  assert.deepEqual(reorderDesktopIcons(base, 'games', 'themes'), [
    'proxy',
    'themes',
    'games',
    'settings',
  ]);
  assert.deepEqual(reorderDesktopIcons(base, 'games', 'games'), base);
});
