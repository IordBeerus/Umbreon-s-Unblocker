import type { ThemeId, ThemePreset, ThemeSettings } from '../types';

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'paper',
    name: 'Windows 11 Light',
    description: 'Crisp Mica light chrome with soft cobalt bloom desktop.',
    isDark: false,
    bgCanvas: '#dbeafe',
    bgSurface: '#ffffff',
    bgSubtle: '#f1f5f9',
    borderHairline: '#cbd5e1',
    textPrimary: '#0f172a',
    textSecondary: '#334155',
    textMuted: '#64748b',
    defaultAccent: '#0067c0',
  },
  {
    id: 'slate',
    name: 'Windows 11 Dark',
    description: 'Deep slate Mica surfaces with classic Fluent blue highlights.',
    isDark: true,
    bgCanvas: '#0b1324',
    bgSurface: '#1c212b',
    bgSubtle: '#262d3b',
    borderHairline: '#334155',
    textPrimary: '#f8fafc',
    textSecondary: '#cbd5e1',
    textMuted: '#94a3b8',
    defaultAccent: '#2563eb',
  },
  {
    id: 'midnight',
    name: 'Fluent Midnight',
    description: 'Obsidian carbon desktop with high-contrast emerald accents.',
    isDark: true,
    bgCanvas: '#09090b',
    bgSurface: '#18181b',
    bgSubtle: '#27272a',
    borderHairline: '#3f3f46',
    textPrimary: '#fafafa',
    textSecondary: '#d4d4d8',
    textMuted: '#a1a1aa',
    defaultAccent: '#059669',
  },
  {
    id: 'matcha',
    name: 'Sage Bloom',
    description: 'Soft mineral green workspace inspired by Windows botanical themes.',
    isDark: false,
    bgCanvas: '#dce7df',
    bgSurface: '#ffffff',
    bgSubtle: '#eef3ef',
    borderHairline: '#cbd5cd',
    textPrimary: '#1a241b',
    textSecondary: '#3f4f41',
    textMuted: '#647566',
    defaultAccent: '#15803d',
  },
  {
    id: 'nordic',
    name: 'Nordic Aero',
    description: 'Cool polar glass aesthetic with crisp sky-blue action cues.',
    isDark: true,
    bgCanvas: '#0d1826',
    bgSurface: '#16202e',
    bgSubtle: '#202e40',
    borderHairline: '#2d3f57',
    textPrimary: '#eef2f7',
    textSecondary: '#b6c2d3',
    textMuted: '#8897ad',
    defaultAccent: '#0284c7',
  },
];

export const ACCENT_SWATCHES = [
  { name: 'Fluent Blue', hex: '#0067c0' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Amber', hex: '#d97706' },
  { name: 'Crimson', hex: '#dc2626' },
  { name: 'Teal', hex: '#0d9488' },
  { name: 'Indigo', hex: '#4f46e5' },
];

export function getThemePreset(themeId: ThemeId): ThemePreset {
  return THEME_PRESETS.find((t) => t.id === themeId) ?? THEME_PRESETS[0];
}

export function getContrastTextForHex(hex: string): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0f172a' : '#ffffff';
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(0, 103, 192, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function darkenHex(hex: string, amount = 0.14): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return hex;
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - amount)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - amount)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - amount)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function resolveThemeCssVars(settings: ThemeSettings): {
  isDark: boolean;
  vars: Record<string, string>;
} {
  const preset = getThemePreset(settings.themeId);
  const accent =
    settings.customAccent && /^#[0-9a-fA-F]{6}$/.test(settings.customAccent)
      ? settings.customAccent
      : preset.defaultAccent;

  return {
    isDark: preset.isDark,
    vars: {
      '--bg-canvas': preset.bgCanvas,
      '--bg-surface': preset.bgSurface,
      '--bg-subtle': preset.bgSubtle,
      '--border-hairline': preset.borderHairline,
      '--text-primary': preset.textPrimary,
      '--text-secondary': preset.textSecondary,
      '--text-muted': preset.textMuted,
      '--accent': accent,
      '--accent-hover': darkenHex(accent, 0.14),
      '--accent-contrast': getContrastTextForHex(accent),
      '--accent-soft': hexToRgba(accent, preset.isDark ? 0.2 : 0.12),
      '--taskbar-bg': preset.isDark ? 'rgba(20, 24, 33, 0.92)' : 'rgba(243, 246, 250, 0.92)',
      '--window-titlebar': preset.isDark ? '#141923' : '#f3f6fa',
    },
  };
}

export function applyThemeToDocument(settings: ThemeSettings): void {
  if (typeof document === 'undefined') return;
  const { isDark, vars } = resolveThemeCssVars(settings);
  const root = document.documentElement;
  if (isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
}
