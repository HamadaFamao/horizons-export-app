import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Trophy, Medal, Crown, Award, Gift, Sparkles, Lock, ArrowUpRight, Mic } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { competitionPath, isCoinScored, isVoiceRooms, rewardDetail, rewardName, safeArtwork } from './model';
import { CHAMPIONSHIPS_HUB_PATH } from './ChampionshipPresentation';

function formatCount(n, locale) {
  return Number(n || 0).toLocaleString(locale);
}

export default function ProfileChampionshipAchievements({
  userId,
  isOwnProfile = false,
  hiddenByPrivacy = false,
}) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

  const [loading, setLoading] = useState(Boolean(userId) && !hiddenByPrivacy);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    if (!userId || hiddenByPrivacy) {
      setLoading(false);
      setData(null);
      return () => { active = false; };
    }
    setLoading(true);
    setError(false);

    supabase
      .rpc('get_user_championship_achievements', { p_user_id: userId })
      .then(({ data: res, error: err }) => {
        if (!active) return;
        if (err) {
          setError(true);
          setData(null);
        } else {
          setData(res || null);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setLoading(false);
      });

    return () => { active = false; };
  }, [userId, hiddenByPrivacy]);

  if (hiddenByPrivacy || (data && data.visible === false && !isOwnProfile)) {
    return (
      <div className="rounded-3xl border border-gray-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center shadow-sm">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 dark:bg-zinc-800">
          <Lock className="h-6 w-6 text-gray-500 dark:text-gray-400" />
        </div>
        <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
          {t('s3.competitions.achievements.privateTitle')}
        </h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {t('s3.competitions.achievements.privateBody')}
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {[1, 2].map(n => (
          <div
            key={n}
            className="h-28 animate-pulse rounded-2xl border border-gray-100 dark:border-zinc-800 bg-gray-100/70 dark:bg-zinc-800/60"
          />
        ))}
      </div>
    );
  }

  const achievements = data?.achievements || [];
  const totals = data?.totals || {
    total_wins: 0,
    gold_count: 0,
    silver_count: 0,
    bronze_count: 0,
    top10_count: 0,
  };
  const history = data?.history || [];

  if (error || achievements.length === 0) {
    return (
      <div className="rounded-3xl border border-gray-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 dark:bg-amber-950/50">
          <Trophy className="h-8 w-8 text-amber-500" />
        </div>
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
          {t('s3.competitions.achievements.emptyTitle')}
        </h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-gray-500 dark:text-gray-400">
          {isOwnProfile
            ? t('s3.competitions.achievements.emptyOwnerBody')
            : t('s3.competitions.achievements.emptyVisitorBody')}
        </p>
        <Link
          to={CHAMPIONSHIPS_HUB_PATH}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-bold text-black transition hover:bg-amber-400"
        >
          <span>{t('s3.competitions.achievements.exploreCta')}</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Totals Summary Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-amber-200/70 dark:border-amber-800/50 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-center">
          <div className="flex items-center justify-center gap-1 text-amber-600 dark:text-amber-400">
            <Trophy className="h-4 w-4" />
            <span className="text-xs font-bold">{t('s3.competitions.achievements.totalWins')}</span>
          </div>
          <p className="mt-1 text-xl font-extrabold text-gray-900 dark:text-white" dir="ltr">
            {formatCount(totals.total_wins, locale)}
          </p>
        </div>

        <div className="rounded-2xl border border-yellow-200/70 dark:border-yellow-800/50 bg-yellow-50/60 dark:bg-yellow-950/25 p-3 text-center">
          <div className="flex items-center justify-center gap-1 text-yellow-700 dark:text-yellow-400">
            <Crown className="h-4 w-4" />
            <span className="text-xs font-bold">{t('s3.competitions.achievements.goldCount')}</span>
          </div>
          <p className="mt-1 text-xl font-extrabold text-gray-900 dark:text-white" dir="ltr">
            {formatCount(totals.gold_count, locale)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 text-center">
          <div className="flex items-center justify-center gap-1 text-slate-600 dark:text-slate-300">
            <Medal className="h-4 w-4" />
            <span className="text-xs font-bold">{t('s3.competitions.achievements.podiumCount')}</span>
          </div>
          <p className="mt-1 text-xl font-extrabold text-gray-900 dark:text-white" dir="ltr">
            {formatCount(
              Number(totals.gold_count || 0) + Number(totals.silver_count || 0) + Number(totals.bronze_count || 0),
              locale
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-sky-200/70 dark:border-sky-800/50 bg-sky-50/60 dark:bg-sky-950/25 p-3 text-center">
          <div className="flex items-center justify-center gap-1 text-sky-700 dark:text-sky-400">
            <Award className="h-4 w-4" />
            <span className="text-xs font-bold">{t('s3.competitions.achievements.topTenCount')}</span>
          </div>
          <p className="mt-1 text-xl font-extrabold text-gray-900 dark:text-white" dir="ltr">
            {formatCount(totals.top10_count, locale)}
          </p>
        </div>
      </div>

      {/* Achievement Trophy Cards */}
      <div className="grid gap-3 sm:grid-cols-2">
        {achievements.map(item => {
          const badgeTitle = isAr ? (item.title_ar || item.title_en) : (item.title_en || item.title_ar);
          const gift = item.last_gift_snapshot || {};
          const giftSrc = safeArtwork(gift.icon_url);
          const voiceRooms = isVoiceRooms(item) || item.mode === 'room';
          const coinScored = !voiceRooms && isCoinScored(item);
          const roleLabel = voiceRooms
            ? t('s3.competitions.carousel.voiceRoomsShortTag')
            : item.mode === 'sender'
              ? t('s3.competitions.tabs.senders')
              : t('s3.competitions.tabs.receivers');

          return (
            <article
              key={item.id}
              className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 shadow-sm ${
                voiceRooms
                  ? 'border-emerald-200/80 dark:border-emerald-500/25 bg-gradient-to-br from-emerald-50/60 via-white to-amber-50/40 dark:from-zinc-900 dark:via-zinc-900 dark:to-emerald-950/20'
                  : 'border-amber-200/80 dark:border-amber-500/25 bg-gradient-to-br from-amber-50/60 via-white to-white dark:from-zinc-900 dark:via-zinc-900 dark:to-amber-950/20'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border p-1.5 ${
                      voiceRooms && !giftSrc
                        ? 'bg-emerald-100/90 dark:bg-emerald-500/15 border-emerald-300/50'
                        : coinScored && !giftSrc
                          ? 'bg-purple-100/90 dark:bg-purple-500/15 border-purple-300/50'
                          : 'bg-amber-100/80 dark:bg-amber-500/15 border-amber-300/40'
                    }`}
                  >
                    {giftSrc ? (
                      <img src={giftSrc} alt="" className="h-full w-full object-contain" />
                    ) : voiceRooms ? (
                      <Mic className="h-6 w-6 text-emerald-600 dark:text-emerald-300" />
                    ) : coinScored ? (
                      <Crown className="h-6 w-6 text-purple-600 dark:text-purple-300" />
                    ) : (
                      <Trophy className="h-6 w-6 text-amber-600 dark:text-amber-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        voiceRooms
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      {roleLabel}
                    </span>
                    <h3 className="mt-1 truncate text-sm font-extrabold text-gray-900 dark:text-white">
                      {badgeTitle}
                    </h3>
                  </div>
                </div>

                {/* Repeated Win Counter Pill */}
                <span
                  className="shrink-0 rounded-full bg-gray-900 dark:bg-amber-400 px-2.5 py-1 text-xs font-black text-white dark:text-black"
                  dir="ltr"
                  title={t('s3.competitions.achievements.timesWonTooltip', { count: item.win_count })}
                >
                  ×{formatCount(item.win_count, locale)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                <span className="rounded-full bg-gray-100 dark:bg-zinc-800 px-2.5 py-1 font-semibold">
                  {t('s3.competitions.achievements.bestRank', { rank: item.best_rank })}
                </span>
                {item.gold_count > 0 && (
                  <span className="rounded-full bg-yellow-100 dark:bg-yellow-900/40 px-2.5 py-1 font-semibold text-yellow-800 dark:text-yellow-300">
                    🥇 ×{item.gold_count}
                  </span>
                )}
                {item.silver_count > 0 && (
                  <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-semibold text-slate-700 dark:text-slate-300">
                    🥈 ×{item.silver_count}
                  </span>
                )}
                {item.bronze_count > 0 && (
                  <span className="rounded-full bg-orange-100 dark:bg-orange-950/40 px-2.5 py-1 font-semibold text-orange-800 dark:text-orange-300">
                    🥉 ×{item.bronze_count}
                  </span>
                )}
              </div>

              {item.last_competition_id && (
                <div className="flex items-center justify-between gap-2 border-t border-gray-100 dark:border-zinc-800 pt-2.5 text-xs">
                  <span className="truncate text-gray-500 dark:text-gray-400">
                    {item.last_cycle_title || ''}
                  </span>
                  <Link
                    to={competitionPath(item.last_competition_id)}
                    className="inline-flex shrink-0 items-center gap-1 font-bold text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    <span>{t('s3.competitions.achievements.viewCycle')}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Recent Championship Reward History */}
      {history.length > 0 && (
        <section className="rounded-2xl border border-gray-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 shadow-sm">
          <h4 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-gray-900 dark:text-white">
            <Gift className="h-4 w-4 text-amber-500" />
            <span>{t('s3.competitions.achievements.recentHistory')}</span>
          </h4>
          <ul className="space-y-2">
            {history.slice(0, 5).map((entry, idx) => (
              <li
                key={`${entry.competition_id}-${entry.mode}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-gray-50/80 dark:bg-zinc-800/60 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <Link
                    to={competitionPath(entry.competition_id)}
                    className="font-bold text-gray-900 dark:text-gray-100 hover:underline"
                  >
                    {entry.cycle_title}
                  </Link>
                  <p className="mt-0.5 text-gray-500 dark:text-gray-400">
                    #{entry.rank} ·{' '}
                    {entry.mode === 'room'
                      ? t('s3.competitions.carousel.voiceRoomsShortTag')
                      : entry.mode === 'sender'
                        ? t('s3.competitions.tabs.senders')
                        : t('s3.competitions.tabs.receivers')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(entry.rewards || []).slice(0, 3).map((r, rIdx) => (
                    <span
                      key={rIdx}
                      className="rounded-full bg-white dark:bg-zinc-900 px-2 py-0.5 font-semibold text-gray-700 dark:text-gray-200 border border-gray-200/70 dark:border-zinc-700"
                    >
                      {rewardName(r, isAr)} · {rewardDetail(r, isAr)}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
