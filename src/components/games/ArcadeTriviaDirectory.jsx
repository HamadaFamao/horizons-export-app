import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Mic,
  RefreshCw,
  Sparkles,
  Trophy,
  Users,
  Video,
} from 'lucide-react';
import TriviaGameIcon from '@/components/games/TriviaGameIcon';
import { listLiveTriviaHosts } from '@/lib/gamesArcadeService';
import { supabase } from '@/lib/supabaseClient';

const FALLBACK_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="48" fill="#1e293b"/><circle cx="48" cy="38" r="16" fill="#475569"/><path d="M18 84c6-16 20-24 30-24s24 8 30 24" fill="#475569"/></svg>'
  );

export default function ArcadeTriviaDirectory({
  initialData = null,
  refreshSignal = 0,
  onBackToGames,
  onDataLoaded,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const navigate = useNavigate();

  const [directory, setDirectory] = useState(() => ({
    sessions: Array.isArray(initialData?.sessions) ? initialData.sessions : [],
    my_room: initialData?.my_room || null,
    my_broadcast: initialData?.my_broadcast || null,
  }));
  const [loading, setLoading] = useState(() => !initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchHosts = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMsg('');
      try {
        const res = await listLiveTriviaHosts();
        const next = {
          sessions: Array.isArray(res?.sessions) ? res.sessions : [],
          my_room: res?.my_room || null,
          my_broadcast: res?.my_broadcast || null,
        };
        setDirectory(next);
        onDataLoaded?.(next);
      } catch (err) {
        setErrorMsg(
          err?.message ||
            t('phase10.trivia.directoryLoadError', {
              defaultValue: 'Unable to load live Trivia hosts right now.',
            })
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onDataLoaded, t]
  );

  useEffect(() => {
    void fetchHosts({ silent: Boolean(initialData) });
  }, [fetchHosts]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (refreshSignal > 0) {
      void fetchHosts({ silent: false });
    }
  }, [refreshSignal, fetchHosts]);

  useEffect(() => {
    let timer = null;
    let cancelled = false;
    const schedule = () => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!cancelled) void fetchHosts({ silent: true });
      }, 300);
    };

    const channel = supabase
      .channel('arcade_trivia_directory_rt')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_trivia_sessions' },
        schedule
      )
      .subscribe();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [fetchHosts]);

  const sessions = directory.sessions || [];
  const myRoom = directory.my_room;
  const myBroadcast = directory.my_broadcast;
  const hasActiveBroadcast = Boolean(myBroadcast?.id && myBroadcast?.state !== 'ended');

  const handleLaunchRoom = () => {
    if (myRoom?.id) {
      navigate(`/rooms/${myRoom.id}?game=trivia&create=1`);
      return;
    }
    navigate('/rooms?create=1&nextGame=trivia');
  };

  const handleLaunchBroadcast = () => {
    if (hasActiveBroadcast) {
      const target = myBroadcast.channel_id
        ? `/live/channel/${myBroadcast.channel_id}?game=trivia&create=1`
        : `/live/${myBroadcast.id}?game=trivia&create=1`;
      navigate(target, { state: { autoOpenTrivia: true, autoOpenTriviaSetup: true } });
      return;
    }
    navigate('/live?create=1&nextGame=trivia');
  };

  return (
    <div data-testid="arcade-trivia-directory" className="space-y-4">
      {/* Directory Header */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {typeof onBackToGames === 'function' ? (
              <button
                type="button"
                data-testid="arcade-back-to-games"
                onClick={onBackToGames}
                className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-black text-white transition shrink-0"
              >
                {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                <span>{t('s2.gamesLobby.title', { defaultValue: 'Games' })}</span>
              </button>
            ) : null}
            <TriviaGameIcon size={32} live={sessions.length > 0} />
            <h2 className="text-sm sm:text-base font-black text-white truncate min-w-0">
              {t('phase10.arcade.triviaGameTitle', { defaultValue: 'Dash Quiz' })}
            </h2>
          </div>

          <button
            type="button"
            data-testid="arcade-trivia-refresh-btn"
            onClick={() => void fetchHosts({ silent: false })}
            disabled={loading || refreshing}
            aria-label={t('common.refresh', { defaultValue: 'Refresh' })}
            className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-2.5 py-1.5 text-xs font-bold text-white transition disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || refreshing ? 'animate-spin' : ''}`} />
            <span>{t('common.refresh', { defaultValue: 'Refresh' })}</span>
          </button>
        </div>

        <p className="text-[11px] font-semibold text-violet-200/80 leading-relaxed">
          {t('phase10.trivia.directorySubtitle', {
            defaultValue: 'Live hosted quizzes in Voice Rooms & Live Video',
          })}
        </p>
      </div>

      {/* Host Launcher */}
      <section
        data-testid="arcade-trivia-host-launcher"
        className="rounded-2xl bg-gradient-to-br from-violet-500/20 via-indigo-950/80 to-amber-500/15 border border-violet-300/35 p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-amber-200">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
              <span>
                {t('phase10.trivia.hostLauncherTitle', {
                  defaultValue: 'Host a Live Quiz & Earn 5% Host Share',
                })}
              </span>
            </div>
            <p className="text-[11px] text-white/75 leading-relaxed">
              {t('phase10.trivia.hostLauncherDesc', {
                defaultValue:
                  'Trivia Dash runs live inside your Voice Room or Video Broadcast. Pick a stage to start hosting right away.',
              })}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-1 text-[10px] font-black text-amber-200 shrink-0">
            <Trophy className="w-3 h-3" />
            <span>{t('phase10.trivia.prizeSplitShort', { defaultValue: '90% Winner • 5% Host • 5% Platform' })}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="arcade-trivia-host-room-btn"
            onClick={handleLaunchRoom}
            className="flex items-center justify-between gap-2 rounded-2xl bg-violet-500 hover:bg-violet-400 text-white px-3.5 py-2.5 text-xs font-black shadow-lg transition active:scale-[0.98] min-w-0"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Mic className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {myRoom?.id
                  ? t('phase10.trivia.launchInMyRoom', { defaultValue: 'Open Quiz in My Room' })
                  : t('phase10.trivia.hostInRoomBtn', { defaultValue: 'Create Room & Host Quiz' })}
              </span>
            </span>
            {isRtl ? <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> : <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
          </button>

          <button
            type="button"
            data-testid="arcade-trivia-host-broadcast-btn"
            onClick={handleLaunchBroadcast}
            className="flex items-center justify-between gap-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 px-3.5 py-2.5 text-xs font-black shadow-lg transition active:scale-[0.98] min-w-0"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Video className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {hasActiveBroadcast
                  ? t('phase10.trivia.launchInMyBroadcast', { defaultValue: 'Open Quiz in My Live' })
                  : t('phase10.trivia.hostInBroadcastBtn', { defaultValue: 'Go Live & Host Quiz' })}
              </span>
            </span>
            {isRtl ? <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> : <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
          </button>
        </div>
      </section>

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-2xl bg-rose-500/20 border border-rose-400/40 px-3.5 py-2.5 text-xs font-semibold text-rose-100"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* Live Rooms & Broadcasts Hosting Trivia */}
      <section data-testid="arcade-trivia-live-list" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-xs sm:text-sm font-black text-white truncate">
              {t('phase10.trivia.liveHostsHeading', {
                defaultValue: 'Live Rooms & Broadcasts Hosting Trivia Now',
              })}
            </h3>
            <span
              className="rounded-full bg-violet-400/20 border border-violet-300/35 px-2 py-0.5 text-[10px] font-black text-violet-200 shrink-0"
              dir="ltr"
            >
              {sessions.length}
            </span>
          </div>
        </div>

        {loading && sessions.length === 0 ? (
          <div className="py-8 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-violet-300" />
          </div>
        ) : sessions.length === 0 ? (
          <div
            data-testid="arcade-trivia-empty"
            className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] p-5 text-center space-y-1.5"
          >
            <div className="text-xs sm:text-sm font-black text-white/85">
              {t('phase10.trivia.noLiveHostsTitle', {
                defaultValue: 'No live Trivia contests running right now',
              })}
            </div>
            <p className="text-[11px] text-white/60 max-w-md mx-auto leading-relaxed">
              {t('phase10.trivia.noLiveHostsHint', {
                defaultValue:
                  'Launch your own live Voice Room or Video Broadcast quiz immediately using the host buttons above!',
              })}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {sessions.map((s) => {
              const isBroadcast =
                s.surface === 'broadcast' ||
                s.host_surface === 'broadcast' ||
                Boolean(s.broadcast_id);
              const joinHref = isBroadcast
                ? s.channel_id
                  ? `/live/channel/${s.channel_id}?game=trivia`
                  : `/live/${s.broadcast_id}?game=trivia`
                : `/rooms/${s.room_id}?game=trivia`;
              const isActiveQ = s.status === 'active';
              const qCurrent = Number(
                s.current_question ??
                  s.current_question_order ??
                  s.question_order ??
                  s.question_index ??
                  1
              );
              const qTotal = Number(s.total_questions ?? s.question_count ?? 0);
              const entryCost = Number(s.entry_cost || 0);
              const playerCount = Number(s.player_count || 0);
              const titleText =
                s.title ||
                s.room_title ||
                s.broadcast_title ||
                s.host_name ||
                t('phase10.arcade.triviaGameTitle', { defaultValue: 'Dash Quiz' });

              return (
                <article
                  key={s.id || s.session_id || `${isBroadcast ? 'b' : 'r'}:${s.broadcast_id || s.room_id}`}
                  data-testid="arcade-trivia-host-card"
                  className="rounded-2xl bg-slate-900/90 border border-white/15 p-3.5 flex flex-col justify-between gap-3 shadow-lg"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black border ${
                          isBroadcast
                            ? 'bg-rose-500/20 border-rose-400/35 text-rose-200'
                            : 'bg-violet-500/20 border-violet-400/35 text-violet-200'
                        }`}
                      >
                        <span aria-hidden="true">{isBroadcast ? '📹' : '🎙️'}</span>
                        <span>
                          {isBroadcast
                            ? t('phase10.trivia.surfaceBroadcast', { defaultValue: 'Live Video' })
                            : t('phase10.trivia.surfaceRoom', { defaultValue: 'Voice Room' })}
                        </span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black border ${
                          isActiveQ
                            ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                            : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                        }`}
                      >
                        {isActiveQ
                          ? qTotal > 0
                            ? t('phase10.trivia.liveQuestionBadge', {
                                current: qCurrent,
                                total: qTotal,
                                defaultValue: `Live Q ${qCurrent}/${qTotal}`,
                              })
                            : t('s2.gamesLobby.live', { defaultValue: 'LIVE' })
                          : t('phase10.trivia.openLobbyBadge', { defaultValue: 'Open' })}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={s.host_avatar || FALLBACK_AVATAR}
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_AVATAR;
                        }}
                        alt={s.host_name || titleText}
                        className="w-9 h-9 rounded-full object-cover border border-white/20 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-black text-white truncate">
                          {titleText}
                        </div>
                        {s.host_name ? (
                          <div className="text-[11px] text-white/65 truncate">{s.host_name}</div>
                        ) : null}
                      </div>
                    </div>

                    {s.topic_label ? (
                      <div className="inline-flex max-w-full items-center rounded-lg bg-indigo-500/20 border border-indigo-400/30 px-2 py-0.5 text-[11px] font-bold text-indigo-200 truncate">
                        {s.topic_label}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                    <div className="flex items-center gap-2 text-[11px] font-bold min-w-0">
                      <span
                        className={`rounded-lg px-2 py-0.5 border ${
                          entryCost > 0
                            ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                            : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                        }`}
                        dir="ltr"
                      >
                        {entryCost > 0
                          ? `🪙 ${entryCost.toLocaleString()}`
                          : t('s2.triviaGame.free', { defaultValue: 'Free' })}
                      </span>
                      <span className="inline-flex items-center gap-1 text-white/75" dir="ltr">
                        <Users className="w-3.5 h-3.5" />
                        <span>{playerCount}</span>
                      </span>
                    </div>

                    <Link
                      to={joinHref}
                      state={isBroadcast ? { autoOpenTrivia: true } : undefined}
                      data-testid="arcade-trivia-join-link"
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1.5 text-xs font-black transition active:scale-95 shrink-0"
                    >
                      <span>
                        {isActiveQ
                          ? t('phase10.trivia.watchLiveBtn', { defaultValue: 'Watch' })
                          : t('phase10.trivia.joinQuizBtn', { defaultValue: 'Join' })}
                      </span>
                      {isRtl ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
