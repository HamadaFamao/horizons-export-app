import React from 'react';

const CHECKER_ROWS = [
  ['#2563eb', '#059669', '#d97706'],
  ['#e11d48', '#d97706', '#2563eb'],
  ['#059669', '#2563eb', '#e11d48'],
];

export default function RaceGameIcon({
  className = '',
  size = null,
  live = false,
}) {
  const sizeClass = className || (size ? '' : 'w-12 h-12');
  const wrapperStyle = size ? { width: size, height: size } : undefined;
  const idSuffix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradGold = `race-gold-${idSuffix}`;
  const gradSnake = `race-snake-${idSuffix}`;
  const gradIvory = `race-ivory-${idSuffix}`;
  const clipBoard = `race-board-clip-${idSuffix}`;

  const ladderRungs = [12, 25, 38, 51];
  const cornerStuds = [
    [10, 10],
    [90, 10],
    [10, 90],
    [90, 90],
  ];

  return (
    <div
      data-testid="race-game-icon"
      className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass}`.trim()}
      style={wrapperStyle}
    >
      {live ? (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-2xl ring-2 ring-emerald-400/80 pointer-events-none"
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
            <stop offset="45%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id={gradSnake} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="55%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
          <linearGradient id={gradIvory} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="65%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </linearGradient>
          <clipPath id={clipBoard}>
            <rect x="11" y="11" width="78" height="78" rx="13" />
          </clipPath>
        </defs>

        {/* Outer metallic golden beveled frame */}
        <rect x="6" y="8" width="88" height="88" rx="19" fill="rgba(15,23,42,0.48)" />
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

        {/* 3x3 rich checkerboard tiles */}
        <g clipPath={`url(#${clipBoard})`}>
          {CHECKER_ROWS.map((rowColors, rIdx) =>
            rowColors.map((fill, cIdx) => {
              const tx = 11 + cIdx * 26;
              const ty = 11 + rIdx * 26;
              return (
                <g key={`${rIdx}-${cIdx}`}>
                  <rect x={tx} y={ty} width="26" height="26" fill={fill} />
                  <rect
                    x={tx + 1.4}
                    y={ty + 1.4}
                    width="23.2"
                    height="9.5"
                    rx="2"
                    fill="rgba(255,255,255,0.2)"
                  />
                  <rect
                    x={tx}
                    y={ty}
                    width="26"
                    height="26"
                    fill="none"
                    stroke="rgba(15,23,42,0.28)"
                    strokeWidth="1"
                  />
                </g>
              );
            })
          )}

          {/* Subtle golden tile star accent on top-right tile */}
          <path
            d="M76 16.5 L77.4 19.6 L80.8 20 L78.2 22.3 L79 25.6 L76 23.8 L73 25.6 L73.8 22.3 L71.2 20 L74.6 19.6 Z"
            fill="#fef08a"
            opacity="0.92"
          />

          {/* Metallic golden ladder */}
          <g transform="translate(23 79) rotate(-63.03)">
            <line
              x1="0"
              y1="-6.2"
              x2="63"
              y2="-6.2"
              stroke="rgba(15,23,42,0.58)"
              strokeWidth="4.8"
              strokeLinecap="round"
            />
            <line
              x1="0"
              y1="6.2"
              x2="63"
              y2="6.2"
              stroke="rgba(15,23,42,0.58)"
              strokeWidth="4.8"
              strokeLinecap="round"
            />
            {ladderRungs.map((rx) => (
              <g key={rx}>
                <line
                  x1={rx}
                  y1="-6.2"
                  x2={rx}
                  y2="6.2"
                  stroke="rgba(15,23,42,0.58)"
                  strokeWidth="3.8"
                  strokeLinecap="round"
                />
                <line
                  x1={rx}
                  y1="-6.2"
                  x2={rx}
                  y2="6.2"
                  stroke={`url(#${gradGold})`}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <line
                  x1={rx}
                  y1="-5"
                  x2={rx}
                  y2="5"
                  stroke="#fef9c3"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                />
              </g>
            ))}
            <line
              x1="0"
              y1="-6.2"
              x2="63"
              y2="-6.2"
              stroke={`url(#${gradGold})`}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <line
              x1="0"
              y1="6.2"
              x2="63"
              y2="6.2"
              stroke={`url(#${gradGold})`}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <line
              x1="1"
              y1="-6.6"
              x2="62"
              y2="-6.6"
              stroke="#fef9c3"
              strokeWidth="1"
              strokeLinecap="round"
            />
            <line
              x1="1"
              y1="5.8"
              x2="62"
              y2="5.8"
              stroke="#fef9c3"
              strokeWidth="1"
              strokeLinecap="round"
            />
          </g>

          {/* Curved patterned emerald snake */}
          <path
            d="M 73 25 Q 44 37 65 52 Q 76 61 52 75"
            fill="none"
            stroke="#064e3b"
            strokeWidth="9.4"
            strokeLinecap="round"
          />
          <path
            d="M 73 25 Q 44 37 65 52 Q 76 61 52 75"
            fill="none"
            stroke={`url(#${gradSnake})`}
            strokeWidth="6.8"
            strokeLinecap="round"
          />
          <path
            d="M 73 25 Q 44 37 65 52 Q 76 61 52 75"
            fill="none"
            stroke="#047857"
            strokeWidth="4.8"
            strokeDasharray="3.4 5.2"
            strokeLinecap="round"
          />
          <path
            d="M 73 25 Q 44 37 65 52 Q 76 61 52 75"
            fill="none"
            stroke="#6ee7b7"
            strokeWidth="1.9"
            strokeDasharray="2 7"
            strokeLinecap="round"
            opacity="0.78"
          />

          {/* Snake head & eyes */}
          <ellipse
            cx="73"
            cy="24.5"
            rx="6.6"
            ry="7.4"
            fill={`url(#${gradSnake})`}
            stroke="#064e3b"
            strokeWidth="1.5"
          />
          <circle cx="70.7" cy="22.8" r="2.1" fill="#ffffff" />
          <circle cx="75.3" cy="22.8" r="2.1" fill="#ffffff" />
          <circle cx="70.7" cy="22.8" r="1.05" fill="#0f172a" />
          <circle cx="75.3" cy="22.8" r="1.05" fill="#0f172a" />
          <path
            d="M 73 30.8 L 73 35.5 M 73 35.5 L 70.6 38 M 73 35.5 L 75.4 38"
            fill="none"
            stroke="#ef4444"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>

        {/* Inner crisp frame bevel highlight */}
        <rect
          x="9.2"
          y="9.2"
          width="81.6"
          height="81.6"
          rx="15"
          fill="none"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="1.2"
        />

        {/* Corner bezel diamond studs */}
        {cornerStuds.map(([sx, sy], idx) => (
          <circle key={idx} cx={sx} cy={sy} r="1.75" fill="#fef08a" />
        ))}

        {/* Mini crisp ivory die */}
        <rect x="62.5" y="63" width="24.5" height="24.5" rx="5.5" fill="rgba(15,23,42,0.5)" />
        <rect
          x="61"
          y="61"
          width="24.5"
          height="24.5"
          rx="5.5"
          fill={`url(#${gradIvory})`}
          stroke="#64748b"
          strokeWidth="1.2"
        />
        <rect
          x="62.5"
          y="62.2"
          width="21.5"
          height="9"
          rx="3.5"
          fill="rgba(255,255,255,0.75)"
        />
        <circle cx="67.2" cy="67.2" r="1.9" fill="#0f172a" />
        <circle cx="79.3" cy="67.2" r="1.9" fill="#0f172a" />
        <circle cx="73.25" cy="73.25" r="2.1" fill="#e11d48" />
        <circle cx="67.2" cy="79.3" r="1.9" fill="#0f172a" />
        <circle cx="79.3" cy="79.3" r="1.9" fill="#0f172a" />
      </svg>
    </div>
  );
}
