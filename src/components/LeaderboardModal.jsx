import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Crown, Gift, Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';

const DEFAULT_FALLBACK_AVATAR = '/default-avatar.svg';

function normalizePeriod(raw) {
  if (raw === '24h') return '24h';
  if (raw === '7d' || raw === 'weekly') return '7d';
  if (raw === 'all' || raw === 'alltime') return 'all';
  return '24h';
}

export default function LeaderboardModal({
  open,
  onClose,
  roomId = null,
  room = null,
  leaderboardTab,
  setLeaderboardTab,
  leaderboardData,
  fallbackAvatar = DEFAULT_FALLBACK_AVATAR,
  onOpenUserCard,
}) {
  const { t, i18n } = useTranslation();
  const routeParams = useParams();
  const resolvedFallback = fallbackAvatar || DEFAULT_FALLBACK_AVATAR;
  const effectiveRoomId = roomId || room?.id || routeParams?.roomId || null;

  const [direction, setDirection] = useState('senders');
  const [period, setPeriod] = useState(() => normalizePeriod(leaderboardTab));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (!leaderboardTab) return;
    const mapped = normalizePeriod(leaderboardTab);
    setPeriod((prev) => (prev === mapped ? prev : mapped));
  }, [leaderboardTab]);

  const handlePeriodChange = (nextPeriod) => {
    setPeriod(nextPeriod);
    if (typeof setLeaderboardTab === 'function') {
      if (nextPeriod === 'all') setLeaderboardTab('alltime');
      else if (nextPeriod === '7d') setLeaderboardTab('weekly');
      else setLeaderboardTab('24h');
    }
  };

  const fetchLeaderboardData = useCallback(async () => {
    if (!open || !effectiveRoomId) return;
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const { data, error } = await supabase.rpc('get_live_room_leaderboard', {
        p_room_id: effectiveRoomId,
        p_direction: direction,
        p_period: period,
        p_respect_reset: true,
      });
      if (reqId !== requestSeqRef.current) return;
      if (error) throw error;
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      if (reqId !== requestSeqRef.current) return;
      console.error('[LeaderboardModal] fetch error:', err);
      setRows([]);
      setLoadError(t('s2.chatGifts.leaderboardLoadFailed'));
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [open, effectiveRoomId, direction, period, t]);

  useEffect(() => {
    if (!open) return;
    if (effectiveRoomId) {
      fetchLeaderboardData();
    }
  }, [open, effectiveRoomId, fetchLeaderboardData]);

  const activeRows = useMemo(() => {
    if (effectiveRoomId) return rows;
    if (Array.isArray(leaderboardData)) return leaderboardData;
    return leaderboardData?.[leaderboardTab] || [];
  }, [effectiveRoomId, rows, leaderboardData, leaderboardTab]);

  const sortedData = useMemo(() => {
    const scoreOf = (item) => {
      if (direction === 'receivers') {
        const gems = Number(item?.total_gems || 0);
        if (gems > 0) return gems;
      }
      return Number(item?.total_coins ?? item?.coins ?? 0);
    };
    return [...(activeRows || [])]
      .sort((a, b) => scoreOf(b) - scoreOf(a))
      .slice(0, 50);
  }, [activeRows, direction]);

  if (!open) return null;

  const topThree = sortedData.slice(0, 3);
  const standings = sortedData.slice(3, 50);

  const podiumOrder = [
    topThree[1] || null,
    topThree[0] || null,
    topThree[2] || null,
  ];

  const handleUserClick = (user) => {
    if (!user || !onOpenUserCard) return;
    const uid = user.user_id || user.id;
    if (!uid) return;
    const avatarUrl = user.avatar_url || user.avatar || '';
    onOpenUserCard(uid, {
      ...user,
      id: uid,
      user_id: uid,
      avatar_url: avatarUrl,
      avatar: avatarUrl,
      is_vip: Number(user.vip_number || 0) > 0 || Boolean(user.is_vip),
      vip_number: user.vip_number || null,
      verified: Boolean(user.verified),
    });
  };

  const formatScore = (user) => {
    const coins = Number(user?.total_coins ?? user?.coins ?? 0);
    const gems = Number(user?.total_gems || 0);
    const useGems = direction === 'receivers' && gems > 0;
    return {
      icon: useGems ? '💎' : '🪙',
      value: (useGems ? gems : coins).toLocaleString(i18n.language),
    };
  };

  const renderUserBadges = (user) => {
    const vipNum = Number(user?.vip_number || 0);
    return (
      <>
        {user?.verified ? <VerifiedCheckBadge verified size="sm" tone="light" /> : null}
        {vipNum > 0 ? (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200 shrink-0">
            <Crown className="w-2.5 h-2.5" />
            VIP {vipNum}
          </span>
        ) : null}
      </>
    );
  };

  return (
    <>
      <style>{`
        @keyframes leaderboardBackdropFade {
          from { opacity: 0; backdrop-filter: blur(0px); }
          to { opacity: 1; backdrop-filter: blur(4px); }
        }

        @keyframes leaderboardCardPop {
          0% { opacity: 0; transform: translate(-50%, calc(-50% + 20px)) scale(0.95); }
          100% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        }

        @keyframes float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }

        @keyframes slideUpFade {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes crownGlow {
          0%, 100% { filter: drop-shadow(0 0 5px rgba(250, 204, 21, 0.5)); transform: translateX(-50%) scale(1); }
          50% { filter: drop-shadow(0 0 15px rgba(250, 204, 21, 0.9)); transform: translateX(-50%) scale(1.1); }
        }

        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(156, 163, 175, 0.3);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(156, 163, 175, 0.5);
        }
      `}</style>

      <div
        onClick={onClose}
        className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm"
        style={{ animation: 'leaderboardBackdropFade 0.25s ease-out forwards' }}
      />

      <div
        dir={i18n.dir()}
        className="fixed left-1/2 top-1/2 z-[101] w-[calc(100%-24px)] max-w-md max-h-[88dvh] flex flex-col -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[24px] bg-card border border-border/50 shadow-[0_20px_50px_rgba(0,0,0,0.3)]"
        style={{
          animation: 'leaderboardCardPop 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative flex items-center justify-between border-b border-border/50 px-5 py-4 bg-gradient-to-r from-secondary/30 to-transparent shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-2xl animate-bounce" style={{ animationDuration: '2s' }}>
              🏆
            </span>
            <h2 className="text-xl sm:text-2xl font-black bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent truncate">
              {t('s2.chatGifts.leaderboardTitle')}
            </h2>
          </div>

          <button
            onClick={onClose}
            aria-label={t('s2.chatGifts.closeModalAria')}
            className="rounded-full p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors text-lg leading-none shrink-0"
            type="button"
          >
            ✕
          </button>
        </div>

        {/* Direction Tabs + Period Tabs */}
        <div className="px-5 pt-4 space-y-2.5 shrink-0">
          <div className="flex w-full rounded-xl bg-secondary/60 p-1 border border-border/50">
            {[
              { id: 'senders', icon: '🎁', label: t('s2.chatGifts.tabSenders') },
              { id: 'receivers', icon: '💎', label: t('s2.chatGifts.tabReceivers') },
            ].map((dirTab) => (
              <button
                key={dirTab.id}
                type="button"
                onClick={() => setDirection(dirTab.id)}
                className={`flex-1 rounded-lg py-2 text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 ${
                  direction === dirTab.id
                    ? 'bg-background text-primary shadow-sm ring-1 ring-border/50'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span>{dirTab.icon}</span>
                <span>{dirTab.label}</span>
              </button>
            ))}
          </div>

          <div className="flex w-full rounded-xl bg-secondary/40 p-1 border border-border/40">
            {[
              { id: '24h', icon: '⚡', label: t('s2.chatGifts.period24h') },
              { id: '7d', icon: '🔥', label: t('s2.chatGifts.period7d') },
              { id: 'all', icon: '🌟', label: t('s2.chatGifts.periodAll') },
            ].map((pTab) => (
              <button
                key={pTab.id}
                type="button"
                onClick={() => handlePeriodChange(pTab.id)}
                className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                  period === pTab.id
                    ? 'bg-background text-primary shadow-sm ring-1 ring-border/50'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span>{pTab.icon}</span>
                <span>{pTab.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto custom-scrollbar flex-1">
          {loading ? (
            <div className="min-h-[280px] flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <span className="text-sm font-medium">{t('s2.chatGifts.loading')}</span>
            </div>
          ) : loadError ? (
            <div className="min-h-[280px] flex flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm font-medium text-destructive">{loadError}</p>
              <button
                type="button"
                onClick={fetchLeaderboardData}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary/50 px-4 py-2 text-xs font-bold text-foreground hover:bg-secondary transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t('s2.chatGifts.retryBtn')}
              </button>
            </div>
          ) : sortedData.length === 0 ? (
            <div
              className="py-14 text-center text-muted-foreground flex flex-col items-center justify-center"
              style={{ animation: 'slideUpFade 0.3s ease-out forwards' }}
            >
              <div className="mb-3 text-5xl opacity-50 grayscale">📭</div>
              <p className="text-lg font-medium">{t('s2.chatGifts.noRankingsYet')}</p>
              <p className="text-sm opacity-70">{t('s2.chatGifts.beFirstLeaderboard')}</p>
            </div>
          ) : (
            <>
              {/* Podium */}
              <div className="flex items-end justify-center gap-2 sm:gap-5 pt-10 pb-6 px-3 relative min-h-[235px] rounded-2xl bg-gradient-to-b from-secondary/20 to-secondary/5 border border-border/50 overflow-hidden shadow-inner">
                <div className="absolute inset-0 overflow-hidden pointer-events-none">
                  <div className="absolute -top-10 start-0 w-32 h-32 bg-primary/10 rounded-full blur-3xl" />
                  <div className="absolute top-16 end-0 w-40 h-40 bg-yellow-400/10 rounded-full blur-3xl" />
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent z-0" />

                {podiumOrder.map((user, index) => {
                  if (!user) return <div key={`empty-${index}`} className="w-24 sm:w-28" />;

                  const visualRank = index === 0 ? 2 : index === 1 ? 1 : 3;
                  const isFirst = visualRank === 1;
                  const userName = user.name || t('s2.chatGifts.userFallback');
                  const avatarSrc = user.avatar_url || user.avatar || resolvedFallback;
                  const score = formatScore(user);
                  const giftsCount = Number(user.gifts_count || 0);

                  return (
                    <button
                      key={user.user_id || user.id || index}
                      type="button"
                      onClick={() => handleUserClick(user)}
                      className={`relative z-10 flex flex-col items-center transition-transform hover:scale-105 cursor-pointer min-w-0 ${
                        isFirst ? 'w-28 sm:w-32 -translate-y-4' : 'w-24 sm:w-28'
                      }`}
                      style={{
                        animation: `float ${
                          isFirst ? '3s' : visualRank === 2 ? '3.5s' : '4s'
                        } ease-in-out infinite`,
                      }}
                    >
                      <div className="relative mb-3">
                        {isFirst ? (
                          <span
                            className="absolute -top-8 left-1/2 -translate-x-1/2 text-3xl sm:text-4xl z-20"
                            style={{ animation: 'crownGlow 2s ease-in-out infinite' }}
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
                              e.currentTarget.src = resolvedFallback;
                            }}
                            className={`relative z-10 rounded-full object-cover border-[4px] bg-background transition-all duration-300 ${
                              isFirst
                                ? 'h-20 w-20 sm:h-22 sm:w-22 shadow-[0_0_25px_rgba(250,204,21,0.6)] border-yellow-400'
                                : 'h-16 w-16 sm:h-18 sm:w-18 shadow-lg'
                            } ${
                              visualRank === 2
                                ? 'border-slate-300 shadow-[0_0_15px_rgba(203,213,225,0.5)]'
                                : visualRank === 3
                                ? 'border-amber-600 shadow-[0_0_15px_rgba(217,119,6,0.5)]'
                                : ''
                            }`}
                          />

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

                      <div className="mt-2.5 w-full text-center relative z-10 bg-background/70 backdrop-blur-sm rounded-lg py-1.5 px-2 shadow-sm border border-border/30 space-y-0.5">
                        <div className="flex items-center justify-center gap-1 min-w-0">
                          <p className="truncate text-xs sm:text-sm font-extrabold text-foreground">
                            {userName}
                          </p>
                          {user.verified ? <VerifiedCheckBadge verified size="sm" tone="light" /> : null}
                        </div>
                        {Number(user.vip_number || 0) > 0 ? (
                          <div className="flex justify-center">
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 border border-amber-200">
                              VIP {user.vip_number}
                            </span>
                          </div>
                        ) : null}
                        <div className="flex items-center justify-center gap-1">
                          <span className="text-[11px]">{score.icon}</span>
                          <p className="truncate text-xs font-bold text-primary">{score.value}</p>
                        </div>
                        {giftsCount > 0 ? (
                          <p className="text-[10px] text-muted-foreground truncate">
                            {t('s2.chatGifts.giftsCountLabel', { count: giftsCount })}
                          </p>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Ranked list (#4 .. #50) */}
              {standings.length > 0 ? (
                <div className="mt-4 space-y-2.5 pb-2">
                  {standings.map((user, idx) => {
                    const userName = user.name || t('s2.chatGifts.userFallback');
                    const avatarSrc = user.avatar_url || user.avatar || resolvedFallback;
                    const score = formatScore(user);
                    const giftsCount = Number(user.gifts_count || 0);

                    return (
                      <button
                        key={user.user_id || user.id || idx}
                        type="button"
                        onClick={() => handleUserClick(user)}
                        className="w-full flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-secondary/30 p-3 transition-all hover:bg-secondary/80 hover:shadow-md cursor-pointer text-start"
                        style={{
                          animation: 'slideUpFade 0.35s ease-out forwards',
                          animationDelay: `${Math.min(idx, 10) * 0.04}s`,
                        }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-bold text-sm shadow-inner ${
                              idx % 2 === 0
                                ? 'bg-secondary/80 text-secondary-foreground'
                                : 'bg-secondary/50 text-muted-foreground'
                            }`}
                          >
                            {idx + 4}
                          </div>

                          <img
                            src={avatarSrc}
                            alt={userName}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = resolvedFallback;
                            }}
                            className="h-11 w-11 rounded-full border-2 border-border bg-background object-cover shadow-sm shrink-0"
                          />

                          <div className="flex flex-col min-w-0 gap-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-bold text-sm text-foreground truncate">
                                {userName}
                              </span>
                              {renderUserBadges(user)}
                            </div>
                            {giftsCount > 0 ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                <Gift className="w-3 h-3 shrink-0" />
                                {t('s2.chatGifts.giftsCountLabel', { count: giftsCount })}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="text-end flex flex-col items-end shrink-0">
                          <div className="flex items-center gap-1 bg-primary/10 px-2.5 py-1 rounded-md">
                            <span className="text-xs">{score.icon}</span>
                            <span className="font-bold text-primary text-sm">{score.value}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </>
  );
}
