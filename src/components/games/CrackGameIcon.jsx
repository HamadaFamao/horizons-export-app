import React from 'react';

const RIM_STUDS = [
  [50, 8.5],
  [80, 19.5],
  [91.5, 50],
  [80, 80.5],
  [50, 91.5],
  [20, 80.5],
  [8.5, 50],
  [20, 19.5],
];

export default function CrackGameIcon({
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

  const gradMedallion = `crack-medallion-${idSuffix}`;
  const gradGold = `crack-gold-${idSuffix}`;
  const gradEgg = `crack-egg-${idSuffix}`;
  const gradCore = `crack-core-${idSuffix}`;
  const gradHammerHead = `crack-hammer-head-${idSuffix}`;
  const gradHammerShaft = `crack-hammer-shaft-${idSuffix}`;
  const clipBadge = `crack-clip-${idSuffix}`;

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
        data-testid="crack-game-icon"
        viewBox="0 0 100 100"
        className="w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={gradMedallion} cx="38%" cy="30%" r="76%">
            <stop offset="0%" stopColor="#b45309" />
            <stop offset="44%" stopColor="#451a03" />
            <stop offset="78%" stopColor="#1c1917" />
            <stop offset="100%" stopColor="#090d16" />
          </radialGradient>
          <linearGradient id={gradGold} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="38%" stopColor="#fbbf24" />
            <stop offset="76%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#78350f" />
          </linearGradient>
          <radialGradient id={gradEgg} cx="35%" cy="28%" r="70%">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="28%" stopColor="#fde047" />
            <stop offset="68%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#92400e" />
          </radialGradient>
          <linearGradient id={gradCore} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="50%" stopColor="#fef08a" />
            <stop offset="100%" stopColor="#f97316" />
          </linearGradient>
          <linearGradient id={gradHammerHead} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="42%" stopColor="#fbbf24" />
            <stop offset="85%" stopColor="#b45309" />
            <stop offset="100%" stopColor="#451a03" />
          </linearGradient>
          <linearGradient id={gradHammerShaft} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#b45309" />
            <stop offset="50%" stopColor="#7c2d12" />
            <stop offset="100%" stopColor="#292524" />
          </linearGradient>
          <clipPath id={clipBadge}>
            <rect x="10" y="10" width="80" height="80" rx="18" />
          </clipPath>
        </defs>

        {/* Base shadow & beveled royal golden frame */}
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
          {/* Warm amber-obsidian royal medallion backdrop */}
          <rect x="10" y="10" width="80" height="80" fill={`url(#${gradMedallion})`} />

          {/* Subtle radial sunburst rings */}
          <circle
            cx="48"
            cy="52"
            r="33"
            fill="none"
            stroke="rgba(253,224,71,0.22)"
            strokeWidth="1.3"
          />
          <circle
            cx="48"
            cy="52"
            r="24"
            fill="rgba(245,158,11,0.12)"
            stroke="rgba(251,191,36,0.26)"
            strokeWidth="1"
          />
          <path
            d="M10 10 H90 V35 C68 25 30 25 10 35 Z"
            fill="rgba(255,255,255,0.1)"
          />

          {/* Imperial Golden Egg */}
          <ellipse cx="44" cy="79" rx="17" ry="4" fill="rgba(0,0,0,0.45)" />
          <path
            d="M44 23 C56 23 64 41 64 56 C64 70 55 79 44 79 C33 79 24 70 24 56 C24 41 32 23 44 23 Z"
            fill={`url(#${gradEgg})`}
            stroke="#78350f"
            strokeWidth="2"
          />
          {/* Specular shell gleam */}
          <path
            d="M33 36 C30 43 29 51 30 59"
            fill="none"
            stroke="#fffbeb"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.78"
          />
          {/* Tiny imperial crown crest atop egg */}
          <polygon
            points="35,23.5 37.5,16.5 41.5,20.5 44,14.5 46.5,20.5 50.5,16.5 53,23.5"
            fill={`url(#${gradGold})`}
            stroke="#78350f"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />

          {/* Glowing jagged golden crack seam across egg */}
          <polyline
            points="51,29 45,39 51,46 40,57 47,65 41,76"
            fill="none"
            stroke="#451a03"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points="51,29 45,39 51,46 40,57 47,65 41,76"
            fill="none"
            stroke={`url(#${gradCore})`}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points="45,39 36,43 32,48"
            fill="none"
            stroke="#fef08a"
            strokeWidth="1.4"
            strokeLinecap="round"
          />

          {/* Crossed Forged Royal Hammer striking upper-right */}
          <g transform="translate(65 36) rotate(-32)">
            {/* Wooden/obsidian handle */}
            <rect
              x="-2.6"
              y="-4"
              width="5.2"
              height="38"
              rx="2.4"
              fill={`url(#${gradHammerShaft})`}
              stroke="#fbbf24"
              strokeWidth="0.9"
            />
            <rect x="-3.4" y="30" width="6.8" height="4.5" rx="1.8" fill={`url(#${gradGold})`} />
            {/* Beveled hammer head */}
            <rect
              x="-13"
              y="-14"
              width="26"
              height="13.5"
              rx="3.2"
              fill={`url(#${gradHammerHead})`}
              stroke="#451a03"
              strokeWidth="1.4"
            />
            <rect x="-10" y="-11.5" width="20" height="3" rx="1.2" fill="#fffbeb" opacity="0.7" />
            <circle cx="0" cy="-7.2" r="2.2" fill="#e11d48" stroke="#fef08a" strokeWidth="0.8" />
          </g>

          {/* Impact starburst & sparks at strike zone */}
          <path
            d="M55 24 L56.6 28 L60.6 29.6 L56.6 31.2 L55 35.2 L53.4 31.2 L49.4 29.6 L53.4 28 Z"
            fill="#ffffff"
          />
          <path
            d="M23 26 L24.2 29 L27.2 30.2 L24.2 31.4 L23 34.4 L21.8 31.4 L18.8 30.2 L21.8 29 Z"
            fill="#fef08a"
          />
          <circle cx="77" cy="68" r="1.9" fill="#fde047" />
          <circle cx="24" cy="70" r="1.5" fill="#fed7aa" />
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

        {/* Golden bezel studs */}
        {RIM_STUDS.map(([sx, sy], idx) => (
          <circle
            key={idx}
            cx={sx}
            cy={sy}
            r={idx % 2 === 0 ? 1.7 : 1.2}
            fill={idx % 2 === 0 ? '#fef08a' : '#fbbf24'}
          />
        ))}
      </svg>
    </div>
  );
}
