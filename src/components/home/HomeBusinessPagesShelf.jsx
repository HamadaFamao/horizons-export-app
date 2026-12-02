import React, { useRef, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, ArrowUpRight, Building2, MapPin, Plus, Users } from 'lucide-react';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';

export default function HomeBusinessPagesShelf({ pages = [], signedIn = false }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const railRef = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  useEffect(() => {
    const el = railRef.current;
    if (!el) return undefined;
    const update = () => {
      setEdges({
        start: Math.abs(el.scrollLeft) < 4,
        end: Math.abs(el.scrollLeft) + el.clientWidth >= el.scrollWidth - 4,
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, [pages.length]);

  if (!Array.isArray(pages) || pages.length === 0) return null;

  const scrollRail = (dir) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({
      left: dir * (isRtl ? -1 : 1) * Math.max(240, el.clientWidth * 0.78),
      behavior: 'smooth',
    });
  };

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      aria-label={t('phase6.home_shelf.aria_label', { defaultValue: 'Business Pages' })}
      className="my-2 rounded-2xl border border-amber-200/80 bg-gradient-to-br from-white via-amber-50/35 to-orange-50/30 p-3.5 shadow-sm dark:border-slate-700/80 dark:from-slate-900 dark:via-slate-900/95 dark:to-amber-950/25 sm:p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm"
          >
            <Building2 className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-100 sm:text-base">
              {t('phase6.home_shelf.title', { defaultValue: 'Business Pages' })}
            </h2>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-300">
              {t('phase6.home_shelf.subtitle', { defaultValue: 'Verified stores, studios, and services on Famo' })}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Link
            to="/business"
            className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-bold text-amber-800 transition hover:bg-amber-50 dark:border-amber-500/40 dark:bg-slate-800 dark:text-amber-300 dark:hover:bg-slate-700"
          >
            <span>{t('phase6.home_shelf.explore_all', { defaultValue: 'Explore All' })}</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          {pages.length > 2 && (
            <div className="hidden items-center gap-1 sm:flex">
              <button
                type="button"
                disabled={edges.start}
                onClick={() => scrollRail(-1)}
                aria-label={t('feed_moments.carousel.prev_cards')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={edges.end}
                onClick={() => scrollRail(1)}
                aria-label={t('feed_moments.carousel.next_cards')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div
        ref={railRef}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {signedIn && (
          <Link
            to="/business?create=1"
            className="group flex w-[144px] sm:w-[160px] shrink-0 snap-start flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-amber-300 bg-gradient-to-b from-amber-50 via-white to-orange-50 p-3 text-center shadow-sm transition hover:border-amber-400 hover:shadow-md dark:border-amber-500/45 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/35"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm transition group-hover:scale-105">
              <Plus className="h-5 w-5" />
            </span>
            <span className="text-xs font-extrabold leading-snug text-slate-800 dark:text-slate-100">
              {t('phase6.home_shelf.create_card_title', { defaultValue: 'Create Business Page' })}
            </span>
            <span className="text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-300">
              {t('phase6.home_shelf.create_card_hint', { defaultValue: 'Free storefront' })}
            </span>
          </Link>
        )}

        {pages.map((page) => (
          <Link
            key={page.id}
            to={`/business/${page.slug || page.id}`}
            className="group flex w-[152px] sm:w-[168px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md dark:border-slate-700/80 dark:bg-slate-900/95 dark:hover:border-amber-500/60"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 shrink-0" />

            <div className="flex flex-1 flex-col justify-between p-3 text-center">
              <div className="flex flex-col items-center">
                <div className="mb-2 flex w-full items-center justify-end">
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300 tabular-nums">
                    <Users className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                    {Number(page.followers_count || 0).toLocaleString()}
                  </span>
                </div>

                <div className="mb-2.5 flex h-16 w-16 sm:h-[72px] sm:w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200/90 bg-slate-50 p-1 shadow-xs transition group-hover:scale-[1.03] dark:border-slate-700 dark:bg-slate-800/90">
                  {page.logo_url ? (
                    <img
                      src={page.logo_url}
                      alt={page.name}
                      loading="lazy"
                      className="h-full w-full rounded-xl object-contain"
                    />
                  ) : (
                    <Building2 className="h-7 w-7 text-amber-500" />
                  )}
                </div>

                <div className="flex w-full items-center justify-center gap-1 min-w-0">
                  <span className="truncate text-xs sm:text-[13px] font-extrabold text-slate-900 group-hover:text-amber-700 dark:text-white dark:group-hover:text-amber-300">
                    {page.name}
                  </span>
                  <VerifiedCheckBadge verified={Boolean(page.is_verified)} size="sm" />
                </div>

                <div className="mt-1.5 flex max-w-full justify-center">
                  <BusinessCategoryChip category={page.category} compact />
                </div>

                {(page.city || page.country_code) && (
                  <div className="mt-1.5 flex w-full items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    <MapPin className="h-3 w-3 shrink-0 text-rose-500/80" />
                    <span className="truncate">{[page.city, page.country_code].filter(Boolean).join(' • ')}</span>
                  </div>
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-center gap-1 rounded-xl bg-amber-50/90 py-1.5 px-2 text-[11px] font-bold text-amber-800 transition group-hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300 dark:group-hover:bg-amber-500/25">
                <span className="truncate">
                  {page.cta_label || t('phase6.home_shelf.visit_page', { defaultValue: 'Open Page' })}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
