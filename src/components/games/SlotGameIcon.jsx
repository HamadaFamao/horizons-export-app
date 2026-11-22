import React from 'react';

const MARQUEE_DOTS = [
  [22, 12],
  [36, 12],
  [50, 12],
  [64, 12],
  [78, 12],
  [22, 88],
  [36, 88],
  [50, 88],
  [64, 88],
  [78, 88],
];

const REEL_DIVIDERS = [34.5, 47.5, 60.5];

export default function SlotGameIcon({
  className = 'w-11 h-11',
  size = null,
  live = false,
}) {
  const hasExplicitSize = size !== null && size !== undefined;
  const sizeClass = hasExplicitSize
    ? className === 'w-11 h-11'
      ? ''
      : className
    : className || 'w-11 h-11';
  const wrapperStyle = hasExplicitSize ? { width: size, height: size } : undefined;
  const idSuffix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const gradMedallion = `slot-medallion-${idSuffix}`;
  const gradGold = `slot-gold-${idSuffix}`;
  const gradBevel = `slot-bevel-${idSuffix}`;
  const gradCab = `slot-cab-${idSuffix}`;
  const gradReel = `slot-reel-${idSuffix}`;
  const gradCherry = `slot-mini-cherry-${idSuffix}`;
  const gradDiamond = `slot-mini-diamond-${idSuffix}`;
  const clipBadge = `slot-clip-${idSuffix}`;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass}`.trim()}
      style={wrapperStyle}
    >
      {live ? (
        <>
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl ring-2 ring-amber-400/85 pointer-events-none"
          />
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-slate-950 animate-pulse pointer-events-none"
          />
        </>
      ) : null}

      <svg
        data-testid="slot-game-icon"
        viewBox="0 0 100 100"
        className="w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={gradMedallion} cx="36%" cy="28%" r="76%">
            <stop offset="0%" stopColor="#be123c" />
            <stop offset="46%" stopColor="#4c0519" />
            <stop offset="78%" stopColor="#1e1b4b" />
            <stop offset="100%" stopColor="#090d16" />
          </radialGradient>
          <linearGradient id={gradGold} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="40%" stopColor="#fbbf24" />
            <stop offset="78%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id={gradBevel} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#78350f" />
          </linearGradient>
          <linearGradient id={gradCab} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#7f1d1d" />
            <stop offset="55%" stopColor="#3b0764" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
          <linearGradient id={gradReel} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="22%" stopColor="#1e293b" />
            <stop offset="78%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#090d16" />
          </linearGradient>
          <radialGradient id={gradCherry} cx="35%" cy="30%" r="65%">
            <stop offset="0%" stopColor="#fda4af" />
            <stop offset="45%" stopColor="#e11d48" />
            <stop offset="100%" stopColor="#881337" />
          </radialGradient>
          <linearGradient id={gradDiamond} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ecfeff" />
            <stop offset="45%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#0369a1" />
          </linearGradient>
          <clipPath id={clipBadge}>
            <rect x="10" y="10" width="80" height="80" rx="18" />
          </clipPath>
        </defs>

        {/* Base shadow & beveled golden outer frame */}
        <rect x="6" y="8" width="88" height="88" rx="21" fill="rgba(15,23,42,0.58)" />
        <rect
          x="6"
          y="6"
          width="88"
          height="88"
          rx="20"
          fill="#0f172a"
          stroke={`url(#${gradGold})`}
          strokeWidth="5"
        />

        <g clipPath={`url(#${clipBadge})`}>
          {/* Crimson-indigo casino medallion background */}
          <rect x="10" y="10" width="80" height="80" fill={`url(#${gradMedallion})`} />

          {/* Subtle radial sunburst */}
          <circle
            cx="50"
            cy="52"
            r="34"
            fill="none"
            stroke="rgba(253,224,71,0.18)"
            strokeWidth="1.2"
          />
          <path
            d="M10 10 H90 V34 C70 25 30 25 10 34 Z"
            fill="rgba(255,255,255,0.1)"
          />

          {/* Warm marquee bulbs top & bottom */}
          {MARQUEE_DOTS.map(([dx, dy], idx) => (
            <circle
              key={idx}
              cx={dx}
              cy={dy}
              r={idx % 2 === 0 ? 1.8 : 1.35}
              fill={idx % 2 === 0 ? '#fef08a' : '#fb7185'}
            />
          ))}

          {/* Right-side luxury slot lever */}
          <path
            d="M78 52 H84.5 V34"
            fill="none"
            stroke={`url(#${gradBevel})`}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx="84.5"
            cy="31"
            r="4.2"
            fill={`url(#${gradCherry})`}
            stroke="#fef08a"
            strokeWidth="1.1"
          />
          <circle cx="83.3" cy="29.6" r="1.2" fill="#fff1f2" />

          {/* Miniature 4-column golden slot machine body */}
          <rect
            x="17"
            y="24"
            width="61"
            height="53"
            rx="8"
            fill={`url(#${gradCab})`}
            stroke={`url(#${gradGold})`}
            strokeWidth="2.8"
          />

          {/* Arched marquee header plate */}
          <rect
            x="23"
            y="20"
            width="49"
            height="10"
            rx="4.5"
            fill={`url(#${gradBevel})`}
            stroke="#78350f"
            strokeWidth="1.2"
          />
          <circle cx="34" cy="25" r="1.7" fill="#be123c" />
          <circle cx="47.5" cy="25" r="2.1" fill="#fffbeb" />
          <circle cx="61" cy="25" r="1.7" fill="#be123c" />

          {/* 4-column reel window */}
          <rect
            x="21.5"
            y="34"
            width="52"
            height="31"
            rx="4.5"
            fill={`url(#${gradReel})`}
            stroke={`url(#${gradGold})`}
            strokeWidth="1.8"
          />

          {/* Column tiles subtle jewel frames */}
          <rect x="23" y="36" width="10.8" height="27" rx="2.2" fill="rgba(255,255,255,0.06)" />
          <rect x="35.6" y="36" width="10.8" height="27" rx="2.2" fill="rgba(255,255,255,0.06)" />
          <rect x="48.4" y="36" width="10.8" height="27" rx="2.2" fill="rgba(255,255,255,0.06)" />
          <rect x="61.2" y="36" width="10.8" height="27" rx="2.2" fill="rgba(255,255,255,0.06)" />

          {/* Vertical gold reel dividers */}
          {REEL_DIVIDERS.map((rx) => (
            <line
              key={rx}
              x1={rx}
              y1="35"
              x2={rx}
              y2="64"
              stroke="rgba(251,191,36,0.48)"
              strokeWidth="1.1"
            />
          ))}

          {/* Col 0: Jeweled Cherry */}
          <path
            d="M28.4 42 C29.5 45 27.5 47.5 26.8 50 M28.4 42 C30 45 31 47.5 30.8 50"
            fill="none"
            stroke="#4ade80"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <circle cx="26.4" cy="52.5" r="2.7" fill={`url(#${gradCherry})`} />
          <circle cx="30.6" cy="53.2" r="2.6" fill={`url(#${gradCherry})`} />
          <circle cx="25.5" cy="51.4" r="0.8" fill="#ffe4e6" />

          {/* Col 1: Lucky Gold Star */}
          <polygon
            points="41,42.5 42.6,46.6 46.8,46.9 43.5,49.6 44.6,53.8 41,51.4 37.4,53.8 38.5,49.6 35.2,46.9 39.4,46.6"
            fill={`url(#${gradBevel})`}
            stroke="#fef9c3"
            strokeWidth="0.8"
            strokeLinejoin="round"
          />

          {/* Col 2: Faceted Cyan Diamond */}
          <polygon
            points="51.2,44.5 56.4,44.5 58.6,47.8 53.8,54.8 49,47.8"
            fill={`url(#${gradDiamond})`}
            stroke="#cffafe"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <line x1="49" y1="47.8" x2="58.6" y2="47.8" stroke="#ecfeff" strokeWidth="0.7" />

          {/* Col 3: Champion Trophy */}
          <path
            d="M63.5 43.8 H69.7 L68.8 49.5 C68.5 51.3 67.6 52.3 66.6 52.3 C65.6 52.3 64.7 51.3 64.4 49.5 Z"
            fill={`url(#${gradBevel})`}
            stroke="#fef08a"
            strokeWidth="0.7"
          />
          <rect x="65.7" y="52.2" width="1.8" height="2.2" fill="#fbbf24" />
          <rect x="63.8" y="54.2" width="5.6" height="1.8" rx="0.8" fill="#fef08a" />

          {/* Horizontal center win gleam */}
          <line
            x1="22"
            y1="49.5"
            x2="73"
            y2="49.5"
            stroke="rgba(254,240,138,0.22)"
            strokeWidth="0.9"
          />

          {/* Bottom metallic coin tray lip */}
          <rect
            x="23"
            y="68"
            width="49"
            height="5.5"
            rx="2.5"
            fill={`url(#${gradGold})`}
            stroke="#78350f"
            strokeWidth="1"
          />
          <rect x="28" y="69.5" width="39" height="1.6" rx="0.8" fill="#fef9c3" opacity="0.75" />
        </g>

        {/* Inner rim highlight */}
        <rect
          x="9"
          y="9"
          width="82"
          height="82"
          rx="17"
          fill="none"
          stroke="rgba(255,255,255,0.34)"
          strokeWidth="1.2"
        />
      </svg>
    </div>
  );
}
