import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft, Banknote, Coins, Gem, Sparkles, TrendingUp } from 'lucide-react';
import { formatXp } from '@/utils/levels';

export default function OwnerProfileStats({ profile, levelStats, onCoins, onConvert, onWithdraw }) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const tile = 'owner-profile__stat min-w-0 rounded-2xl border border-white/80 p-4 sm:p-5';

  return (
    <section
      aria-label={t('s1.owner_stats.stats_aria')}
      className="owner-profile__stats grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
    >
      <button
        onClick={onCoins}
        className={`${tile} text-start bg-amber-50 hover:bg-amber-100 transition-colors focus-visible:ring-2 focus-visible:ring-amber-400`}
      >
        <Coins className="h-5 w-5 text-amber-600 mb-3" />
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">
          {t('s1.owner_stats.coins')}
        </p>
        <p className="text-xl sm:text-2xl font-extrabold text-gray-900 break-words mt-1">
          {formatXp(profile.coins || 0)}
        </p>
        <p className="text-xs text-amber-700 mt-2">{t('s1.owner_stats.recharge_cta')}</p>
      </button>

      <div className={`${tile} bg-indigo-50`}>
        <Gem className="h-5 w-5 text-indigo-600 mb-3" />
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
          {t('s1.owner_stats.gems')}
        </p>
        <p className="text-xl sm:text-2xl font-extrabold text-gray-900 break-words mt-1">
          {formatXp(profile.gems || 0)}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
          <button
            type="button"
            onClick={onConvert}
            disabled={(profile.gems || 0) < 1000}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            <ArrowRightLeft className="h-3 w-3 shrink-0" />
            <span>{t('s1.owner_stats.convert_to_coins')}</span>
          </button>
          {typeof onWithdraw === 'function' && (
            <button
              type="button"
              onClick={onWithdraw}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs hover:bg-emerald-700 transition focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Banknote className="h-3 w-3 shrink-0" />
              <span>{isAr ? 'سحب الأرباح' : 'Withdraw'}</span>
            </button>
          )}
        </div>
      </div>

      <div className={`${tile} bg-rose-50`}>
        <Sparkles className="h-5 w-5 text-rose-500 mb-3" />
        <p className="text-xs font-semibold uppercase tracking-wider text-rose-700">
          {t('s1.owner_stats.total_xp')}
        </p>
        <p className="text-xl sm:text-2xl font-extrabold text-gray-900 break-words mt-1">
          {formatXp(profile.xp || 0)}
        </p>
        <p className="text-xs text-rose-600 mt-2">{t('s1.owner_stats.xp_earned')}</p>
      </div>

      <div className={`${tile} owner-profile__growth bg-emerald-50`}>
        <TrendingUp className="h-5 w-5 text-emerald-600 mb-3" />
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
          {t('s1.owner_stats.level_progress')}
        </p>
        {levelStats && (
          <>
            <div
              className="owner-profile__level-ring"
              style={{ '--level-progress': `${levelStats.progress * 100}%` }}
              aria-hidden="true"
            >
              <span>
                {levelStats.level}
                <small>{t('s1.owner_stats.level_badge')}</small>
              </span>
            </div>
            <p className="font-extrabold text-gray-900 mt-1">
              {t('s1.owner_stats.level_num', { level: levelStats.level })}{' '}
              <span className="text-sm font-medium text-emerald-700">
                → {levelStats.level + 1}
              </span>
            </p>
            <div
              role="progressbar"
              aria-label={t('s1.owner_stats.level_progress')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(levelStats.progress * 100)}
              className="h-2 bg-emerald-100 rounded-full overflow-hidden my-3"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500"
                style={{ width: `${levelStats.progress * 100}%` }}
              />
            </div>
            <p className="text-xs text-emerald-800 break-words">
              {t('s1.owner_stats.xp_ratio', {
                current: formatXp(levelStats.xpInLevel),
                next: formatXp(levelStats.xpToNext),
              })}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
