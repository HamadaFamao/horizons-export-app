import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  Trophy,
  Users,
  Zap,
  Plus,
  UserPlus,
  Copy,
  Check,
  Loader2,
  X,
  Gift,
  Award,
  Sparkles,
  Mic,
  ArrowUpRight,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { fetchUserWallet } from '@/lib/walletUtils';
import useStaffPractice from '@/hooks/useStaffPractice';
import DisplayLocation from '@/components/visual/DisplayLocation';
import SpinWheelIcon from '@/components/games/SpinWheelIcon';
import SpinWheelCanvas, { SEAT_COLORS, useSpinAudio } from '@/components/games/SpinWheelCanvas';
import {
  fetchArcadeSpinLobby,
  createArcadeSpinSession,
  joinArcadeSpinSession,
  quickJoinArcadeSpin,
  leaveArcadeSpinSession,
  cancelArcadeSpinSession,
  triggerArcadeSpinSession,
  finishArcadeSpinSession,
  listInvitableArcadeFriends,
  inviteFriendToArcadeSpin,
  fetchGamesArcadeLeaderboard,
  fetchArcadeHonorAndRewards,
  fetchLiveGamingRooms,
} from '@/lib/gamesArcadeService';

const ENTRY_OPTIONS = [100, 200, 500, 1000, 5000, 10000];
const PLAYER_OPTIONS = [2, 4, 6, 8, 10];
const FALLBACK_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="48" fill="#1e293b"/><circle cx="48" cy="38" r="16" fill="#475569"/><path d="M18 84c6-16 20-24 30-24s24 8 30 24" fill="#475569"/></svg>'
  );

export default function GamesArcadePage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = (i18n.resolvedLanguage || i18n.language || 'ar').toLowerCase().startsWith('ar');
  const { user } = useAuth();
  const staffPractice = useStaffPractice(user?.id);
  const [searchParams, setSearchParams] = useSearchParams();

  const urlSessionId = searchParams.get('spin') || null;
  const urlInviteCode = searchParams.get('code') || null;
  const urlMode = searchParams.get('mode') || null;
  const urlTab = searchParams.get('tab') || null;
  const qMin = Number(searchParams.get('quickMin'));
  const qMax = Number(searchParams.get('quickMax'));

  const [modeTab, setModeTab] = useState(
    urlInviteCode || urlMode === 'friends' ? 'friends' : 'public'
  );
  const [userCoins, setUserCoins] = useState(0);
  const [lobby, setLobby] = useState({
    public_sessions: [],
    friends_sessions: [],
    my_invites: [],
    focused_session: null,
  });
  const [loadingLobby, setLoadingLobby] = useState(true);
  const [focusedSessionId, setFocusedSessionId] = useState(urlSessionId);

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createMaxPlayers, setCreateMaxPlayers] = useState(4);
  const [createCost, setCreateCost] = useState(100);
  const [creating, setCreating] = useState(false);

  // Quick random join state
  const [minQuickCost, setMinQuickCost] = useState(ENTRY_OPTIONS.includes(qMin) ? qMin : 100);
  const [maxQuickCost, setMaxQuickCost] = useState(ENTRY_OPTIONS.includes(qMax) ? qMax : 500);
  const [quickJoining, setQuickJoining] = useState(false);

  // Friends invite state
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [friendSearch, setFriendSearch] = useState('');
  const [friendResults, setFriendResults] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [invitingIds, setInvitingIds] = useState({});
  const [joinCodeInput, setJoinCodeInput] = useState(urlInviteCode || '');
  const [copiedCode, setCopiedCode] = useState(false);

  // Stage animation & controls
  const [busyAction, setBusyAction] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [bannerNotice, setBannerNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [wheelRotation, setWheelRotation] = useState(0);
  const [isAnimatingSpin, setIsAnimatingSpin] = useState(false);
  const [countdownSec, setCountdownSec] = useState(null);

  // Honor, Rewards & Leaderboard
  const [lbPeriod, setLbPeriod] = useState('7d');
  const [leaderboard, setLeaderboard] = useState([]);
  const [loadingLb, setLoadingLb] = useState(true);
  const [honorData, setHonorData] = useState({ settings: { rank_rewards: [] }, honor_podium: [], latest_distribution: null });
  const [liveRooms, setLiveRooms] = useState([]);

  const spinFrameRef = useRef(null);
  const animatedSessionRef = useRef(null);
  const autoSettlingRef = useRef(null);
  const { ensureAudioContext, startSpinSound, stopSpinSound, playResultSound } = useSpinAudio(false);

  const refreshWallet = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { data } = await fetchUserWallet(user.id);
      if (data) setUserCoins(Number(data.coins || 0));
    } catch {
      // non-fatal
    }
  }, [user?.id]);

  const refreshLobby = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoadingLobby(true);
      try {
        const data = await fetchArcadeSpinLobby({
          focusSessionId: focusedSessionId || urlSessionId || null,
          inviteCode: urlInviteCode || null,
        });
        setLobby({
          public_sessions: Array.isArray(data?.public_sessions) ? data.public_sessions : [],
          friends_sessions: Array.isArray(data?.friends_sessions) ? data.friends_sessions : [],
          my_invites: Array.isArray(data?.my_invites) ? data.my_invites : [],
          focused_session: data?.focused_session || null,
        });
        if (!focusedSessionId && data?.focused_session?.id) {
          setFocusedSessionId(data.focused_session.id);
        }
      } catch (err) {
        if (!silent) setErrorMsg(err?.message || t('phase10.arcade.loadError', { defaultValue: 'تعذر تحميل جولات اللعب' }));
      } finally {
        if (!silent) setLoadingLobby(false);
      }
    },
    [focusedSessionId, urlSessionId, urlInviteCode, t]
  );

  const refreshLeaderboard = useCallback(
    async (period = lbPeriod) => {
      setLoadingLb(true);
      try {
        const rows = await fetchGamesArcadeLeaderboard(period, 25);
        setLeaderboard(rows);
      } catch {
        setLeaderboard([]);
      } finally {
        setLoadingLb(false);
      }
    },
    [lbPeriod]
  );

  const refreshHonorAndRooms = useCallback(async () => {
    try {
      const [honor, rooms] = await Promise.all([
        fetchArcadeHonorAndRewards(),
        fetchLiveGamingRooms(),
      ]);
      if (honor) setHonorData(honor);
      setLiveRooms(rooms);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshWallet();
    void refreshLobby();
    void refreshHonorAndRooms();
  }, [refreshWallet, refreshLobby, refreshHonorAndRooms]);

  useEffect(() => {
    void refreshLeaderboard(lbPeriod);
  }, [lbPeriod, refreshLeaderboard]);

  useEffect(() => {
    if (urlMode === 'friends') {
      setModeTab('friends');
    } else if (urlMode === 'public') {
      setModeTab('public');
    }
    if (ENTRY_OPTIONS.includes(qMin)) {
      setMinQuickCost(qMin);
    }
    if (ENTRY_OPTIONS.includes(qMax)) {
      setMaxQuickCost(qMax);
    }
    if (urlTab === 'leaderboard' && typeof document !== 'undefined') {
      const el = document.querySelector('[data-testid="arcade-leaderboard"]');
      if (el?.scrollIntoView) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [urlMode, urlTab, qMin, qMax]);

  // Realtime sync for standalone spin sessions & players
  useEffect(() => {
    let timer = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void refreshLobby({ silent: true });
      }, 280);
    };

    const ch = supabase
      .channel('arcade_spin_lobby_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_spin_sessions' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_spin_players' }, schedule)
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(ch);
    };
  }, [refreshLobby]);

  const allKnownSessions = useMemo(() => {
    const map = new Map();
    [...(lobby.public_sessions || []), ...(lobby.friends_sessions || [])].forEach((s) => {
      if (s?.id) map.set(String(s.id), s);
    });
    if (lobby.focused_session?.id) {
      map.set(String(lobby.focused_session.id), lobby.focused_session);
    }
    return [...map.values()];
  }, [lobby]);

  const activeSession = useMemo(() => {
    if (focusedSessionId) {
      const found = allKnownSessions.find((s) => String(s.id) === String(focusedSessionId));
      if (found) return found;
    }
    if (lobby.focused_session) return lobby.focused_session;
    const pool = modeTab === 'friends' ? lobby.friends_sessions : lobby.public_sessions;
    if (user?.id) {
      const joined = pool.find((s) =>
        (s.players || []).some((p) => String(p.user_id) === String(user.id))
      );
      if (joined) return joined;
    }
    return pool[0] || null;
  }, [focusedSessionId, allKnownSessions, lobby, modeTab, user?.id]);

  // Animate spin smoothly on client using server-picked target_rotation & started_at
  useEffect(() => {
    if (!activeSession || activeSession.status !== 'spinning' || !activeSession.target_rotation) {
      if (activeSession?.status === 'finished' && activeSession?.target_rotation) {
        setWheelRotation(Number(activeSession.target_rotation));
      }
      return;
    }

    if (animatedSessionRef.current === activeSession.id) return;
    animatedSessionRef.current = activeSession.id;

    if (spinFrameRef.current) cancelAnimationFrame(spinFrameRef.current);
    const totalRot = Number(activeSession.target_rotation);
    const startedMs = activeSession.started_at ? Date.parse(activeSession.started_at) : Date.now();
    const duration = 4800;

    setIsAnimatingSpin(true);
    void startSpinSound();

    const step = () => {
      const elapsed = Math.max(0, Date.now() - startedMs);
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 4);
      setWheelRotation(totalRot * eased);

      if (progress < 1) {
        spinFrameRef.current = requestAnimationFrame(step);
      } else {
        spinFrameRef.current = null;
        setIsAnimatingSpin(false);
        stopSpinSound();
        if (autoSettlingRef.current !== activeSession.id) {
          autoSettlingRef.current = activeSession.id;
          void finishArcadeSpinSession(activeSession.id)
            .then(() => {
              void playResultSound();
              void refreshWallet();
              void refreshLobby({ silent: true });
              void refreshLeaderboard(lbPeriod);
              void refreshHonorAndRooms();
            })
            .catch(() => {});
        }
      }
    };

    spinFrameRef.current = requestAnimationFrame(step);
    return () => {
      if (spinFrameRef.current) cancelAnimationFrame(spinFrameRef.current);
      spinFrameRef.current = null;
    };
  }, [
    activeSession,
    lbPeriod,
    playResultSound,
    refreshHonorAndRooms,
    refreshLeaderboard,
    refreshLobby,
    refreshWallet,
    startSpinSound,
    stopSpinSound,
  ]);

  // Countdown tick for public auto-start
  useEffect(() => {
    if (!activeSession || activeSession.status !== 'waiting' || !activeSession.auto_start_at) {
      setCountdownSec(null);
      return;
    }
    const targetMs = Date.parse(activeSession.auto_start_at);
    if (!Number.isFinite(targetMs)) {
      setCountdownSec(null);
      return;
    }

    let triggered = false;
    const updateTick = () => {
      const rem = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setCountdownSec(rem);
      if (rem === 0 && !triggered && user?.id) {
        triggered = true;
        void triggerArcadeSpinSession(activeSession.id)
          .then(() => refreshLobby({ silent: true }))
          .catch(() => {});
      }
    };

    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
  }, [activeSession, user?.id, refreshLobby]);

  useEffect(() => {
    return () => {
      stopSpinSound();
      if (spinFrameRef.current) cancelAnimationFrame(spinFrameRef.current);
    };
  }, [stopSpinSound]);

  // Load invitable friends when Invite Modal opens
  useEffect(() => {
    if (!inviteModalOpen || !user?.id) return;
    let active = true;
    setLoadingFriends(true);
    const timer = setTimeout(() => {
      listInvitableArcadeFriends(friendSearch)
        .then((rows) => {
          if (active) setFriendResults(rows);
        })
        .catch(() => {
          if (active) setFriendResults([]);
        })
        .finally(() => {
          if (active) setLoadingFriends(false);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [inviteModalOpen, friendSearch, user?.id]);

  const handleCreateSession = async () => {
    if (!user?.id || creating) return;
    setErrorMsg('');
    setBannerNotice('');
    setCreating(true);
    try {
      await ensureAudioContext();
      const created = await createArcadeSpinSession({
        mode: modeTab,
        maxPlayers: createMaxPlayers,
        entryCost: staffPractice ? 0 : createCost,
        autoJoin: true,
      });
      if (created?.id) {
        setFocusedSessionId(created.id);
        setShowCreateForm(false);
        setBannerNotice(
          modeTab === 'friends'
            ? t('phase10.arcade.friendsRoundCreated', { defaultValue: 'تم إنشاء جولة الأصدقاء! شارك الكود أو أرسل دعوة مباشرة' })
            : t('phase10.arcade.publicRoundCreated', { defaultValue: 'تم فتح الجولة في الوضع العام ويمكن للجميع الانضمام الآن' })
        );
        await Promise.all([refreshWallet(), refreshLobby({ silent: true })]);
      }
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorCreateFailed'));
    } finally {
      setCreating(false);
    }
  };

  const handleQuickRandomJoin = async () => {
    if (!user?.id || quickJoining) return;
    setErrorMsg('');
    setBannerNotice('');
    setQuickJoining(true);
    try {
      await ensureAudioContext();
      const res = await quickJoinArcadeSpin(minQuickCost, maxQuickCost);
      if (!res?.success) {
        throw new Error(res?.error || t('s2.spinGame.errorJoinFailed'));
      }
      if (res?.session?.id) {
        setFocusedSessionId(res.session.id);
      }
      setBannerNotice(
        res?.matched === 'joined'
          ? t('phase10.arcade.quickJoinedExisting', { defaultValue: 'تم إدخالك في جولة مناسبة فوراً!' })
          : t('phase10.arcade.quickCreatedNew', { defaultValue: 'تم فتح جولة جديدة في نطاقك السعري وبانتظار اللاعبين' })
      );
      await Promise.all([refreshWallet(), refreshLobby({ silent: true })]);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorJoinFailed'));
    } finally {
      setQuickJoining(false);
    }
  };

  const handleJoinSession = async (sessionId, code = null) => {
    if (!user?.id || busyAction || !sessionId) return;
    setErrorMsg('');
    setBusyAction(true);
    try {
      await ensureAudioContext();
      const res = await joinArcadeSpinSession(sessionId, code || joinCodeInput || urlInviteCode || null);
      if (!res?.success) {
        throw new Error(res?.error || t('s2.spinGame.errorJoinFailed'));
      }
      setFocusedSessionId(sessionId);
      await Promise.all([refreshWallet(), refreshLobby({ silent: true })]);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorJoinFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleJoinByCode = async (e) => {
    e?.preventDefault();
    const clean = joinCodeInput.trim().toUpperCase();
    if (!clean) return;
    setErrorMsg('');
    setBusyAction(true);
    try {
      const lookup = await fetchArcadeSpinLobby({ inviteCode: clean });
      if (!lookup?.focused_session?.id) {
        throw new Error(t('phase10.arcade.codeNotFound', { defaultValue: 'لم يتم العثور على جولة بهذا الكود أو أنها انتهت' }));
      }
      setFocusedSessionId(lookup.focused_session.id);
      setSearchParams({ spin: lookup.focused_session.id, code: clean }, { replace: true });
      await handleJoinSession(lookup.focused_session.id, clean);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorJoinFailed'));
      setBusyAction(false);
    }
  };

  const handleLeaveSession = async () => {
    if (!activeSession?.id || busyAction) return;
    setErrorMsg('');
    setBusyAction(true);
    try {
      const res = await leaveArcadeSpinSession(activeSession.id);
      if (!res?.success) throw new Error(res?.error || t('s2.spinGame.errorLeaveFailed'));
      await Promise.all([refreshWallet(), refreshLobby({ silent: true })]);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorLeaveFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelSession = async () => {
    if (!activeSession?.id || busyAction) return;
    setErrorMsg('');
    setBusyAction(true);
    try {
      const res = await cancelArcadeSpinSession(activeSession.id);
      if (!res?.success) throw new Error(res?.error || t('s2.spinGame.errorCancelFailed'));
      setConfirmCancel(false);
      setFocusedSessionId(null);
      await Promise.all([refreshWallet(), refreshLobby({ silent: true })]);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorCancelFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleManualSpin = async () => {
    if (!activeSession?.id || busyAction) return;
    setErrorMsg('');
    setBusyAction(true);
    try {
      await ensureAudioContext();
      const res = await triggerArcadeSpinSession(activeSession.id);
      if (!res?.success) throw new Error(res?.error || t('s2.spinGame.errorSpinStartFailed'));
      await refreshLobby({ silent: true });
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorSpinStartFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!activeSession?.id || !activeSession?.invite_code) return;
    const shareUrl = `${window.location.origin}/games?spin=${activeSession.id}&code=${activeSession.invite_code}`;
    try {
      await navigator.clipboard?.writeText?.(shareUrl);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setBannerNotice(shareUrl);
    }
  };

  const handleSendFriendInvite = async (friendId) => {
    if (!activeSession?.id || !friendId) return;
    setInvitingIds((prev) => ({ ...prev, [friendId]: 'sending' }));
    try {
      await inviteFriendToArcadeSpin(activeSession.id, friendId);
      setInvitingIds((prev) => ({ ...prev, [friendId]: 'sent' }));
    } catch {
      setInvitingIds((prev) => ({ ...prev, [friendId]: 'error' }));
    }
  };

  const activePlayers = Array.isArray(activeSession?.players) ? activeSession.players : [];
  const isJoinedActive = activePlayers.some((p) => String(p.user_id) === String(user?.id));
  const isCreatorActive = Boolean(user?.id && activeSession?.created_by && String(activeSession.created_by) === String(user.id));
  const activeNetPrize = activeSession
    ? Math.floor((activeSession.entry_cost || 0) * Math.max(activePlayers.length, 1) * ((100 - (activeSession.platform_fee_percent ?? 10)) / 100))
    : 0;
  const activeWinner =
    activeSession?.status === 'finished' && activeSession?.winner_id
      ? activePlayers.find((p) => String(p.user_id) === String(activeSession.winner_id))
      : null;

  const visibleRoundCards = modeTab === 'friends' ? lobby.friends_sessions : lobby.public_sessions;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-white pb-20">
      <Helmet>
        <title>{t('phase10.arcade.pageTitle', { defaultValue: 'صالة ألعاب فامو — عجلة الحظ ولوحة الشرف' })}</title>
      </Helmet>

      <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-4 space-y-5">
        {/* Visual Content Banner Managed from Admin Visual Content */}
        <DisplayLocation locationKey="games.arcade.banner" />

        {/* Hero Header */}
        <section className="rounded-3xl bg-gradient-to-br from-amber-500/15 via-slate-900/90 to-purple-600/15 border border-amber-400/25 p-4 sm:p-6 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <SpinWheelIcon className="w-14 h-14 sm:w-16 sm:h-16" live spinSlow />
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-400/30 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-200 mb-1">
                  <Sparkles className="w-3 h-3" />
                  <span>{t('phase10.arcade.eyebrow', { defaultValue: 'طاولات التحدي بالعملات' })}</span>
                </div>
                <h1 className="text-xl sm:text-3xl font-black tracking-tight text-white">
                  {t('phase10.arcade.title', { defaultValue: 'صالة ألعاب فامو' })}
                </h1>
                <p className="text-xs sm:text-sm text-white/70 mt-0.5">
                  {t('phase10.arcade.subtitle', { defaultValue: 'العب عجلة الحظ في الوضع العام أو ادعُ أصدقاءك لجولة خاصة وتصدّر لوحة الشرف الأسبوعية' })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="rounded-2xl bg-black/40 border border-amber-400/30 px-3.5 py-2 flex items-center gap-2">
                <span className="text-lg">🪙</span>
                <div>
                  <div className="text-[10px] text-white/55 font-bold">{t('s2.spinGame.myCoinsLabel')}</div>
                  <div className="text-sm sm:text-base font-black text-amber-300" dir="ltr">
                    {userCoins.toLocaleString()}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void refreshLobby();
                  void refreshLeaderboard(lbPeriod);
                  void refreshHonorAndRooms();
                }}
                aria-label={t('s2.roomsLobby.refreshRoomsAria')}
                className="w-10 h-10 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center transition"
              >
                <RefreshCw className={`w-4 h-4 ${loadingLobby ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {staffPractice ? (
            <div className="mt-3 rounded-xl bg-teal-900/60 border border-teal-400/40 px-3 py-2 text-xs font-bold text-teal-100">
              {t('s2.spinGame.staffPracticeBanner')}
            </div>
          ) : null}
        </section>

        {/* Live Voice Rooms Playing Games Right Now */}
        {liveRooms.length > 0 ? (
          <section className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-amber-200">
                <Mic className="w-4 h-4 text-emerald-400 animate-pulse" />
                <span>{t('phase10.arcade.liveRoomsPlaying', { defaultValue: 'غرف صوتية تلعب الآن' })}</span>
              </div>
              <Link to="/rooms" className="text-[11px] font-bold text-white/70 hover:text-white inline-flex items-center gap-1">
                <span>{t('s2.liveRoom.backToRooms')}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-1 hide-scrollbar">
              {liveRooms.map((room) => (
                <Link
                  key={room.id}
                  to={`/rooms/${room.id}`}
                  className="shrink-0 flex items-center gap-2.5 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 px-3 py-2 transition"
                >
                  <SpinWheelIcon className="w-8 h-8" live />
                  <div className="min-w-0 max-w-[140px]">
                    <div className="text-xs font-bold text-white truncate">{room.title}</div>
                    <div className="text-[10px] text-emerald-300 font-semibold truncate">
                      {room.topic || t('s2.gamesLobby.spinName')}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {errorMsg ? (
          <div role="alert" className="rounded-2xl bg-rose-500/20 border border-rose-400/40 px-4 py-2.5 text-sm font-semibold text-rose-100 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} className="p-1 hover:bg-white/10 rounded-full">
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : null}

        {bannerNotice ? (
          <div role="status" className="rounded-2xl bg-emerald-500/20 border border-emerald-400/40 px-4 py-2.5 text-sm font-semibold text-emerald-100 flex items-center justify-between gap-2">
            <span>{bannerNotice}</span>
            <button type="button" onClick={() => setBannerNotice('')} className="p-1 hover:bg-white/10 rounded-full">
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : null}

        {/* Mode Switcher: Public vs Friends */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-2xl bg-white/5 border border-white/10 p-1">
              <button
                type="button"
                data-testid="arcade-mode-public"
                onClick={() => setModeTab('public')}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition flex items-center gap-1.5 ${
                  modeTab === 'public' ? 'bg-amber-500 text-slate-950 shadow-lg' : 'text-white/70 hover:text-white'
                }`}
              >
                <Zap className="w-4 h-4" />
                <span>{t('phase10.arcade.publicMode', { defaultValue: 'الوضع العام' })}</span>
              </button>
              <button
                type="button"
                data-testid="arcade-mode-friends"
                onClick={() => setModeTab('friends')}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition flex items-center gap-1.5 ${
                  modeTab === 'friends' ? 'bg-purple-500 text-white shadow-lg' : 'text-white/70 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>{t('phase10.arcade.friendsMode', { defaultValue: 'وضع الأصدقاء' })}</span>
              </button>
            </div>

            <button
              type="button"
              data-testid="arcade-open-create-btn"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 px-4 py-2.5 text-xs sm:text-sm font-black shadow-lg hover:brightness-105 transition active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>
                {modeTab === 'friends'
                  ? t('phase10.arcade.createFriendsRound', { defaultValue: 'إنشاء جولة أصدقاء' })
                  : t('phase10.arcade.createPublicRound', { defaultValue: 'افتح جولة عامة جديدة' })}
              </span>
            </button>
          </div>

          {/* Public Mode: Random Quick Match Range Filter */}
          {modeTab === 'public' ? (
            <div
              data-testid="arcade-quick-join-bar"
              className="rounded-3xl bg-white/5 border border-amber-400/25 p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="text-sm font-black text-amber-200 flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <span>{t('phase10.arcade.quickJoinTitle', { defaultValue: 'الالتحاق العشوائي السريع' })}</span>
                </div>
                <p className="text-xs text-white/65">
                  {t('phase10.arcade.quickJoinDesc', { defaultValue: 'حدد نطاق قيمة الاشتراك وسنُدخلك فوراً في أول جولة مناسبة لك' })}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs text-white/70 flex items-center gap-1.5">
                  <span>{t('phase10.arcade.fromCoins', { defaultValue: 'من' })}</span>
                  <select
                    value={minQuickCost}
                    onChange={(e) => setMinQuickCost(Number(e.target.value))}
                    className="rounded-xl bg-slate-900 border border-white/20 px-2.5 py-1.5 text-xs font-bold text-amber-300"
                    dir="ltr"
                  >
                    {ENTRY_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c.toLocaleString()} 🪙
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs text-white/70 flex items-center gap-1.5">
                  <span>{t('phase10.arcade.toCoins', { defaultValue: 'إلى' })}</span>
                  <select
                    value={maxQuickCost}
                    onChange={(e) => setMaxQuickCost(Number(e.target.value))}
                    className="rounded-xl bg-slate-900 border border-white/20 px-2.5 py-1.5 text-xs font-bold text-amber-300"
                    dir="ltr"
                  >
                    {ENTRY_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c.toLocaleString()} 🪙
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  data-testid="arcade-quick-join-btn"
                  onClick={handleQuickRandomJoin}
                  disabled={quickJoining || !user?.id}
                  className="rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-4 py-2 text-xs font-black transition active:scale-95 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {quickJoining ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                  <span>{t('phase10.arcade.quickJoinBtn', { defaultValue: 'التحاق عشوائي الآن' })}</span>
                </button>
              </div>
            </div>
          ) : (
            /* Friends Mode: Incoming Invites & Join by Code */
            <div className="space-y-3">
              <form
                onSubmit={handleJoinByCode}
                className="rounded-3xl bg-purple-500/10 border border-purple-400/25 p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-black text-purple-200">
                    {t('phase10.arcade.joinByCodeTitle', { defaultValue: 'انضمام بكود جولة الأصدقاء' })}
                  </div>
                  <p className="text-xs text-white/65">
                    {t('phase10.arcade.joinByCodeDesc', { defaultValue: 'أدخل كود الدعوة المكون من ٦ أحرف للالتحاق بجولة صديقك فوراً' })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="ABC123"
                    dir="ltr"
                    className="w-28 rounded-xl bg-slate-950 border border-purple-400/40 px-3 py-2 text-xs font-mono font-black tracking-widest text-white uppercase text-center"
                  />
                  <button
                    type="submit"
                    disabled={busyAction || !joinCodeInput.trim()}
                    className="rounded-xl bg-purple-500 hover:bg-purple-400 text-white px-4 py-2 text-xs font-black disabled:opacity-50"
                  >
                    {t('s2.roomsLobby.join')}
                  </button>
                </div>
              </form>

              {lobby.my_invites?.length > 0 ? (
                <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-3 space-y-2">
                  <div className="text-xs font-black text-amber-200">
                    {t('phase10.arcade.incomingFriendInvites', { defaultValue: 'دعوات أصدقاء بانتظارك' })}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {lobby.my_invites.map((inv) => (
                      <div
                        key={inv.invite_id}
                        className="flex items-center gap-2.5 rounded-2xl bg-slate-900/90 border border-amber-400/30 px-3 py-2"
                      >
                        <img
                          src={inv.inviter_avatar || FALLBACK_AVATAR}
                          alt={inv.inviter_name}
                          className="w-7 h-7 rounded-full object-cover"
                        />
                        <div className="text-xs">
                          <div className="font-bold text-white">{inv.inviter_name}</div>
                          <div className="text-[10px] text-amber-300" dir="ltr">
                            🪙 {Number(inv.entry_cost || 0).toLocaleString()} • {inv.player_count}/{inv.max_players}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleJoinSession(inv.session_id, inv.invite_code)}
                          className="rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1.5 text-xs font-black"
                        >
                          {t('s2.roomsLobby.join')}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* Create Round Live-Wheel Setup Card */}
          {showCreateForm ? (
            <div className="rounded-3xl bg-slate-900/95 border border-amber-400/35 p-5 grid grid-cols-1 md:grid-cols-2 gap-5 items-center shadow-2xl">
              <div className="flex flex-col items-center justify-center rounded-2xl bg-gradient-to-b from-amber-500/10 to-transparent py-3 border border-white/10">
                <SpinWheelCanvas
                  slots={createMaxPlayers}
                  players={[]}
                  prizeCoins={Math.floor((staffPractice ? 0 : createCost) * createMaxPlayers * 0.9)}
                  size={200}
                  staffPractice={staffPractice}
                />
                <div className="mt-2 text-xs font-black text-amber-300">
                  {t('s2.spinGame.prizeLabel')}: 🪙 {Math.floor((staffPractice ? 0 : createCost) * createMaxPlayers * 0.9).toLocaleString()}
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-black text-white">
                    {modeTab === 'friends'
                      ? t('phase10.arcade.setupFriendsTitle', { defaultValue: 'إعداد جولة أصدقاء خاصة' })
                      : t('phase10.arcade.setupPublicTitle', { defaultValue: 'إعداد جولة عامة جديدة' })}
                  </h2>
                  <button type="button" onClick={() => setShowCreateForm(false)} className="p-1.5 rounded-full hover:bg-white/10">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <div className="text-xs font-bold text-white/75 mb-1.5">{t('s2.spinGame.numberOfPlayers')}</div>
                  <div className="grid grid-cols-5 gap-2">
                    {PLAYER_OPTIONS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setCreateMaxPlayers(n)}
                        className={`py-2 rounded-xl font-black text-sm transition ${
                          createMaxPlayers === n ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-white/80 hover:bg-white/20'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-white/75 mb-1.5">{t('s2.spinGame.entryCostLabel')}</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(staffPractice ? [0] : ENTRY_OPTIONS).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCreateCost(c)}
                        className={`py-2 rounded-xl font-bold text-xs transition ${
                          createCost === c ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-white/80 hover:bg-white/20'
                        }`}
                        dir="ltr"
                      >
                        {c.toLocaleString()} 🪙
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCreateSession}
                  disabled={creating || !user?.id}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 font-black text-sm shadow-lg hover:brightness-105 disabled:opacity-50"
                >
                  {creating ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : t('s2.spinGame.createSpinGame')}
                </button>
              </div>
            </div>
          ) : null}

          {/* Main Arena Grid: Open Round Cards + Active Interactive Stage */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left/Top: Active Wheel Stage */}
            <div className="lg:col-span-5 rounded-3xl bg-slate-900/90 border border-amber-400/30 p-4 flex flex-col gap-3 shadow-2xl">
              {activeSession ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <SpinWheelIcon className="w-8 h-8" live spinSlow={isAnimatingSpin} />
                      <div className="min-w-0">
                        <div className="text-sm font-black text-white truncate">
                          {activeSession.mode === 'friends'
                            ? t('phase10.arcade.friendsMode', { defaultValue: 'وضع الأصدقاء' })
                            : t('phase10.arcade.publicMode', { defaultValue: 'الوضع العام' })}
                        </div>
                        <div className="text-[11px] text-amber-300 font-bold" dir="ltr">
                          🪙 {Number(activeSession.entry_cost || 0).toLocaleString()} • {activePlayers.length}/{activeSession.max_players}
                        </div>
                      </div>
                    </div>

                    {countdownSec !== null && activeSession.status === 'waiting' ? (
                      <div className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 text-xs font-black text-emerald-200" dir="ltr">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{countdownSec}s</span>
                      </div>
                    ) : null}
                  </div>

                  {activeSession.mode === 'friends' && activeSession.invite_code ? (
                    <div className="rounded-2xl bg-purple-500/15 border border-purple-400/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs">
                        <span className="text-white/70">{t('phase10.arcade.inviteCodeLabel', { defaultValue: 'كود الدعوة:' })} </span>
                        <span className="font-mono font-black text-purple-200 tracking-widest" dir="ltr">
                          {activeSession.invite_code}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleCopyInviteLink}
                          className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] font-bold"
                        >
                          {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedCode ? t('s2.roomCore.copied') : t('phase10.arcade.copyLink', { defaultValue: 'نسخ الرابط' })}</span>
                        </button>
                        {activeSession.status === 'waiting' && (isCreatorActive || isJoinedActive) ? (
                          <button
                            type="button"
                            onClick={() => setInviteModalOpen(true)}
                            className="inline-flex items-center gap-1 rounded-xl bg-purple-500 hover:bg-purple-400 px-2.5 py-1 text-[11px] font-black text-white"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{t('phase10.arcade.inviteFriendsBtn', { defaultValue: 'دعوة أصدقاء' })}</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  <div className="flex justify-center py-1">
                    <SpinWheelCanvas
                      slots={activeSession.max_players}
                      players={activePlayers}
                      rotation={wheelRotation}
                      prizeCoins={activeNetPrize}
                      size={224}
                      spinning={isAnimatingSpin || activeSession.status === 'spinning'}
                      staffPractice={staffPractice}
                    />
                  </div>

                  {activeWinner ? (
                    <div className="rounded-2xl bg-amber-500/20 border border-amber-400/50 p-3 flex items-center gap-3">
                      <img
                        src={activeWinner.avatar_url || FALLBACK_AVATAR}
                        alt={activeWinner.name}
                        className="w-11 h-11 rounded-full border-2 border-amber-300 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-bold text-amber-300">🏆 {t('s2.spinGame.winnerTitle')}</div>
                        <div className="text-sm font-black text-white truncate">{activeWinner.name}</div>
                      </div>
                      <div className="text-base font-black text-amber-200 shrink-0" dir="ltr">
                        +{Number(activeSession.winner_coins || 0).toLocaleString()} 🪙
                      </div>
                    </div>
                  ) : null}

                  {/* Players seats */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {Array.from({ length: activeSession.max_players }, (_, i) => {
                      const pl = activePlayers.find((p) => Number(p.seat_number) === i + 1);
                      return (
                        <div
                          key={i}
                          className={`rounded-xl border px-2.5 py-1.5 flex items-center gap-2 ${
                            pl ? 'border-white/15 bg-white/10' : 'border-white/5 bg-white/[0.03]'
                          }`}
                        >
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: SEAT_COLORS[i % SEAT_COLORS.length] }} />
                          {pl ? (
                            <>
                              <img src={pl.avatar_url || FALLBACK_AVATAR} alt={pl.name} className="w-5 h-5 rounded-full object-cover shrink-0" />
                              <span className="text-xs font-bold text-white truncate">{pl.name}</span>
                            </>
                          ) : (
                            <span className="text-[11px] text-white/35">{t('s2.spinGame.seatNumber', { seat: i + 1 })}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Round Controls */}
                  {activeSession.status === 'waiting' ? (
                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap gap-2">
                        {!isJoinedActive && activePlayers.length < activeSession.max_players ? (
                          <button
                            type="button"
                            onClick={() => handleJoinSession(activeSession.id)}
                            disabled={busyAction}
                            className="flex-1 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition disabled:opacity-50"
                          >
                            {t('s2.spinGame.joinWithCost', { amount: Number(activeSession.entry_cost || 0).toLocaleString() })}
                          </button>
                        ) : null}

                        {isJoinedActive ? (
                          <button
                            type="button"
                            onClick={handleLeaveSession}
                            disabled={busyAction}
                            className="flex-1 py-2.5 rounded-2xl border border-white/20 text-white/80 font-bold text-xs hover:bg-white/10"
                          >
                            {t('s2.spinGame.leaveAndRefund')}
                          </button>
                        ) : null}

                        {isCreatorActive && activePlayers.length >= 2 ? (
                          <button
                            type="button"
                            onClick={handleManualSpin}
                            disabled={busyAction}
                            className="flex-1 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs"
                          >
                            {t('s2.spinGame.spinAction')}
                          </button>
                        ) : null}
                      </div>

                      {isCreatorActive ? (
                        !confirmCancel ? (
                          <button
                            type="button"
                            onClick={() => setConfirmCancel(true)}
                            className="w-full py-1.5 rounded-xl text-[11px] font-bold text-rose-300 hover:bg-rose-500/15"
                          >
                            {t('s2.spinGame.cancelGame')}
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 rounded-xl bg-rose-500/15 border border-rose-400/30 p-1.5">
                            <button
                              type="button"
                              onClick={handleCancelSession}
                              disabled={busyAction}
                              className="flex-1 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-black"
                            >
                              {t('s2.liveRoom.confirm')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancel(false)}
                              className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-bold"
                            >
                              {t('common.cancel')}
                            </button>
                          </div>
                        )
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="py-10 text-center flex flex-col items-center gap-3">
                  <SpinWheelCanvas slots={4} players={[]} size={172} />
                  <div className="text-sm font-black text-white">
                    {t('phase10.arcade.noFocusedRound', { defaultValue: 'اختر جولة مفتوحة أو افتح جولة جديدة الآن!' })}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Round Cards List */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm sm:text-base font-black text-white">
                  {modeTab === 'friends'
                    ? t('phase10.arcade.activeFriendsRounds', { defaultValue: 'جولات الأصدقاء النشطة' })
                    : t('phase10.arcade.openPublicRounds', { defaultValue: 'الجولات العامة المتاحة للانضمام' })}
                </h2>
                <span className="text-xs font-bold text-white/55" dir="ltr">
                  {visibleRoundCards.length}
                </span>
              </div>

              {loadingLobby ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                </div>
              ) : visibleRoundCards.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center space-y-2">
                  <div className="text-sm font-bold text-white/80">
                    {t('phase10.arcade.noOpenRounds', { defaultValue: 'لا توجد جولات مفتوحة حالياً في هذا الوضع' })}
                  </div>
                  <p className="text-xs text-white/50">
                    {t('phase10.arcade.noOpenRoundsHint', { defaultValue: 'افتح جولة جديدة أو استخدم الالتحاق العشوائي ليبدأ التحدي!' })}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {visibleRoundCards.map((round) => {
                    const joined = (round.players || []).some((p) => String(p.user_id) === String(user?.id));
                    const selected = activeSession && String(activeSession.id) === String(round.id);
                    const pot = Math.floor((round.entry_cost || 0) * Math.max(round.max_players, 1) * 0.9);
                    return (
                      <div
                        key={round.id}
                        data-testid="arcade-round-card"
                        onClick={() => setFocusedSessionId(round.id)}
                        className={`cursor-pointer rounded-2xl border p-3.5 transition flex flex-col justify-between gap-3 ${
                          selected
                            ? 'bg-amber-500/15 border-amber-400/60 shadow-[0_0_24px_rgba(245,158,11,0.2)]'
                            : 'bg-white/5 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SpinWheelIcon className="w-10 h-10" live={round.status === 'spinning'} />
                            <div className="min-w-0">
                              <div className="text-xs font-black text-white truncate">
                                {round.creator_name || t('s2.spinGame.fallbackUser')}
                              </div>
                              <div className="text-xs font-black text-amber-300" dir="ltr">
                                🪙 {Number(round.entry_cost || 0).toLocaleString()}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                              round.status === 'spinning'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-white/10 text-white/80'
                            }`}
                            dir="ltr"
                          >
                            {round.player_count} / {round.max_players}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center -space-x-2">
                            {(round.players || []).slice(0, 4).map((p) => (
                              <img
                                key={p.user_id}
                                src={p.avatar_url || FALLBACK_AVATAR}
                                alt={p.name}
                                className="w-6 h-6 rounded-full ring-2 ring-slate-900 object-cover"
                              />
                            ))}
                          </div>
                          <div className="text-[11px] font-bold text-emerald-300" dir="ltr">
                            🏆 {pot.toLocaleString()} 🪙
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {round.status === 'waiting' && !joined && round.player_count < round.max_players ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleJoinSession(round.id, round.invite_code);
                              }}
                              className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition"
                            >
                              {t('s2.roomsLobby.join')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFocusedSessionId(round.id);
                              }}
                              className="flex-1 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition"
                            >
                              {joined
                                ? t('phase10.arcade.youJoinedBtn', { defaultValue: 'أنت منضم • عرض' })
                                : t('phase10.arcade.watchRoundBtn', { defaultValue: 'متابعة الجولة' })}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Temporary Honor Podium + Configured Badges & Gift Bag Rewards */}
        <section
          data-testid="arcade-honor-podium"
          className="rounded-3xl bg-gradient-to-br from-amber-500/10 via-slate-900/95 to-indigo-500/10 border border-amber-400/25 p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-400" />
              <h2 className="text-base sm:text-lg font-black text-white">
                {isAr
                  ? honorData.settings?.banner_title_ar || 'لوحة الشرف المؤقتة وجوائز الأسبوع'
                  : honorData.settings?.banner_title_en || 'Temporary Honor Podium & Weekly Rewards'}
              </h2>
            </div>
            <span className="text-[11px] font-bold text-amber-200/80">
              {t('phase10.arcade.rewardsNote', { defaultValue: 'شارات مؤقتة + هدايا حقيبة لأوائل الترتيب' })}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[1, 2, 3].map((rankNum) => {
              const podiumWinner = (honorData.honor_podium || []).find((p) => Number(p.rank) === rankNum);
              const tierCfg = (honorData.settings?.rank_rewards || []).find((r) => Number(r.rank) === rankNum);
              return (
                <div
                  key={rankNum}
                  className={`rounded-2xl border p-3.5 space-y-2.5 ${
                    rankNum === 1
                      ? 'bg-amber-500/15 border-amber-400/50'
                      : rankNum === 2
                        ? 'bg-slate-200/10 border-slate-300/35'
                        : 'bg-orange-500/10 border-orange-400/35'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black text-amber-200">
                      {rankNum === 1 ? '🥇 #1' : rankNum === 2 ? '🥈 #2' : '🥉 #3'}
                    </span>
                    {podiumWinner ? (
                      <span className="text-xs font-black text-emerald-300" dir="ltr">
                        {Number(podiumWinner.arcade_points || 0).toLocaleString()} pts
                      </span>
                    ) : null}
                  </div>

                  {podiumWinner ? (
                    <Link to={`/user/${podiumWinner.profile_id}`} className="flex items-center gap-2.5 hover:opacity-90">
                      <img
                        src={podiumWinner.avatar_url || FALLBACK_AVATAR}
                        alt={podiumWinner.name}
                        className="w-10 h-10 rounded-full object-cover border-2 border-amber-300"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-black text-white truncate">{podiumWinner.name}</div>
                        <div className="text-[11px] text-white/60" dir="ltr">
                          {podiumWinner.wins_count} W • 🪙 {Number(podiumWinner.coins_won || 0).toLocaleString()}
                        </div>
                      </div>
                    </Link>
                  ) : (
                    <div className="text-xs text-white/50 py-2">
                      {t('phase10.arcade.openPodiumSlot', { defaultValue: 'المركز متاح — تنافس هذا الأسبوع!' })}
                    </div>
                  )}

                  {tierCfg ? (
                    <div className="rounded-xl bg-black/30 border border-white/10 p-2 space-y-1 text-[11px]">
                      {tierCfg.badge_item_code ? (
                        <div className="flex items-center gap-1.5 text-amber-200 font-bold">
                          <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="truncate">
                            {isAr ? tierCfg.badge_name_ar || tierCfg.badge_item_code : tierCfg.badge_name_en || tierCfg.badge_item_code}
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
                            {isAr ? tierCfg.gift_name_ar || tierCfg.gift_code : tierCfg.gift_name_en || tierCfg.gift_code}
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
        </section>

        {/* Global Games Arcade Leaderboard */}
        <section
          data-testid="arcade-leaderboard"
          className="rounded-3xl bg-white/5 border border-white/10 p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              <h2 className="text-base sm:text-lg font-black text-white">
                {t('phase10.arcade.globalLeaderboardTitle', { defaultValue: 'الليدربورد العام لألعاب فامو' })}
              </h2>
            </div>

            <div className="inline-flex rounded-xl bg-black/30 border border-white/10 p-1">
              {[
                { id: '24h', label: t('s2.chatGifts.period24h') },
                { id: '7d', label: t('s2.chatGifts.period7d') },
                { id: 'all', label: t('s2.chatGifts.periodAll') },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setLbPeriod(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    lbPeriod === p.id ? 'bg-amber-500 text-slate-950' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {loadingLb ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="py-8 text-center text-sm text-white/55">
              {t('s2.chatGifts.leaderboardLoadFailed', { defaultValue: 'لا توجد نتائج في هذه الفترة بعد' })}
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {leaderboard.map((row) => (
                <Link
                  key={row.user_id}
                  to={`/user/${row.profile_id}`}
                  className="py-2.5 px-2 flex items-center justify-between gap-3 hover:bg-white/5 rounded-xl transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 text-center font-black text-sm text-amber-300" dir="ltr">
                      #{row.rank}
                    </span>
                    <img
                      src={row.avatar_url || FALLBACK_AVATAR}
                      alt={row.name}
                      className="w-9 h-9 rounded-full object-cover border border-white/20"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{row.name}</div>
                      <div className="text-[11px] text-white/55" dir="ltr">
                        {row.wins_count} W • {row.rounds_played} rounds
                      </div>
                    </div>
                  </div>

                  <div className="text-end shrink-0" dir="ltr">
                    <div className="text-sm font-black text-amber-300">
                      {Number(row.arcade_points || 0).toLocaleString()} pts
                    </div>
                    <div className="text-[11px] text-emerald-300 font-bold">
                      🪙 {Number(row.coins_won || 0).toLocaleString()}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Friend Invite Modal */}
      {inviteModalOpen ? (
        <div
          className="fixed inset-0 z-[95] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInviteModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-slate-900 border border-purple-400/35 p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                {t('phase10.arcade.inviteFriendsTitle', { defaultValue: 'دعوة الأصدقاء لجولة العجلة' })}
              </h3>
              <button type="button" onClick={() => setInviteModalOpen(false)} className="p-1.5 rounded-full hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={friendSearch}
              onChange={(e) => setFriendSearch(e.target.value)}
              placeholder={t('phase10.arcade.searchFriendsPlaceholder', { defaultValue: 'ابحث بالاسم أو المعرف...' })}
              className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-sm text-white"
            />
            <div className="max-h-72 overflow-y-auto divide-y divide-white/10">
              {loadingFriends ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-purple-400" />
                </div>
              ) : friendResults.length === 0 ? (
                <div className="py-6 text-center text-xs text-white/55">
                  {t('phase10.arcade.noFriendsFound', { defaultValue: 'لا توجد نتائج مطابقة' })}
                </div>
              ) : (
                friendResults.map((fr) => {
                  const status = invitingIds[fr.id];
                  return (
                    <div key={fr.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={fr.avatar_url || FALLBACK_AVATAR}
                          alt={fr.name}
                          className="w-8 h-8 rounded-full object-cover"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{fr.name}</div>
                          <div className="text-[10px] text-white/50" dir="ltr">
                            #{fr.profile_id}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={status === 'sending' || status === 'sent'}
                        onClick={() => void handleSendFriendInvite(fr.id)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${
                          status === 'sent'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                            : 'bg-purple-500 hover:bg-purple-400 text-white'
                        }`}
                      >
                        {status === 'sent'
                          ? t('phase10.arcade.invitedBtn', { defaultValue: 'تمت الدعوة ✓' })
                          : t('phase10.arcade.sendInviteBtn', { defaultValue: 'دعوة' })}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
