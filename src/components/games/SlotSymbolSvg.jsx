import React from 'react';
import { normalizeSlotSymbol } from '@/lib/slotPolicy';

const VALID_KEYS = new Set([
  'cherry',
  'lemon',
  'grape',
  'star',
  'bell',
  'diamond',
  'trophy',
]);

const SAFE_EMOJI_MAP = {
  '🍒': 'cherry',
  '🍋': 'lemon',
  '🍇': 'grape',
  '⭐': 'star',
  '🔔': 'bell',
  '💎': 'diamond',
  '🏆': 'trophy',
};

function resolveSymbolKey(raw) {
  if (typeof normalizeSlotSymbol === 'function') {
    const normalized = normalizeSlotSymbol(raw);
    if (VALID_KEYS.has(normalized)) return normalized;
  }
  const str = String(raw || '').trim();
  if (SAFE_EMOJI_MAP[str]) return SAFE_EMOJI_MAP[str];
  const lower = str.toLowerCase();
  if (VALID_KEYS.has(lower)) return lower;
  return 'star';
}

export default function SlotSymbolSvg({
  symbol,
  className = 'w-10 h-10',
  size = null,
  winning = false,
  dimmed = false,
}) {
  const key = resolveSymbolKey(symbol);
  const idSuffix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const hasExplicitSize = size !== null && size !== undefined;
  const sizeClass = hasExplicitSize
    ? className === 'w-10 h-10'
      ? ''
      : className
    : className || 'w-10 h-10';
  const wrapperStyle = hasExplicitSize ? { width: size, height: size } : undefined;

  const stateClass = [
    'inline-block shrink-0 transition-transform duration-200',
    sizeClass,
    winning ? 'scale-105' : '',
    dimmed ? 'opacity-45' : 'opacity-100',
  ]
    .filter(Boolean)
    .join(' ');

  const gMain = `sym-main-${idSuffix}`;
  const gAccent = `sym-accent-${idSuffix}`;
  const gShade = `sym-shade-${idSuffix}`;
  const gLeaf = `sym-leaf-${idSuffix}`;

  const renderArtwork = () => {
    switch (key) {
      case 'cherry':
        return (
          <>
            <defs>
              <radialGradient id={gMain} cx="35%" cy="30%" r="68%">
                <stop offset="0%" stopColor="#fda4af" />
                <stop offset="35%" stopColor="#e11d48" />
                <stop offset="80%" stopColor="#9f1239" />
                <stop offset="100%" stopColor="#4c0519" />
              </radialGradient>
              <linearGradient id={gAccent} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="100%" stopColor="#ca8a04" />
              </linearGradient>
              <linearGradient id={gLeaf} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#6ee7b7" />
                <stop offset="50%" stopColor="#10b981" />
                <stop offset="100%" stopColor="#065f46" />
              </linearGradient>
            </defs>
            {/* Golden stems */}
            <path
              d="M34 11 C28 19 22 27 20 35"
              fill="none"
              stroke={`url(#${gAccent})`}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M34 11 C39 20 42 29 44 37"
              fill="none"
              stroke={`url(#${gAccent})`}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            {/* Emerald leaf */}
            <path
              d="M34 11 C43 6 54 10 52 19 C44 22 37 18 34 11 Z"
              fill={`url(#${gLeaf})`}
              stroke="#064e3b"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              d="M35.5 12 C41.5 12.5 46 14.5 49.5 17"
              fill="none"
              stroke="#a7f3d0"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <circle cx="34" cy="11" r="2.4" fill="#fbbf24" stroke="#78350f" strokeWidth="1" />
            {/* Left cherry */}
            <circle
              cx="20.5"
              cy="43.5"
              r="12.5"
              fill={`url(#${gMain})`}
              stroke="#4c0519"
              strokeWidth="1.6"
            />
            <path
              d="M13 38.5 C15 34 19 33 23 34"
              fill="none"
              stroke="#ffe4e6"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.85"
            />
            <circle cx="15.5" cy="36.5" r="2.1" fill="#ffffff" opacity="0.9" />
            {/* Right cherry */}
            <circle
              cx="43.5"
              cy="45.5"
              r="12"
              fill={`url(#${gMain})`}
              stroke="#4c0519"
              strokeWidth="1.6"
            />
            <path
              d="M36.5 40.5 C38.5 36.2 42 35.4 45.5 36.2"
              fill="none"
              stroke="#ffe4e6"
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.85"
            />
            <circle cx="38.8" cy="38.8" r="2" fill="#ffffff" opacity="0.9" />
          </>
        );

      case 'lemon':
        return (
          <>
            <defs>
              <radialGradient id={gMain} cx="35%" cy="32%" r="72%">
                <stop offset="0%" stopColor="#fef9c3" />
                <stop offset="35%" stopColor="#facc15" />
                <stop offset="78%" stopColor="#eab308" />
                <stop offset="100%" stopColor="#a16207" />
              </radialGradient>
              <linearGradient id={gLeaf} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#6ee7b7" />
                <stop offset="100%" stopColor="#047857" />
              </linearGradient>
            </defs>
            {/* Sculpted citrus body */}
            <path
              d="M11 45 C9 34 16 20 29 15 C38 11.5 47 13.5 51 17 C55 21 55 31 50 40 C44 50 31 55 20 53 C14 52 12 49 11 45 Z"
              fill={`url(#${gMain})`}
              stroke="#854d0e"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            {/* Pointed tips */}
            <circle cx="11.5" cy="45.5" r="2.8" fill="#eab308" />
            <circle cx="51" cy="17.5" r="2.6" fill="#eab308" />
            {/* Highlight crescent */}
            <path
              d="M18 33 C20 24 28 18.5 37 18"
              fill="none"
              stroke="#fefce8"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.82"
            />
            <path
              d="M20 46.5 C29 50 40 46 46 37"
              fill="none"
              stroke="#ca8a04"
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.45"
            />
            {/* Citrus pores */}
            <circle cx="31" cy="31" r="1.1" fill="#ca8a04" opacity="0.45" />
            <circle cx="37" cy="35" r="1" fill="#ca8a04" opacity="0.45" />
            <circle cx="26" cy="38" r="1" fill="#ca8a04" opacity="0.45" />
            {/* Leaf at upper tip */}
            <path
              d="M49 16 C51 9 57 8 59 13 C56 18 52 19 49 16 Z"
              fill={`url(#${gLeaf})`}
              stroke="#064e3b"
              strokeWidth="1.3"
            />
          </>
        );

      case 'grape': {
        const backBerries = [
          [24, 29],
          [40, 29],
          [32, 31],
        ];
        const frontBerries = [
          [20, 35],
          [32, 36],
          [44, 35],
          [25, 44],
          [39, 44],
          [32, 52],
        ];
        return (
          <>
            <defs>
              <radialGradient id={gMain} cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#f5d0fe" />
                <stop offset="40%" stopColor="#a855f7" />
                <stop offset="85%" stopColor="#6b21a8" />
                <stop offset="100%" stopColor="#3b0764" />
              </radialGradient>
              <radialGradient id={gShade} cx="40%" cy="35%" r="70%">
                <stop offset="0%" stopColor="#c084fc" />
                <stop offset="70%" stopColor="#581c87" />
                <stop offset="100%" stopColor="#2e1065" />
              </radialGradient>
              <linearGradient id={gLeaf} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#6ee7b7" />
                <stop offset="100%" stopColor="#047857" />
              </linearGradient>
            </defs>
            {/* Stem & tendril */}
            <path
              d="M32 10 V24"
              fill="none"
              stroke="#ca8a04"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M32 14 C25 10 19 14 21 21 C26 21 30 19 32 14 Z"
              fill={`url(#${gLeaf})`}
              stroke="#064e3b"
              strokeWidth="1.4"
            />
            <path
              d="M33 14 C40 10 46 13 44 19"
              fill="none"
              stroke="#4ade80"
              strokeWidth="2"
              strokeLinecap="round"
            />
            {/* Back depth berries */}
            {backBerries.map(([cx, cy], i) => (
              <circle
                key={`b-${i}`}
                cx={cx}
                cy={cy}
                r="7.4"
                fill={`url(#${gShade})`}
                stroke="#3b0764"
                strokeWidth="1.2"
              />
            ))}
            {/* Front glossy berries */}
            {frontBerries.map(([cx, cy], i) => (
              <g key={`f-${i}`}>
                <circle
                  cx={cx}
                  cy={cy}
                  r="7.5"
                  fill={`url(#${gMain})`}
                  stroke="#3b0764"
                  strokeWidth="1.3"
                />
                <circle cx={cx - 2.3} cy={cy - 2.4} r="1.9" fill="#fae8ff" opacity="0.88" />
              </g>
            ))}
          </>
        );
      }

      case 'star': {
        const cx = 32;
        const cy = 33;
        const outerR = 25;
        const innerR = 10.8;
        const pts = [];
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? outerR : innerR;
          const ang = -Math.PI / 2 + (i * Math.PI) / 5;
          pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
        }
        return (
          <>
            <defs>
              <linearGradient id={gMain} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fef9c3" />
                <stop offset="50%" stopColor="#fbbf24" />
                <stop offset="100%" stopColor="#d97706" />
              </linearGradient>
              <linearGradient id={gShade} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#92400e" />
              </linearGradient>
            </defs>
            {/* 3D faceted triangles */}
            {pts.map((p1, idx) => {
              const p2 = pts[(idx + 1) % pts.length];
              const isLight = idx % 2 === 0;
              return (
                <polygon
                  key={idx}
                  points={`${cx},${cy} ${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`}
                  fill={isLight ? `url(#${gMain})` : `url(#${gShade})`}
                  stroke="#92400e"
                  strokeWidth="0.8"
                  strokeLinejoin="round"
                />
              );
            })}
            {/* Outer gold bevel */}
            <polygon
              points={pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}
              fill="none"
              stroke="#fef08a"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <circle cx="32" cy="33" r="3.5" fill="#fffbeb" opacity="0.7" />
            {/* Corner sparkles */}
            <path d="M53 12 L54.2 15 L57.2 16.2 L54.2 17.4 L53 20.4 L51.8 17.4 L48.8 16.2 L51.8 15 Z" fill="#fef08a" />
            <circle cx="11" cy="18" r="1.7" fill="#fde047" />
          </>
        );
      }

      case 'bell':
        return (
          <>
            <defs>
              <linearGradient id={gMain} x1="15%" y1="0%" x2="85%" y2="100%">
                <stop offset="0%" stopColor="#fef9c3" />
                <stop offset="35%" stopColor="#fbbf24" />
                <stop offset="72%" stopColor="#d97706" />
                <stop offset="100%" stopColor="#92400e" />
              </linearGradient>
              <linearGradient id={gAccent} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#78350f" />
                <stop offset="50%" stopColor="#fbbf24" />
                <stop offset="100%" stopColor="#78350f" />
              </linearGradient>
            </defs>
            {/* Sound wave chime arcs */}
            <path d="M12 22 C9 27 9 33 12 38" fill="none" stroke="#fde047" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
            <path d="M52 22 C55 27 55 33 52 38" fill="none" stroke="#fde047" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
            {/* Top loop ring */}
            <circle cx="32" cy="11" r="4.5" fill="none" stroke="#fbbf24" strokeWidth="2.8" />
            {/* Clapper ball peeking below */}
            <circle cx="32" cy="52.5" r="5.4" fill="#b45309" stroke="#451a03" strokeWidth="1.5" />
            <circle cx="30.5" cy="51.2" r="1.6" fill="#fde047" />
            {/* Bell dome */}
            <path
              d="M32 14 C21 14 17 23 16.5 34 C16 41 12.5 45.5 10.5 47.5 H53.5 C51.5 45.5 48 41 47.5 34 C47 23 43 14 32 14 Z"
              fill={`url(#${gMain})`}
              stroke="#78350f"
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
            {/* Specular highlight band */}
            <path
              d="M25.5 18 C22.5 22 21.5 28 21 35 C20.5 40 18.8 43.2 17 45"
              fill="none"
              stroke="#fffbeb"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.72"
            />
            {/* Bottom rim collar */}
            <rect
              x="9.5"
              y="45.5"
              width="45"
              height="5"
              rx="2.5"
              fill={`url(#${gAccent})`}
              stroke="#451a03"
              strokeWidth="1.2"
            />
          </>
        );

      case 'diamond':
        return (
          <>
            <defs>
              <linearGradient id={gMain} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ecfeff" />
                <stop offset="45%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#0284c7" />
              </linearGradient>
              <linearGradient id={gShade} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#1e3a8a" />
              </linearGradient>
            </defs>
            {/* Outer diamond silhouette */}
            <polygon
              points="18,14 46,14 56,26 32,56 8,26"
              fill={`url(#${gMain})`}
              stroke="#0c4a6e"
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
            {/* Crown facets */}
            <polygon points="18,14 46,14 41,26 23,26" fill="#cffafe" opacity="0.9" />
            <polygon points="18,14 23,26 8,26" fill="#67e8f9" />
            <polygon points="46,14 56,26 41,26" fill="#06b6d4" />
            {/* Pavilion facets */}
            <polygon points="8,26 23,26 32,56" fill="#0ea5e9" />
            <polygon points="23,26 41,26 32,56" fill="#22d3ee" />
            <polygon points="41,26 56,26 32,56" fill={`url(#${gShade})`} />
            {/* Crisp facet seams */}
            <polyline
              points="8,26 56,26"
              fill="none"
              stroke="#ecfeff"
              strokeWidth="1.3"
            />
            <polyline
              points="18,14 23,26 32,56 41,26 46,14"
              fill="none"
              stroke="#ecfeff"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {/* Sparkle glint */}
            <path d="M51 9 L52.2 12 L55.2 13.2 L52.2 14.4 L51 17.4 L49.8 14.4 L46.8 13.2 L49.8 12 Z" fill="#ffffff" />
          </>
        );

      case 'trophy':
      default:
        return (
          <>
            <defs>
              <linearGradient id={gMain} x1="10%" y1="0%" x2="90%" y2="100%">
                <stop offset="0%" stopColor="#fef9c3" />
                <stop offset="35%" stopColor="#fbbf24" />
                <stop offset="75%" stopColor="#d97706" />
                <stop offset="100%" stopColor="#92400e" />
              </linearGradient>
              <linearGradient id={gAccent} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="100%" stopColor="#b45309" />
              </linearGradient>
              <linearGradient id={gShade} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#451a03" />
                <stop offset="50%" stopColor="#78350f" />
                <stop offset="100%" stopColor="#451a03" />
              </linearGradient>
            </defs>
            {/* Left & right scroll handles */}
            <path
              d="M19 17 H12 C10 26 13.5 33 21 34"
              fill="none"
              stroke={`url(#${gAccent})`}
              strokeWidth="3.4"
              strokeLinecap="round"
            />
            <path
              d="M45 17 H52 C54 26 50.5 33 43 34"
              fill="none"
              stroke={`url(#${gAccent})`}
              strokeWidth="3.4"
              strokeLinecap="round"
            />
            {/* Cup body */}
            <path
              d="M17 12 H47 L43.5 31 C42.5 38.5 37.8 43 32 43 C26.2 43 21.5 38.5 20.5 31 Z"
              fill={`url(#${gMain})`}
              stroke="#78350f"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            {/* Rim & specular shine */}
            <rect x="15.5" y="10.5" width="33" height="4" rx="2" fill="#fef08a" stroke="#92400e" strokeWidth="1" />
            <path
              d="M23 17 L24.5 33"
              stroke="#fffbeb"
              strokeWidth="2.8"
              strokeLinecap="round"
              opacity="0.7"
            />
            {/* Center jewel star emblem */}
            <polygon
              points="32,20 33.7,24.1 38.1,24.4 34.7,27.2 35.8,31.5 32,29.1 28.2,31.5 29.3,27.2 25.9,24.4 30.3,24.1"
              fill="#fffbeb"
              stroke="#b45309"
              strokeWidth="0.9"
            />
            {/* Stem */}
            <rect x="28.5" y="42.5" width="7" height="7" rx="1.2" fill={`url(#${gAccent})`} stroke="#78350f" strokeWidth="1" />
            {/* Pedestal */}
            <rect x="21" y="49" width="22" height="4" rx="1.5" fill={`url(#${gAccent})`} stroke="#78350f" strokeWidth="1" />
            <rect x="18" y="52.5" width="28" height="5.5" rx="2" fill={`url(#${gShade})`} stroke="#fbbf24" strokeWidth="1.2" />
            <rect x="23" y="54.2" width="18" height="1.8" rx="0.9" fill="#fde047" />
            {/* Sparkles */}
            <path d="M53 8 L54.1 10.6 L56.7 11.7 L54.1 12.8 L53 15.4 L51.9 12.8 L49.3 11.7 L51.9 10.6 Z" fill="#fef08a" />
          </>
        );
    }
  };

  return (
    <svg
      data-testid={`slot-symbol-${key}`}
      viewBox="0 0 64 64"
      className={stateClass}
      style={wrapperStyle}
      aria-hidden="true"
    >
      {renderArtwork()}
    </svg>
  );
}
