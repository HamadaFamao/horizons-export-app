import React from 'react';
import { Flame } from 'lucide-react';

/**
 * Compact 2-row Penalty HUD bar placed inside the top PK score slot so live videos and chat stay completely unobstructed.
 */
export default function PkPenaltyTopBar({
  pkPenalty,
  penaltyProposed = false,
  penaltyRunning = false,
  penaltyRemaining = 0,
  isHost = false,
  isLoserHost = false,
  penaltyBusy = false,
  onAccept,
  onReject,
  onCancel,
  onClear,
  onRematch,
  leftName = 'A',
  leftScore = 0,
  rightName = 'B',
  rightScore = 0,
  isAr = false,
  locale,
}) {
  if (!pkPenalty) return null;
  const timerLabel = penaltyProposed
    ? isAr ? `${Math.round((pkPenalty.duration_seconds || 120) / 60)} د` : `${Math.round((pkPenalty.duration_seconds || 120) / 60)}m`
    : `${Math.floor(penaltyRemaining / 60)}:${String(penaltyRemaining % 60).padStart(2, '0')}`;

  return (
    <aside
      className="pk-penalty-topbar"
      dir={isAr ? 'rtl' : 'ltr'}
      role="status"
      aria-label={isAr ? 'مرحلة العقاب' : 'PK Penalty Phase'}
    >
      <div className="pk-penalty-top-row">
        <span className="pk-penalty-top-title">
          <Flame size={13} aria-hidden="true" />
          <strong>{pkPenalty.title}</strong>
        </span>
        <span className="pk-penalty-top-timer">{timerLabel}</span>
        {isHost && (
          <div className="pk-penalty-top-actions">
            {penaltyProposed && isLoserHost && (
              <>
                <button type="button" className="pk-penalty-accept-btn" disabled={penaltyBusy} onClick={onAccept}>
                  {isAr ? '✅ قبول' : '✅ Accept'}
                </button>
                <button type="button" className="pk-penalty-reject-btn" disabled={penaltyBusy} onClick={onReject}>
                  {isAr ? '🔄 التالي' : '🔄 Next'}
                </button>
              </>
            )}
            {penaltyProposed && !isLoserHost && (
              <>
                <small className="pk-penalty-waiting-note">{isAr ? 'بانتظار الرد…' : 'Waiting…'}</small>
                <button type="button" disabled={penaltyBusy} onClick={onCancel}>
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </>
            )}
            {penaltyRunning && (
              <>
                <button type="button" disabled={penaltyBusy} onClick={onClear}>
                  {isAr ? 'إنهاء العقاب' : 'End'}
                </button>
                {typeof onRematch === 'function' && (
                  <button type="button" className="team-rematch-ready" disabled={penaltyBusy} onClick={onRematch}>
                    {isAr ? 'جولة جديدة' : 'Rematch'}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
      <div className="pk-penalty-score-row" dir="ltr">
        <span className="pk-penalty-side-a">
          <b>{leftName}</b>
          <strong>{Number(leftScore || 0).toLocaleString(locale)}</strong>
        </span>
        <span className="pk-penalty-vs">
          {pkPenalty.winner_name ? `👑 ${pkPenalty.winner_name}` : '⚔'}
        </span>
        <span className="pk-penalty-side-b">
          <strong>{Number(rightScore || 0).toLocaleString(locale)}</strong>
          <b>{rightName}</b>
        </span>
      </div>
    </aside>
  );
}
