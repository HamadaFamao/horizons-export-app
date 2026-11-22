import React from 'react';

export default function CrackHammerSvg({
  state = 'idle',
  className = 'w-20 h-20',
}) {
  const safeState = state || 'idle';
  const isStriking = safeState === 'striking';
  const isImpact = safeState === 'impact';
  const showSparks = isStriking || isImpact;

  const idSuffix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradGoldHead = `hammer-gold-${idSuffix}`;
  const gradSteel = `hammer-steel-${idSuffix}`;
  const gradShaft = `hammer-shaft-${idSuffix}`;

  const motionClass = isImpact
    ? '-rotate-[38deg] translate-y-2 -translate-x-2 scale-105'
    : isStriking
      ? 'rotate-[18deg] -translate-y-2 translate-x-1 scale-105'
      : '-rotate-12 translate-y-0 translate-x-0';

  return (
    <svg
      data-testid="crack-hammer-svg"
      data-state={safeState}
      viewBox="0 0 96 96"
      className={`inline-block shrink-0 transition-transform duration-150 ${motionClass} ${className}`.trim()}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradGoldHead} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="35%" stopColor="#fbbf24" />
          <stop offset="78%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#78350f" />
        </linearGradient>
        <linearGradient id={gradSteel} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="48%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id={gradShaft} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#b45309" />
          <stop offset="50%" stopColor="#7c2d12" />
          <stop offset="100%" stopColor="#1c1917" />
        </linearGradient>
      </defs>

      {/* Impact rays & energy sparks */}
      {showSparks ? (
        <g data-hammer-sparks="true">
          <path
            d="M19 36 L10 31 M22 44 L11 45 M26 52 L17 59"
            fill="none"
            stroke="#fef08a"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M17 24 L18.5 28 L22.5 29.5 L18.5 31 L17 35 L15.5 31 L11.5 29.5 L15.5 28 Z"
            fill="#ffffff"
          />
          <circle cx="14" cy="51" r="2.1" fill="#fbbf24" />
        </g>
      ) : null}

      {/* Forged Hammer tilted ready to strike */}
      <g transform="translate(50 48) rotate(-25)">
        {/* Ornate Shaft */}
        <rect
          x="-4.5"
          y="-2"
          width="9"
          height="42"
          rx="3.5"
          fill={`url(#${gradShaft})`}
          stroke="#fbbf24"
          strokeWidth="1.2"
        />
        {/* Leather grip rings */}
        {[14, 21, 28].map((gy) => (
          <line
            key={gy}
            x1="-4"
            y1={gy}
            x2="4"
            y2={gy}
            stroke="#fbbf24"
            strokeWidth="1.3"
            opacity="0.7"
          />
        ))}
        {/* Gold Pommel */}
        <rect
          x="-6.5"
          y="36"
          width="13"
          height="7"
          rx="3"
          fill={`url(#${gradGoldHead})`}
          stroke="#451a03"
          strokeWidth="1.3"
        />

        {/* Forged Steel + Gold Beveled Head */}
        <rect
          x="-23"
          y="-22"
          width="46"
          height="21"
          rx="5"
          fill={`url(#${gradSteel})`}
          stroke="#1e293b"
          strokeWidth="1.8"
        />
        {/* Left & Right Golden Strike Faces */}
        <rect
          x="-25"
          y="-23"
          width="9"
          height="23"
          rx="3.2"
          fill={`url(#${gradGoldHead})`}
          stroke="#451a03"
          strokeWidth="1.4"
        />
        <rect
          x="16"
          y="-23"
          width="9"
          height="23"
          rx="3.2"
          fill={`url(#${gradGoldHead})`}
          stroke="#451a03"
          strokeWidth="1.4"
        />
        {/* Top metallic chamfer gleam */}
        <rect x="-14" y="-19" width="28" height="4" rx="1.8" fill="#ffffff" opacity="0.65" />
        {/* Center Gold Crown Emblem + Ruby Jewel */}
        <rect
          x="-8"
          y="-20"
          width="16"
          height="17"
          rx="3"
          fill={`url(#${gradGoldHead})`}
          stroke="#78350f"
          strokeWidth="1.2"
        />
        <polygon points="0,-16 4.5,-11.5 0,-7 -4.5,-11.5" fill="#e11d48" stroke="#fef08a" strokeWidth="0.9" />
      </g>
    </svg>
  );
}
