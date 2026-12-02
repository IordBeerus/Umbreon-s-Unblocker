import type { CloakPreset, CloakSettings } from '../types';

function encodeSvgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const DEFAULT_APP_TITLE = 'Umbreons Arcade — Games & Proxy Portal';

export const CLOAK_PRESETS: CloakPreset[] = [
  {
    id: 'classroom',
    name: 'Google Classroom',
    title: 'Home - Classroom',
    iconSvg: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="4" fill="#1e8e3e"/><rect x="5" y="7" width="22" height="16" rx="1.5" fill="#137333" stroke="#fbbc04" stroke-width="2"/><circle cx="16" cy="13.5" r="2.5" fill="#fff"/><path d="M11 20.5c0-2.5 2.2-4 5-4s5 1.5 5 4" fill="#fff"/></svg>`
    ),
    decoyTitle: 'AP Calculus AB — Unit 4 Problem Set',
    decoySubject: 'Mathematics · Period 3',
  },
  {
    id: 'docs',
    name: 'Google Docs',
    title: 'History Essay Draft - Google Docs',
    iconSvg: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="M7 3h13l6 6v20a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill="#4285f4"/><path d="M20 3l6 6h-6V3z" fill="#a1c2fa"/><path d="M10 14h12v2H10zm0 4h12v2H10zm0 4h8v2h-8z" fill="#fff"/></svg>`
    ),
    decoyTitle: 'Industrial Revolution Comparative Analysis',
    decoySubject: 'World History · Essay Draft',
  },
  {
    id: 'canvas',
    name: 'Canvas LMS',
    title: 'Dashboard — Canvas',
    iconSvg: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#e13f2b"/><circle cx="16" cy="16" r="8" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="3 3"/><circle cx="16" cy="16" r="2.5" fill="#fff"/></svg>`
    ),
    decoyTitle: 'Modules — Biology 101',
    decoySubject: 'Science · Lab Prep',
  },
  {
    id: 'khan',
    name: 'Khan Academy',
    title: 'Khan Academy | Free Online Courses',
    iconSvg: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#14bf96"/><path d="M16 7l8 4.5v9L16 25l-8-4.5v-9L16 7z" fill="#fff"/><circle cx="16" cy="14" r="3" fill="#14bf96"/></svg>`
    ),
    decoyTitle: 'Derivatives: Chain Rule Practice',
    decoySubject: 'Calculus · Mastery Challenge',
  },
  {
    id: 'desmos',
    name: 'Desmos Graphing',
    title: 'Desmos | Graphing Calculator',
    iconSvg: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="5" fill="#1f6d43"/><path d="M5 22c4-12 7-12 11 0s7 12 11-12" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>`
    ),
    decoyTitle: 'Quadratic & Trigonometric Curves',
    decoySubject: 'Graphing Lab · Activity 7',
  },
  {
    id: 'wikipedia',
    name: 'Wikipedia',
    title: 'Thermodynamics - Wikipedia',
    iconSvg: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="4" fill="#f8fafc" stroke="#cbd5e1"/><text x="16" y="23" text-anchor="middle" font-family="serif" font-weight="bold" font-size="20" fill="#0f172a">W</text></svg>`
    ),
    decoyTitle: 'Laws of Thermodynamics — Reference Notes',
    decoySubject: 'Physics · Study Guide',
  },
];

export const DEFAULT_CLOAK_SETTINGS: CloakSettings = {
  enabled: false,
  presetId: 'classroom',
  customTitle: '',
  customFavicon: '',
  panicKey: '`',
};

export function resolveCloakTarget(settings: CloakSettings): {
  title: string;
  favicon: string;
  preset: CloakPreset;
} {
  const preset = CLOAK_PRESETS.find((p) => p.id === settings.presetId) ?? CLOAK_PRESETS[0];
  if (!settings.enabled) {
    return {
      title: DEFAULT_APP_TITLE,
      favicon: '',
      preset,
    };
  }
  const title =
    settings.presetId === 'custom' && settings.customTitle.trim()
      ? settings.customTitle.trim()
      : preset.title;
  const favicon =
    settings.presetId === 'custom' && settings.customFavicon.trim()
      ? settings.customFavicon.trim()
      : preset.iconSvg;

  return { title, favicon, preset };
}

export function applyCloakToDocument(settings: CloakSettings): void {
  if (typeof document === 'undefined') return;
  const { title, favicon } = resolveCloakTarget(settings);
  document.title = title;

  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  if (favicon) {
    link.href = favicon;
  } else {
    link.href = encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#0f172a"/><path d="M9 9h6v6H9zm8 0h6v6h-6zm-8 8h6v6H9zm8 3l6-3v6l-6-3z" fill="#f8fafc"/></svg>`
    );
  }
}
