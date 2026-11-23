import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Headphones, Loader2, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { VOICE_FILTERS } from '@/lib/voiceFilters';

const DEFAULT_FILTER_LABELS = {
  none: 'Normal',
  baby: 'Baby',
  chipmunk: 'Chipmunk',
  deep: 'Deep',
  echo: 'Echo',
  radio: 'Radio',
};

const DEFAULT_FILTER_DESCRIPTIONS = {
  none: 'Clean studio mic',
  baby: '+4.5st warm bright',
  chipmunk: '+8.5st crisp high',
  deep: '-5.5st rich chest',
  echo: 'Hall reverb & delay',
  radio: 'Tight broadcast EQ',
};

export default function VoiceEffectsPanel({
  activeFilter = 'none',
  changeVoiceFilter,
  embedded = false,
  onClose = null,
  disabled = false,
  monitorEnabled = false,
  onToggleMonitor = null,
}) {
  const { t, i18n } = useTranslation();
  const [applyingId, setApplyingId] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const normalizedActive = activeFilter || 'none';
  const isEffectActive = normalizedActive !== 'none';
  const activePreset = VOICE_FILTERS.find((f) => f.id === normalizedActive) || VOICE_FILTERS[0];
  const activeAccent = activePreset?.accent || '#38bdf8';
  const activeLabel = t(
    activePreset?.labelKey || `s2.roomCore.voiceFilter_${normalizedActive}`,
    { defaultValue: DEFAULT_FILTER_LABELS[normalizedActive] || normalizedActive }
  );
  const dir = typeof i18n.dir === 'function' ? i18n.dir() : 'ltr';
  const controlsLocked = disabled || Boolean(applyingId);
  const isModalPresentation = !embedded && typeof onClose === 'function';
  const containerPlacementClass = embedded
    ? 'relative w-full '
    : isModalPresentation
      ? 'relative w-full max-h-[min(78dvh,540px)] overflow-y-auto '
      : 'absolute bottom-[calc(70px+env(safe-area-inset-bottom,0px))] start-2 end-2 z-50 max-h-[min(68dvh,460px)] overflow-y-auto ';

  const handleSelect = async (filterId) => {
    if (controlsLocked || typeof changeVoiceFilter !== 'function') return;
    setApplyingId(filterId);
    try {
      await Promise.resolve(changeVoiceFilter(filterId));
    } finally {
      if (mountedRef.current) {
        setApplyingId(null);
      }
    }
  };

  return (
    <div
      dir={dir}
      className={
        containerPlacementClass +
        'bg-slate-950/95 backdrop-blur-xl rounded-2xl border border-white/15 shadow-2xl p-3.5 text-white'
      }
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border border-white/10 bg-white/[0.06]"
            style={
              isEffectActive
                ? { backgroundColor: `${activeAccent}22`, borderColor: `${activeAccent}55`, color: activeAccent }
                : undefined
            }
            aria-hidden="true"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-white tracking-tight">
                {t('s2.roomCore.voiceFiltersHeading', { defaultValue: 'Voice Filters' })}
              </span>
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border"
                style={
                  isEffectActive
                    ? {
                        backgroundColor: `${activeAccent}22`,
                        borderColor: `${activeAccent}55`,
                        color: '#f8fafc',
                      }
                    : {
                        backgroundColor: 'rgba(255,255,255,0.06)',
                        borderColor: 'rgba(255,255,255,0.12)',
                        color: 'rgba(255,255,255,0.75)',
                      }
                }
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${isEffectActive ? 'animate-pulse' : ''}`}
                  style={{ backgroundColor: isEffectActive ? activeAccent : '#94a3b8' }}
                  aria-hidden="true"
                />
                <span aria-hidden="true">{activePreset?.emoji || '🎤'}</span>
                <span>{activeLabel}</span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {typeof onToggleMonitor === 'function' && (
            <button
              type="button"
              disabled={controlsLocked}
              aria-pressed={Boolean(monitorEnabled)}
              onClick={() => onToggleMonitor(!monitorEnabled)}
              style={{
                minHeight: '32px',
                borderColor: monitorEnabled ? '#38bdf8' : 'rgba(255,255,255,0.14)',
                backgroundColor: monitorEnabled ? 'rgba(56,189,248,0.2)' : 'rgba(255,255,255,0.08)',
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border text-white/90 hover:text-white transition active:scale-95 disabled:opacity-50"
            >
              <Headphones className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('s2.roomCore.voiceFilterMonitor', { defaultValue: 'Monitor' })}</span>
            </button>
          )}

          {isEffectActive && (
            <button
              type="button"
              disabled={controlsLocked}
              onClick={() => void handleSelect('none')}
              style={{
                minHeight: '32px',
                borderColor: 'rgba(255,255,255,0.16)',
                backgroundColor: 'rgba(255,255,255,0.08)',
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border text-white/85 hover:text-white hover:bg-white/15 transition active:scale-95 disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{t('s2.roomCore.voiceFilterReset', { defaultValue: 'Reset' })}</span>
            </button>
          )}

          {typeof onClose === 'function' && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('s2.roomCore.close', { defaultValue: 'Close' })}
              style={{
                minHeight: '32px',
                minWidth: '32px',
                borderColor: 'rgba(255,255,255,0.14)',
                backgroundColor: 'rgba(255,255,255,0.08)',
              }}
              className="w-8 h-8 rounded-full border flex items-center justify-center text-white/75 hover:text-white hover:bg-white/15 transition"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {VOICE_FILTERS.map((filter) => {
          const accent = filter.accent || '#a855f7';
          const label = t(filter.labelKey || `s2.roomCore.voiceFilter_${filter.id}`, {
            defaultValue: DEFAULT_FILTER_LABELS[filter.id] || filter.id,
          });
          const description = t(
            filter.descKey || `s2.roomCore.voiceFilterDesc_${filter.id}`,
            { defaultValue: DEFAULT_FILTER_DESCRIPTIONS[filter.id] || '' }
          );
          const isActive = normalizedActive === filter.id;
          const isBusy = applyingId === filter.id;

          const cardStyle = isActive
            ? {
                backgroundColor: `${accent}22`,
                borderColor: accent,
                boxShadow: `0 0 0 1px ${accent}44, 0 8px 18px -6px ${accent}45`,
                color: '#ffffff',
              }
            : embedded
              ? {
                  backgroundColor: 'rgba(255,255,255,0.05)',
                  borderColor: 'rgba(255,255,255,0.12)',
                  color: '#f8fafc',
                }
              : undefined;

          return (
            <button
              key={filter.id}
              type="button"
              disabled={controlsLocked}
              aria-pressed={isActive}
              onClick={() => void handleSelect(filter.id)}
              style={cardStyle}
              title={description ? `${label} — ${description}` : label}
              className={`group relative flex flex-col items-start justify-between gap-2 p-2.5 rounded-xl border text-start transition active:scale-[0.98] disabled:opacity-55 min-w-0 ${
                isActive
                  ? ''
                  : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 w-full">
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-lg leading-none shrink-0 border transition-transform group-hover:scale-105"
                  style={{
                    backgroundColor: isActive ? `${accent}30` : `${accent}18`,
                    borderColor: isActive ? `${accent}70` : `${accent}33`,
                  }}
                  aria-hidden="true"
                >
                  {filter.emoji}
                </span>

                {isBusy ? (
                  <Loader2
                    className="w-3.5 h-3.5 text-white/85 animate-spin shrink-0"
                    aria-hidden="true"
                  />
                ) : isActive ? (
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide shrink-0"
                    style={{
                      backgroundColor: `${accent}2e`,
                      color: '#ffffff',
                      border: `1px solid ${accent}66`,
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full animate-pulse"
                      style={{ backgroundColor: accent }}
                      aria-hidden="true"
                    />
                    <span>{t('s2.roomCore.active', { defaultValue: 'Active' })}</span>
                  </span>
                ) : null}
              </div>

              <div className="w-full min-w-0">
                <div className="text-xs font-bold text-white leading-tight truncate">
                  {label}
                </div>
                {description ? (
                  <div className="text-[10px] text-white/60 leading-snug mt-0.5 line-clamp-1">
                    {description}
                  </div>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
