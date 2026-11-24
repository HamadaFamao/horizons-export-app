import React, { useEffect, useState } from 'react';

export const SYMBOL_COLORS = {
  // Winter Advent (10 tiers)
  candy_cane: { primary: '#ef4444', secondary: '#ffffff', accent: '#10b981', bg: '#fef2f2' },
  pine_tree: { primary: '#15803d', secondary: '#22c55e', accent: '#f59e0b', bg: '#f0fdf4' },
  snowflake: { primary: '#0284c7', secondary: '#7dd3fc', accent: '#e0f2fe', bg: '#f0f9ff' },
  snowman: { primary: '#38bdf8', secondary: '#f97316', accent: '#1e293b', bg: '#ecfeff' },
  golden_bell: { primary: '#d97706', secondary: '#fde047', accent: '#ef4444', bg: '#fffbeb' },
  reindeer: { primary: '#92400e', secondary: '#fbbf24', accent: '#e11d48', bg: '#fef3c7' },
  bauble: { primary: '#2563eb', secondary: '#60a5fa', accent: '#fbbf24', bg: '#eff6ff' },
  north_star: { primary: '#f59e0b', secondary: '#fef08a', accent: '#38bdf8', bg: '#fefce8' },
  gift_box: { primary: '#db2777', secondary: '#fbbf24', accent: '#fdf2f8', bg: '#fdf2f8' },
  santa_grand: { primary: '#b91c1c', secondary: '#fbbf24', accent: '#fef3c7', bg: '#fff1f2' },

  // Ramadan Lanterns (10 tiers)
  crescent_candle: { primary: '#f59e0b', secondary: '#fef3c7', accent: '#b45309', bg: '#fffbeb' },
  eid_gift: { primary: '#059669', secondary: '#fbbf24', accent: '#d1fae5', bg: '#ecfdf5' },
  tasbih: { primary: '#10b981', secondary: '#f59e0b', accent: '#047857', bg: '#ecfdf5' },
  arabic_dallah: { primary: '#d97706', secondary: '#fde68a', accent: '#78350f', bg: '#fffbeb' },
  palm_dates: { primary: '#92400e', secondary: '#d97706', accent: '#16a34a', bg: '#fef3c7' },
  mesaharaty_drum: { primary: '#be123c', secondary: '#fbbf24', accent: '#78350f', bg: '#fff1f2' },
  suhoor_star: { primary: '#4f46e5', secondary: '#fde047', accent: '#a5b4fc', bg: '#eef2ff' },
  illuminated_mosque: { primary: '#0f766e', secondary: '#fbbf24', accent: '#ccfbf1', bg: '#f0fdfa' },
  royal_lantern: { primary: '#b45309', secondary: '#fde047', accent: '#f97316', bg: '#fffbeb' },
  golden_crescent: { primary: '#d97706', secondary: '#fef08a', accent: '#fffbeb', bg: '#fefce8' },

  // Fallback
  seasonal_spark: { primary: '#7c3aed', secondary: '#fbbf24', accent: '#38bdf8', bg: '#f5f3ff' },
};

function renderSymbolPaths(symbolKey) {
  switch (symbolKey) {
    case 'candy_cane':
      return (
        <>
          <circle cx="24" cy="24" r="20" fill="#fef2f2" />
          <path
            d="M28 40V18a7 7 0 0 0-14 0v3"
            fill="none"
            stroke="#ef4444"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M28 40V18a7 7 0 0 0-14 0v3"
            fill="none"
            stroke="#ffffff"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray="4.5 5.5"
          />
          <path
            d="M28 40V18a7 7 0 0 0-14 0v3"
            fill="none"
            stroke="#b91c1c"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.35"
          />
          <circle cx="28" cy="29" r="3" fill="#10b981" />
          <path d="M23 26c2 0 4 2 5 3-2 1-4 1-6-1z" fill="#34d399" />
          <path d="M33 26c-2 0-4 2-5 3 2 1 4 1 6-1z" fill="#059669" />
        </>
      );

    case 'pine_tree':
      return (
        <>
          <rect x="21" y="34" width="6" height="8" rx="1.5" fill="#78350f" />
          <polygon points="24,7 12,21 36,21" fill="#22c55e" />
          <polygon points="24,14 9,29 39,29" fill="#16a34a" />
          <polygon points="24,21 7,36 41,36" fill="#15803d" />
          <polygon points="24,4 25.8,8.2 30.2,8.6 26.8,11.4 27.9,15.8 24,13.4 20.1,15.8 21.2,11.4 17.8,8.6 22.2,8.2" fill="#fbbf24" />
          <circle cx="20" cy="24" r="2" fill="#ef4444" />
          <circle cx="29" cy="27" r="2" fill="#fde047" />
          <circle cx="17" cy="33" r="2.2" fill="#38bdf8" />
          <circle cx="31" cy="33" r="2.2" fill="#f472b6" />
        </>
      );

    case 'snowflake':
      return (
        <>
          <circle cx="24" cy="24" r="19" fill="#e0f2fe" />
          <g stroke="#0284c7" strokeWidth="2.6" strokeLinecap="round">
            <line x1="24" y1="6" x2="24" y2="42" />
            <line x1="8.4" y1="15" x2="39.6" y2="33" />
            <line x1="39.6" y1="15" x2="8.4" y2="33" />
            <polyline points="20,10 24,14 28,10" fill="none" />
            <polyline points="20,38 24,34 28,38" fill="none" />
            <polyline points="11,20 15,18.8 14,14.5" fill="none" />
            <polyline points="37,28 33,29.2 34,33.5" fill="none" />
            <polyline points="34,14.5 33,18.8 37,20" fill="none" />
            <polyline points="14,33.5 15,29.2 11,28" fill="none" />
          </g>
          <polygon points="24,18 29,24 24,30 19,24" fill="#38bdf8" stroke="#0369a1" strokeWidth="1.5" />
          <circle cx="24" cy="24" r="2.2" fill="#ffffff" />
        </>
      );

    case 'snowman':
      return (
        <>
          <circle cx="24" cy="33" r="10" fill="#ffffff" stroke="#7dd3fc" strokeWidth="1.8" />
          <circle cx="24" cy="20" r="7.2" fill="#ffffff" stroke="#7dd3fc" strokeWidth="1.8" />
          <rect x="16" y="12.5" width="16" height="2.4" rx="1.2" fill="#1e293b" />
          <rect x="18.5" y="6.5" width="11" height="6.5" rx="1.2" fill="#334155" />
          <rect x="18.5" y="10.8" width="11" height="1.8" fill="#ef4444" />
          <circle cx="21.5" cy="18.5" r="1.2" fill="#0f172a" />
          <circle cx="26.5" cy="18.5" r="1.2" fill="#0f172a" />
          <polygon points="24,20 30,21.4 24,22.8" fill="#f97316" />
          <path d="M17 25.5c4 2 10 2 14 0v3.2c-4 1.6-10 1.6-14 0z" fill="#ef4444" />
          <rect x="25.5" y="27" width="3.5" height="7" rx="1.2" fill="#dc2626" />
          <circle cx="24" cy="33" r="1.3" fill="#0284c7" />
          <circle cx="24" cy="37.5" r="1.3" fill="#0284c7" />
        </>
      );

    case 'golden_bell':
      return (
        <>
          <circle cx="24" cy="9" r="3" fill="#b45309" />
          <path
            d="M24 10c-7.5 0-12 5.8-12 14v7l-3.5 4h31L36 31v-7c0-8.2-4.5-14-12-14z"
            fill="#f59e0b"
            stroke="#b45309"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M16 17c1-3 3.4-5 6.5-5.2" fill="none" stroke="#fef9c3" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="24" cy="38.5" r="3.6" fill="#d97706" stroke="#92400e" strokeWidth="1.4" />
          <path d="M17 11c2.5-2.5 5 0 7 1 2-1 4.5-3.5 7-1-1.5 3-4.5 3-7 2-2.5 1-5.5 1-7-2z" fill="#ef4444" />
        </>
      );

    case 'reindeer':
      return (
        <>
          <path d="M17 16c-3-4-4-8-3-11m3 7l-4-2m4 5l-5 0" fill="none" stroke="#d97706" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M31 16c3-4 4-8 3-11m-3 7l4-2m-4 5l5 0" fill="none" stroke="#d97706" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="14" cy="19" rx="4" ry="2.4" transform="rotate(-22 14 19)" fill="#92400e" />
          <ellipse cx="34" cy="19" rx="4" ry="2.4" transform="rotate(22 34 19)" fill="#92400e" />
          <ellipse cx="24" cy="27" rx="10" ry="11.5" fill="#b45309" />
          <ellipse cx="24" cy="32" rx="7" ry="6" fill="#fde68a" />
          <circle cx="20.5" cy="24" r="1.6" fill="#1e293b" />
          <circle cx="27.5" cy="24" r="1.6" fill="#1e293b" />
          <circle cx="24" cy="29.5" r="3.3" fill="#e11d48" />
          <circle cx="22.8" cy="28.3" r="1" fill="#fecdd3" />
          <path d="M16 39c5 2.4 11 2.4 16 0" fill="none" stroke="#10b981" strokeWidth="3.2" strokeLinecap="round" />
        </>
      );

    case 'bauble':
      return (
        <>
          <circle cx="24" cy="8.5" r="2.5" fill="none" stroke="#d97706" strokeWidth="2" />
          <rect x="20" y="10.5" width="8" height="4.5" rx="1.4" fill="#f59e0b" />
          <circle cx="24" cy="28.5" r="14" fill="#2563eb" stroke="#1d4ed8" strokeWidth="1.5" />
          <path d="M11 27.5c4.5 2.5 21.5 2.5 26 0" fill="none" stroke="#fbbf24" strokeWidth="2.6" />
          <path d="M11.5 31.5c4.5 2.2 20.5 2.2 25 0" fill="none" stroke="#93c5fd" strokeWidth="1.8" />
          <polygon points="24,20 25.4,23.2 29,23.5 26.2,25.7 27.1,29 24,27.2 20.9,29 21.8,25.7 19,23.5 22.6,23.2" fill="#fde047" />
          <ellipse cx="18" cy="21" rx="2.6" ry="4.2" transform="rotate(-25 18 21)" fill="#ffffff" opacity="0.45" />
        </>
      );

    case 'north_star':
      return (
        <>
          <circle cx="24" cy="24" r="18" fill="#fefce8" />
          <polygon points="24,4 27.5,20.5 44,24 27.5,27.5 24,44 20.5,27.5 4,24 20.5,20.5" fill="#f59e0b" />
          <polygon points="24,11 26.5,21.5 37,24 26.5,26.5 24,37 21.5,26.5 11,24 21.5,21.5" fill="#fde047" />
          <polygon points="13,13 24,21 35,13 27,24 35,35 24,27 13,35 21,24" fill="#38bdf8" opacity="0.82" />
          <circle cx="24" cy="24" r="3.2" fill="#ffffff" />
        </>
      );

    case 'gift_box':
      return (
        <>
          <rect x="9" y="19" width="30" height="22" rx="3.5" fill="#db2777" />
          <rect x="7" y="14" width="34" height="7" rx="2.5" fill="#ec4899" />
          <rect x="21" y="14" width="6" height="27" fill="#fbbf24" />
          <rect x="9" y="26" width="30" height="5" fill="#fde047" opacity="0.92" />
          <path d="M24 14c-4-6-10-5-10-1 0 3 5 3 10 1z" fill="#fbbf24" />
          <path d="M24 14c4-6 10-5 10-1 0 3-5 3-10 1z" fill="#f59e0b" />
          <circle cx="24" cy="14" r="2.6" fill="#fef08a" />
        </>
      );

    case 'santa_grand':
      return (
        <>
          <path
            d="M8 31L6 15l10 8 8-12 8 12 10-8-2 16z"
            fill="#f59e0b"
            stroke="#b45309"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M11 29l3-10 10 7 10-7 3 10z" fill="#dc2626" opacity="0.9" />
          <rect x="8" y="30" width="32" height="7" rx="3.5" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.2" />
          <circle cx="24" cy="8" r="2.8" fill="#fef08a" stroke="#d97706" strokeWidth="1.2" />
          <circle cx="6" cy="14" r="2.2" fill="#fde047" />
          <circle cx="42" cy="14" r="2.2" fill="#fde047" />
          <polygon points="24,19 27,23 24,27 21,23" fill="#38bdf8" stroke="#ffffff" strokeWidth="1" />
        </>
      );

    case 'crescent_candle':
      return (
        <>
          <path d="M24 7c2.8 4 3.4 7.4 0 10-3.4-2.6-2.8-6 0-10z" fill="#f97316" />
          <path d="M24 10c1.4 2.2 1.6 4.2 0 5.8-1.6-1.6-1.4-3.6 0-5.8z" fill="#fef08a" />
          <rect x="17" y="18" width="14" height="18" rx="3" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.5" />
          <path d="M25.5 23a4 4 0 1 0 0 6.5 3.3 3.3 0 1 1 0-6.5z" fill="#d97706" />
          <path d="M12 36h24l-3 5H15z" fill="#b45309" />
          <rect x="15" y="40" width="18" height="3" rx="1.5" fill="#f59e0b" />
        </>
      );

    case 'eid_gift':
      return (
        <>
          <path d="M17 14l-3-6h20l-3 6z" fill="#10b981" />
          <path d="M13 15h22l4 20c.5 3-1.8 6-5 6H14c-3.2 0-5.5-3-5-6z" fill="#059669" />
          <rect x="14" y="13.5" width="20" height="4" rx="2" fill="#fbbf24" />
          <circle cx="24" cy="27.5" r="6" fill="#fde68a" />
          <path d="M25.8 24.4a3.6 3.6 0 1 0 0 6.2 2.9 2.9 0 1 1 0-6.2z" fill="#047857" />
          <circle cx="27.2" cy="26.5" r="1.1" fill="#047857" />
        </>
      );

    case 'tasbih':
      return (
        <>
          <circle cx="24" cy="11" r="3" fill="#10b981" />
          <circle cx="17" cy="13" r="3" fill="#059669" />
          <circle cx="31" cy="13" r="3" fill="#059669" />
          <circle cx="12" cy="19" r="3" fill="#10b981" />
          <circle cx="36" cy="19" r="3" fill="#10b981" />
          <circle cx="12" cy="27" r="3" fill="#059669" />
          <circle cx="36" cy="27" r="3" fill="#059669" />
          <circle cx="17" cy="33" r="3" fill="#10b981" />
          <circle cx="31" cy="33" r="3" fill="#10b981" />
          <rect x="21.5" y="32" width="5" height="5.5" rx="2" fill="#d97706" />
          <path d="M22 37.5l-2 6h8l-2-6z" fill="#f59e0b" />
        </>
      );

    case 'arabic_dallah':
      return (
        <>
          <path d="M24 7l2.4 4h-4.8z" fill="#b45309" />
          <path d="M18 14c0-3 12-3 12 0z" fill="#f59e0b" />
          <path d="M17 15h14l-1.5 6.5c3.5 3.5 4.5 9.5 1.5 14.5H17c-3-5-2-11 1.5-14.5z" fill="#fbbf24" stroke="#b45309" strokeWidth="1.5" />
          <path d="M18 22c-6-2-9-5-11-9 1 5 4 9.5 10 12" fill="#d97706" />
          <path d="M31 19c6 0 8 9 2 13" fill="none" stroke="#b45309" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M16 36h16l2 5H14z" fill="#d97706" />
        </>
      );

    case 'palm_dates':
      return (
        <>
          <path d="M24 8c-5 1-10 4-13 9 5-2 9-2 13-1 4-1 8-1 13 1-3-5-8-8-13-9z" fill="#16a34a" />
          <ellipse cx="18" cy="24" rx="4.5" ry="6.2" transform="rotate(-14 18 24)" fill="#78350f" />
          <ellipse cx="29" cy="24" rx="4.5" ry="6.2" transform="rotate(14 29 24)" fill="#92400e" />
          <ellipse cx="24" cy="27" rx="4.6" ry="6.5" fill="#b45309" />
          <path d="M9 33h30c-2 5-7 8-15 8s-13-3-15-8z" fill="#fbbf24" stroke="#b45309" strokeWidth="1.4" />
        </>
      );

    case 'mesaharaty_drum':
      return (
        <>
          <ellipse cx="24" cy="31" rx="14" ry="7" fill="#be123c" />
          <path d="M10 19v12c0 4 6.3 7 14 7s14-3 14-7V19z" fill="#e11d48" />
          <polyline points="12,23 17,33 22,23 27,33 32,23 36,31" fill="none" stroke="#fbbf24" strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="24" cy="19" rx="14" ry="6.5" fill="#fef3c7" stroke="#d97706" strokeWidth="2" />
          <line x1="12" y1="8" x2="22" y2="18" stroke="#78350f" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="36" y1="8" x2="26" y2="18" stroke="#78350f" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="22" cy="18" r="2.2" fill="#f59e0b" />
          <circle cx="26" cy="18" r="2.2" fill="#f59e0b" />
        </>
      );

    case 'suhoor_star':
      return (
        <>
          <circle cx="24" cy="24" r="19" fill="#312e81" />
          <circle cx="24" cy="24" r="15" fill="#4338ca" opacity="0.7" />
          <polygon points="24,7 27.2,20.8 41,24 27.2,27.2 24,41 20.8,27.2 7,24 20.8,20.8" fill="#fbbf24" />
          <polygon points="15,15 24,21.5 33,15 26.5,24 33,33 24,26.5 15,33 21.5,24" fill="#fef08a" />
          <circle cx="24" cy="24" r="3.4" fill="#ffffff" />
        </>
      );

    case 'illuminated_mosque':
      return (
        <>
          <rect x="6" y="38" width="36" height="4" rx="2" fill="#0f766e" />
          <rect x="35" y="17" width="5" height="21" fill="#14b8a6" />
          <polygon points="37.5,11 34,17 41,17" fill="#fbbf24" />
          <path d="M12 27c0-7.5 5.4-13 12-13s12 5.5 12 13z" fill="#0d9488" />
          <rect x="10" y="27" width="28" height="11" rx="1.5" fill="#115e59" />
          <path d="M21 38v-5.5a3 3 0 0 1 6 0V38z" fill="#fde047" />
          <rect x="14" y="30" width="3" height="5" rx="1.5" fill="#fde047" />
          <rect x="31" y="30" width="3" height="5" rx="1.5" fill="#fde047" />
          <path d="M25 6.5a2.6 2.6 0 1 0 0 4.4 2.1 2.1 0 1 1 0-4.4z" fill="#fbbf24" />
        </>
      );

    case 'royal_lantern':
      return (
        <>
          <circle cx="24" cy="7.5" r="2.8" fill="none" stroke="#d97706" strokeWidth="2.2" />
          <polygon points="15,15 24,9.5 33,15" fill="#b45309" />
          <polygon points="14,15 34,15 31,34 17,34" fill="#fef3c7" stroke="#d97706" strokeWidth="2" />
          <polygon points="19,15 29,15 27.5,34 20.5,34" fill="#fde047" opacity="0.85" />
          <path d="M24 20c2 2.8 2.2 5.2 0 7-2.2-1.8-2-4.2 0-7z" fill="#f97316" />
          <polygon points="16,34 32,34 35,40 13,40" fill="#b45309" />
          <rect x="12" y="39.5" width="24" height="2.6" rx="1.3" fill="#f59e0b" />
        </>
      );

    case 'golden_crescent':
      return (
        <>
          <circle cx="24" cy="24" r="19" fill="#fefce8" />
          <path
            d="M29.5 9.5a15.5 15.5 0 1 0 9 27.2 12.2 12.2 0 1 1-9-27.2z"
            fill="#f59e0b"
            stroke="#b45309"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <polygon
            points="32,16 33.6,20.2 38,20.5 34.5,23.4 35.7,27.8 32,25.3 28.3,27.8 29.5,23.4 26,20.5 30.4,20.2"
            fill="#fde047"
            stroke="#d97706"
            strokeWidth="1"
          />
        </>
      );

    case 'seasonal_spark':
    default:
      return (
        <>
          <circle cx="24" cy="24" r="18" fill="#f5f3ff" />
          <polygon points="24,7 27.8,20.2 41,24 27.8,27.8 24,41 20.2,27.8 7,24 20.2,20.2" fill="#7c3aed" />
          <polygon points="24,13 26.2,21.8 35,24 26.2,26.2 24,35 21.8,26.2 13,24 21.8,21.8" fill="#fbbf24" />
          <circle cx="36" cy="12" r="2.2" fill="#38bdf8" />
          <circle cx="12" cy="36" r="2" fill="#f472b6" />
        </>
      );
  }
}

export function SeasonalSymbolIcon({
  symbolKey,
  imageUrl = null,
  size = 32,
  className = '',
  alt = '',
}) {
  const cleanUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [cleanUrl]);

  if (cleanUrl && !imgFailed) {
    return (
      <img
        src={cleanUrl}
        alt={alt}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
        className={`object-contain shrink-0 drop-shadow-sm select-none ${className}`.trim()}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {renderSymbolPaths(symbolKey)}
    </svg>
  );
}

const WINTER_LIGHT_BULBS = [
  { x: 42, y: 18, color: '#fb7185', delay: '0s' },
  { x: 108, y: 31, color: '#fde047', delay: '0.35s' },
  { x: 182, y: 38, color: '#34d399', delay: '0.7s' },
  { x: 258, y: 34, color: '#60a5fa', delay: '1.05s' },
  { x: 334, y: 21, color: '#fbbf24', delay: '0.2s' },
  { x: 412, y: 14, color: '#f43f5e', delay: '0.55s' },
  { x: 488, y: 26, color: '#fde047', delay: '0.9s' },
  { x: 564, y: 37, color: '#34d399', delay: '0.15s' },
  { x: 642, y: 36, color: '#38bdf8', delay: '0.6s' },
  { x: 718, y: 24, color: '#fb7185', delay: '1.1s' },
  { x: 794, y: 16, color: '#fde047', delay: '0.45s' },
];

export function SeasonalCoverArt({
  themePreset = 'winter_advent',
  coverImageUrl = '',
  compact = false,
}) {
  const cleanCover = typeof coverImageUrl === 'string' ? coverImageUrl.trim() : '';
  const isRamadan = themePreset === 'ramadan_lanterns';

  return (
    <div
      className={`seasonal-cover-art ${compact ? 'seasonal-cover-art--compact' : ''}`}
      aria-hidden="true"
    >
      {cleanCover && (
        <img
          src={cleanCover}
          alt=""
          className="seasonal-hero-custom-img"
          loading="lazy"
          decoding="async"
        />
      )}

      {isRamadan ? (
        <>
          <div className="seasonal-cover-stars">
            <span className="seasonal-twinkle seasonal-twinkle--1" />
            <span className="seasonal-twinkle seasonal-twinkle--2" />
            <span className="seasonal-twinkle seasonal-twinkle--3" />
            <span className="seasonal-twinkle seasonal-twinkle--4" />
            <span className="seasonal-twinkle seasonal-twinkle--5" />
          </div>

          <svg
            viewBox="0 0 840 240"
            preserveAspectRatio="xMidYMin slice"
            className="seasonal-cover-svg"
          >
            <defs>
              <radialGradient id="ramadanLanternGlow" cx="50%" cy="55%" r="50%">
                <stop offset="0%" stopColor="#fef08a" stopOpacity="0.92" />
                <stop offset="50%" stopColor="#f59e0b" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Delicate Arabesque Arch & Stars */}
            <path
              d="M0,18 Q210,58 420,22 Q630,58 840,18"
              fill="none"
              stroke="rgba(253,224,71,0.34)"
              strokeWidth="1.6"
              strokeDasharray="4 4"
            />
            {/* Glowing Golden Crescent */}
            <g className="seasonal-crescent-pulse" transform="translate(742, 46)">
              <circle cx="0" cy="0" r="34" fill="url(#ramadanLanternGlow)" />
              <path
                d="M10 -18a20 20 0 1 0 18 28 16 16 0 1 1-18-28z"
                fill="#fde047"
              />
              <polygon
                points="14,-6 16,-1.5 20.5,-1 17,2 18,6.5 14,4 10,6.5 11,2 7.5,-1 12,-1.5"
                fill="#fef9c3"
              />
            </g>

            {/* Swaying Golden Fanous Lanterns */}
            {[
              { x: 112, chain: 44, scale: 0.9, className: 'seasonal-sway-a' },
              { x: 432, chain: 28, scale: 1.05, className: 'seasonal-sway-b' },
              { x: 642, chain: 52, scale: 0.85, className: 'seasonal-sway-a' },
            ].map((lantern, idx) => (
              <g
                key={idx}
                transform={`translate(${lantern.x}, 0)`}
              >
                <g className={lantern.className}>
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2={lantern.chain}
                    stroke="#fbbf24"
                    strokeWidth="1.8"
                  />
                  <g transform={`translate(0, ${lantern.chain}) scale(${lantern.scale})`}>
                    <circle cx="0" cy="26" r="28" fill="url(#ramadanLanternGlow)" />
                    <path d="M-8,8 L8,8 L0,0 Z" fill="#f59e0b" stroke="#fde68a" strokeWidth="1" />
                    <rect
                      x="-10"
                      y="8"
                      width="20"
                      height="26"
                      rx="4"
                      fill="rgba(251, 191, 36, 0.25)"
                      stroke="#fcd34d"
                      strokeWidth="1.8"
                    />
                    <rect x="-4" y="13" width="8" height="16" rx="3" fill="#fef08a" opacity="0.9" />
                    <polygon points="-12,34 12,34 6,41 -6,41" fill="#d97706" />
                  </g>
                </g>
              </g>
            ))}
          </svg>
        </>
      ) : (
        <>
          <div className="seasonal-cover-stars">
            <span className="seasonal-twinkle seasonal-twinkle--1" />
            <span className="seasonal-twinkle seasonal-twinkle--2" />
            <span className="seasonal-twinkle seasonal-twinkle--3" />
            <span className="seasonal-twinkle seasonal-twinkle--4" />
            <span className="seasonal-twinkle seasonal-twinkle--5" />
          </div>

          <svg
            viewBox="0 0 840 240"
            preserveAspectRatio="xMidYMin slice"
            className="seasonal-cover-svg"
          >
            {/* Garland Cord + Twinkling Christmas Fairy Lights */}
            <path
              d="M0,12 Q105,40 210,38 T420,16 T630,38 T840,14"
              fill="none"
              stroke="rgba(226, 232, 240, 0.45)"
              strokeWidth="1.8"
            />
            {WINTER_LIGHT_BULBS.map((bulb, idx) => (
              <g key={idx} transform={`translate(${bulb.x}, ${bulb.y})`}>
                <circle
                  cx="0"
                  cy="0"
                  r="10"
                  fill={bulb.color}
                  opacity="0.24"
                  className="seasonal-bulb-glow"
                  style={{ animationDelay: bulb.delay }}
                />
                <circle
                  cx="0"
                  cy="0"
                  r="4.2"
                  fill={bulb.color}
                  className="seasonal-bulb-core"
                  style={{ animationDelay: bulb.delay }}
                />
              </g>
            ))}

            {/* Swaying Christmas Pine Silhouette & Hanging Ornaments */}
            <g transform="translate(760, 118)" opacity="0.32">
              <polygon points="0,-54 -34,-12 34,-12" fill="#22c55e" />
              <polygon points="0,-32 -44,16 44,16" fill="#16a34a" />
              <polygon points="0,-8 -54,48 54,48" fill="#15803d" />
              <polygon
                points="0,-64 3.5,-55 13,-54.5 5.5,-48 7.5,-39 0,-44 -7.5,-39 -5.5,-48 -13,-54.5 -3.5,-55"
                fill="#fde047"
              />
            </g>

            {/* Decorative Hanging Baubles */}
            <g transform="translate(650, 36)" className="seasonal-sway-a">
              <line x1="0" y1="0" x2="0" y2="26" stroke="rgba(255,255,255,0.55)" strokeWidth="1.4" />
              <circle cx="0" cy="37" r="11" fill="#e11d48" stroke="#fda4af" strokeWidth="1.5" />
              <circle cx="-3" cy="33" r="3" fill="rgba(255,255,255,0.5)" />
            </g>
            <g transform="translate(360, 22)" className="seasonal-sway-b">
              <line x1="0" y1="0" x2="0" y2="22" stroke="rgba(255,255,255,0.45)" strokeWidth="1.3" />
              <circle cx="0" cy="31" r="9" fill="#f59e0b" stroke="#fef08a" strokeWidth="1.4" />
            </g>
          </svg>
        </>
      )}
    </div>
  );
}
