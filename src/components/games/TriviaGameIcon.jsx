import React from 'react';

const RIM_STUDS = [
  [50, 8],
  [80, 20],
  [92, 50],
  [80, 80],
  [50, 92],
  [20, 80],
  [8, 50],
  [20, 20],
];

const STARBURST_RAYS = [
  '50,14 54,44 46,44',
  '86,50 56,54 56,46',
  '50,86 46,56 54,56',
  '14,50 44,46 44,54',
  '75,25 54,48 50,44',
  '75,75 48,54 52,50',
  '25,75 46,52 50,56',
  '25,25 52,46 48,50',
];

export default function TriviaGameIcon({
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

  const gradMedallion = `trivia-medallion-${idSuffix}`;
  const gradGold = `trivia-gold-${idSuffix}`;
  const gradAmber = `trivia-amber-${idSuffix}`;
  const gradBolt = `trivia-bolt-${idSuffix}`;
  const clipBadge = `trivia-clip-${idSuffix}`;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass}`.trim()}
      style={wrapperStyle}
    >
      {live ? (
        <>
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl ring-2 ring-emerald-400/80 pointer-events-none"
          />
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-slate-950 animate-pulse pointer-events-none"
          />
        </>
      ) : null}

      <svg
        data-testid="trivia-game-icon"
        viewBox="0 0 100 100"
        className="w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={gradMedallion} cx="38%" cy="32%" r="72%">
            <stop offset="0%" stopColor="#6366f1" />
            <stop offset="48%" stopColor="#312e81" />
            <stop offset="100%" stopColor="#0f172a" />
          </radialGradient>
          <linearGradient id={gradGold} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="45%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id={gradAmber} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="55%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <linearGradient id={gradBolt} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="50%" stopColor="#fde047" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
          <clipPath id={clipBadge}>
            <rect x="10" y="10" width="80" height="80" rx="18" />
          </clipPath>
        </defs>

        {/* Outer deep base shadow + beveled gold frame */}
        <rect x="6" y="8" width="88" height="88" rx="21" fill="rgba(15,23,42,0.55)" />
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
          {/* Deep indigo-violet medallion surface */}
          <rect x="10" y="10" width="80" height="80" fill={`url(#${gradMedallion})`} />

          {/* Top studio glass highlight */}
          <path
            d="M10 10 H90 V38 C72 28 32 28 10 38 Z"
            fill="rgba(255,255,255,0.12)"
          />

          {/* Concentric studio quiz rings */}
          <circle
            cx="50"
            cy="50"
            r="34"
            fill="none"
            stroke="rgba(196,181,253,0.22)"
            strokeWidth="1.4"
          />
          <circle
            cx="50"
            cy="50"
            r="24"
            fill="rgba(30,27,75,0.45)"
            stroke="rgba(253,224,71,0.32)"
            strokeWidth="1.3"
          />

          {/* Crisp golden starburst rays */}
          {STARBURST_RAYS.map((pts, idx) => (
            <polygon
              key={idx}
              points={pts}
              fill={idx < 4 ? 'rgba(253,224,71,0.22)' : 'rgba(196,181,253,0.16)'}
            />
          ))}

          {/* Trophy chalice silhouette behind lightning crest */}
          <path
            d="M34 33 H66 L63 51 C62 59 56.5 64 50 64 C43.5 64 38 59 37 51 Z"
            fill={`url(#${gradAmber})`}
            stroke="#78350f"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Left & right trophy handles */}
          <path
            d="M34 36 H27.5 C26.5 44 29.5 49 36 50"
            fill="none"
            stroke={`url(#${gradGold})`}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M66 36 H72.5 C73.5 44 70.5 49 64 50"
            fill="none"
            stroke={`url(#${gradGold})`}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          {/* Trophy stem & pedestal */}
          <rect x="46.5" y="63" width="7" height="9" rx="1.5" fill={`url(#${gradGold})`} />
          <rect
            x="37"
            y="71.5"
            width="26"
            height="5.5"
            rx="2.6"
            fill={`url(#${gradGold})`}
            stroke="#78350f"
            strokeWidth="1.2"
          />
          <rect x="40" y="73" width="20" height="1.5" rx="0.75" fill="#fef9c3" />

          {/* Crisp Neon-Amber Quiz Lightning Crest */}
          <polygon
            points="54,20 38,49 49,49 44,69 63,40 51.5,40"
            fill={`url(#${gradBolt})`}
            stroke="#451a03"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Inner lightning specular streak */}
          <polygon
            points="52.5,24.5 42.5,46 50,46 47,61.5 58.5,42.5 50.5,42.5"
            fill="#fffbeb"
            opacity="0.78"
          />

          {/* Four-point starburst sparkles */}
          <path
            d="M25 22 L26.5 26 L30.5 27.5 L26.5 29 L25 33 L23.5 29 L19.5 27.5 L23.5 26 Z"
            fill="#fef08a"
          />
          <path
            d="M76 23 L77.2 26 L80.2 27.2 L77.2 28.4 L76 31.4 L74.8 28.4 L71.8 27.2 L74.8 26 Z"
            fill="#ffffff"
          />
          <path
            d="M76 66 L77.1 68.7 L79.8 69.8 L77.1 70.9 L76 73.6 L74.9 70.9 L72.2 69.8 L74.9 68.7 Z"
            fill="#c4b5fd"
          />
          <circle cx="24" cy="70" r="2" fill="#fde047" />
        </g>

        {/* Inner rim highlight */}
        <rect
          x="9"
          y="9"
          width="82"
          height="82"
          rx="17"
          fill="none"
          stroke="rgba(255,255,255,0.35)"
          strokeWidth="1.2"
        />

        {/* Bezel golden studs */}
        {RIM_STUDS.map(([sx, sy], idx) => (
          <circle
            key={idx}
            cx={sx}
            cy={sy}
            r={idx % 2 === 0 ? 1.8 : 1.3}
            fill={idx % 2 === 0 ? '#fef08a' : '#e0e7ff'}
          />
        ))}
      </svg>
    </div>
  );
}
