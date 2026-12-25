import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { ensureStudioSvgFilters, FILTER_PRESETS } from '@/lib/postFilters';
import { cn } from '@/lib/utils';

const FilterPicker = ({ value, onChange, compact = false }) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState('all'); // 'all' | 'ai' | 'classic'

  useEffect(() => {
    ensureStudioSvgFilters();
  }, []);

  const visiblePresets = useMemo(() => {
    if (tab === 'ai') {
      return FILTER_PRESETS.filter((p) => p.id === 'none' || p.group === 'ai');
    }
    if (tab === 'cinema') {
      return FILTER_PRESETS.filter((p) => p.id === 'none' || p.group === 'cinema');
    }
    if (tab === 'classic') {
      return FILTER_PRESETS.filter((p) => p.id === 'none' || p.group === 'classic');
    }
    return FILTER_PRESETS;
  }, [tab]);

  return (
    <div className={cn('space-y-2', compact && 'space-y-1.5')}>
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => setTab('all')}
          className={cn(
            'rounded-full px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap cursor-pointer',
            tab === 'all'
              ? 'bg-rose-500 text-white shadow-sm'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          )}
        >
          {t('studio.filters.tab_all', { defaultValue: 'All' })}
        </button>
        <button
          type="button"
          onClick={() => setTab('ai')}
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap cursor-pointer',
            tab === 'ai'
              ? 'bg-gradient-to-r from-fuchsia-600 to-rose-500 text-white shadow-sm'
              : 'bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200 hover:bg-fuchsia-100'
          )}
        >
          <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{t('studio.filters.tab_ai_beauty', { defaultValue: 'AI & Beauty' })}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('cinema')}
          className={cn(
            'rounded-full px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap cursor-pointer',
            tab === 'cinema'
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
          )}
        >
          🎬 {t('studio.filters.tab_cinema', { defaultValue: 'Cinema' })}
        </button>
        <button
          type="button"
          onClick={() => setTab('classic')}
          className={cn(
            'rounded-full px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap cursor-pointer',
            tab === 'classic'
              ? 'bg-gray-900 text-white shadow-sm'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          )}
        >
          {t('studio.filters.tab_classic', { defaultValue: 'Classic' })}
        </button>
      </div>

      <div
        role="radiogroup"
        aria-label={t('studio.filters.title', 'Color & AI filters')}
        className="flex gap-2 overflow-x-auto pb-1.5 scrollbar-none"
      >
        {visiblePresets.map((preset) => {
          const selected = (value || 'none') === preset.id;
          const isAi = preset.group === 'ai';
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(selected && preset.id !== 'none' ? 'none' : preset.id)}
              className={cn(
                'flex shrink-0 flex-col items-center gap-1 focus-visible:outline-none cursor-pointer touch-manipulation active:scale-95 transition',
                compact ? 'w-13' : 'w-15'
              )}
            >
              <span
                className={cn(
                  'relative flex items-center justify-center rounded-xl border-2 transition-all',
                  compact ? 'h-11 w-11' : 'h-13 w-13',
                  selected
                    ? isAi
                      ? 'border-fuchsia-500 ring-2 ring-fuchsia-500/40'
                      : 'border-rose-500 ring-2 ring-rose-500/40'
                    : isAi
                      ? 'border-fuchsia-200 hover:border-fuchsia-300'
                      : 'border-gray-200 hover:border-gray-300'
                )}
                style={{ background: preset.swatch }}
                aria-hidden="true"
              >
                {preset.badge && (
                  <span className="rounded-md bg-black/30 px-1 py-0.5 text-xs leading-none backdrop-blur-[1px]">
                    {preset.badge}
                  </span>
                )}
              </span>
              <span
                className={cn(
                  'max-w-full truncate text-[11px]',
                  selected
                    ? isAi
                      ? 'font-bold text-fuchsia-700'
                      : 'font-semibold text-rose-600'
                    : 'text-gray-600'
                )}
              >
                {t(preset.labelKey, { defaultValue: preset.fallbackLabel || preset.id })}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default FilterPicker;
