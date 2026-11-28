import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Trophy,
  Medal,
  Crown,
  Award,
  Gift,
  Sparkles,
  Lock,
  ArrowUpRight,
  Mic,
  Radio,
  Flame,
  Star,
  Check,
  Film,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import {
  CAREER_HONOR_TIERS,
  CREATOR_HONOR_TIERS,
  competitionPath,
  honorTierMeta,
  isBroadcaster,
  isCoinScored,
  isVideoCreator,
  isVoiceRooms,
  rewardDetail,
  rewardName,
  safeArtwork,
} from './model';
import { BROADCASTERS_PATH, CHAMPIONSHIPS_HUB_PATH, CREATORS_PATH } from './ChampionshipPresentation';
import { useStoreRewardCatalog } from './useStoreRewardCatalog';
import { resolveRewardItem } from './RewardCatalogPicker';
import AvatarFrame from '../accessories/AvatarFrame';
import HonorTierBadgeIcon from './HonorTierBadgeIcon';

function HistoryRewardBadge({ reward, item, isAr }) {
  const [imgFailed, setImgFailed] = useState(false);
  const artSrc = safeArtwork(item?.image_url);

  useEffect(() => {
    setImgFailed(false);
  }, [artSrc]);

  const isFrame = reward?.kind === 'profile_frame' || item?.subtype === 'avatar_frame';
  const label = item?.localizedName || rewardName(reward, isAr);
  const detail = rewardDetail(reward, isAr);

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-zinc-900 px-2 py-0.5 font-semibold text-gray-700 dark:text-gray-200 border border-gray-200/70 dark:border-zinc-700">
      {artSrc && !imgFailed && (
        <span className="champ-history-reward-thumb" aria-hidden="true">
          {isFrame ? (
            <AvatarFrame item={{ ...item, image_url: artSrc }} compact>
              <span className="h-2.5 w-2.5 rounded-full bg-amber-300/60 dark:bg-amber-400/50" />
            </AvatarFrame>
          ) : (
            <img
              src={artSrc}
              alt=""
              loading="lazy"
              onError={() => setImgFailed(true)}
            />
          )}
        </span>
      )}
      <span>
        {label} · {detail}
      </span>
    </span>
  );
}

function formatCount(n, locale) {
  return Number(n || 0).toLocaleString(locale);
}

const HONOR_TONE_CLASSES = {
  bronze: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700/60',
  silver: 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800/80 dark:text-slate-100 dark:border-slate-600',
  emerald: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700/60',
  sapphire: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700/60',
  gold: 'bg-yellow-100 text-yellow-900 border-yellow-400 dark:bg-yellow-950/60 dark:text-yellow-200 dark:border-yellow-600/70',
  legend: 'bg-gradient-to-r from-amber-200 via-rose-200 to-purple-200 text-rose-950 border-rose-400 dark:from-amber-900/70 dark:via-rose-900/70 dark:to-purple-900/70 dark:text-amber-100 dark:border-rose-500/60',
};

const TRACK_CONFIG = {
  broadcaster: {
    tiers: CAREER_HONOR_TIERS,
    prefix: 's3.competitions.broadcasters',
    cabinetTitleKey: 's3.competitions.broadcasters.careerCabinetTitle',
    shortTagKey: 's3.competitions.carousel.broadcastersShortTag',
    path: BROADCASTERS_PATH,
    Icon: Radio,
    horizonKeys: {
      daily: 's3.competitions.broadcasters.horizonDaily',
      weekly: 's3.competitions.broadcasters.horizonWeekly',
      monthly: 's3.competitions.broadcasters.horizonMonthly',
      yearly: 's3.competitions.broadcasters.horizonYearly',
    },
    sectionClass: 'border-rose-200/80 dark:border-rose-500/30 bg-gradient-to-br from-rose-50/75 via-white to-amber-50/60 dark:from-zinc-900 dark:via-zinc-900 dark:to-rose-950/30',
    emblemClass: 'bg-gradient-to-br from-rose-600 via-orange-500 to-amber-400',
    linkClass: 'border-rose-300/70 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-zinc-800',
    trackBgClass: 'bg-rose-100 dark:bg-zinc-800',
    barClass: 'bg-gradient-to-r from-rose-500 via-orange-400 to-amber-400',
    dividerClass: 'border-rose-200/60 dark:border-zinc-800',
    activeBtnClass: 'border-rose-500 bg-rose-600 text-white shadow-sm',
    idleBtnHoverClass: 'hover:border-rose-300',
  },
  video_creator: {
    tiers: CREATOR_HONOR_TIERS,
    prefix: 's3.competitions.creators',
    cabinetTitleKey: 's3.competitions.creators.creatorCabinetTitle',
    shortTagKey: 's3.competitions.carousel.creatorsShortTag',
    path: CREATORS_PATH,
    Icon: Film,
    horizonKeys: {
      daily: 's3.competitions.creators.horizonDaily',
      weekly: 's3.competitions.creators.horizonWeekly',
      monthly: 's3.competitions.creators.horizonMonthly',
      yearly: 's3.competitions.creators.horizonYearly',
    },
    sectionClass: 'border-violet-200/80 dark:border-violet-500/35 bg-gradient-to-br from-violet-50/80 via-white to-amber-50/60 dark:from-zinc-900 dark:via-violet-950/25 dark:to-amber-950/20',
    emblemClass: 'bg-gradient-to-br from-violet-600 via-fuchsia-500 to-amber-400',
    linkClass: 'border-violet-300/70 dark:border-violet-500/40 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-zinc-800',
    trackBgClass: 'bg-violet-100 dark:bg-zinc-800',
    barClass: 'bg-gradient-to-r from-violet-600 via-fuchsia-500 to-amber-400',
    dividerClass: 'border-violet-200/60 dark:border-zinc-800',
    activeBtnClass: 'border-violet-500 bg-violet-600 text-white shadow-sm',
    idleBtnHoverClass: 'hover:border-violet-300',
  },
};

function CareerHonorCabinetCard({
  track,
  honor,
  isOwnProfile,
  savingTitle,
  titleSaved,
  onEquipTitle,
  locale,
  t,
}) {
  const cfg = TRACK_CONFIG[track] || TRACK_CONFIG.broadcaster;
  const TrackIcon = cfg.Icon;
  const [hasEmblemPng, setHasEmblemPng] = useState(false);
  const honorStars = Number(honor?.honor_stars || 0);
  const currentTier = Number(honor?.current_tier || 0);
  const selectedTitleTier = honor?.selected_title_tier != null ? Number(honor.selected_title_tier) : null;
  const equippedTier = Number(honor?.equipped_tier || selectedTitleTier || currentTier || 0);
  const equippedMeta = honorTierMeta(equippedTier, track);
  const currentMeta = honorTierMeta(currentTier, track);
  const nextMeta = currentTier < 6 ? honorTierMeta(currentTier + 1, track) : null;
  const nextTierStars = Number(honor?.next_tier_stars || nextMeta?.minStars || 250);
  const prevTierStars = currentMeta?.minStars || 0;
  const remainingStars = Math.max(0, nextTierStars - honorStars);
  const progressPct = currentTier >= 6
    ? 100
    : honorStars <= 0
      ? 0
      : Math.min(100, Math.max(6, Math.round(((honorStars - prevTierStars) / Math.max(1, nextTierStars - prevTierStars)) * 100)));
  const activeBadgeHorizon = honor?.active_badge_horizon;
  const activeBadgeRank = Number(honor?.active_badge_rank || 0);
  const activeBadgeMedal = activeBadgeRank === 1 ? '🥇' : activeBadgeRank === 2 ? '🥈' : '🥉';
  const unlockedTiers = cfg.tiers.filter(tierObj => tierObj.tier <= currentTier);
  const hasStreak = Number(honor?.current_daily_streak || 0) >= 2 || Number(honor?.current_weekly_streak || 0) >= 2;

  return (
    <section
      className={`rounded-3xl border p-4 sm:p-5 shadow-sm space-y-4 ${cfg.sectionClass}`}
      aria-label={t(cfg.cabinetTitleKey)}
      data-honor-track={track}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${hasEmblemPng ? 'bg-transparent' : `text-white shadow-md ${cfg.emblemClass}`}`}>
            <HonorTierBadgeIcon
              track={track}
              tier={equippedTier || currentTier}
              size={44}
              onResolvedChange={setHasEmblemPng}
              fallback={honor.eternal_legend ? <Crown className="h-6 w-6" /> : <TrackIcon className="h-6 w-6" />}
            />
            {hasStreak && (
              <span className="absolute -top-1.5 -end-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-amber-950 shadow">
                <Flame className="h-3 w-3" />
              </span>
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-gray-900 dark:text-white">
              {t(cfg.cabinetTitleKey)}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {equippedMeta && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${HONOR_TONE_CLASSES[equippedMeta.tone] || HONOR_TONE_CLASSES.bronze}`}
                >
                  <HonorTierBadgeIcon
                    track={track}
                    tier={equippedMeta.tier}
                    size={18}
                    fallback={honor.eternal_legend ? <Crown className="h-3.5 w-3.5" /> : <Award className="h-3.5 w-3.5" />}
                  />
                  <span>{t(equippedMeta.titleKey)}</span>
                </span>
              )}
              <span
                className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-300"
                dir="ltr"
              >
                <Star className="h-3 w-3" />
                <span>{formatCount(honorStars, locale)} {t(`${cfg.prefix}.honorStarsLabel`)}</span>
              </span>
              {activeBadgeHorizon && activeBadgeRank >= 1 && cfg.horizonKeys[activeBadgeHorizon] && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  <span aria-hidden="true">{activeBadgeMedal}</span>
                  <span>#{activeBadgeRank} · {t(cfg.horizonKeys[activeBadgeHorizon])}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        <Link
          to={cfg.path}
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border bg-white/80 dark:bg-zinc-800/80 px-3 py-1.5 text-xs font-bold ${cfg.linkClass}`}
        >
          <span>{t(cfg.shortTagKey)}</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Career Honor Progress Bar */}
      <div className="space-y-1.5">
        <div className={`h-2.5 w-full overflow-hidden rounded-full ${cfg.trackBgClass}`}>
          <div
            className={`h-full rounded-full transition-all duration-300 ${cfg.barClass}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <p className="text-xs font-semibold text-gray-600 dark:text-gray-300">
          {currentTier >= 6 || !nextMeta
            ? t(`${cfg.prefix}.tierMaxedHint`, { stars: formatCount(honorStars, locale) })
            : t(`${cfg.prefix}.tierProgressHint`, {
                stars: formatCount(honorStars, locale),
                remaining: formatCount(remainingStars, locale),
                nextTier: t(nextMeta.titleKey),
              })}
        </p>
      </div>

      {/* Wins & Streak Breakdown */}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex items-center gap-2 rounded-2xl border border-gray-200/80 dark:border-zinc-800 bg-white/75 dark:bg-zinc-900/70 px-3 py-2 text-xs font-semibold text-gray-700 dark:text-gray-200">
          <Trophy className="h-4 w-4 shrink-0 text-amber-500" />
          <span>
            {t(`${cfg.prefix}.winsBreakdown`, {
              daily: formatCount(honor.daily_wins, locale),
              weekly: formatCount(honor.weekly_wins, locale),
              monthly: formatCount(honor.monthly_wins, locale),
              yearly: formatCount(honor.yearly_wins, locale),
            })}
          </span>
        </div>
        <div className="flex items-center gap-2 rounded-2xl border border-gray-200/80 dark:border-zinc-800 bg-white/75 dark:bg-zinc-900/70 px-3 py-2 text-xs font-semibold text-gray-700 dark:text-gray-200">
          <Flame className="h-4 w-4 shrink-0 text-orange-500" />
          <span>
            {t(`${cfg.prefix}.streakSummary`, {
              daily: formatCount(honor.current_daily_streak, locale),
              weekly: formatCount(honor.current_weekly_streak, locale),
            })}
          </span>
        </div>
      </div>

      {/* Interactive Equipped Title Selector (Own Profile) */}
      {isOwnProfile && currentTier >= 1 && (
        <div className={`border-t pt-3 ${cfg.dividerClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="text-xs font-extrabold text-gray-800 dark:text-gray-200">
              {t(`${cfg.prefix}.equipTitleLabel`)}
            </span>
            {titleSaved && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                <Check className="h-3 w-3" />
                <span>{t(`${cfg.prefix}.titleSavedToast`)}</span>
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={savingTitle}
              onClick={() => onEquipTitle(track, null)}
              aria-pressed={selectedTitleTier === null}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition disabled:opacity-55 ${
                selectedTitleTier === null
                  ? cfg.activeBtnClass
                  : `border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-gray-700 dark:text-gray-200 ${cfg.idleBtnHoverClass}`
              }`}
            >
              {t(`${cfg.prefix}.equipAutoHighest`)}
            </button>
            {unlockedTiers.map(tierObj => {
              const selected = selectedTitleTier === tierObj.tier;
              return (
                <button
                  key={tierObj.tier}
                  type="button"
                  disabled={savingTitle}
                  onClick={() => onEquipTitle(track, tierObj.tier)}
                  aria-pressed={selected}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition disabled:opacity-55 ${
                    selected
                      ? cfg.activeBtnClass
                      : `border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-gray-700 dark:text-gray-200 ${cfg.idleBtnHoverClass}`
                  }`}
                >
                  <HonorTierBadgeIcon
                    track={track}
                    tier={tierObj.tier}
                    size={16}
                    fallback={null}
                  />
                  <span>{t(tierObj.titleKey)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

export default function ProfileChampionshipAchievements({
  userId,
  isOwnProfile = false,
  hiddenByPrivacy = false,
}) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const liveCatalog = useStoreRewardCatalog([]);

  const [loading, setLoading] = useState(Boolean(userId) && !hiddenByPrivacy);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [savingByTrack, setSavingByTrack] = useState({ broadcaster: false, video_creator: false });
  const [savedByTrack, setSavedByTrack] = useState({ broadcaster: false, video_creator: false });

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

  useEffect(() => {
    if (!savedByTrack.broadcaster) return undefined;
    const timer = setTimeout(() => setSavedByTrack(prev => ({ ...prev, broadcaster: false })), 3200);
    return () => clearTimeout(timer);
  }, [savedByTrack.broadcaster]);

  useEffect(() => {
    if (!savedByTrack.video_creator) return undefined;
    const timer = setTimeout(() => setSavedByTrack(prev => ({ ...prev, video_creator: false })), 3200);
    return () => clearTimeout(timer);
  }, [savedByTrack.video_creator]);

  const handleEquipTitle = async (track, nextTier) => {
    if (!isOwnProfile || savingByTrack[track]) return;
    setSavingByTrack(prev => ({ ...prev, [track]: true }));
    setSavedByTrack(prev => ({ ...prev, [track]: false }));
    try {
      const { data: updated, error: rpcErr } = await supabase.rpc('set_equipped_championship_title', {
        p_track: track,
        p_tier: nextTier,
      });
      if (rpcErr) throw rpcErr;
      setData(prev => {
        if (!prev) return prev;
        const honors = Array.isArray(prev.career_honors) ? prev.career_honors : [];
        return {
          ...prev,
          career_honors: honors.map(h => (
            h.track === track
              ? {
                  ...h,
                  selected_title_tier: updated?.selected_title_tier ?? nextTier,
                  equipped_tier: updated?.equipped_tier ?? (nextTier ?? h.current_tier),
                }
              : h
          )),
        };
      });
      setSavedByTrack(prev => ({ ...prev, [track]: true }));
    } catch {
      // Keep current title intact when save fails.
    } finally {
      setSavingByTrack(prev => ({ ...prev, [track]: false }));
    }
  };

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
  const broadcasterHonor = (data?.career_honors || []).find(h => h.track === 'broadcaster') || null;
  const creatorHonor = (data?.career_honors || []).find(h => h.track === 'video_creator') || null;

  if (error || (achievements.length === 0 && !broadcasterHonor && !creatorHonor)) {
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
      {/* Dual-Track Career Honors Cabinet: Live Broadcaster & Video Creator */}
      {broadcasterHonor && (
        <CareerHonorCabinetCard
          track="broadcaster"
          honor={broadcasterHonor}
          isOwnProfile={isOwnProfile}
          savingTitle={savingByTrack.broadcaster}
          titleSaved={savedByTrack.broadcaster}
          onEquipTitle={handleEquipTitle}
          locale={locale}
          t={t}
        />
      )}
      {creatorHonor && (
        <CareerHonorCabinetCard
          track="video_creator"
          honor={creatorHonor}
          isOwnProfile={isOwnProfile}
          savingTitle={savingByTrack.video_creator}
          titleSaved={savedByTrack.video_creator}
          onEquipTitle={handleEquipTitle}
          locale={locale}
          t={t}
        />
      )}

      {/* Totals Summary Strip */}
      {achievements.length > 0 && (
        <>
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
              const creator = isVideoCreator(item) || item.mode === 'creator';
              const broadcaster = !creator && (isBroadcaster(item) || item.mode === 'broadcaster');
              const voiceRooms = !creator && !broadcaster && (isVoiceRooms(item) || item.mode === 'room');
              const coinScored = !voiceRooms && !broadcaster && !creator && isCoinScored(item);
              const roleLabel = creator
                ? t('s3.competitions.carousel.creatorsShortTag')
                : broadcaster
                  ? t('s3.competitions.carousel.broadcastersShortTag')
                  : voiceRooms
                    ? t('s3.competitions.carousel.voiceRoomsShortTag')
                    : item.mode === 'sender'
                      ? t('s3.competitions.tabs.senders')
                      : t('s3.competitions.tabs.receivers');

              return (
                <article
                  key={item.id}
                  className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 shadow-sm ${
                    creator
                      ? 'border-violet-200/80 dark:border-violet-500/30 bg-gradient-to-br from-violet-50/65 via-white to-amber-50/45 dark:from-zinc-900 dark:via-violet-950/20 dark:to-amber-950/15'
                      : broadcaster
                        ? 'border-rose-200/80 dark:border-rose-500/25 bg-gradient-to-br from-rose-50/65 via-white to-orange-50/40 dark:from-zinc-900 dark:via-zinc-900 dark:to-rose-950/20'
                        : voiceRooms
                          ? 'border-emerald-200/80 dark:border-emerald-500/25 bg-gradient-to-br from-emerald-50/60 via-white to-amber-50/40 dark:from-zinc-900 dark:via-zinc-900 dark:to-emerald-950/20'
                          : 'border-amber-200/80 dark:border-amber-500/25 bg-gradient-to-br from-amber-50/60 via-white to-white dark:from-zinc-900 dark:via-zinc-900 dark:to-amber-950/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border p-1.5 ${
                          creator && !giftSrc
                            ? 'bg-violet-100/90 dark:bg-violet-500/15 border-violet-300/50'
                            : broadcaster && !giftSrc
                              ? 'bg-rose-100/90 dark:bg-rose-500/15 border-rose-300/50'
                              : voiceRooms && !giftSrc
                                ? 'bg-emerald-100/90 dark:bg-emerald-500/15 border-emerald-300/50'
                                : coinScored && !giftSrc
                                  ? 'bg-purple-100/90 dark:bg-purple-500/15 border-purple-300/50'
                                  : 'bg-amber-100/80 dark:bg-amber-500/15 border-amber-300/40'
                        }`}
                      >
                        {giftSrc ? (
                          <img src={giftSrc} alt="" className="h-full w-full object-contain" />
                        ) : creator ? (
                          <Film className="h-6 w-6 text-violet-600 dark:text-violet-300" />
                        ) : broadcaster ? (
                          <Radio className="h-6 w-6 text-rose-600 dark:text-rose-300" />
                        ) : voiceRooms ? (
                          <Mic className="h-6 w-6 text-emerald-600 dark:text-emerald-300" />
                        ) : coinScored ? (
                          <Crown className="h-6 w-6 text-purple-600 dark:text-purple-300" />
                        ) : (
                          <Trophy className="h-6 w-6 text-amber-600 dark:text-amber-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        {creator ? (
                          <Link
                            to={CREATORS_PATH}
                            className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-500/25"
                          >
                            <Film className="h-3 w-3" />
                            <span>{roleLabel}</span>
                          </Link>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                              broadcaster
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : voiceRooms
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            <Sparkles className="h-3 w-3" />
                            {roleLabel}
                          </span>
                        )}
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
        </>
      )}

      {/* Recent Championship Reward History */}
      {history.length > 0 && (
        <section className="rounded-2xl border border-gray-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 shadow-sm">
          <h4 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-gray-900 dark:text-white">
            <Gift className="h-4 w-4 text-amber-500" />
            <span>{t('s3.competitions.achievements.recentHistory')}</span>
          </h4>
          <ul className="space-y-2">
            {history.slice(0, 5).map((entry, idx) => {
              const creatorEntry = isVideoCreator(entry) || entry.mode === 'creator';
              return (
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
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-gray-500 dark:text-gray-400">
                      <span>#{entry.rank} ·</span>
                      {creatorEntry ? (
                        <Link
                          to={CREATORS_PATH}
                          className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-500/25"
                        >
                          <Film className="h-3 w-3" />
                          <span>{t('s3.competitions.carousel.creatorsShortTag')}</span>
                        </Link>
                      ) : (
                        <span>
                          {entry.mode === 'broadcaster'
                            ? t('s3.competitions.carousel.broadcastersShortTag')
                            : entry.mode === 'room'
                              ? t('s3.competitions.carousel.voiceRoomsShortTag')
                              : entry.mode === 'sender'
                                ? t('s3.competitions.tabs.senders')
                                : t('s3.competitions.tabs.receivers')}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(entry.rewards || []).slice(0, 3).map((r, rIdx) => (
                      <HistoryRewardBadge
                        key={rIdx}
                        reward={r}
                        item={r?.item_id ? resolveRewardItem(r, liveCatalog) : null}
                        isAr={isAr}
                      />
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
