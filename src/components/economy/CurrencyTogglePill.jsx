import React from 'react';
import { Globe2 } from 'lucide-react';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';

export default function CurrencyTogglePill({ variant = 'light', compact = false }) {
  const { localCurrency, isShowingLocal, setDisplayMode, detectedCountry } = useDisplayCurrency();
  const isDark = variant === 'dark';

  if (localCurrency === 'USD') {
    return (
      <div
        data-testid="currency-toggle-pill"
        dir="ltr"
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${
          isDark
            ? 'border-white/15 bg-white/10 text-slate-200'
            : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
        }`}
      >
        <Globe2 className="w-3.5 h-3.5 opacity-80" />
        <span>USD ($)</span>
      </div>
    );
  }

  return (
    <div
      data-testid="currency-toggle-pill"
      dir="ltr"
      className={`inline-flex items-center gap-1 rounded-full border p-0.5 ${
        isDark
          ? 'border-white/15 bg-white/10 backdrop-blur-md'
          : 'border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800'
      }`}
    >
      <button
        type="button"
        onClick={() => setDisplayMode('local')}
        className={`inline-flex items-center gap-1 rounded-full transition-all font-black ${
          compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
        } ${
          isShowingLocal
            ? isDark
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'bg-slate-900 text-white shadow-sm dark:bg-indigo-600'
            : isDark
              ? 'text-slate-200 hover:text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
        }`}
      >
        <Globe2 className="w-3 h-3" />
        <span>
          {localCurrency}
          {detectedCountry ? ` · ${detectedCountry}` : ''}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setDisplayMode('usd')}
        className={`rounded-full transition-all font-black ${
          compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
        } ${
          !isShowingLocal
            ? isDark
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'bg-slate-900 text-white shadow-sm dark:bg-indigo-600'
            : isDark
              ? 'text-slate-200 hover:text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
        }`}
      >
        USD ($)
      </button>
    </div>
  );
}
