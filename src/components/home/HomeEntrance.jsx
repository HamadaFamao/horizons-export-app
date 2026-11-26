import React from 'react';
import { useTranslation } from 'react-i18next';
import { Clapperboard, PenSquare, Search, Sparkles } from 'lucide-react';
import useDisplayLocation from '@/hooks/useDisplayLocation';
import { homeEntranceCopy, homeManagedMoments } from '@/lib/homeEntrance';
import { LiveRibbon } from './HomeDiscovery';

export default function HomeEntrance({
  arabic = false,
  moments,
  onSearch,
  onCreate,
  onCreateMoment,
}) {
  const welcome = useDisplayLocation('home.entrance');
  const ribbon = useDisplayLocation('home.moments');
  return (
    <HomeEntranceView
      items={welcome.items}
      ribbonItems={ribbon.items}
      moments={moments}
      arabic={arabic}
      onSearch={onSearch}
      onCreate={onCreate}
      onCreateMoment={onCreateMoment}
    />
  );
}

export function HomeEntranceView({
  items = [],
  ribbonItems = [],
  moments,
  arabic = false,
  onSearch,
  onCreate,
  onCreateMoment,
  onSelect,
  preview = false,
}) {
  const { t, i18n } = useTranslation();
  const isAr =
    Boolean(arabic) ||
    String(i18n.resolvedLanguage || i18n.language || '').startsWith('ar');
  const copy = homeEntranceCopy(items, isAr);
  const managed = homeManagedMoments(ribbonItems, isAr);

  return (
    <div
      className="home-welcome-card mx-3 mt-2.5 max-w-[720px] rounded-2xl border border-cyan-600/15 bg-gradient-to-br from-white via-cyan-50/45 to-amber-50/35 px-3.5 py-2.5 shadow-[0_8px_24px_-14px_rgba(8,126,155,0.22)] backdrop-blur-md dark:border-slate-700/80 dark:from-slate-900 dark:via-slate-900/95 dark:to-cyan-950/35 sm:mx-auto sm:px-4 sm:py-3"
      onClick={
        preview && onSelect ? () => copy.id && onSelect(copy.id) : undefined
      }
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
            <Sparkles className="h-2.5 w-2.5 shrink-0 text-amber-500" aria-hidden="true" />
            <span className="truncate">{copy.kicker}</span>
          </div>
          <h1 className="mt-1 font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            {copy.title}
          </h1>
          <p className="mt-0.5 line-clamp-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 sm:text-xs">
            {copy.description}
          </p>
        </div>

        <button
          type="button"
          disabled={preview}
          onClick={onSearch}
          aria-label={t('feed_moments.entrance.search_aria')}
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-full border border-cyan-600/25 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-cyan-500 hover:bg-cyan-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 disabled:opacity-50 dark:border-cyan-400/40 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-cyan-300 dark:hover:bg-slate-700"
        >
          <Search className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300" aria-hidden="true" />
          <span>
            {t('feed_moments.entrance.search_label', {
              defaultValue: isAr ? 'بحث' : 'Search',
            })}
          </span>
        </button>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {onCreateMoment && (
          <button
            type="button"
            disabled={preview}
            onClick={onCreateMoment}
            aria-label={t('feed_moments.entrance.create_moment')}
            className="btn-gradient inline-flex h-8.5 flex-1 items-center justify-center gap-1.5 !rounded-full px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 disabled:opacity-50 sm:flex-none"
          >
            <Clapperboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('feed_moments.entrance.create_moment')}</span>
          </button>
        )}

        <button
          type="button"
          disabled={preview}
          onClick={onCreate}
          aria-label={t('feed_moments.entrance.new_post')}
          className="inline-flex h-8.5 flex-1 items-center justify-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 disabled:opacity-50 dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300 sm:flex-none"
        >
          <PenSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{t('feed_moments.entrance.new_post')}</span>
        </button>
      </div>

      <div className="mt-2 border-t border-slate-200/60 pt-1.5 dark:border-slate-700/60">
        <LiveRibbon
          moments={moments}
          managedItems={managed}
          arabic={isAr}
          preview={preview}
          onSelect={onSelect}
        />
      </div>
    </div>
  );
}
