import React from 'react';

function TugOfWarIcon() {
  return (
    <svg
      className="pk-tug-svg"
      viewBox="0 0 44 20"
      width="44"
      height="20"
      aria-hidden="true"
    >
      <line x1="8" y1="12" x2="36" y2="12" stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="22" cy="12" r="2.2" fill="#fbbf24" />
      <g className="pk-tug-left">
        <circle cx="9" cy="5.5" r="2.6" fill="#73e3ff" />
        <path d="M11 9 L8 13 L5 18 M8 13 L12 12" stroke="#73e3ff" strokeWidth="2" strokeLinecap="round" fill="none" />
      </g>
      <g className="pk-tug-right">
        <circle cx="35" cy="5.5" r="2.6" fill="#ffa0d9" />
        <path d="M33 9 L36 13 L39 18 M36 13 L32 12" stroke="#ffa0d9" strokeWidth="2" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
}

/**
 * Shared PK tug-of-war battle progress bar with leader flame glow, tie tug-of-war animation,
 * per-side 2x boost timers/progress pills, and rapid gift combo badges.
 */
export default function PkBattleBar({
  leftShare = 50,
  leader = 'tie',
  isFinalClutch = false,
  leftBoost = null,
  rightBoost = null,
  combo = null,
  activeBattle = false,
  isAr = false,
  locale,
  className = '',
}) {
  const showStrip = Boolean(activeBattle || leftBoost?.active || rightBoost?.active);
  const comboSide = combo?.visualSide || combo?.side;

  const renderPill = (boost, sideKey) => {
    if (!boost) return null;
    const isActive = Boolean(boost.active);
    const hasCombo = comboSide === sideKey && combo?.count >= 2;
    return (
      <div
        className="pk-boost-pill"
        data-side={sideKey}
        data-active={isActive || undefined}
        style={{ '--pct': `${Math.round(boost.progressPct || 0)}%` }}
      >
        {!isActive && <span className="pk-boost-fill" aria-hidden="true" />}
        <span className="pk-boost-label">
          {isActive
            ? `⚡ 2× • ${boost.remainingSec}s`
            : isAr
              ? `⚡ 2× متبقي ${Number(boost.remainingPoints || 0).toLocaleString(locale)}`
              : `⚡ 2×: ${Number(boost.remainingPoints || 0).toLocaleString(locale)} left`}
        </span>
        {hasCombo && <em className="pk-combo-pill">🔥 ×{combo.count}</em>}
      </div>
    );
  };

  return (
    <>
      <div
        className={`pk-battle-bar ${className}`.trim()}
        data-leader={leader}
        data-final={isFinalClutch || undefined}
        data-boost-a={leftBoost?.active || undefined}
        data-boost-b={rightBoost?.active || undefined}
        style={{ '--split': `${leftShare.toFixed(1)}%` }}
        aria-hidden="true"
      >
        <span className="pk-battle-fill-a" />
        <span className="pk-battle-center" data-tie={leader === 'tie' || undefined}>
          {leader === 'tie' ? <TugOfWarIcon /> : <span className="pk-battle-flame">🔥</span>}
        </span>
        <span className="pk-battle-fill-b" />
      </div>
      {showStrip && (leftBoost || rightBoost) && (
        <div className="pk-boost-strip" dir="ltr">
          {renderPill(leftBoost, 'A')}
          {renderPill(rightBoost, 'B')}
        </div>
      )}
    </>
  );
}
