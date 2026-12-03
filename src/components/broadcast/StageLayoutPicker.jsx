import React, { useState } from 'react';
import { ChevronRight, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SEAT_COUNT_PRESETS, stageLayouts } from '@/lib/broadcastStageLayout';
import './stage-composer.css';

function LayoutWireframe({ id, active }) {
  const accent = active ? '#7dd3fc' : '#94a3b8';
  const muted = active ? '#38bdf866' : '#47556980';
  return (
    <svg viewBox="0 0 60 88" className="live-layout-svg" aria-hidden="true">
      <rect x="2" y="2" width="56" height="84" rx="8" fill="#0d1522" stroke={active ? '#38bdf8' : '#334155'} strokeWidth="2" />
      {id === 'solo' && (
        <rect x="7" y="8" width="46" height="72" rx="5" fill={accent} fillOpacity="0.35" />
      )}
      {id === 'fluid_panel' && (
        <>
          <rect x="7" y="8" width="46" height="72" rx="5" fill={muted} />
          <rect x="34" y="45" width="16" height="14" rx="3" fill={accent} />
          <rect x="34" y="62" width="16" height="14" rx="3" fill={accent} />
        </>
      )}
      {id === 'trio' && (
        <>
          <rect x="7" y="10" width="23" height="62" rx="4" fill={accent} fillOpacity="0.45" />
          <rect x="33" y="10" width="20" height="29" rx="4" fill={muted} />
          <rect x="33" y="43" width="20" height="29" rx="4" fill={muted} />
        </>
      )}
      {id === 'grid' && (
        <>
          {[0, 1, 2].map((r) =>
            [0, 1, 2].map((c) => (
              <rect key={`${r}-${c}`} x={8 + c * 15} y={13 + r * 17} width="12" height="14" rx="3" fill={r === 0 && c === 0 ? accent : muted} />
            ))
          )}
        </>
      )}
      {id === 'overlay' && (
        <>
          <rect x="7" y="10" width="26" height="66" rx="4" fill={accent} fillOpacity="0.45" />
          <rect x="36" y="10" width="17" height="20" rx="3" fill={muted} />
          <rect x="36" y="33" width="17" height="20" rx="3" fill={muted} />
          <rect x="36" y="56" width="17" height="20" rx="3" fill={muted} />
        </>
      )}
      {id === 'split' && (
        <>
          <rect x="7" y="12" width="22" height="22" rx="3.5" fill={accent} fillOpacity="0.5" />
          <rect x="31" y="12" width="22" height="22" rx="3.5" fill={accent} fillOpacity="0.4" />
          {[0, 1].map((r) =>
            [0, 1, 2, 3].map((c) => (
              <rect key={`s-${r}-${c}`} x={8 + c * 11.5} y={38 + r * 12} width="9.5" height="9.5" rx="2.5" fill={muted} />
            ))
          )}
        </>
      )}
      {id === 'duo' && (
        <>
          <rect x="7" y="12" width="46" height="22" rx="4" fill={accent} fillOpacity="0.5" />
          {[0, 1].map((r) =>
            [0, 1, 2, 3].map((c) => (
              <rect key={`d-${r}-${c}`} x={8 + c * 11.5} y={38 + r * 12} width="9.5" height="9.5" rx="2.5" fill={muted} />
            ))
          )}
        </>
      )}
      {id === 'roundtable_1' && (
        <>
          <rect x="7" y="8" width="46" height="72" rx="5" fill="#1e293b" />
          {[0, 1, 2, 3].map((i) => (
            <React.Fragment key={`r1-${i}`}>
              <rect x="10" y={18 + i * 13} width="10" height="10" rx="3" fill={accent} fillOpacity="0.7" />
              <rect x="40" y={18 + i * 13} width="10" height="10" rx="3" fill={muted} />
            </React.Fragment>
          ))}
        </>
      )}
      {id === 'roundtable_2' && (
        <>
          <rect x="20" y="14" width="20" height="54" rx="4" fill={accent} fillOpacity="0.45" />
          {[0, 1, 2, 3].map((i) => (
            <React.Fragment key={`r2-${i}`}>
              <rect x="7" y={17 + i * 12.5} width="10" height="10" rx="3" fill={muted} />
              <rect x="43" y={17 + i * 12.5} width="10" height="10" rx="3" fill={muted} />
            </React.Fragment>
          ))}
        </>
      )}
    </svg>
  );
}

export default function StageLayoutPicker({
  layout,
  maxGuestSeats = 4,
  disabled = false,
  onSelectLayout,
  onChangeMaxSeats,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [seatMenuOpen, setSeatMenuOpen] = useState(false);

  return (
    <div className="live-reference-picker-wrap">
      <div className="live-composition-picker live-composition-picker--ref" role="group" aria-label={t('s3.layoutControls.classicCompositionsAria')}>
        {stageLayouts.map(([key, enLabel, arLabel]) => {
          const active = layout === key;
          const label = isAr ? arLabel : t(`s3.layoutControls.layout_${key}`, { defaultValue: enLabel });
          return (
            <div key={key} className="live-layout-cell">
              <button
                type="button"
                className="live-layout-tile-btn"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => onSelectLayout?.(key)}
              >
                <LayoutWireframe id={key} active={active} />
                <span className="live-layout-name">{label}</span>
              </button>
              {key === 'grid' && typeof onChangeMaxSeats === 'function' && (
                <button
                  type="button"
                  className="live-seat-count-pill"
                  disabled={disabled}
                  aria-expanded={seatMenuOpen}
                  aria-label={isAr ? `عدد المقاعد الكلي ${maxGuestSeats + 1}` : `Total seats ${maxGuestSeats + 1}`}
                  onClick={() => setSeatMenuOpen((v) => !v)}
                >
                  <Users size={11} aria-hidden="true" />
                  <span>{maxGuestSeats + 1}</span>
                  <ChevronRight size={11} className={seatMenuOpen ? 'rotate-90 transition-transform' : 'transition-transform'} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {seatMenuOpen && typeof onChangeMaxSeats === 'function' && (
        <div className="live-seat-preset-strip" role="group" aria-label={isAr ? 'اختر عدد المقاعد' : 'Select seat count'}>
          <span className="live-seat-preset-label">{isAr ? 'إجمالي المقاعد (مع المضيف):' : 'Total seats (with Host):'}</span>
          {SEAT_COUNT_PRESETS.map((guestsCount) => (
            <button
              key={guestsCount}
              type="button"
              disabled={disabled}
              aria-pressed={maxGuestSeats === guestsCount}
              onClick={() => {
                onChangeMaxSeats(guestsCount);
                setSeatMenuOpen(false);
              }}
            >
              {guestsCount + 1} ({isAr ? `${guestsCount} ضيوف` : `${guestsCount}g`})
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
