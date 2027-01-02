import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Crown,
  Gift,
  Loader2,
  Radio,
  RefreshCw,
  ShieldCheck,
  Swords,
  Timer,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { fetchBroadcasterHonorsMap } from '@/features/competitions/useBroadcasterHonors';
import {
  fetchLiveBroadcastLeaderboard,
  formatLiveDuration,
  getLeaderboardProfilePath,
  getLiveWatchPath,
  normalizeLeaderboardPeriod,
  normalizeLeaderboardTab,
} from '@/lib/liveLeaderboardService';

const DEFAULT_FALLBACK_AVATAR = '/default-avatar.svg';

const TAB_CONFIG = [
  { id: 'hosts', icon: '👑', labelKey: 'liveLeaderboard.tabHosts', defaultLabel: 'Hosts' },
  { id: 'pk', icon: '⚔️', labelKey: 'liveLeaderboard.tabPk', defaultLabel: 'PK' },
  { id: 'supporters', icon: '💎', labelKey: 'liveLeaderboard.tabSupporters', defaultLabel: 'Supporters' },
  { id: 'active', icon: '⏱️', labelKey: 'liveLeaderboard.tabActive', defaultLabel: 'Active' },
];

const PERIOD_CONFIG = [
  { id: 'daily', icon: '⚡', labelKey: 'liveLeaderboard.periodDaily', defaultLabel: 'Today' },
  { id: 'weekly', icon: '🔥', labelKey: 'liveLeaderboard.periodWeekly', defaultLabel: 'Week' },
  { id: 'monthly', icon: '🌟', labelKey: 'liveLeaderboard.periodMonthly', defaultLabel: 'Month' },
];

function getHonorBadgeLabel(honor, isAr) {
  if (!honor || typeof honor !== 'object') return null;
  const tier = Number(honor.current_tier || 0);
  if (tier >= 5) return isAr ? 'أسطورة البث' : 'Legend';
  if (tier === 4) return isAr ? 'نجم مميز' : 'Elite';
  if (tier === 3) return isAr ? 'مذيع متألق' : 'Star';
  if (honor.active_badge_horizon) {
    const h = String(honor.active_badge_horizon).toLowerCase();
    if (h === 'monthly') return isAr ? 'بطل الشهر' : 'Monthly Hero';
    if (h === 'weekly') return isAr ? 'بطل الأسبوع' : 'Weekly Hero';
    if (h === 'daily') return isAr ? 'نجم اليوم' : 'Daily Star';
  }
  return null;
}

export default function LiveLeaderboardPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

  const tab = normalizeLeaderboardTab(searchParams.get('tab'));
  const period = normalizeLeaderboardPeriod(searchParams.get('period'));

  const [payload, setPayload] = useState({
    entries: [],
    my_rank: null,
    live_now_count: 0,
    total_ranked: 0,
  });
  const [honorsMap, setHonorsMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const requestSeqRef = useRef(0);

  const setTab = (nextTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', normalizeLeaderboardTab(nextTab));
    setSearchParams(next, { replace: true });
  };

  const setPeriod = (nextPeriod) => {
    const next = new URLSearchParams(searchParams);
    next.set('period', normalizeLeaderboardPeriod(nextPeriod));
    setSearchParams(next, { replace: true });
  };

  const loadLeaderboard = useCallback(
    async ({ silent = false } = {}) => {
      const seq = ++requestSeqRef.current;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const res = await fetchLiveBroadcastLeaderboard({ tab, period, limit: 50 });
        if (seq !== requestSeqRef.current) return;
        setPayload(res);

        const userIds = res.entries.map((entry) => entry.user_id).filter(Boolean);
        if (userIds.length > 0) {
          fetchBroadcasterHonorsMap(userIds).then((map) => {
            if (seq === requestSeqRef.current) {
              setHonorsMap(map);
            }
          });
        } else {
          setHonorsMap({});
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        console.error('[LiveLeaderboardPage] load error:', err);
        setPayload({ entries: [], my_rank: null, live_now_count: 0, total_ranked: 0 });
        setHonorsMap({});
        setError(t('liveLeaderboard.loadFailed', { defaultValue: 'Could not load rankings right now.' }));
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [tab, period, t]
  );

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  const entries = payload.entries || [];
  const topThree = entries.slice(0, 3);
  const standings = entries.slice(3, 50);

  const podiumOrder = useMemo(
    () => [topThree[1] || null, topThree[0] || null, topThree[2] || null],
    [topThree]
  );

  const formatScore = useCallback(
    (entry) => {
      const raw = Number(entry?.score || 0);
      if (tab === 'hosts') {
        return {
          icon: '💎',
          value: raw.toLocaleString(locale),
        };
      }
      if (tab === 'pk') {
        return {
          icon: '🏆',
          value: `${raw.toLocaleString(locale)} ${t('liveLeaderboard.winsUnit', { defaultValue: 'W' })}`,
        };
      }
      if (tab === 'supporters') {
        return {
          icon: '🪙',
          value: raw.toLocaleString(locale),
        };
      }
      return {
        icon: '⏱️',
        value: formatLiveDuration(raw, isAr),
      };
    },
    [tab, locale, isAr, t]
  );

  const formatSecondary = useCallback(
    (entry) => {
      if (tab === 'hosts') {
        const count = Number(entry?.gifts_count || 0);
        return count > 0
          ? t('liveLeaderboard.giftsCount', { count, defaultValue: '{{count}} gifts' })
          : '';
      }
      if (tab === 'pk') {
        const streak = Number(entry?.pk_win_streak || 0);
        const pts = Number(entry?.pk_points || 0);
        const parts = [];
        if (streak > 1) {
          parts.push(
            t('liveLeaderboard.streakCount', { count: streak, defaultValue: '🔥 {{count}} streak' })
          );
        }
        parts.push(
          t('liveLeaderboard.pointsCount', {
            points: pts.toLocaleString(locale),
            defaultValue: '{{points}} pts',
          })
        );
        return parts.join(' · ');
      }
      if (tab === 'supporters') {
        const supported = Number(entry?.hosts_supported || 0);
        const gifts = Number(entry?.gifts_count || 0);
        if (supported > 0) {
          return t('liveLeaderboard.supportedCount', {
            gifts,
            hosts: supported,
            defaultValue: '{{gifts}} gifts · {{hosts}} hosts',
          });
        }
        return gifts > 0
          ? t('liveLeaderboard.giftsCount', { count: gifts, defaultValue: '{{count}} gifts' })
          : '';
      }
      const sessions = Number(entry?.broadcasts_count || 0);
      const peak = Number(entry?.peak_viewers || 0);
      return t('liveLeaderboard.activeMeta', {
        sessions,
        peak: peak.toLocaleString(locale),
        defaultValue: '{{sessions}} lives · {{peak}} peak',
      });
    },
    [tab, locale, t]
  );

  const handleEntryClick = (entry) => {
    if (!entry) return;
    if (entry.is_live_now && (entry.active_channel_id || entry.active_broadcast_id)) {
      navigate(getLiveWatchPath(entry));
      return;
    }
    navigate(getLeaderboardProfilePath(entry));
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const renderUserBadges = (entry, compact = false) => {
    const vipNum = Number(entry?.vip_number || 0);
    const honorLabel = getHonorBadgeLabel(honorsMap[String(entry?.user_id)], isAr);
    return (
      <>
        {entry?.verified ? <VerifiedCheckBadge verified size="sm" tone="light" /> : null}
        {vipNum > 0 ? (
          <span
            className={`inline-flex items-center gap-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-bold shrink-0 ${
              compact ? 'px-1.5 py-0 text-[9px]' : 'px-1.5 py-0.5 text-[10px]'
            }`}
          >
            <Crown className={compact ? 'w-2 h-2' : 'w-2.5 h-2.5'} />
            VIP {vipNum}
          </span>
        ) : null}
        {honorLabel && !compact ? (
          <span className="inline-flex items-center rounded-full bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-200 border border-violet-200/80 dark:border-violet-400/30 px-1.5 py-0.5 text-[10px] font-bold shrink-0">
            {honorLabel}
          </span>
        ) : null}
      </>
    );
  };

  const myRank = payload.my_rank;
  const myScore = myRank ? formatScore(myRank) : null;

  return (
    <div dir={i18n.dir()} className="min-h-[100dvh] bg-background text-foreground pb-28">
      <style>{`
        @keyframes liveLbFloat {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        @keyframes liveLbSlideUp {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes liveLbCrownGlow {
          0%, 100% { filter: drop-shadow(0 0 5px rgba(250, 204, 21, 0.5)); transform: translateX(-50%) scale(1); }
          50% { filter: drop-shadow(0 0 15px rgba(250, 204, 21, 0.9)); transform: translateX(-50%) scale(1.1); }
        }
      `}</style>

      <div className="mx-auto w-full max-w-2xl px-3 sm:px-5 pt-2">
        {/* Ultra-compact single-row top header */}
        <header className="flex items-center justify-between gap-2 pb-2.5 border-b border-border/50">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              aria-label={t('liveLeaderboard.backAria', { defaultValue: 'Back' })}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/60 bg-card hover:bg-secondary transition-colors"
            >
              <ArrowLeft className={`h-4 w-4 ${i18n.dir() === 'rtl' ? 'rotate-180' : ''}`} />
            </button>
            <span className="text-xl leading-none shrink-0" aria-hidden="true">
              🏆
            </span>
            <h1 className="text-lg sm:text-xl font-black bg-gradient-to-r from-primary to-primary/65 bg-clip-text text-transparent truncate">
              {t('liveLeaderboard.title', { defaultValue: 'Live Leaders' })}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              to="/live"
              className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-bold border transition-colors ${
                payload.live_now_count > 0
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20'
                  : 'border-border/60 bg-secondary/60 text-foreground hover:bg-secondary'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${payload.live_now_count > 0 ? 'animate-pulse' : ''}`} />
              <span>
                {payload.live_now_count > 0
                  ? t('liveLeaderboard.liveNowCount', {
                      count: payload.live_now_count,
                      defaultValue: '{{count}} Live',
                    })
                  : t('liveLeaderboard.goLiveShort', { defaultValue: 'Live' })}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => loadLeaderboard({ silent: true })}
              disabled={refreshing || loading}
              aria-label={t('liveLeaderboard.refreshAria', { defaultValue: 'Refresh rankings' })}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border/60 bg-card hover:bg-secondary transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {/* Segmented Category + Period Pills (matching LeaderboardModal) */}
        <div className="pt-3 space-y-2">
          <div
            role="tablist"
            aria-label={t('liveLeaderboard.categoriesAria', { defaultValue: 'Leaderboard categories' })}
            className="flex w-full rounded-xl bg-secondary/60 p-1 border border-border/50 gap-0.5"
          >
            {TAB_CONFIG.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`flex-1 min-w-0 rounded-lg py-2 px-1 text-[11px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                    active
                      ? 'bg-background text-primary shadow-sm ring-1 ring-border/50'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">
                    {t(item.labelKey, { defaultValue: item.defaultLabel })}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            role="tablist"
            aria-label={t('liveLeaderboard.periodsAria', { defaultValue: 'Leaderboard period' })}
            className="flex w-full rounded-xl bg-secondary/40 p-1 border border-border/40 gap-0.5"
          >
            {PERIOD_CONFIG.map((item) => {
              const active = period === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPeriod(item.id)}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                    active
                      ? 'bg-background text-primary shadow-sm ring-1 ring-border/50'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span>{item.icon}</span>
                  <span>{t(item.labelKey, { defaultValue: item.defaultLabel })}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Content */}
        <main className="mt-3">
          {loading ? (
            <div className="min-h-[300px] flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <span className="text-sm font-medium">
                {t('liveLeaderboard.loading', { defaultValue: 'Loading rankings...' })}
              </span>
            </div>
          ) : error ? (
            <div className="min-h-[260px] flex flex-col items-center justify-center gap-3 text-center rounded-2xl border border-border/50 bg-card p-6">
              <p className="text-sm font-medium text-destructive">{error}</p>
              <button
                type="button"
                onClick={() => loadLeaderboard()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary/60 px-4 py-2 text-xs font-bold text-foreground hover:bg-secondary transition"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t('liveLeaderboard.retry', { defaultValue: 'Retry' })}
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div
              className="py-12 px-5 text-center rounded-2xl border border-border/50 bg-gradient-to-b from-secondary/20 to-secondary/5 flex flex-col items-center justify-center gap-2.5"
              style={{ animation: 'liveLbSlideUp 0.25s ease-out forwards' }}
            >
              <div className="text-5xl opacity-60">
                {tab === 'pk' ? '⚔️' : tab === 'supporters' ? '💎' : tab === 'active' ? '⏱️' : '👑'}
              </div>
              <p className="text-base font-extrabold text-foreground">
                {t('liveLeaderboard.emptyTitle', { defaultValue: 'No rankings yet' })}
              </p>
              <p className="text-xs sm:text-sm text-muted-foreground max-w-xs">
                {t('liveLeaderboard.emptySubtitle', {
                  defaultValue: 'Go live or send gifts in live streams to claim the #1 crown.',
                })}
              </p>
              <Link
                to="/live"
                className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95 transition"
              >
                <Radio className="h-3.5 w-3.5" />
                {t('liveLeaderboard.exploreLiveCta', { defaultValue: 'Open Live & Studios' })}
              </Link>
            </div>
          ) : (
            <>
              {/* Metallic Top-3 Podium Stage (matching LeaderboardModal) */}
              <div className="flex items-end justify-center gap-2 sm:gap-5 pt-11 pb-5 px-2.5 sm:px-4 relative min-h-[250px] rounded-2xl bg-gradient-to-b from-secondary/20 to-secondary/5 border border-border/50 overflow-hidden shadow-inner">
                <div className="absolute inset-0 overflow-hidden pointer-events-none">
                  <div className="absolute -top-10 start-0 w-36 h-36 bg-primary/10 rounded-full blur-3xl" />
                  <div className="absolute top-14 end-0 w-44 h-44 bg-yellow-400/12 rounded-full blur-3xl" />
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent z-0" />

                {podiumOrder.map((entry, idx) => {
                  if (!entry) {
                    return <div key={`empty-${idx}`} className="w-24 sm:w-32 shrink-0" />;
                  }

                  const visualRank = idx === 0 ? 2 : idx === 1 ? 1 : 3;
                  const isFirst = visualRank === 1;
                  const userName = entry.name || 'FAMO User';
                  const avatarSrc = entry.avatar_url || DEFAULT_FALLBACK_AVATAR;
                  const score = formatScore(entry);
                  const secondary = formatSecondary(entry);

                  return (
                    <button
                      key={entry.user_id || visualRank}
                      type="button"
                      onClick={() => handleEntryClick(entry)}
                      className={`relative z-10 flex flex-col items-center transition-transform hover:scale-105 cursor-pointer min-w-0 ${
                        isFirst ? 'w-28 sm:w-36 -translate-y-4' : 'w-24 sm:w-30'
                      }`}
                      style={{
                        animation: `liveLbFloat ${
                          isFirst ? '3s' : visualRank === 2 ? '3.5s' : '4s'
                        } ease-in-out infinite`,
                      }}
                    >
                      <div className="relative mb-3">
                        {isFirst ? (
                          <span
                            className="absolute -top-8 left-1/2 -translate-x-1/2 text-3xl sm:text-4xl z-20"
                            style={{ animation: 'liveLbCrownGlow 2s ease-in-out infinite' }}
                          >
                            👑
                          </span>
                        ) : visualRank === 2 ? (
                          <span className="absolute -top-6 left-1/2 -translate-x-1/2 text-2xl z-20 drop-shadow-md">
                            🥈
                          </span>
                        ) : (
                          <span className="absolute -top-6 left-1/2 -translate-x-1/2 text-2xl z-20 drop-shadow-md">
                            🥉
                          </span>
                        )}

                        <div className="relative">
                          <img
                            src={avatarSrc}
                            alt={userName}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = DEFAULT_FALLBACK_AVATAR;
                            }}
                            className={`relative z-10 rounded-full object-cover border-[4px] bg-background transition-all duration-300 ${
                              isFirst
                                ? 'h-20 w-20 sm:h-24 sm:w-24 shadow-[0_0_25px_rgba(250,204,21,0.6)] border-yellow-400'
                                : 'h-16 w-16 sm:h-20 sm:w-20 shadow-lg'
                            } ${
                              visualRank === 2
                                ? 'border-slate-300 shadow-[0_0_15px_rgba(203,213,225,0.5)]'
                                : visualRank === 3
                                ? 'border-amber-600 shadow-[0_0_15px_rgba(217,119,6,0.5)]'
                                : ''
                            }`}
                          />

                          {entry.is_live_now ? (
                            <span className="absolute -top-1 -end-1 z-30 inline-flex items-center gap-0.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-black text-white shadow ring-2 ring-background animate-pulse">
                              LIVE
                            </span>
                          ) : null}

                          <div
                            className={`absolute -bottom-3 left-1/2 -translate-x-1/2 rounded-full px-2.5 py-0.5 text-[11px] font-black border-2 border-background shadow-md z-20 ${
                              visualRank === 1
                                ? 'bg-gradient-to-r from-yellow-300 to-yellow-500 text-yellow-950'
                                : visualRank === 2
                                ? 'bg-gradient-to-r from-slate-200 to-slate-400 text-slate-900'
                                : 'bg-gradient-to-r from-amber-500 to-amber-700 text-white'
                            }`}
                          >
                            #{visualRank}
                          </div>
                        </div>
                      </div>

                      <div className="mt-2 w-full text-center relative z-10 bg-background/75 backdrop-blur-sm rounded-xl py-1.5 px-1.5 sm:px-2 shadow-sm border border-border/40 space-y-0.5">
                        <div className="flex items-center justify-center gap-1 min-w-0">
                          <p className="truncate text-xs sm:text-sm font-extrabold text-foreground">
                            {userName}
                          </p>
                          {entry.verified ? <VerifiedCheckBadge verified size="sm" tone="light" /> : null}
                        </div>

                        {(Number(entry.vip_number || 0) > 0 || entry.family_name) ? (
                          <div className="flex items-center justify-center gap-1 min-w-0">
                            {Number(entry.vip_number || 0) > 0 ? renderUserBadges(entry, true) : null}
                            {entry.family_name ? (
                              <span className="truncate text-[9px] font-semibold text-muted-foreground max-w-[76px]">
                                {entry.family_name}
                              </span>
                            ) : null}
                          </div>
                        ) : null}

                        <div className="flex items-center justify-center gap-1 pt-0.5">
                          <span className="text-[11px]">{score.icon}</span>
                          <p className="truncate text-xs font-black text-primary">{score.value}</p>
                        </div>

                        {secondary ? (
                          <p className="text-[9px] sm:text-[10px] text-muted-foreground truncate">
                            {secondary}
                          </p>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Ranked list (#4 .. #50) */}
              {standings.length > 0 ? (
                <div className="mt-3.5 space-y-2 pb-2">
                  {standings.map((entry, idx) => {
                    const userName = entry.name || 'FAMO User';
                    const avatarSrc = entry.avatar_url || DEFAULT_FALLBACK_AVATAR;
                    const score = formatScore(entry);
                    const secondary = formatSecondary(entry);

                    return (
                      <button
                        key={entry.user_id || idx}
                        type="button"
                        onClick={() => handleEntryClick(entry)}
                        className="w-full flex items-center justify-between gap-2.5 rounded-xl border border-border/50 bg-secondary/30 p-2.5 sm:p-3 transition-all hover:bg-secondary/80 hover:shadow-md cursor-pointer text-start"
                        style={{
                          animation: 'liveLbSlideUp 0.3s ease-out forwards',
                          animationDelay: `${Math.min(idx, 10) * 0.03}s`,
                        }}
                      >
                        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-bold text-sm shadow-inner ${
                              idx % 2 === 0
                                ? 'bg-secondary/80 text-secondary-foreground'
                                : 'bg-secondary/50 text-muted-foreground'
                            }`}
                          >
                            {entry.rank || idx + 4}
                          </div>

                          <div className="relative shrink-0">
                            <img
                              src={avatarSrc}
                              alt={userName}
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = DEFAULT_FALLBACK_AVATAR;
                              }}
                              className={`h-11 w-11 rounded-full object-cover bg-background shadow-sm ${
                                entry.is_live_now
                                  ? 'border-2 border-rose-500 ring-2 ring-rose-500/25'
                                  : 'border-2 border-border'
                              }`}
                            />
                            {entry.is_live_now ? (
                              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-rose-600 px-1.5 py-0 text-[8px] font-black text-white ring-1 ring-background">
                                LIVE
                              </span>
                            ) : null}
                          </div>

                          <div className="flex flex-col min-w-0 gap-0.5">
                            <div className="flex items-center gap-1 min-w-0 flex-wrap">
                              <span className="font-bold text-sm text-foreground truncate max-w-[140px] sm:max-w-[220px]">
                                {userName}
                              </span>
                              {renderUserBadges(entry)}
                            </div>

                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground min-w-0 flex-wrap">
                              {entry.family_name ? (
                                <span className="inline-flex items-center gap-0.5 truncate max-w-[130px]">
                                  <Users className="h-3 w-3 shrink-0 opacity-70" />
                                  {entry.family_name}
                                </span>
                              ) : null}
                              {entry.division_name ? (
                                <span className="truncate max-w-[110px] opacity-80">
                                  · {entry.division_name}
                                </span>
                              ) : null}
                              {secondary ? (
                                <span className="inline-flex items-center gap-0.5 shrink-0">
                                  {tab === 'hosts' || tab === 'supporters' ? (
                                    <Gift className="h-3 w-3 shrink-0" />
                                  ) : tab === 'pk' ? (
                                    <Swords className="h-3 w-3 shrink-0" />
                                  ) : (
                                    <Timer className="h-3 w-3 shrink-0" />
                                  )}
                                  {secondary}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <div className="flex items-center gap-1 bg-primary/10 px-2.5 py-1 rounded-md">
                            <span className="text-xs">{score.icon}</span>
                            <span className="font-bold text-primary text-xs sm:text-sm whitespace-nowrap">
                              {score.value}
                            </span>
                          </div>
                          {entry.is_live_now ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                              <Radio className="h-2.5 w-2.5 animate-pulse" />
                              {t('liveLeaderboard.watchNow', { defaultValue: 'Watch' })}
                            </span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </>
          )}
        </main>
      </div>

      {/* Personal Rank Sticky Bottom Bar */}
      {user && myRank ? (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+56px)] md:bottom-3 inset-x-0 z-30 px-3 pointer-events-none">
          <div className="mx-auto max-w-2xl pointer-events-auto rounded-2xl border border-border/70 bg-card/95 backdrop-blur-md shadow-[0_8px_30px_rgba(0,0,0,0.18)] px-3.5 py-2.5">
            {myRank.is_staff_excluded ? (
              <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
                <span>
                  {t('liveLeaderboard.staffExcludedNote', {
                    defaultValue: 'Admin & staff accounts are excluded from public rankings for fairness.',
                  })}
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 min-w-[2rem] px-1.5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary font-black text-xs">
                    {myRank.rank ? `#${myRank.rank}` : '—'}
                  </div>
                  <img
                    src={myRank.avatar_url || user.avatar_url || DEFAULT_FALLBACK_AVATAR}
                    alt={myRank.name || user.name || 'You'}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_FALLBACK_AVATAR;
                    }}
                    className="h-9 w-9 rounded-full object-cover border border-border shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-foreground truncate">
                      {t('liveLeaderboard.yourRankLabel', { defaultValue: 'Your Rank' })}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {myRank.rank === 1
                        ? t('liveLeaderboard.youAreFirst', { defaultValue: 'You hold the #1 crown!' })
                        : myRank.rank
                        ? Number(myRank.next_rank_gap || 0) > 0
                          ? t('liveLeaderboard.gapToNext', {
                              gap: Number(myRank.next_rank_gap).toLocaleString(locale),
                              defaultValue: '{{gap}} away from next rank',
                            })
                          : t('liveLeaderboard.keepClimbing', { defaultValue: 'Keep going to climb higher!' })
                        : t('liveLeaderboard.unrankedPeriod', {
                            defaultValue: 'Not ranked in this period yet',
                          })}
                    </p>
                  </div>
                </div>

                {myScore ? (
                  <div className="flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1.5 shrink-0">
                    <span className="text-xs">{myScore.icon}</span>
                    <span className="text-xs sm:text-sm font-black text-primary">
                      {myScore.value}
                    </span>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
