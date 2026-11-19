import React from 'react';

export default function SpinWheelIcon({
  className = '',
  size = null,
  live = false,
  spinSlow = false,
  flat = false,
}) {
  const sizeClass = className || (size ? '' : 'w-12 h-12');
  const wrapperStyle = size ? { width: size, height: size } : undefined;
  const idSuffix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradGold = `spin-gold-${idSuffix}`;
  const gradCore = `spin-core-${idSuffix}`;
  const gradGlow = `spin-glow-${idSuffix}`;

  const segments = [
    { d: 'M50,50 L50,12 A38,38 0 0,1 76.87,23.13 Z', fill: '#f43f5e' },
    { d: 'M50,50 L76.87,23.13 A38,38 0 0,1 88,50 Z', fill: '#f59e0b' },
    { d: 'M50,50 L88,50 A38,38 0 0,1 76.87,76.87 Z', fill: '#10b981' },
    { d: 'M50,50 L76.87,76.87 A38,38 0 0,1 50,88 Z', fill: '#06b6d4' },
    { d: 'M50,50 L50,88 A38,38 0 0,1 23.13,76.87 Z', fill: '#6366f1' },
    { d: 'M50,50 L23.13,76.87 A38,38 0 0,1 12,50 Z', fill: '#a855f7' },
    { d: 'M50,50 L12,50 A38,38 0 0,1 23.13,23.13 Z', fill: '#ec4899' },
    { d: 'M50,50 L23.13,23.13 A38,38 0 0,1 50,12 Z', fill: '#f97316' },
  ];

  const studs = Array.from({ length: 12 }, (_, idx) => {
    const angle = (idx * Math.PI * 2) / 12;
    return {
      cx: 50 + 42.5 * Math.cos(angle),
      cy: 50 + 42.5 * Math.sin(angle),
      gold: idx % 2 === 0,
    };
  });

  if (flat) {
    return (
      <div
        data-testid="spin-wheel-icon"
        className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass}`.trim()}
        style={wrapperStyle}
      >
        {live ? (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full ring-2 ring-amber-400/75 pointer-events-none"
          />
        ) : null}
        <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
          <circle cx="50" cy="52" r="45.5" fill="rgba(15,23,42,0.45)" />
          <circle cx="50" cy="50" r="45" fill="#1e1b4b" stroke="#f59e0b" strokeWidth="5.5" />
          <g>
            {segments.map((seg, idx) => (
              <path
                key={idx}
                d={seg.d}
                fill={seg.fill}
                stroke="rgba(255,255,255,0.85)"
                strokeWidth="1.2"
              />
            ))}
          </g>
          {studs.map((s, idx) => (
            <circle
              key={idx}
              cx={s.cx}
              cy={s.cy}
              r={s.gold ? 1.85 : 1.35}
              fill={s.gold ? '#fde047' : '#ffffff'}
            />
          ))}
          <circle cx="50" cy="50" r="12.5" fill="#0f172a" stroke="#f59e0b" strokeWidth="2.8" />
          <circle cx="50" cy="50" r="8.2" fill="#b45309" />
          <path
            d="M50 43.8 L51.9 48.1 L56.5 48.5 L53 51.5 L54.1 56 L50 53.6 L45.9 56 L47 51.5 L43.5 48.5 L48.1 48.1 Z"
            fill="#fffbeb"
          />
          <path
            d="M50 20 L42 6 C41.5 3.8 43.2 2 45.5 2 L54.5 2 C56.8 2 58.5 3.8 58 6 Z"
            fill="#fde047"
            stroke="#78350f"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="7.2" r="2.2" fill="#e11d48" />
        </svg>
      </div>
    );
  }

  return (
    <div
      data-testid="spin-wheel-icon"
      className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass}`.trim()}
      style={wrapperStyle}
    >
      {live ? (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full ring-2 ring-amber-400/75 pointer-events-none"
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
          <radialGradient id={gradCore} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#fef3c7" />
            <stop offset="40%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#78350f" />
          </radialGradient>
          <radialGradient id={gradGlow} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.4" />
            <stop offset="65%" stopColor="#ffffff" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0.32" />
          </radialGradient>
        </defs>

        {/* Outer metallic golden rim */}
        <circle cx="50" cy="52" r="45.5" fill="rgba(15,23,42,0.45)" />
        <circle cx="50" cy="50" r="45" fill="#1e1b4b" stroke={`url(#${gradGold})`} strokeWidth="5.5" />

        {/* Rotating wheel disc */}
        <g
          className={spinSlow ? 'origin-center animate-[spin_14s_linear_infinite]' : ''}
          style={{ transformOrigin: '50px 50px' }}
        >
          {segments.map((seg, idx) => (
            <path
              key={idx}
              d={seg.d}
              fill={seg.fill}
              stroke="rgba(255,255,255,0.85)"
              strokeWidth="1.2"
            />
          ))}
          <circle cx="50" cy="50" r="38" fill={`url(#${gradGlow})`} />
        </g>

        {/* Bezel diamond studs */}
        {studs.map((s, idx) => (
          <circle
            key={idx}
            cx={s.cx}
            cy={s.cy}
            r={s.gold ? 1.85 : 1.35}
            fill={s.gold ? '#fef08a' : '#ffffff'}
          />
        ))}

        {/* Inner golden hub */}
        <circle cx="50" cy="50" r="12.5" fill="#0f172a" stroke={`url(#${gradGold})`} strokeWidth="2.8" />
        <circle cx="50" cy="50" r="8.2" fill={`url(#${gradCore})`} />
        <path
          d="M50 43.8 L51.9 48.1 L56.5 48.5 L53 51.5 L54.1 56 L50 53.6 L45.9 56 L47 51.5 L43.5 48.5 L48.1 48.1 Z"
          fill="#fffbeb"
        />

        {/* Top jewel pointer */}
        <path
          d="M50 20 L42 6 C41.5 3.8 43.2 2 45.5 2 L54.5 2 C56.8 2 58.5 3.8 58 6 Z"
          fill={`url(#${gradGold})`}
          stroke="#ffffff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle cx="50" cy="7.2" r="2.2" fill="#e11d48" />
      </svg>
    </div>
  );
}
