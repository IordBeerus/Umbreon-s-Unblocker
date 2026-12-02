export const DESKTOP_ICON_ORDER_KEY = 'kestrel_desktop_icon_order_v1';

export const DEFAULT_DESKTOP_ICON_ORDER = [
  'games',
  'proxy',
  'upload',
  'themes',
  'settings',
  'taskmgr',
  'cloak',
  'panic',
] as const;

export function normalizeIconOrder(
  savedOrder: unknown,
  defaults: readonly string[] = DEFAULT_DESKTOP_ICON_ORDER
): string[] {
  const validSet = new Set(defaults);
  const next: string[] = [];

  if (Array.isArray(savedOrder)) {
    for (const item of savedOrder) {
      if (typeof item === 'string' && validSet.has(item) && !next.includes(item)) {
        next.push(item);
      }
    }
  }

  for (const id of defaults) {
    if (!next.includes(id)) {
      next.push(id);
    }
  }

  return next;
}

export function reorderDesktopIcons(
  order: readonly string[],
  draggedId: string,
  targetId: string
): string[] {
  if (!draggedId || !targetId || draggedId === targetId) {
    return [...order];
  }
  const fromIndex = order.indexOf(draggedId);
  const toIndex = order.indexOf(targetId);
  if (fromIndex === -1 || toIndex === -1) {
    return [...order];
  }

  const next = [...order];
  next.splice(fromIndex, 1);
  next.splice(toIndex, 0, draggedId);
  return next;
}
