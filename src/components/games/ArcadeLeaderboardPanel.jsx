import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Gift,
  Loader2,
  Trophy,
  X,
} from 'lucide-react';
import {
  fetchArcadeHonorAndRewards,
  fetchGamesArcadeLeaderboard,
} from '@/lib/gamesArcadeService';

const FALLBACK_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="48" fill="#1e293b"/><circle cx="48" cy="38" r="16" fill="#475569"/><path d="M18 84c6-16 20-24 30-24s24 8 30 24" fill="#475569"/></svg>'
  );

export default function ArcadeLeaderboardPanel({
  compact = false,
  onBack = null,
  backLabel = '',
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = (i18n.resolvedLanguage || i18n.language || 'ar').toLowerCase().startsWith('ar');

  const [period, setPeriod] = useState('7d');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [honorData, setHonorData] = useState({
    settings: { rank_rewards: [] },
    honor_podium: [],
    latest_distribution: null,
  });
  const [showHonorRewards, setShowHonorRewards] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);

    fetchGamesArcadeLeaderboard(period, compact ? 15 : 25)
      .then((data) => {
        if (!cancelled) {
          setRows(Array.isArray(data) ? data : []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRows([]);
          setLoadError(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [period, compact]);

  useEffect(() => {
    let cancelled = false;
    fetchArcadeHonorAndRewards()
      .then((data) => {
        if (!cancelled && data) {
          setHonorData(data);
        }
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const rewardsHint = t('phase10.arcade.rewardsIconHint', {
    defaultValue: 'جوائز لوحة الشرف الأسبوعية',
  });

  const bannerTitle = isAr
    ? honorData?.settings?.banner_title_ar ||
      honorData?.settings?.banner_title_en ||
      rewardsHint
    : honorData?.settings?.banner_title_en ||
      honorData?.settings?.banner_title_ar ||
      rewardsHint;

  const periodOptions = [
    { id: '24h', label: t('s2.chatGifts.period24h') },
    { id: '7d', label: t('s2.chatGifts.period7d') },
    { id: 'all', label: t('s2.chatGifts.periodAll') },
  ];

  const honorTriggerButton = (
    <button
      type="button"
      data-testid="honor-rewards-trigger"
      onClick={() => setShowHonorRewards((v) => !v)}
      aria-expanded={showHonorRewards}
      title={rewardsHint}
      aria-label={rewardsHint}
      className={`inline-flex items-center justify-center rounded-xl border transition shrink-0 ${
        showHonorRewards
          ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.45)]'
          : 'bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border-amber-400/35'
      } ${compact ? 'w-7 h-7' : 'w-9 h-9'}`}
    >
      <Award className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
    </button>
  );

  return (
    <section
      data-testid="arcade-leaderboard"
      dir={isRtl ? 'rtl' : 'ltr'}
      className={
        compact
          ? 'space-y-2.5'
          : 'rounded-3xl bg-white/5 border border-white/10 p-4 sm:p-6 space-y-4'
      }
    >
      {/* Banner Header */}
      <div
        className={
          compact
            ? 'space-y-2'
            : 'flex flex-wrap items-center justify-between gap-3'
        }
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {typeof onBack === 'function' ? (
              <button
                type="button"
                onClick={onBack}
                className={`inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold transition shrink-0 ${
                  compact ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
                }`}
              >
                {isRtl ? (
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{backLabel || t('common.back')}</span>
              </button>
            ) : null}

            <div className="flex items-center gap-1.5 min-w-0">
              <Trophy
                className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} text-amber-400 shrink-0`}
              />
              <h2
                className={`${
                  compact ? 'text-xs' : 'text-base sm:text-lg'
                } font-black text-white truncate`}
              >
                {t('phase10.arcade.globalLeaderboardTitle', {
                  defaultValue: 'الليدربورد العام لألعاب فامو',
                })}
              </h2>
            </div>
          </div>

          {compact ? honorTriggerButton : null}
        </div>

        <div className="flex items-center gap-2">
          <div
            className={
              compact
                ? 'grid grid-cols-3 w-full rounded-xl bg-black/35 border border-white/10 p-0.5'
                : 'inline-flex rounded-xl bg-black/30 border border-white/10 p-1'
            }
          >
            {periodOptions.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`rounded-lg font-bold transition truncate ${
                  compact ? 'px-1.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
                } ${
                  period === p.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {!compact ? honorTriggerButton : null}
        </div>
      </div>

      {/* Honor Podium & Weekly Rewards Card (opened from banner icon) */}
      {showHonorRewards ? (
        <div
          data-testid="arcade-honor-podium"
          className={`rounded-2xl bg-gradient-to-br from-amber-500/15 via-slate-900/95 to-indigo-500/15 border border-amber-400/35 space-y-3 ${
            compact ? 'p-2.5' : 'p-4'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-400 shrink-0" />
                <h3
                  className={`${
                    compact ? 'text-xs' : 'text-sm sm:text-base'
                  } font-black text-white leading-snug`}
                >
                  {bannerTitle}
                </h3>
              </div>
              <div className="text-[11px] font-bold text-amber-200/80 mt-0.5">
                {t('phase10.arcade.rewardsNote', {
                  defaultValue: 'شارات مؤقتة + هدايا حقيبة لأوائل الترتيب',
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowHonorRewards(false)}
              aria-label={t('common.close')}
              className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            className={
              compact ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 sm:grid-cols-3 gap-3'
            }
          >
            {[1, 2, 3].map((rankNum) => {
              const podiumWinner = (honorData?.honor_podium || []).find(
                (p) => Number(p.rank) === rankNum
              );
              const tierCfg = (honorData?.settings?.rank_rewards || []).find(
                (r) => Number(r.rank) === rankNum
              );

              const winnerContent = podiumWinner ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={podiumWinner.avatar_url || FALLBACK_AVATAR}
                    alt={podiumWinner.name}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_AVATAR;
                    }}
                    className={`${
                      compact ? 'w-8 h-8' : 'w-10 h-10'
                    } rounded-full object-cover border-2 border-amber-300 shrink-0`}
                  />
                  <div className="min-w-0">
                    <div
                      className={`${
                        compact ? 'text-xs' : 'text-sm'
                      } font-black text-white truncate`}
                    >
                      {podiumWinner.name}
                    </div>
                    <div className="text-[11px] text-white/60" dir="ltr">
                      {podiumWinner.wins_count} W • 🪙{' '}
                      {Number(podiumWinner.coins_won || 0).toLocaleString()}
                    </div>
                  </div>
                </div>
              ) : null;

              return (
                <div
                  key={rankNum}
                  className={`rounded-2xl border space-y-2 ${
                    compact ? 'p-2.5' : 'p-3.5'
                  } ${
                    rankNum === 1
                      ? 'bg-amber-500/15 border-amber-400/50'
                      : rankNum === 2
                        ? 'bg-slate-200/10 border-slate-300/35'
                        : 'bg-orange-500/10 border-orange-400/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-black text-amber-200">
                      {rankNum === 1 ? '🥇 #1' : rankNum === 2 ? '🥈 #2' : '🥉 #3'}
                    </span>
                    {podiumWinner ? (
                      <span className="text-xs font-black text-emerald-300" dir="ltr">
                        {Number(podiumWinner.arcade_points || 0).toLocaleString()} pts
                      </span>
                    ) : null}
                  </div>

                  {podiumWinner ? (
                    !compact && podiumWinner.profile_id ? (
                      <Link
                        to={`/user/${podiumWinner.profile_id}`}
                        className="block hover:opacity-90 transition"
                      >
                        {winnerContent}
                      </Link>
                    ) : (
                      winnerContent
                    )
                  ) : (
                    <div className="text-xs text-white/50 py-1.5">
                      {t('phase10.arcade.openPodiumSlot', {
                        defaultValue: 'المركز متاح — تنافس هذا الأسبوع!',
                      })}
                    </div>
                  )}

                  {tierCfg && (tierCfg.badge_item_code || tierCfg.gift_id) ? (
                    <div className="rounded-xl bg-black/30 border border-white/10 p-2 space-y-1 text-[11px]">
                      {tierCfg.badge_item_code ? (
                        <div className="flex items-center gap-1.5 text-amber-200 font-bold">
                          <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="truncate">
                            {isAr
                              ? tierCfg.badge_name_ar ||
                                tierCfg.badge_name_en ||
                                tierCfg.badge_item_code
                              : tierCfg.badge_name_en ||
                                tierCfg.badge_name_ar ||
                                tierCfg.badge_item_code}
                          </span>
                          <span className="ms-auto text-white/60 shrink-0" dir="ltr">
                            {tierCfg.badge_days}d
                          </span>
                        </div>
                      ) : null}

                      {tierCfg.gift_id ? (
                        <div className="flex items-center gap-1.5 text-rose-200 font-bold">
                          <Gift className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          <span className="truncate">
                            {isAr
                              ? tierCfg.gift_name_ar ||
                                tierCfg.gift_name_en ||
                                tierCfg.gift_code
                              : tierCfg.gift_name_en ||
                                tierCfg.gift_name_ar ||
                                tierCfg.gift_code}
                          </span>
                          <span className="ms-auto text-white/60 shrink-0" dir="ltr">
                            ×{tierCfg.gift_qty}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Leaderboard List */}
      {loading ? (
        <div className="py-8 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
        </div>
      ) : loadError ? (
        <div className="py-8 text-center text-xs sm:text-sm text-rose-200/80">
          {t('s2.chatGifts.leaderboardLoadFailed')}
        </div>
      ) : rows.length === 0 ? (
        <div className="py-8 text-center text-xs sm:text-sm text-white/55">
          {t('s2.chatGifts.noRankingsYet')}
        </div>
      ) : (
        <div className="divide-y divide-white/10">
          {rows.map((row) => {
            const rowKey = row.user_id || row.rank;
            const rowClass = `${
              compact
                ? 'py-2 px-1.5 gap-2'
                : 'py-2.5 px-2 gap-3 hover:bg-white/5 rounded-xl transition'
            } flex items-center justify-between`;

            const rowContent = (
              <>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`${
                      compact ? 'w-6 text-xs' : 'w-7 text-sm'
                    } text-center font-black text-amber-300 shrink-0`}
                    dir="ltr"
                  >
                    #{row.rank}
                  </span>
                  <img
                    src={row.avatar_url || FALLBACK_AVATAR}
                    alt={row.name}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_AVATAR;
                    }}
                    className={`${
                      compact ? 'w-7 h-7' : 'w-9 h-9'
                    } rounded-full object-cover border border-white/20 shrink-0`}
                  />
                  <div className="min-w-0">
                    <div
                      className={`${
                        compact ? 'text-xs' : 'text-sm'
                      } font-bold text-white truncate`}
                    >
                      {row.name}
                    </div>
                    <div
                      className={`${
                        compact ? 'text-[10px]' : 'text-[11px]'
                      } text-white/55`}
                      dir="ltr"
                    >
                      {row.wins_count} W • {row.rounds_played} rounds
                    </div>
                  </div>
                </div>

                <div className="text-end shrink-0" dir="ltr">
                  <div
                    className={`${
                      compact ? 'text-xs' : 'text-sm'
                    } font-black text-amber-300`}
                  >
                    {Number(row.arcade_points || 0).toLocaleString()} pts
                  </div>
                  <div
                    className={`${
                      compact ? 'text-[10px]' : 'text-[11px]'
                    } text-emerald-300 font-bold`}
                  >
                    🪙 {Number(row.coins_won || 0).toLocaleString()}
                  </div>
                </div>
              </>
            );

            if (!compact && row.profile_id) {
              return (
                <Link
                  key={rowKey}
                  to={`/user/${row.profile_id}`}
                  className={rowClass}
                >
                  {rowContent}
                </Link>
              );
            }

            return (
              <div key={rowKey} className={rowClass}>
                {rowContent}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
