import { getThemePreset } from '../utils/themes';
import type { ThemeId } from '../types';

interface DesktopWallpaperProps {
  themeId: ThemeId;
  customAccent: string | null;
}

export function DesktopWallpaper({ themeId, customAccent }: DesktopWallpaperProps) {
  const preset = getThemePreset(themeId);
  const accent = customAccent || preset.defaultAccent;
  const isDark = preset.isDark;

  const baseStop1 = isDark ? '#070b14' : '#c7ddfa';
  const baseStop2 = isDark ? '#0f172a' : '#e0ecff';
  const petalOuter = isDark ? accent : accent;
  const petalInner = isDark ? '#38bdf8' : '#ffffff';

  return (
    <div
      className="fixed inset-0 pointer-events-none select-none overflow-hidden"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <defs>
          <linearGradient id="win-bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={baseStop1} />
            <stop offset="100%" stopColor={baseStop2} />
          </linearGradient>
          <radialGradient id="win-glow" cx="56%" cy="48%" r="48%">
            <stop offset="0%" stopColor={accent} stopOpacity={isDark ? '0.42' : '0.32'} />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </radialGradient>
          <linearGradient id="bloom-1" x1="20%" y1="10%" x2="80%" y2="90%">
            <stop offset="0%" stopColor={petalInner} stopOpacity={isDark ? '0.28' : '0.68'} />
            <stop offset="100%" stopColor={petalOuter} stopOpacity={isDark ? '0.65' : '0.45'} />
          </linearGradient>
          <linearGradient id="bloom-2" x1="80%" y1="15%" x2="25%" y2="85%">
            <stop offset="0%" stopColor={petalOuter} stopOpacity={isDark ? '0.78' : '0.58'} />
            <stop offset="100%" stopColor={isDark ? '#1e293b' : '#93c5fd'} stopOpacity="0.35" />
          </linearGradient>
        </defs>

        <rect width="1440" height="900" fill="url(#win-bg)" />
        <rect width="1440" height="900" fill="url(#win-glow)" />

        {/* Layered Windows Bloom Geometric Ribbons */}
        <g transform="translate(760, 430)">
          <path
            d="M-240,-10 C-230,-175 -70,-260 95,-210 C225,-170 290,-40 245,95 C195,235 20,265 -125,205 C-220,165 -248,80 -240,-10 Z"
            fill="url(#bloom-2)"
          />
          <path
            d="M-165,-45 C-110,-190 55,-235 170,-130 C265,-45 255,115 135,175 C25,230 -120,175 -165,65 C-185,15 -182,-5 -165,-45 Z"
            fill="url(#bloom-1)"
          />
          <path
            d="M-95,15 C-75,-105 45,-150 135,-85 C205,-35 190,85 100,125 C15,165 -95,110 -95,15 Z"
            fill={accent}
            opacity={isDark ? '0.48' : '0.26'}
          />
        </g>
      </svg>
    </div>
  );
}
