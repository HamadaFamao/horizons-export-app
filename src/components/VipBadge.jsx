import React, { memo, useId } from 'react';
import './vip-badge.css';

// Presentation only: callers retain their existing VIP eligibility checks.
const TIERS = {
  1: { name: 'Spark Week', light: '#f5deff', mid: '#be8de6', dark: '#7234a0', ink: '#532274' },
  2: { name: 'VIP Silver', light: '#f6fcff', mid: '#abc2d8', dark: '#526c91', ink: '#334b6d' },
  3: { name: 'VIP Gold', light: '#fff5c4', mid: '#eac164', dark: '#ab7123', ink: '#69430f' },
  4: { name: 'VIP Platinum', light: '#d9fbff', mid: '#b1a2ec', dark: '#6550ac', ink: '#453079' },
  5: { name: 'VIP Diamond Elite', light: '#ffe4f4', mid: '#d795ca', dark: '#873977', ink: '#591c4d' },
};

function VipBadge({ tier, label, compact = false, className = '', title }) {
  const id = useId();
  const number = Number(tier);
  const theme = TIERS[number] || TIERS[2];
  const text = label || TIERS[number]?.name || 'VIP';
  return (
    <span className={`famo-vip-badge ${compact ? 'famo-vip-badge--compact' : ''} ${className}`}
      title={title || text} aria-label={text}
      style={{ '--vip-light': theme.light, '--vip-mid': theme.mid, '--vip-dark': theme.dark, '--vip-ink': theme.ink }}>
      <svg viewBox="0 0 40 36" fill="none" aria-hidden="true" focusable="false">
        <defs><linearGradient id={id} x1="8" y1="2" x2="30" y2="34" gradientUnits="userSpaceOnUse"><stop stopColor={theme.light}/><stop offset=".48" stopColor={theme.mid}/><stop offset="1" stopColor={theme.dark}/></linearGradient></defs>
        {number === 1 ? <>
          <path d="M20 2 24 12 35 17 24 22 20 34 16 22 5 17 16 12Z" fill={`url(#${id})`} stroke={theme.dark}/>
          <path d="m20 8 3 9-3 10-3-10Z" fill="white" fillOpacity=".9"/>
          <path d="m8 4 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill={theme.mid}/>
        </> : number === 3 ? <>
          <path d="m5 11 8 5 7-12 7 12 8-5-4 17H9Z" fill={`url(#${id})`} stroke={theme.dark} strokeLinejoin="round"/>
          <path d="M10 29h20v4H10Z" fill={theme.dark}/><path d="m20 13 4 6-4 6-4-6Z" fill="#fff4cd" stroke={theme.dark}/>
          <circle cx="5" cy="10" r="2" fill={theme.mid}/><circle cx="35" cy="10" r="2" fill={theme.mid}/><circle cx="20" cy="3" r="2" fill={theme.mid}/>
        </> : number === 5 ? <>
          <path d="m20 1 4 5 6-2-1 7 8 3-6 5 3 8-9-1-5 9-5-9-9 1 3-8-6-5 8-3-1-7 6 2Z" fill={`url(#${id})`} stroke={theme.dark}/>
          <path d="m20 7 9 9-9 15-9-15Z" fill={theme.dark}/><path d="m20 10 6 6-6 11-6-11Z" fill="#fff0fb"/><path d="M14 16h12l-6 11Z" fill={theme.mid}/><path d="m20 10 2 6h-4Z" fill="white"/>
        </> : number === 4 ? <>
          <path d="M16 12 2 7l3 8 8 4-9-1 4 7 8 2M24 12l14-5-3 8-8 4 9-1-4 7-8 2" fill={`url(#${id})`} stroke={theme.dark} strokeLinejoin="round"/>
          <path d="m20 3 9 12-9 19-9-19Z" fill={`url(#${id})`} stroke={theme.dark}/><path d="m20 8 5 8-5 11-5-11Z" fill="#e4fcff"/><path d="M20 8v19l5-11Z" fill="#9d8bdb"/>
        </> : <>
          <path d="m20 2 12 6v12c0 6-7 11-12 14-5-3-12-8-12-14V8Z" fill={`url(#${id})`} stroke={theme.dark}/>
          <path d="m20 7 8 4v9c0 4-4 8-8 10-4-2-8-6-8-10v-9Z" stroke="white" strokeOpacity=".8"/>
          <path d="m20 11 5 7-5 8-5-8Z" fill="#effaff"/><path d="M20 11v15l5-8Z" fill={theme.mid}/>
        </>}
      </svg>
      <span aria-hidden="true">{compact ? (TIERS[number] ? `VIP ${number}` : 'VIP') : text}</span>
    </span>
  );
}
export default memo(VipBadge);
