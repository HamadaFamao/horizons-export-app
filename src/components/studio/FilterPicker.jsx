import React from 'react';
import { useTranslation } from 'react-i18next';
import { FILTER_PRESETS } from '@/lib/postFilters';

const FilterPicker = ({ value, onChange }) => {
  const { t } = useTranslation();

  return (
    <div
      role="radiogroup"
      aria-label={t('studio.filters.title', 'Color filters')}
      className="flex gap-3 overflow-x-auto pb-2"
    >
      {FILTER_PRESETS.map((preset) => {
        const selected = (value || 'none') === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(preset.id)}
            className="flex w-16 shrink-0 flex-col items-center gap-1 focus-visible:outline-none"
          >
            <span
              className={`block h-16 w-16 rounded-xl border-2 transition-all ${
                selected ? 'border-rose-500 ring-2 ring-rose-500/40' : 'border-gray-200'
              }`}
              style={{ background: preset.swatch }}
              aria-hidden="true"
            />
            <span className={`text-xs ${selected ? 'font-semibold text-rose-600' : 'text-gray-600'}`}>
              {t(preset.labelKey, preset.fallbackLabel || preset.id)}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export default FilterPicker;
