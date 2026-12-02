import type { GameItem } from '../types';

interface GameArtworkProps {
  variant: GameItem['artVariant'];
  accent: string;
}

export function GameArtwork({ variant, accent }: GameArtworkProps) {
  switch (variant) {
    case 'prism':
      return (
        <svg viewBox="0 0 320 180" className="w-full h-full" aria-hidden="true">
          <rect width="320" height="180" fill="#0b1120" />
          <line x1="80" y1="0" x2="80" y2="180" stroke="#1e293b" strokeWidth="1" />
          <line x1="160" y1="0" x2="160" y2="180" stroke="#1e293b" strokeWidth="1" />
          <line x1="240" y1="0" x2="240" y2="180" stroke="#1e293b" strokeWidth="1" />
          <rect x="0" y="42" width="110" height="14" fill="#334155" />
          <rect x="200" y="42" width="120" height="14" fill="#334155" />
          <rect x="106" y="42" width="4" height="14" fill="#ef4444" />
          <rect x="200" y="42" width="4" height="14" fill="#ef4444" />
          <rect x="148" y="76" width="16" height="16" transform="rotate(45 156 84)" fill="#10b981" />
          <polygon points="160,118 178,154 142,154" fill={accent} />
        </svg>
      );
    case 'grid':
      return (
        <svg viewBox="0 0 320 180" className="w-full h-full" aria-hidden="true">
          <rect width="320" height="180" fill="#e2e8f0" />
          <rect x="92" y="22" width="136" height="136" rx="10" fill="#cbd5e1" />
          <rect x="102" y="32" width="54" height="54" rx="6" fill="#fed7aa" />
          <rect x="164" y="32" width="54" height="54" rx="6" fill="#fde047" />
          <rect x="102" y="94" width="54" height="54" rx="6" fill="#f8fafc" />
          <rect x="164" y="94" width="54" height="54" rx="6" fill={accent} />
          <text x="129" y="66" textAnchor="middle" fontSize="20" fontWeight="700" fill="#9a3412">8</text>
          <text x="191" y="66" textAnchor="middle" fontSize="18" fontWeight="700" fill="#713f12">128</text>
          <text x="129" y="128" textAnchor="middle" fontSize="20" fontWeight="700" fill="#0f172a">2</text>
          <text x="191" y="128" textAnchor="middle" fontSize="16" fontWeight="700" fill="#ffffff">2048</text>
        </svg>
      );
    case 'mines':
      return (
        <svg viewBox="0 0 320 180" className="w-full h-full" aria-hidden="true">
          <rect width="320" height="180" fill="#0f172a" />
          <g transform="translate(88, 22)">
            {[0, 1, 2, 3].map((r) =>
              [0, 1, 2, 3].map((c) => {
                const open = (r + c) % 2 === 0;
                const isFlag = r === 1 && c === 2;
                return (
                  <g key={`${r}-${c}`} transform={`translate(${c * 37}, ${r * 35})`}>
                    <rect
                      width="33"
                      height="31"
                      rx="4"
                      fill={isFlag ? '#b45309' : open ? '#1e293b' : '#334155'}
                    />
                    {open && !isFlag && (
                      <text
                        x="16.5"
                        y="21"
                        textAnchor="middle"
                        fontSize="14"
                        fontWeight="700"
                        fill={r === 0 ? '#60a5fa' : '#34d399'}
                      >
                        {(r + c) % 3 || 1}
                      </text>
                    )}
                    {isFlag && (
                      <text x="16.5" y="21" textAnchor="middle" fontSize="13" fontWeight="700" fill="#ffffff">
                        F
                      </text>
                    )}
                  </g>
                );
              })
            )}
          </g>
        </svg>
      );
    case 'orbit':
      return (
        <svg viewBox="0 0 320 180" className="w-full h-full" aria-hidden="true">
          <rect width="320" height="180" fill="#09090b" />
          <rect x="64" y="24" width="192" height="132" rx="10" fill="#18181b" stroke="#27272a" />
          <rect x="108" y="84" width="16" height="16" rx="2" fill="#10b981" />
          <rect x="126" y="84" width="16" height="16" rx="2" fill="#10b981" />
          <rect x="144" y="84" width="16" height="16" rx="2" fill="#10b981" />
          <rect x="144" y="66" width="16" height="16" rx="2" fill="#34d399" />
          <rect x="198" y="66" width="14" height="14" rx="2" fill="#f59e0b" />
        </svg>
      );
    case 'bricks':
      return (
        <svg viewBox="0 0 320 180" className="w-full h-full" aria-hidden="true">
          <rect width="320" height="180" fill="#11161f" />
          {[0, 1, 2].map((row) =>
            [0, 1, 2, 3, 4].map((col) => (
              <rect
                key={`${row}-${col}`}
                x={42 + col * 48}
                y={26 + row * 20}
                width="42"
                height="13"
                rx="3"
                fill={['#38bdf8', '#34d399', '#fbbf24'][row]}
              />
            ))
          )}
          <circle cx="176" cy="112" r="6" fill="#eef2f7" />
          <rect x="120" y="146" width="80" height="10" rx="5" fill="#eef2f7" />
        </svg>
      );
    case 'hexa':
      return (
        <svg viewBox="0 0 320 180" className="w-full h-full" aria-hidden="true">
          <rect width="320" height="180" fill="#f6f7f4" />
          <rect x="96" y="26" width="58" height="58" rx="10" fill="#2563eb" />
          <rect x="166" y="26" width="58" height="58" rx="10" fill="#16a34a" opacity="0.85" />
          <rect x="96" y="96" width="58" height="58" rx="10" fill="#d97706" opacity="0.85" />
          <rect x="166" y="96" width="58" height="58" rx="10" fill="#dc2626" opacity="0.85" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 320 180" className="w-full h-full" aria-hidden="true">
          <rect width="320" height="180" fill="#1e293b" />
          <rect x="48" y="34" width="224" height="112" rx="10" fill="#0f172a" stroke="#334155" />
          <polygon points="146,72 146,108 178,90" fill={accent} />
        </svg>
      );
  }
}
