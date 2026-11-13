import React from 'react';
import { useTranslation } from 'react-i18next';
import { VOICE_FILTERS } from '@/lib/voiceFilters';

export default function VoiceEffectsPanel({ activeFilter, changeVoiceFilter, embedded = false }) {
  const { t } = useTranslation();

  return (
    <div
      className={(embedded ? 'relative ' : 'absolute bottom-[70px] left-2 right-2 z-50 ') + 'bg-black/85 backdrop-blur-md rounded-2xl border border-white/10 shadow-2xl p-3'}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="text-xs text-white/50 font-bold mb-2">{t('s2.roomCore.voiceFiltersHeading')}</div>
      <div className="grid grid-cols-3 gap-2">
        {VOICE_FILTERS.map((filter) => {
          const label = t(`s2.roomCore.voiceFilter_${filter.id}`);
          return (
            <button
              key={filter.id}
              type="button"
              onClick={() => changeVoiceFilter(filter.id)}
              className={`flex flex-col items-center gap-1 p-2 rounded-xl transition active:scale-95 ${
                activeFilter === filter.id
                  ? 'bg-purple-500/80 border border-purple-400'
                  : 'bg-white/10 hover:bg-white/20 border border-white/10'
              }`}
              title={label}
            >
              <span className="text-2xl">{filter.emoji}</span>
              <span className="text-[10px] font-bold text-white/80 text-center break-words">{label}</span>
              {activeFilter === filter.id && (
                <span className="text-[9px] text-purple-300 font-bold">{t('s2.roomCore.active')}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
