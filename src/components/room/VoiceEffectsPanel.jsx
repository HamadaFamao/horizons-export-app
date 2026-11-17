import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { VOICE_FILTERS } from '@/lib/voiceFilters';

export default function VoiceEffectsPanel({
  activeFilter = 'none',
  changeVoiceFilter,
  embedded = false,
  onClose = null,
  disabled = false,
}) {
  const { t, i18n } = useTranslation();
  const [applyingId, setApplyingId] = useState(null);
  const normalizedActive = activeFilter || 'none';
  const dir = typeof i18n.dir === 'function' ? i18n.dir() : 'ltr';

  const handleSelect = async (filterId) => {
    if (disabled || applyingId || typeof changeVoiceFilter !== 'function') return;
    setApplyingId(filterId);
    try {
      await Promise.resolve(changeVoiceFilter(filterId));
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <div
      dir={dir}
      className={
        (embedded
          ? 'relative '
          : 'absolute bottom-[calc(70px+env(safe-area-inset-bottom,0px))] start-2 end-2 z-50 ') +
        'bg-slate-950/90 backdrop-blur-md rounded-2xl border border-white/15 shadow-2xl p-3'
      }
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="text-xs text-white/70 font-bold">
          {t('s2.roomCore.voiceFiltersHeading')}
        </div>
        {!embedded && typeof onClose === 'function' && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t('s2.roomCore.close')}
            className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/70 hover:text-white transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {VOICE_FILTERS.map((filter) => {
          const label = t(filter.labelKey || `s2.roomCore.voiceFilter_${filter.id}`);
          const isActive = normalizedActive === filter.id;
          const isBusy = applyingId === filter.id;
          return (
            <button
              key={filter.id}
              type="button"
              disabled={disabled || Boolean(applyingId)}
              aria-pressed={isActive}
              onClick={() => void handleSelect(filter.id)}
              className={`flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl transition active:scale-95 disabled:opacity-60 ${
                isActive
                  ? 'bg-purple-500/80 border border-purple-300 shadow-sm'
                  : 'bg-white/10 hover:bg-white/20 border border-white/10'
              }`}
              title={label}
            >
              <span className="text-2xl leading-none" aria-hidden="true">
                {filter.emoji}
              </span>
              <span className="text-[11px] font-bold text-white/90 text-center break-words leading-tight">
                {label}
              </span>
              {isActive && (
                <span className="text-[10px] text-purple-100 font-bold">
                  {t('s2.roomCore.active')}
                </span>
              )}
              {isBusy && !isActive && (
                <span className="w-3 h-3 rounded-full border-2 border-white/70 border-t-transparent animate-spin" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
