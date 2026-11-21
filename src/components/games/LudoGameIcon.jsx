import React from 'react';

const QUADRANTS = [
  // Top-left: Emerald Green
  {
    key: 'tl',
    x: 11,
    y: 11,
    gradKey: 'green',
    pawnFill: '#4ade80',
    pawnStroke: '#14532d',
    pawns: [[20, 20], [32, 20], [20, 32], [32, 32]],
  },
  // Top-right: Royal Amber
  {
    key: 'tr',
    x: 59,
    y: 11,
    gradKey: 'amber',
    pawnFill: '#fde047',
    pawnStroke: '#78350f',
    pawns: [[68, 20], [80, 20], [68, 32], [80, 32]],
  },
  // Bottom-left: Crimson Red
  {
    key: 'bl',
    x: 11,
    y: 59,
    gradKey: 'red',
    pawnFill: '#fb7185',
    pawnStroke: '#7f1d1d',
    pawns: [[20, 68], [32, 68], [20, 80], [32, 80]],
  },
  // Bottom-right: Royal Blue
  {
    key: 'br',
    x: 59,
    y: 59,
    gradKey: 'blue',
    pawnFill: '#60a5fa',
    pawnStroke: '#1e3a8a',
    pawns: [[68, 68], [80, 68], [68, 80], [80, 80]],
  },
];

const CORNER_STUDS = [
  [10, 10],
  [90, 10],
  [10, 90],
  [90, 90],
];

export default function LudoGameIcon({
  className = '',
  size = null,
  live = false,
}) {
  const sizeClass = className || (size ? '' : 'w-12 h-12');
  const wrapperStyle = size ? { width: size, height: size } : undefined;
  const idSuffix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const gradGold = `ludo-gold-${idSuffix}`;
  const gradRed = `ludo-red-${idSuffix}`;
  const gradGreen = `ludo-green-${idSuffix}`;
  const gradBlue = `ludo-blue-${idSuffix}`;
  const gradAmber = `ludo-amber-${idSuffix}`;
  const clipBoard = `ludo-board-clip-${idSuffix}`;

  const gradByKey = {
    red: gradRed,
    green: gradGreen,
    blue: gradBlue,
    amber: gradAmber,
  };

  return (
    <div
      data-testid="ludo-game-icon"
      className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass}`.trim()}
      style={wrapperStyle}
    >
      {live ? (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-2xl ring-2 ring-rose-400/85 pointer-events-none"
        />
      ) : null}
      <svg
        viewBox="0 0 100 100"
        className="w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradGold} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="48%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id={gradRed} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f43f5e" />
            <stop offset="55%" stopColor="#dc2626" />
            <stop offset="100%" stopColor="#991b1b" />
          </linearGradient>
          <linearGradient id={gradGreen} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="55%" stopColor="#16a34a" />
            <stop offset="100%" stopColor="#166534" />
          </linearGradient>
          <linearGradient id={gradBlue} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="55%" stopColor="#2563eb" />
            <stop offset="100%" stopColor="#1e40af" />
          </linearGradient>
          <linearGradient id={gradAmber} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="55%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <clipPath id={clipBoard}>
            <rect x="11" y="11" width="78" height="78" rx="13" />
          </clipPath>
        </defs>

        {/* Outer metallic golden beveled frame */}
        <rect x="6" y="8" width="88" height="88" rx="19" fill="rgba(15,23,42,0.5)" />
        <rect
          x="6"
          y="6"
          width="88"
          height="88"
          rx="18"
          fill="#0f172a"
          stroke={`url(#${gradGold})`}
          strokeWidth="5.5"
        />

        <g clipPath={`url(#${clipBoard})`}>
          {/* Crisp ivory cross track base */}
          <rect x="11" y="11" width="78" height="78" fill="#f8fafc" />

          {/* Subtle track grid lines */}
          <line x1="41" y1="11" x2="41" y2="89" stroke="#cbd5e1" strokeWidth="1" />
          <line x1="47" y1="11" x2="47" y2="89" stroke="#cbd5e1" strokeWidth="0.9" />
          <line x1="53" y1="11" x2="53" y2="89" stroke="#cbd5e1" strokeWidth="0.9" />
          <line x1="59" y1="11" x2="59" y2="89" stroke="#cbd5e1" strokeWidth="1" />
          <line x1="11" y1="41" x2="89" y2="41" stroke="#cbd5e1" strokeWidth="1" />
          <line x1="11" y1="47" x2="89" y2="47" stroke="#cbd5e1" strokeWidth="0.9" />
          <line x1="11" y1="53" x2="89" y2="53" stroke="#cbd5e1" strokeWidth="0.9" />
          <line x1="11" y1="59" x2="89" y2="59" stroke="#cbd5e1" strokeWidth="1" />

          {/* Colored home-column stripes leading into center */}
          <rect x="47" y="17" width="6" height="24" fill={`url(#${gradAmber})`} />
          <rect x="47" y="59" width="6" height="24" fill={`url(#${gradRed})`} />
          <rect x="17" y="47" width="24" height="6" fill={`url(#${gradGreen})`} />
          <rect x="59" y="47" width="24" height="6" fill={`url(#${gradBlue})`} />

          {/* 4 vivid glossy quadrants with miniature corner pawns */}
          {QUADRANTS.map((q) => (
            <g key={q.key}>
              <rect
                x={q.x}
                y={q.y}
                width="30"
                height="30"
                fill={`url(#${gradByKey[q.gradKey]})`}
              />
              {/* Top specular gloss sheen */}
              <rect
                x={q.x + 1.5}
                y={q.y + 1.5}
                width="27"
                height="10.5"
                rx="3"
                fill="rgba(255,255,255,0.22)"
              />
              {/* Inner recessed ivory-bordered yard */}
              <rect
                x={q.x + 4.5}
                y={q.y + 4.5}
                width="21"
                height="21"
                rx="5"
                fill="rgba(15,23,42,0.28)"
                stroke="rgba(255,255,255,0.78)"
                strokeWidth="1.4"
              />
              {/* 4 miniature corner pawns */}
              {q.pawns.map(([px, py], idx) => (
                <g key={idx}>
                  <circle cx={px} cy={py + 0.8} r="3.4" fill="rgba(15,23,42,0.45)" />
                  <circle
                    cx={px}
                    cy={py}
                    r="3.2"
                    fill={q.pawnFill}
                    stroke="#ffffff"
                    strokeWidth="1.15"
                  />
                  <circle cx={px - 0.9} cy={py - 0.9} r="1" fill="rgba(255,255,255,0.75)" />
                </g>
              ))}
              {/* Quadrant seam outline */}
              <rect
                x={q.x}
                y={q.y}
                width="30"
                height="30"
                fill="none"
                stroke="rgba(15,23,42,0.35)"
                strokeWidth="1.2"
              />
            </g>
          ))}

          {/* Center 4-color victory triangles */}
          <polygon points="41,41 59,41 50,50" fill={`url(#${gradAmber})`} />
          <polygon points="59,41 59,59 50,50" fill={`url(#${gradBlue})`} />
          <polygon points="41,59 59,59 50,50" fill={`url(#${gradRed})`} />
          <polygon points="41,41 41,59 50,50" fill={`url(#${gradGreen})`} />
          <rect
            x="41"
            y="41"
            width="18"
            height="18"
            fill="none"
            stroke="#0f172a"
            strokeWidth="1.2"
          />

          {/* Golden crown-star centerpiece */}
          <circle
            cx="50"
            cy="50"
            r="9.4"
            fill="#0f172a"
            stroke={`url(#${gradGold})`}
            strokeWidth="2.2"
          />
          <path
            d="M 44.5 53 L 43.4 47.2 L 47.2 49.8 L 50 45.2 L 52.8 49.8 L 56.6 47.2 L 55.5 53 Z"
            fill={`url(#${gradGold})`}
            stroke="#fef9c3"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          <rect x="44.5" y="53" width="11" height="1.8" rx="0.8" fill="#fef08a" />
          <circle cx="50" cy="45" r="1.05" fill="#fef9c3" />
        </g>

        {/* Inner crisp frame bevel highlight */}
        <rect
          x="9.2"
          y="9.2"
          width="81.6"
          height="81.6"
          rx="15"
          fill="none"
          stroke="rgba(255,255,255,0.44)"
          strokeWidth="1.2"
        />

        {/* Corner bezel diamond studs */}
        {CORNER_STUDS.map(([sx, sy], idx) => (
          <circle key={idx} cx={sx} cy={sy} r="1.75" fill="#fef08a" />
        ))}
      </svg>
    </div>
  );
}
