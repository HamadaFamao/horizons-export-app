import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  Trophy,
  Users,
  Zap,
  Plus,
  Shuffle,
  ArrowLeft,
  ArrowRight,
  UserPlus,
  Copy,
  Check,
  Loader2,
  X,
  Mic,
  ArrowUpRight,
  Clock,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { fetchUserWallet } from '@/lib/walletUtils';
import DisplayLocation from '@/components/visual/DisplayLocation';
import SpinWheelIcon from '@/components/games/SpinWheelIcon';
import RaceGameIcon from '@/components/games/RaceGameIcon';
import LudoGameIcon from '@/components/games/LudoGameIcon';
import TriviaGameIcon from '@/components/games/TriviaGameIcon';
import SlotGameIcon from '@/components/games/SlotGameIcon';
import SlotGame from '@/components/room/SlotGame';
import CrackGameIcon from '@/components/games/CrackGameIcon';
import CrackGame from '@/components/room/CrackGame';
import SpinWheelCanvas, { SEAT_COLORS, useSpinAudio } from '@/components/games/SpinWheelCanvas';
import ArcadeLeaderboardPanel from '@/components/games/ArcadeLeaderboardPanel';
import ArcadeRaceView from '@/components/games/ArcadeRaceView';
import ArcadeLudoView from '@/components/games/ArcadeLudoView';
import ArcadeTriviaDirectory from '@/components/games/ArcadeTriviaDirectory';
import {
  fetchArcadeSpinLobby,
  fetchArcadeRaceLobby,
  fetchArcadeLudoLobby,
  listLiveTriviaHosts,
  createArcadeSpinSession,
  joinArcadeSpinSession,
  joinArcadeRaceSession,
  joinArcadeLudoSession,
  quickJoinArcadeSpin,
  leaveArcadeSpinSession,
  cancelArcadeSpinSession,
  triggerArcadeSpinSession,
  finishArcadeSpinSession,
  requestArcadeSpinRematch,
  listInvitableArcadeFriends,
  inviteFriendToArcadeSpin,
  fetchLiveGamingRooms,
} from '@/lib/gamesArcadeService';

const ENTRY_OPTIONS = [100, 200, 500, 1000, 5000, 10000];
const PLAYER_OPTIONS = [2, 4, 6, 8, 10];
const EMPTY_ARRAY = [];
const FALLBACK_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="48" fill="#1e293b"/><circle cx="48" cy="38" r="16" fill="#475569"/><path d="M18 84c6-16 20-24 30-24s24 8 30 24" fill="#475569"/></svg>'
  );

function resolveInitialView({
  urlGame,
  urlTab,
  urlInviteCode,
  urlMode,
  hasQuickParams,
  urlSessionId,
  urlRaceId,
  urlLudoId,
}) {
  if (urlTab === 'leaderboard') return 'leaderboard';
  if (urlInviteCode || urlMode === 'friends') return 'friends';
  if (hasQuickParams) return 'quick';
  if (urlMode === 'public' || urlSessionId || urlRaceId || urlLudoId) return 'public';
  if (
    urlGame === 'spin' ||
    urlGame === 'race' ||
    urlGame === 'ludo' ||
    urlGame === 'trivia' ||
    urlGame === 'slots' ||
    urlGame === 'slot' ||
    urlGame === 'crack'
  ) {
    return 'game-hub';
  }
  return 'hub';
}

export default function GamesArcadePage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlGame = searchParams.get('game') || null;
  const urlRaceId = searchParams.get('race') || null;
  const urlLudoId = searchParams.get('ludo') || null;
  const urlSessionId = searchParams.get('spin') || null;
  const urlInviteCode = searchParams.get('code') || null;
  const urlMode = searchParams.get('mode') || null;
  const urlTab = searchParams.get('tab') || null;
  const hasQuickParams = searchParams.has('quickMin') || searchParams.has('quickMax');
  const qMin = Number(searchParams.get('quickMin'));
  const qMax = Number(searchParams.get('quickMax'));

  const [selectedGame, setSelectedGame] = useState(() =>
    urlGame === 'ludo' || Boolean(urlLudoId)
      ? 'ludo'
      : urlGame === 'race' || Boolean(urlRaceId)
        ? 'race'
        : urlGame === 'trivia'
          ? 'trivia'
          : urlGame === 'slots' || urlGame === 'slot'
            ? 'slots'
            : urlGame === 'crack'
              ? 'crack'
              : 'spin'
  );
  const [activeView, setActiveView] = useState(() =>
    resolveInitialView({
      urlGame,
      urlTab,
      urlInviteCode,
      urlMode,
      hasQuickParams,
      urlSessionId,
      urlRaceId,
      urlLudoId,
    })
  );
  const [modeTab, setModeTab] = useState(
    urlInviteCode || urlMode === 'friends' ? 'friends' : 'public'
  );
  const [raceRefreshSignal, setRaceRefreshSignal] = useState(0);
  const [ludoRefreshSignal, setLudoRefreshSignal] = useState(0);
  const [triviaRefreshSignal, setTriviaRefreshSignal] = useState(0);
  const prevNonLbViewRef = useRef('hub');
  if (activeView !== 'leaderboard') {
    prevNonLbViewRef.current = activeView;
  }
  const [userCoins, setUserCoins] = useState(0);
  const [lobby, setLobby] = useState({
    public_sessions: [],
    friends_sessions: [],
    my_invites: [],
    focused_session: null,
  });
  const [raceHubLobby, setRaceHubLobby] = useState({
    public_sessions: [],
    friends_sessions: [],
    my_invites: [],
  });
  const [ludoHubLobby, setLudoHubLobby] = useState({
    public_sessions: [],
    friends_sessions: [],
    my_invites: [],
  });
  const [triviaDirectoryData, setTriviaDirectoryData] = useState({
    sessions: [],
    my_room: null,
    my_broadcast: null,
  });
  const [raceHasActiveSession, setRaceHasActiveSession] = useState(false);
  const [ludoHasActiveSession, setLudoHasActiveSession] = useState(false);
  const [loadingLobby, setLoadingLobby] = useState(
    () =>
      urlGame !== 'race' &&
      !urlRaceId &&
      urlGame !== 'ludo' &&
      !urlLudoId &&
      urlGame !== 'trivia' &&
      urlGame !== 'slots' &&
      urlGame !== 'slot' &&
      urlGame !== 'crack'
  );
  const [focusedSessionId, setFocusedSessionId] = useState(urlSessionId);

  // Create form state (all 6 entry options always available)
  const [createMode, setCreateMode] = useState(
    urlInviteCode || urlMode === 'friends' ? 'friends' : 'public'
  );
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
  const [liveRooms, setLiveRooms] = useState([]);
  const [countdownSec, setCountdownSec] = useState(null);
  const [dismissedIds, setDismissedIds] = useState(() => new Set());
  const [soundMuted, setSoundMuted] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage?.getItem('famo_arcade_sound_muted') === '1';
    } catch {
      return false;
    }
  });

  const toggleSoundMuted = useCallback(() => {
    setSoundMuted((prev) => {
      const next = !prev;
      try {
        window.localStorage?.setItem('famo_arcade_sound_muted', next ? '1' : '0');
      } catch {
        // non-fatal
      }
      return next;
    });
  }, []);

  const spinFrameRef = useRef(null);
  const animatedSessionRef = useRef(null);
  const autoSettlingRef = useRef(null);
  const serverOffsetMsRef = useRef(0);
  const triggeredAutoStartRef = useRef(null);
  const lastTickSecRef = useRef(null);
  const { ensureAudioContext, startSpinSound, stopSpinSound, playResultSound, playCountdownTick } = useSpinAudio(soundMuted);
  const spinDepsRef = useRef({});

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
        if (data?.server_time) {
          const parsedServer = Date.parse(data.server_time);
          if (Number.isFinite(parsedServer)) {
            serverOffsetMsRef.current = parsedServer - Date.now();
          }
        }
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
        if (!silent) {
          setErrorMsg(err?.message || t('phase10.arcade.loadError', { defaultValue: 'تعذر تحميل جولات اللعب' }));
        }
      } finally {
        if (!silent) setLoadingLobby(false);
      }
    },
    [focusedSessionId, urlSessionId, urlInviteCode, t]
  );

  const refreshLiveRooms = useCallback(async () => {
    try {
      const rooms = await fetchLiveGamingRooms();
      setLiveRooms(Array.isArray(rooms) ? rooms : []);
    } catch {
      // non-fatal
    }
  }, []);

  const refreshRaceHubLobby = useCallback(async () => {
    try {
      const data = await fetchArcadeRaceLobby({});
      setRaceHubLobby({
        public_sessions: Array.isArray(data?.public_sessions) ? data.public_sessions : [],
        friends_sessions: Array.isArray(data?.friends_sessions) ? data.friends_sessions : [],
        my_invites: Array.isArray(data?.my_invites) ? data.my_invites : [],
      });
    } catch {
      // Non-fatal so Spin-only environments stay unaffected
    }
  }, []);

  const refreshLudoHubLobby = useCallback(async () => {
    try {
      const data = await fetchArcadeLudoLobby({});
      setLudoHubLobby({
        public_sessions: Array.isArray(data?.public_sessions) ? data.public_sessions : [],
        friends_sessions: Array.isArray(data?.friends_sessions) ? data.friends_sessions : [],
        my_invites: Array.isArray(data?.my_invites) ? data.my_invites : [],
      });
    } catch {
      // Non-fatal so Spin/Race-only environments stay unaffected
    }
  }, []);

  const refreshTriviaDirectory = useCallback(async () => {
    try {
      const data = await listLiveTriviaHosts();
      if (data && typeof data === 'object') {
        setTriviaDirectoryData({
          sessions: Array.isArray(data.sessions) ? data.sessions : [],
          my_room: data.my_room || null,
          my_broadcast: data.my_broadcast || null,
        });
      }
    } catch {
      // Non-fatal so Spin/Race/Ludo environments stay unaffected
    }
  }, []);

  const handleRaceActiveSessionChange = useCallback((sess) => {
    setRaceHasActiveSession(Boolean(sess?.id));
  }, []);

  const handleLudoActiveSessionChange = useCallback((sess) => {
    setLudoHasActiveSession(Boolean(sess?.id));
  }, []);

  useEffect(() => {
    if (selectedGame !== 'race' || activeView === 'hub' || activeView === 'game-hub') {
      setRaceHasActiveSession(false);
    }
    if (selectedGame !== 'ludo' || activeView === 'hub' || activeView === 'game-hub') {
      setLudoHasActiveSession(false);
    }
  }, [selectedGame, activeView]);

  useEffect(() => {
    void refreshWallet();
    void refreshLiveRooms();
    void refreshRaceHubLobby();
    void refreshLudoHubLobby();
    void refreshTriviaDirectory();
  }, [refreshWallet, refreshLiveRooms, refreshRaceHubLobby, refreshLudoHubLobby, refreshTriviaDirectory]);

  useEffect(() => {
    if (activeView === 'hub' || activeView === 'game-hub') {
      void refreshRaceHubLobby();
      void refreshLudoHubLobby();
      void refreshTriviaDirectory();
    }
  }, [activeView, refreshRaceHubLobby, refreshLudoHubLobby, refreshTriviaDirectory]);

  useEffect(() => {
    if (selectedGame === 'spin') {
      void refreshLobby();
    }
  }, [selectedGame, refreshLobby]);

  // Sync selectedGame, activeView & query-derived state when URL params change
  const lastUrlViewSigRef = useRef(
    `${urlGame || ''}|${urlTab || ''}|${urlInviteCode || ''}|${urlMode || ''}|${hasQuickParams ? '1' : '0'}|${urlSessionId || ''}|${urlRaceId || ''}|${urlLudoId || ''}`
  );
  useEffect(() => {
    if (urlGame === 'ludo' || Boolean(urlLudoId)) {
      setSelectedGame('ludo');
    } else if (urlGame === 'race' || Boolean(urlRaceId)) {
      setSelectedGame('race');
    } else if (urlGame === 'trivia') {
      setSelectedGame('trivia');
    } else if (urlGame === 'slots' || urlGame === 'slot') {
      setSelectedGame('slots');
    } else if (urlGame === 'crack') {
      setSelectedGame('crack');
    } else if (urlGame === 'spin' || Boolean(urlSessionId)) {
      setSelectedGame('spin');
    }

    const nextView = resolveInitialView({
      urlGame,
      urlTab,
      urlInviteCode,
      urlMode,
      hasQuickParams,
      urlSessionId,
      urlRaceId,
      urlLudoId,
    });
    const nextUrlViewSig = `${urlGame || ''}|${urlTab || ''}|${urlInviteCode || ''}|${urlMode || ''}|${hasQuickParams ? '1' : '0'}|${urlSessionId || ''}|${urlRaceId || ''}|${urlLudoId || ''}`;
    if (nextUrlViewSig !== lastUrlViewSigRef.current) {
      lastUrlViewSigRef.current = nextUrlViewSig;
      setActiveView(nextView);
    }

    if (urlInviteCode || urlMode === 'friends') {
      setModeTab('friends');
      setCreateMode('friends');
    } else if (urlMode === 'public') {
      setModeTab('public');
      setCreateMode('public');
    }
    if (urlInviteCode) {
      setJoinCodeInput(urlInviteCode);
    }
    if (urlSessionId) {
      setFocusedSessionId(urlSessionId);
    }
    if (ENTRY_OPTIONS.includes(qMin)) {
      setMinQuickCost(qMin);
    }
    if (ENTRY_OPTIONS.includes(qMax)) {
      setMaxQuickCost(qMax);
    }
  }, [urlGame, urlRaceId, urlLudoId, urlTab, urlInviteCode, urlMode, hasQuickParams, urlSessionId, qMin, qMax]);

  // Realtime sync for standalone spin sessions & players
  useEffect(() => {
    if (selectedGame !== 'spin') return undefined;
    let timer = null;
    let cancelled = false;
    const schedule = () => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!cancelled) void refreshLobby({ silent: true });
      }, 280);
    };

    const ch = supabase
      .channel('arcade_spin_lobby_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_spin_sessions' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_spin_players' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_spin_invites' }, schedule)
      .subscribe();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      supabase.removeChannel(ch);
    };
  }, [selectedGame, refreshLobby]);

  const unDismissSession = useCallback((id) => {
    if (!id) return;
    setDismissedIds((prev) => {
      if (!prev.has(String(id))) return prev;
      const next = new Set(prev);
      next.delete(String(id));
      return next;
    });
  }, []);

  const focusSession = useCallback(
    (id) => {
      if (id) unDismissSession(id);
      setFocusedSessionId(id || null);
    },
    [unDismissSession]
  );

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

  const joinedSession = useMemo(() => {
    if (!user?.id) return null;
    return (
      allKnownSessions.find(
        (s) =>
          (s.status === 'waiting' || s.status === 'spinning') &&
          !dismissedIds.has(String(s.id)) &&
          (s.players || []).some((p) => String(p.user_id) === String(user.id))
      ) || null
    );
  }, [allKnownSessions, dismissedIds, user?.id]);

  const focusedKnownSession = useMemo(() => {
    if (focusedSessionId) {
      if (dismissedIds.has(String(focusedSessionId))) return null;
      const found = allKnownSessions.find((s) => String(s.id) === String(focusedSessionId));
      if (found) return found;
    }
    const fallbackFocused = lobby.focused_session || null;
    if (fallbackFocused?.id && dismissedIds.has(String(fallbackFocused.id))) {
      return null;
    }
    return fallbackFocused;
  }, [focusedSessionId, allKnownSessions, dismissedIds, lobby.focused_session]);

  // Periodic silent lobby sync so open rounds, friend invites & auto-starts stay fresh
  const activeSessionStatus = focusedKnownSession?.status || joinedSession?.status || null;
  useEffect(() => {
    if (selectedGame !== 'spin') return undefined;
    const delayMs = activeSessionStatus === 'waiting' || activeSessionStatus === 'spinning' ? 1500 : 3000;
    const timer = setInterval(() => {
      void refreshLobby({ silent: true });
    }, delayMs);
    return () => clearInterval(timer);
  }, [selectedGame, activeSessionStatus, refreshLobby]);

  const activeSession = useMemo(() => {
    if (activeView === 'hub' || activeView === 'game-hub') {
      return focusedKnownSession || joinedSession || null;
    }
    const targetMode = activeView === 'friends' ? 'friends' : activeView === 'public' ? 'public' : modeTab;
    if (focusedKnownSession && (focusedKnownSession.mode === targetMode || urlSessionId)) {
      return focusedKnownSession;
    }
    const pool = targetMode === 'friends' ? lobby.friends_sessions : lobby.public_sessions;
    const visiblePool = pool.filter((s) => !dismissedIds.has(String(s.id)));
    if (user?.id) {
      const joinedInPool = visiblePool.find(
        (s) =>
          (s.status === 'waiting' || s.status === 'spinning') &&
          (s.players || []).some((p) => String(p.user_id) === String(user.id))
      );
      if (joinedInPool) return joinedInPool;
    }
    return visiblePool.find((s) => s.status === 'waiting' || s.status === 'spinning') || null;
  }, [activeView, modeTab, focusedKnownSession, joinedSession, dismissedIds, urlSessionId, lobby.friends_sessions, lobby.public_sessions, user?.id]);

  spinDepsRef.current = {
    playResultSound,
    refreshLiveRooms,
    refreshLobby,
    refreshWallet,
    startSpinSound,
    stopSpinSound,
    setFocusedSessionId,
    setLobby,
  };

  // Animate spin smoothly on client using server-picked target_rotation & started_at
  const activeSpinId = activeSession?.id || null;
  const activeSpinStatus = activeSession?.status || null;
  const activeSpinTargetRot = activeSession?.target_rotation || null;
  const activeSpinStartedAt = activeSession?.started_at || null;
  const activeAutoStartAt = activeSession?.auto_start_at || null;

  // Keep finished spin focused on stage until user closes or requests rematch
  useEffect(() => {
    if (!activeSpinId || activeSpinStatus !== 'spinning') return;
    if (!focusedSessionId || String(focusedSessionId) !== String(activeSpinId)) {
      setFocusedSessionId(activeSpinId);
    }
  }, [activeSpinId, activeSpinStatus, focusedSessionId]);

  // 4-second pre-spin countdown when a table reaches max_players
  useEffect(() => {
    if (selectedGame !== 'spin' || !activeSpinId || activeSpinStatus !== 'waiting' || !activeAutoStartAt) {
      setCountdownSec(null);
      lastTickSecRef.current = null;
      return undefined;
    }

    const updateCountdown = () => {
      const targetMs = Date.parse(activeAutoStartAt);
      if (!Number.isFinite(targetMs)) {
        setCountdownSec(null);
        return;
      }
      const remMs = targetMs - (Date.now() + serverOffsetMsRef.current);
      const nextSec = Math.max(0, Math.ceil(remMs / 1000));
      setCountdownSec(nextSec);

      if (nextSec > 0 && nextSec !== lastTickSecRef.current) {
        lastTickSecRef.current = nextSec;
        void playCountdownTick();
      }

      if (remMs <= 0 && triggeredAutoStartRef.current !== activeSpinId) {
        triggeredAutoStartRef.current = activeSpinId;
        void triggerArcadeSpinSession(activeSpinId)
          .then((res) => {
            if (res?.session?.id) {
              setLobby((prev) => ({
                ...prev,
                focused_session: res.session,
                public_sessions: (prev.public_sessions || []).map((s) =>
                  String(s.id) === String(res.session.id) ? res.session : s
                ),
                friends_sessions: (prev.friends_sessions || []).map((s) =>
                  String(s.id) === String(res.session.id) ? res.session : s
                ),
              }));
            }
            void spinDepsRef.current.refreshLobby?.({ silent: true });
          })
          .catch(() => {});
      }
    };

    updateCountdown();
    const initialRemMs = Math.max(
      0,
      Date.parse(activeAutoStartAt) - (Date.now() + serverOffsetMsRef.current)
    );
    const exactTimeout = setTimeout(updateCountdown, initialRemMs + 15);
    const interval = setInterval(updateCountdown, 200);
    return () => {
      clearTimeout(exactTimeout);
      clearInterval(interval);
    };
  }, [selectedGame, activeSpinId, activeSpinStatus, activeAutoStartAt, playCountdownTick]);

  useEffect(() => {
    if (!activeSpinId || activeSpinStatus !== 'spinning' || !activeSpinTargetRot) {
      if (activeSpinStatus === 'finished' && activeSpinTargetRot) {
        setWheelRotation(Number(activeSpinTargetRot));
      } else if (activeSpinStatus === 'waiting') {
        setWheelRotation(0);
      }
      return undefined;
    }

    if (animatedSessionRef.current === activeSpinId) return undefined;
    animatedSessionRef.current = activeSpinId;

    if (spinFrameRef.current) cancelAnimationFrame(spinFrameRef.current);
    const totalRot = Number(activeSpinTargetRot);
    const startedMs = activeSpinStartedAt ? Date.parse(activeSpinStartedAt) : Date.now();
    const duration = 8500;

    setIsAnimatingSpin(true);
    void spinDepsRef.current.startSpinSound?.(8.5);

    const step = () => {
      const elapsed = Math.max(0, Date.now() - startedMs);
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 5);
      setWheelRotation(totalRot * eased);

      if (progress < 1) {
        spinFrameRef.current = requestAnimationFrame(step);
      } else {
        spinFrameRef.current = null;
        setIsAnimatingSpin(false);
        spinDepsRef.current.stopSpinSound?.();
        if (autoSettlingRef.current !== activeSpinId) {
          autoSettlingRef.current = activeSpinId;
          void finishArcadeSpinSession(activeSpinId)
            .then(() => {
              void spinDepsRef.current.playResultSound?.();
              void spinDepsRef.current.refreshWallet?.();
              void spinDepsRef.current.refreshLobby?.({ silent: true });
              void spinDepsRef.current.refreshLiveRooms?.();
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
  }, [activeSpinId, activeSpinStatus, activeSpinTargetRot, activeSpinStartedAt]);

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
        mode: createMode,
        maxPlayers: createMaxPlayers,
        entryCost: createCost,
        autoJoin: true,
      });
      if (created?.id) {
        focusSession(created.id);
        setModeTab(createMode);
        setActiveView(createMode);
        setBannerNotice(
          createMode === 'friends'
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
        if (res?.error === 'no_matching_public_round' || res?.matched === 'none') {
          setErrorMsg(
            t('phase10.arcade.noMatchingPublicRound', {
              defaultValue:
                'لا توجد جولة عامة تنتظر لاعبين ضمن القيمة المحددة حالياً — جرّب توسيع النطاق أو افتح جولة جديدة',
            })
          );
          return;
        }
        throw new Error(res?.error || t('s2.spinGame.errorJoinFailed'));
      }
      const matchedSess = res?.session || null;
      const matchedId = matchedSess?.id || res?.session_id;
      if (matchedSess?.id) {
        setLobby((prev) => ({
          ...prev,
          focused_session: matchedSess,
          public_sessions: (prev.public_sessions || []).map((s) =>
            String(s.id) === String(matchedSess.id) ? matchedSess : s
          ),
        }));
      }
      if (matchedId) {
        focusSession(matchedId);
      }
      setModeTab('public');
      setActiveView('public');
      setBannerNotice(
        t('phase10.arcade.quickJoinedExisting', { defaultValue: 'تم إدخالك في جولة مناسبة فوراً!' })
      );
      await Promise.all([refreshWallet(), refreshLobby({ silent: true })]);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorJoinFailed'));
    } finally {
      setQuickJoining(false);
    }
  };

  const applyJoinedSessionState = useCallback(
    (joinedSess, fallbackId = null) => {
      const resolvedId = joinedSess?.id || fallbackId;
      if (resolvedId) {
        focusSession(resolvedId);
      }
      if (joinedSess?.id) {
        setLobby((prev) => {
          const upsert = (arr = []) => {
            const exists = arr.some((s) => String(s.id) === String(joinedSess.id));
            return exists
              ? arr.map((s) => (String(s.id) === String(joinedSess.id) ? joinedSess : s))
              : [joinedSess, ...arr];
          };
          return {
            ...prev,
            focused_session: joinedSess,
            public_sessions:
              joinedSess.mode === 'public' ? upsert(prev.public_sessions) : prev.public_sessions || [],
            friends_sessions:
              joinedSess.mode === 'friends' ? upsert(prev.friends_sessions) : prev.friends_sessions || [],
          };
        });
      }
    },
    [focusSession]
  );

  const handleDismissStage = useCallback(
    (sessionId) => {
      if (sessionId) {
        setDismissedIds((prev) => {
          const next = new Set(prev);
          next.add(String(sessionId));
          return next;
        });
      }
      if (!sessionId || String(focusedSessionId) === String(sessionId)) {
        setFocusedSessionId(null);
      }
      if (searchParams.has('spin') || searchParams.has('code')) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('spin');
        nextParams.delete('code');
        setSearchParams(nextParams, { replace: true });
      }
    },
    [focusedSessionId, searchParams, setSearchParams]
  );

  const handleRematchSameRound = async (finishedSessionId) => {
    if (!user?.id || !finishedSessionId || busyAction) return;
    setErrorMsg('');
    setBannerNotice('');
    setBusyAction(true);
    try {
      await ensureAudioContext();
      const res = await requestArcadeSpinRematch(finishedSessionId);
      if (!res?.success) {
        if (res?.error === 'not_enough_coins') {
          throw new Error(
            t('s2.spinGame.notEnoughCoinsJoin', {
              amount: Number(activeSession?.entry_cost || 0).toLocaleString(),
            })
          );
        }
        throw new Error(res?.error || t('s2.spinGame.errorJoinFailed'));
      }
      const nextSess = res?.session || null;
      applyJoinedSessionState(nextSess, nextSess?.id || null);
      if (nextSess?.mode) {
        setModeTab(nextSess.mode);
        setActiveView(nextSess.mode);
      }
      await Promise.all([refreshWallet(), refreshLobby({ silent: true })]);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorJoinFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const performJoinSession = async (sessionId, code = null) => {
    await ensureAudioContext();
    const res = await joinArcadeSpinSession(sessionId, code || joinCodeInput || urlInviteCode || null);
    if (!res?.success) {
      throw new Error(res?.error || t('s2.spinGame.errorJoinFailed'));
    }
    applyJoinedSessionState(res?.session || null, sessionId);
    await Promise.all([refreshWallet(), refreshLobby({ silent: true })]);
  };

  const handleJoinSession = async (sessionId, code = null, nextMode = null) => {
    if (!user?.id || busyAction || !sessionId) return;
    setErrorMsg('');
    setBusyAction(true);
    try {
      await performJoinSession(sessionId, code);
      if (nextMode) {
        setModeTab(nextMode);
        setActiveView(nextMode);
      }
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorJoinFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleJoinByCode = async (e) => {
    e?.preventDefault();
    const clean = joinCodeInput.trim().toUpperCase();
    if (!clean || !user?.id || busyAction) return;
    setErrorMsg('');
    setBusyAction(true);
    try {
      await ensureAudioContext();
      const res = await joinArcadeSpinSession(null, clean);
      if (!res?.success) {
        if (res?.error === 'code_not_found' || res?.error === 'session_not_found') {
          throw new Error(
            t('phase10.arcade.codeNotFound', {
              defaultValue: 'لم يتم العثور على جولة بهذا الكود أو أنها انتهت.',
            })
          );
        }
        throw new Error(res?.error || t('s2.spinGame.errorJoinFailed'));
      }
      const joinedSess = res?.session || null;
      applyJoinedSessionState(joinedSess, joinedSess?.id || null);
      setModeTab('friends');
      setActiveView('friends');
      if (joinedSess?.id) {
        setSearchParams({ spin: joinedSess.id, code: clean, mode: 'friends' }, { replace: true });
      }
      await Promise.all([refreshWallet(), refreshLobby({ silent: true })]);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorJoinFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleLeaveSession = async () => {
    if (!activeSession?.id || busyAction) return;
    setErrorMsg('');
    setBusyAction(true);
    try {
      const leftId = activeSession.id;
      const res = await leaveArcadeSpinSession(leftId);
      if (!res?.success) throw new Error(res?.error || t('s2.spinGame.errorLeaveFailed'));
      if (String(focusedSessionId) === String(leftId)) {
        setFocusedSessionId(null);
      }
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
      const res = await inviteFriendToArcadeSpin(activeSession.id, friendId);
      if (res?.success === false) {
        setInvitingIds((prev) => ({ ...prev, [friendId]: 'error' }));
        return;
      }
      setInvitingIds((prev) => ({ ...prev, [friendId]: 'sent' }));
    } catch {
      setInvitingIds((prev) => ({ ...prev, [friendId]: 'error' }));
    }
  };

  const activePlayers = useMemo(
    () => (Array.isArray(activeSession?.players) ? activeSession.players : EMPTY_ARRAY),
    [activeSession]
  );
  const isJoinedActive = activePlayers.some((p) => String(p.user_id) === String(user?.id));
  const isCreatorActive = Boolean(
    user?.id && activeSession?.created_by && String(activeSession.created_by) === String(user.id)
  );
  const activeNetPrize = activeSession
    ? Math.floor(
        (activeSession.entry_cost || 0) *
          Math.max(activePlayers.length, 1) *
          ((100 - (activeSession.platform_fee_percent ?? 10)) / 100)
      )
    : 0;
  const activeWinner =
    activeSession?.status === 'finished' && activeSession?.winner_id
      ? activePlayers.find((p) => String(p.user_id) === String(activeSession.winner_id))
      : null;

  const createPreviewPot = Math.floor(createCost * createMaxPlayers * 0.9);
  const openPublicRounds = useMemo(
    () => (lobby.public_sessions || []).filter((s) => s.status === 'waiting'),
    [lobby.public_sessions]
  );
  const raceOpenPublicRounds = useMemo(
    () =>
      (raceHubLobby.public_sessions || []).filter(
        (s) => s.status === 'waiting' && Number(s.player_count || 0) < Number(s.max_players || 2)
      ),
    [raceHubLobby.public_sessions]
  );
  const raceIncomingInvites = raceHubLobby.my_invites || EMPTY_ARRAY;
  const ludoOpenPublicRounds = useMemo(
    () =>
      (ludoHubLobby.public_sessions || []).filter(
        (s) => s.status === 'waiting' && Number(s.player_count || 0) < Number(s.max_players || 2)
      ),
    [ludoHubLobby.public_sessions]
  );
  const ludoIncomingInvites = ludoHubLobby.my_invites || EMPTY_ARRAY;
  const triviaLiveCount = (triviaDirectoryData.sessions || []).length;
  const spinInActiveRound = Boolean(
    selectedGame === 'spin' &&
      (activeView === 'public' || activeView === 'friends') &&
      activeSession &&
      (isJoinedActive ||
        focusedSessionId ||
        activeSession.status === 'spinning' ||
        activeSession.status === 'finished')
  );
  const isLockedRaceMatch = Boolean(
    selectedGame === 'race' &&
      (activeView === 'public' || activeView === 'friends') &&
      raceHasActiveSession
  );
  const isLockedLudoMatch = Boolean(
    selectedGame === 'ludo' &&
      (activeView === 'public' || activeView === 'friends') &&
      ludoHasActiveSession
  );
  const isLockedBoardMatch = Boolean(isLockedRaceMatch || isLockedLudoMatch);
  const activeGameTheme = activeView !== 'hub' && activeView !== 'leaderboard' ? selectedGame : null;
  const inActiveRound = Boolean(spinInActiveRound || isLockedBoardMatch);
  const visibleRoundCards = activeView === 'friends' ? lobby.friends_sessions : lobby.public_sessions;

  const activeViewTitle = useMemo(() => {
    if (activeView === 'public') return t('phase10.arcade.publicMode', { defaultValue: 'الوضع العام' });
    if (activeView === 'friends') return t('phase10.arcade.friendsMode', { defaultValue: 'وضع الأصدقاء' });
    if (activeView === 'create') {
      return createMode === 'friends'
        ? t('phase10.arcade.setupFriendsTitle', { defaultValue: 'إعداد جولة أصدقاء خاصة' })
        : t('phase10.arcade.setupPublicTitle', { defaultValue: 'إعداد جولة عامة جديدة' });
    }
    if (activeView === 'quick') return t('phase10.arcade.quickJoinTitle', { defaultValue: 'الالتحاق العشوائي السريع' });
    if (activeView === 'leaderboard') {
      return t('phase10.arcade.globalLeaderboardTitle', { defaultValue: 'الليدربورد العام لألعاب فامو' });
    }
    return '';
  }, [activeView, createMode, t]);

  const openGameHub = useCallback(
    (targetGame) => {
      setErrorMsg('');
      setBannerNotice('');
      if (targetGame !== 'spin') {
        stopSpinSound();
      }
      setSelectedGame(targetGame);
      setActiveView('game-hub');
      if (
        searchParams.has('game') ||
        searchParams.has('race') ||
        searchParams.has('spin') ||
        searchParams.has('ludo')
      ) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('game', targetGame);
        if (targetGame !== 'spin') nextParams.delete('spin');
        if (targetGame !== 'race') nextParams.delete('race');
        if (targetGame !== 'ludo') nextParams.delete('ludo');
        setSearchParams(nextParams, { replace: true });
      }
    },
    [searchParams, setSearchParams, stopSpinSound]
  );

  const openCreateView = (mode) => {
    setCreateMode(mode);
    setActiveView('create');
  };

  const renderActiveStage = () => (
    <div className="rounded-3xl bg-slate-900/90 border border-amber-400/30 p-4 flex flex-col gap-3 shadow-2xl">
      {activeSession ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <SpinWheelIcon size={32} live spinSlow={isAnimatingSpin} />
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
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="arcade-stage-mute-sound-btn"
                aria-pressed={soundMuted}
                onClick={toggleSoundMuted}
                aria-label={soundMuted ? t('s2.spinGame.unmuteSound') : t('s2.spinGame.muteSound')}
                title={soundMuted ? t('s2.spinGame.unmuteSound') : t('s2.spinGame.muteSound')}
                className={`w-8 h-8 rounded-full border flex items-center justify-center transition shrink-0 ${
                  soundMuted
                    ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                    : 'bg-white/10 hover:bg-white/15 border-white/15 text-white/85'
                }`}
              >
                {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              {activeSession.status === 'finished' || (!isJoinedActive && activeSession.status === 'waiting') ? (
                <button
                  type="button"
                  data-testid="arcade-close-stage-btn"
                  onClick={() => handleDismissStage(activeSession.id)}
                  aria-label={t('phase10.arcade.closeResultBtn', { defaultValue: 'إغلاق النتيجة' })}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500/30 border border-white/15 flex items-center justify-center text-white/80 hover:text-white transition shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : null}
            </div>
          </div>

          {countdownSec !== null && activeSession.status === 'waiting' ? (
            <div
              data-testid="arcade-prespin-countdown"
              role="status"
              className="rounded-2xl bg-emerald-500/20 border border-emerald-400/45 px-3 py-2 flex items-center justify-center gap-2 text-xs font-black text-emerald-200 animate-pulse"
            >
              <Clock className="w-4 h-4 shrink-0 text-emerald-300" />
              <span>
                {t('phase10.arcade.preSpinCountdown', {
                  sec: Math.max(1, countdownSec),
                  defaultValue: `اكتمل العدد! تبدأ العجلة خلال ${Math.max(1, countdownSec)} ث...`,
                })}
              </span>
            </div>
          ) : null}

          {activeSession.mode === 'friends' && activeSession.invite_code ? (
            <div className="rounded-2xl bg-purple-500/15 border border-purple-400/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <span className="text-white/70">
                  {t('phase10.arcade.inviteCodeLabel', { defaultValue: 'كود الدعوة:' })}{' '}
                </span>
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
                  <span>
                    {copiedCode
                      ? t('s2.roomCore.copied')
                      : t('phase10.arcade.copyLink', { defaultValue: 'نسخ الرابط' })}
                  </span>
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
              size={216}
              spinning={isAnimatingSpin || activeSession.status === 'spinning'}
              staffPractice={false}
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
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: SEAT_COLORS[i % SEAT_COLORS.length] }}
                  />
                  {pl ? (
                    <>
                      <img
                        src={pl.avatar_url || FALLBACK_AVATAR}
                        alt={pl.name}
                        className="w-5 h-5 rounded-full object-cover shrink-0"
                      />
                      <span className="text-xs font-bold text-white truncate">{pl.name}</span>
                    </>
                  ) : (
                    <span className="text-[11px] text-white/35">
                      {t('s2.spinGame.seatNumber', { seat: i + 1 })}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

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
                    {t('s2.spinGame.joinWithCost', {
                      amount: Number(activeSession.entry_cost || 0).toLocaleString(),
                    })}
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

                {activeSession.mode === 'friends' && isCreatorActive && activePlayers.length >= 2 ? (
                  <button
                    type="button"
                    onClick={handleManualSpin}
                    disabled={busyAction}
                    className="flex-1 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs"
                  >
                    {t('s2.spinGame.spinAction')}
                  </button>
                ) : activeSession.mode === 'public' ? (
                  <div
                    data-testid="arcade-public-autostart-note"
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl bg-amber-500/15 border border-amber-400/30 px-3 py-2 text-[11px] font-bold text-amber-200"
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {t('phase10.arcade.autoStartWhenFull', {
                        max: activeSession.max_players,
                        defaultValue: `تبدأ العجلة تلقائياً فور اكتمال (${activeSession.max_players}) لاعبين`,
                      })}
                    </span>
                  </div>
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

          {activeSession.status === 'finished' ? (
            <div className="space-y-2 pt-1 border-t border-white/10">
              {activeSession.rematch_session?.status === 'waiting' ? (
                <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-2 text-[11px] font-bold text-emerald-200 text-center">
                  {t('phase10.arcade.rematchRequestedBanner', {
                    count: Number(activeSession.rematch_session.player_count || 0),
                    max: Number(activeSession.rematch_session.max_players || activeSession.max_players),
                    defaultValue: `طلب إعادة نفس الجولة متاح (${Number(activeSession.rematch_session.player_count || 0)}/${Number(activeSession.rematch_session.max_players || activeSession.max_players)} انضموا)`,
                  })}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="arcade-rematch-btn"
                  disabled={busyAction}
                  onClick={() => {
                    const rm = activeSession.rematch_session;
                    const alreadyInRematch =
                      rm?.status === 'waiting' &&
                      user?.id &&
                      Array.isArray(rm.player_ids) &&
                      rm.player_ids.some((pid) => String(pid) === String(user.id));
                    if (alreadyInRematch) {
                      focusSession(rm.id);
                      if (rm.mode) {
                        setModeTab(rm.mode);
                        setActiveView(rm.mode);
                      }
                    } else {
                      void handleRematchSameRound(activeSession.id);
                    }
                  }}
                  className="flex-1 min-w-[140px] py-2.5 px-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition active:scale-95 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {activeSession.rematch_session?.status === 'waiting'
                      ? t('phase10.arcade.acceptRematchBtn', {
                          count: Number(activeSession.rematch_session.player_count || 0),
                          max: Number(activeSession.rematch_session.max_players || activeSession.max_players),
                          defaultValue: `قبول إعادة الجولة (${Number(activeSession.rematch_session.player_count || 0)}/${Number(activeSession.rematch_session.max_players || activeSession.max_players)})`,
                        })
                      : t('phase10.arcade.rematchSameRoundBtn', {
                          defaultValue: 'طلب إعادة نفس الجولة',
                        })}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="arcade-new-round-btn"
                  onClick={() => openCreateView(activeSession.mode || 'public')}
                  className="py-2.5 px-3 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-amber-200 font-black text-xs transition active:scale-95"
                >
                  {t('phase10.arcade.newRoundBtn', { defaultValue: 'جولة بإعدادات جديدة' })}
                </button>

                <button
                  type="button"
                  data-testid="arcade-close-result-btn"
                  onClick={() => handleDismissStage(activeSession.id)}
                  className="py-2.5 px-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-bold text-xs transition active:scale-95"
                >
                  {t('phase10.arcade.closeResultBtn', { defaultValue: 'إغلاق النتيجة' })}
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className="py-8 text-center flex flex-col items-center gap-3">
          <SpinWheelCanvas slots={4} players={EMPTY_ARRAY} size={164} />
          <div className="text-sm font-black text-white">
            {t('phase10.arcade.noFocusedRound', { defaultValue: 'اختر جولة مفتوحة أو افتح جولة جديدة الآن!' })}
          </div>
          <button
            type="button"
            onClick={() => openCreateView(activeView === 'friends' ? 'friends' : 'public')}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 text-xs font-black transition active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>{t('phase10.arcade.tabCreate', { defaultValue: 'جولة جديدة' })}</span>
          </button>
        </div>
      )}
    </div>
  );

  const renderIncomingInvitesBanner = () =>
    lobby.my_invites?.length > 0 ? (
      <div
        data-testid="arcade-incoming-invites"
        className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-3 space-y-2"
      >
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
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-bold text-white">{inv.inviter_name}</span>
                  {inv.is_rematch ? (
                    <span className="rounded-full bg-emerald-500/20 border border-emerald-400/35 px-1.5 py-0.5 text-[9px] font-black text-emerald-200">
                      {t('phase10.arcade.rematchInviteBadge', { defaultValue: 'دعوة إعادة نفس الجولة' })}
                    </span>
                  ) : null}
                </div>
                <div className="text-[10px] text-amber-300" dir="ltr">
                  🪙 {Number(inv.entry_cost || 0).toLocaleString()} • {inv.player_count}/{inv.max_players}
                </div>
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleJoinSession(inv.session_id, inv.invite_code, inv.mode || 'friends')}
                className="rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1.5 text-xs font-black disabled:opacity-50"
              >
                {t('s2.roomsLobby.join')}
              </button>
            </div>
          ))}
        </div>
      </div>
    ) : null;

  const renderRoundCardsList = (modeForCreate) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm sm:text-base font-black text-white truncate">
            {modeForCreate === 'friends'
              ? t('phase10.arcade.activeFriendsRounds', { defaultValue: 'جولات الأصدقاء النشطة' })
              : t('phase10.arcade.openPublicRounds', { defaultValue: 'الجولات العامة المتاحة للانضمام' })}
          </h2>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-white/75 shrink-0" dir="ltr">
            {visibleRoundCards.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => openCreateView(modeForCreate)}
          aria-label={t('phase10.arcade.tabCreate', { defaultValue: 'جولة جديدة' })}
          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-black transition active:scale-95 shrink-0 ${
            modeForCreate === 'friends'
              ? 'bg-purple-500 hover:bg-purple-400 text-white'
              : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('phase10.arcade.tabCreate', { defaultValue: 'جولة جديدة' })}</span>
        </button>
      </div>

      {loadingLobby ? (
        <div className="py-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
        </div>
      ) : visibleRoundCards.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center space-y-2">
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
                    <SpinWheelIcon size={38} live={round.status === 'spinning'} />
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
  );

  const selectHubGameMode = useCallback(
    (targetGame, nextView, nextMode = null) => {
      setErrorMsg('');
      setBannerNotice('');
      if (targetGame !== 'spin') {
        stopSpinSound();
      }
      setSelectedGame(targetGame);
      if (nextMode) {
        setModeTab(nextMode);
        setCreateMode(nextMode);
      }
      setActiveView(nextView);
      if (
        searchParams.has('game') ||
        searchParams.has('race') ||
        searchParams.has('spin') ||
        searchParams.has('ludo')
      ) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('game', targetGame);
        if (targetGame !== 'spin') nextParams.delete('spin');
        if (targetGame !== 'race') nextParams.delete('race');
        if (targetGame !== 'ludo') nextParams.delete('ludo');
        setSearchParams(nextParams, { replace: true });
      }
    },
    [searchParams, setSearchParams, stopSpinSound]
  );

  const hubCards = [
    {
      id: 'public',
      testId: 'arcade-mode-public',
      icon: Zap,
      label: t('phase10.arcade.tabPublic', { defaultValue: 'الوضع العام' }),
      badgeCount: openPublicRounds.length,
      accent: 'bg-amber-500/15 border-amber-400/35 text-amber-300 hover:bg-amber-500/25',
      iconBg: 'bg-amber-500/25 text-amber-300',
      onClick: () => selectHubGameMode('spin', 'public', 'public'),
    },
    {
      id: 'friends',
      testId: 'arcade-mode-friends',
      icon: Users,
      label: t('phase10.arcade.tabFriends', { defaultValue: 'الأصدقاء' }),
      accent: 'bg-purple-500/15 border-purple-400/35 text-purple-200 hover:bg-purple-500/25',
      iconBg: 'bg-purple-500/25 text-purple-300',
      badgeCount: lobby.my_invites?.length || 0,
      onClick: () => selectHubGameMode('spin', 'friends', 'friends'),
    },
    {
      id: 'create',
      testId: 'arcade-open-create-btn',
      icon: Plus,
      label: t('phase10.arcade.tabCreate', { defaultValue: 'جولة جديدة' }),
      accent: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/25',
      iconBg: 'bg-emerald-500/25 text-emerald-300',
      onClick: () => selectHubGameMode('spin', 'create', 'public'),
    },
    {
      id: 'quick',
      testId: 'arcade-open-quick-btn',
      icon: Shuffle,
      label: t('phase10.arcade.tabQuick', { defaultValue: 'عشوائي سريع' }),
      accent: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/25',
      iconBg: 'bg-cyan-500/25 text-cyan-300',
      onClick: () => selectHubGameMode('spin', 'quick'),
    },
    {
      id: 'leaderboard',
      testId: 'arcade-open-leaderboard-btn',
      icon: Trophy,
      label: t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' }),
      accent: 'bg-rose-500/15 border-rose-400/35 text-rose-200 hover:bg-rose-500/25',
      iconBg: 'bg-rose-500/25 text-rose-300',
      onClick: () => selectHubGameMode('spin', 'leaderboard'),
    },
  ];

  const handleJoinRaceFromHub = async (inv) => {
    if (!inv?.session_id || busyAction) return;
    setErrorMsg('');
    setBusyAction(true);
    try {
      const res = await joinArcadeRaceSession(inv.session_id, inv.invite_code || null);
      if (res?.success === false) {
        throw new Error(res?.error || t('s2.raceGame.errorJoinFailed'));
      }
      setSelectedGame('race');
      setModeTab(inv.mode || 'friends');
      setActiveView(inv.mode || 'friends');
      setSearchParams(
        {
          game: 'race',
          race: inv.session_id,
          ...(inv.invite_code ? { code: inv.invite_code } : {}),
          mode: inv.mode || 'friends',
        },
        { replace: true }
      );
      await Promise.all([refreshWallet(), refreshRaceHubLobby()]);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.raceGame.errorJoinFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const renderRaceHubIncomingInvitesBanner = () =>
    raceIncomingInvites.length > 0 ? (
      <div
        data-testid="arcade-race-hub-incoming-invites"
        className="rounded-2xl bg-emerald-500/10 border border-emerald-400/30 p-3 space-y-2"
      >
        <div className="text-xs font-black text-emerald-200 flex items-center gap-1.5">
          <RaceGameIcon size={18} />
          <span>{t('phase10.arcade.incomingFriendInvites', { defaultValue: 'دعوات أصدقاء بانتظارك' })}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {raceIncomingInvites.map((inv) => (
            <div
              key={inv.invite_id || inv.session_id}
              className="flex items-center gap-2.5 rounded-2xl bg-slate-900/90 border border-emerald-400/30 px-3 py-2"
            >
              <img
                src={inv.inviter_avatar || FALLBACK_AVATAR}
                alt={inv.inviter_name}
                className="w-7 h-7 rounded-full object-cover"
              />
              <div className="text-xs">
                <span className="font-bold text-white">{inv.inviter_name}</span>
                <div className="text-[10px] text-amber-300" dir="ltr">
                  🪙 {Number(inv.entry_cost || 0).toLocaleString()} • {inv.player_count}/{inv.max_players}
                </div>
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleJoinRaceFromHub(inv)}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3 py-1.5 text-xs font-black disabled:opacity-50"
              >
                {t('s2.roomsLobby.join')}
              </button>
            </div>
          ))}
        </div>
      </div>
    ) : null;

  const handleJoinLudoFromHub = async (inv) => {
    if (!inv?.session_id || busyAction) return;
    setErrorMsg('');
    setBusyAction(true);
    try {
      const res = await joinArcadeLudoSession(inv.session_id, inv.invite_code || null);
      if (res?.success === false) {
        throw new Error(res?.error || t('s2.ludoGame.errorJoinFailed'));
      }
      setSelectedGame('ludo');
      setModeTab(inv.mode || 'friends');
      setActiveView(inv.mode || 'friends');
      setSearchParams(
        {
          game: 'ludo',
          ludo: inv.session_id,
          ...(inv.invite_code ? { code: inv.invite_code } : {}),
          mode: inv.mode || 'friends',
        },
        { replace: true }
      );
      await Promise.all([refreshWallet(), refreshLudoHubLobby()]);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.ludoGame.errorJoinFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const renderLudoHubIncomingInvitesBanner = () =>
    ludoIncomingInvites.length > 0 ? (
      <div
        data-testid="arcade-ludo-hub-incoming-invites"
        className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-3 space-y-2"
      >
        <div className="text-xs font-black text-rose-200 flex items-center gap-1.5">
          <LudoGameIcon size={18} />
          <span>{t('phase10.arcade.incomingFriendInvites', { defaultValue: 'دعوات أصدقاء بانتظارك' })}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {ludoIncomingInvites.map((inv) => (
            <div
              key={inv.invite_id || inv.session_id}
              className="flex items-center gap-2.5 rounded-2xl bg-slate-900/90 border border-rose-400/30 px-3 py-2"
            >
              <img
                src={inv.inviter_avatar || FALLBACK_AVATAR}
                alt={inv.inviter_name}
                className="w-7 h-7 rounded-full object-cover"
              />
              <div className="text-xs">
                <span className="font-bold text-white">{inv.inviter_name}</span>
                <div className="text-[10px] text-amber-300" dir="ltr">
                  🪙 {Number(inv.entry_cost || 0).toLocaleString()} • {inv.player_count}/{inv.max_players}
                </div>
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleJoinLudoFromHub(inv)}
                className="rounded-xl bg-rose-500 hover:bg-rose-400 text-white px-3 py-1.5 text-xs font-black disabled:opacity-50"
              >
                {t('s2.roomsLobby.join')}
              </button>
            </div>
          ))}
        </div>
      </div>
    ) : null;

  const handleRaceNotify = useCallback(({ type, message } = {}) => {
    if (type === 'error') {
      setBannerNotice('');
      setErrorMsg(message || '');
    } else if (type === 'notice') {
      setErrorMsg('');
      setBannerNotice(message || '');
    } else if (type === 'clear') {
      setErrorMsg('');
      setBannerNotice('');
    }
  }, []);

  const handleClearRaceUrlParams = useCallback(() => {
    if (searchParams.has('race') || searchParams.has('code')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('race');
      nextParams.delete('code');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleSyncRaceUrlSession = useCallback(
    ({ raceId, code, mode }) => {
      setSearchParams(
        { game: 'race', race: raceId, code, mode: mode || 'friends' },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const handleClearLudoUrlParams = useCallback(() => {
    if (searchParams.has('ludo') || searchParams.has('code')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('ludo');
      nextParams.delete('code');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleSyncLudoUrlSession = useCallback(
    ({ ludoId, code, mode }) => {
      setSearchParams(
        { game: 'ludo', ludo: ludoId, code, mode: mode || 'friends' },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const renderLiveRoomsStrip = () =>
    liveRooms.length > 0 && !inActiveRound ? (
      <section
        data-testid="arcade-live-rooms-strip"
        className="rounded-2xl bg-white/5 border border-white/10 p-3"
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-amber-200">
            <Mic className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
            <span>{t('phase10.arcade.liveRoomsPlaying', { defaultValue: 'غرف صوتية تلعب الآن' })}</span>
          </div>
          <Link
            to="/rooms"
            className="text-[11px] font-bold text-white/70 hover:text-white inline-flex items-center gap-1"
          >
            <span>{t('s2.liveRoom.backToRooms')}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-0.5 hide-scrollbar">
          {liveRooms.map((room) => (
            <Link
              key={room.id}
              to={`/rooms/${room.id}`}
              className="shrink-0 flex items-center gap-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 px-2.5 py-1.5 transition"
            >
              {room.primary_game === 'ludo' ? (
                <LudoGameIcon size={28} live />
              ) : room.primary_game === 'race' ? (
                <RaceGameIcon size={28} live />
              ) : room.primary_game === 'trivia' ? (
                <TriviaGameIcon size={28} live />
              ) : (
                <SpinWheelIcon size={28} live />
              )}
              <div className="min-w-0 max-w-[130px]">
                <div className="text-xs font-bold text-white truncate">{room.title}</div>
                <div className="text-[10px] text-emerald-300 font-semibold truncate">
                  {room.topic ||
                    (room.primary_game === 'ludo'
                      ? t('s2.gamesLobby.ludoName')
                      : room.primary_game === 'race'
                        ? t('s2.gamesLobby.raceName')
                        : room.primary_game === 'trivia'
                          ? t('s2.gamesLobby.triviaName')
                          : t('s2.gamesLobby.spinName'))}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>
    ) : null;

  return (
    <div
      data-testid="arcade-page-root"
      dir={isRtl ? 'rtl' : 'ltr'}
      className={
        isLockedBoardMatch
          ? 'h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none flex flex-col relative text-white bg-slate-950'
          : 'min-h-screen relative text-white pb-20 bg-slate-950'
      }
    >
      <Helmet>
        <title>{t('phase10.arcade.pageTitle', { defaultValue: 'صالة ألعاب فامو — عجلة الحظ ولوحة الشرف' })}</title>
      </Helmet>

      {/* Themed Identity Backdrop per Active Game */}
      {activeGameTheme === 'spin' ? (
        <div
          data-testid="arcade-theme-bg-spin"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.22),rgba(49,46,129,0.25)_45%,rgba(2,6,23,1)_85%)]"
        >
          <svg viewBox="0 0 400 400" className="absolute -top-24 inset-x-0 mx-auto w-[460px] h-[460px] opacity-15">
            <circle cx="200" cy="200" r="185" fill="none" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="8 10" />
            <circle cx="200" cy="200" r="135" fill="none" stroke="#f59e0b" strokeWidth="1" />
            <circle cx="200" cy="200" r="85" fill="none" stroke="#a855f7" strokeWidth="1.5" strokeDasharray="4 8" />
            {Array.from({ length: 12 }, (_, idx) => {
              const rad = (idx * Math.PI) / 6;
              return (
                <line
                  key={idx}
                  x1="200"
                  y1="200"
                  x2={200 + Math.cos(rad) * 185}
                  y2={200 + Math.sin(rad) * 185}
                  stroke="#fcd34d"
                  strokeWidth="0.9"
                />
              );
            })}
          </svg>
        </div>
      ) : activeGameTheme === 'race' ? (
        <div
          data-testid="arcade-theme-bg-race"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.22),rgba(17,94,89,0.22)_45%,rgba(2,6,23,1)_85%)]"
        >
          <svg viewBox="0 0 400 400" className="w-full h-full opacity-[0.09]" preserveAspectRatio="xMidYMid slice">
            {Array.from({ length: 8 }, (_, r) =>
              Array.from({ length: 8 }, (_, c) =>
                (r + c) % 2 === 0 ? (
                  <rect key={`${r}-${c}`} x={c * 50} y={r * 50} width="50" height="50" fill="#10b981" />
                ) : null
              )
            )}
            <g stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" opacity="0.75">
              <line x1="70" y1="340" x2="170" y2="120" />
              <line x1="92" y1="348" x2="192" y2="128" />
              <line x1="250" y1="320" x2="320" y2="95" />
              <line x1="272" y1="326" x2="342" y2="101" />
            </g>
          </svg>
        </div>
      ) : activeGameTheme === 'ludo' ? (
        <div
          data-testid="arcade-theme-bg-ludo"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,rgba(244,63,94,0.24),rgba(76,29,149,0.22)_45%,rgba(2,6,23,1)_85%)]"
        >
          <svg viewBox="0 0 400 400" className="w-full h-full opacity-[0.1]" preserveAspectRatio="xMidYMid slice">
            <rect x="26" y="26" width="136" height="136" rx="22" fill="#f43f5e" />
            <rect x="238" y="26" width="136" height="136" rx="22" fill="#3b82f6" />
            <rect x="26" y="238" width="136" height="136" rx="22" fill="#22c55e" />
            <rect x="238" y="238" width="136" height="136" rx="22" fill="#f59e0b" />
            <path d="M200 18 L200 382 M18 200 L382 200" stroke="#fbbf24" strokeWidth="2.5" strokeDasharray="8 8" />
            <polygon points="200,154 246,200 200,246 154,200" fill="none" stroke="#fde68a" strokeWidth="2.2" />
          </svg>
        </div>
      ) : activeGameTheme === 'trivia' ? (
        <div
          data-testid="arcade-theme-bg-trivia"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,rgba(139,92,246,0.26),rgba(49,46,129,0.24)_45%,rgba(2,6,23,1)_85%)]"
        >
          <svg viewBox="0 0 400 400" className="w-full h-full opacity-[0.12]" preserveAspectRatio="xMidYMid slice">
            <circle cx="200" cy="180" r="155" fill="none" stroke="#c084fc" strokeWidth="1.5" strokeDasharray="6 8" />
            <circle cx="200" cy="180" r="105" fill="none" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="4 6" />
            <polygon points="200,52 214,96 260,96 223,124 237,168 200,140 163,168 177,124 140,96 186,96" fill="none" stroke="#fde68a" strokeWidth="1.6" />
          </svg>
        </div>
      ) : activeGameTheme === 'slots' ? (
        <div
          data-testid="arcade-theme-bg-slots"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,rgba(249,115,22,0.26),rgba(127,29,29,0.24)_45%,rgba(2,6,23,1)_85%)]"
        >
          <svg viewBox="0 0 400 400" className="w-full h-full opacity-[0.11]" preserveAspectRatio="xMidYMid slice">
            {Array.from({ length: 4 }, (_, col) => (
              <rect
                key={`col-${col}`}
                x={44 + col * 82}
                y={44}
                width={66}
                height={312}
                rx={16}
                fill="none"
                stroke="#fb923c"
                strokeWidth="2"
              />
            ))}
            {Array.from({ length: 4 }, (_, row) => (
              <line
                key={`row-${row}`}
                x1="34"
                y1={83 + row * 78}
                x2="366"
                y2={83 + row * 78}
                stroke="#fde047"
                strokeWidth="1.5"
                strokeDasharray="8 6"
              />
            ))}
          </svg>
        </div>
      ) : activeGameTheme === 'crack' ? (
        <div
          data-testid="arcade-theme-bg-crack"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.26),rgba(120,53,15,0.22)_45%,rgba(2,6,23,1)_85%)]"
        >
          <svg viewBox="0 0 400 400" className="w-full h-full opacity-[0.12]" preserveAspectRatio="xMidYMid slice">
            <polygon points="200,24 364,172 200,376 36,172" fill="none" stroke="#facc15" strokeWidth="2.2" />
            <circle cx="200" cy="172" r="126" fill="none" stroke="#fde047" strokeWidth="1.4" strokeDasharray="8 7" />
            <circle cx="200" cy="172" r="78" fill="none" stroke="#fbbf24" strokeWidth="1.2" />
            <polyline
              points="94,148 156,184 134,234 212,268 258,214 306,162"
              fill="none"
              stroke="#fde047"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950"
        />
      )}

      <div
        className={
          isLockedBoardMatch
            ? 'relative z-10 max-w-4xl w-full mx-auto px-2 sm:px-4 pt-1.5 pb-1.5 flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden'
            : 'relative z-10 max-w-5xl mx-auto px-3 sm:px-6 pt-3 space-y-3.5'
        }
      >
        {/* Visual Content Banner Managed from Admin Visual Content */}
        {!isLockedBoardMatch ? <DisplayLocation locationKey="games.arcade.banner" /> : null}

        {/* Sleek Single-Row Compact Top Bar */}
        <header
          className={`${
            isLockedBoardMatch ? 'h-10 min-h-[40px] px-2.5 py-1 shrink-0' : 'min-h-[48px] px-3 py-1.5'
          } rounded-2xl bg-slate-900/90 border ${
            selectedGame === 'ludo' && activeView !== 'hub' && activeView !== 'leaderboard'
              ? 'border-rose-400/25'
              : selectedGame === 'race' && activeView !== 'hub' && activeView !== 'leaderboard'
                ? 'border-emerald-400/25'
                : selectedGame === 'trivia' && activeView !== 'hub' && activeView !== 'leaderboard'
                  ? 'border-violet-400/30'
                  : selectedGame === 'slots' && activeView !== 'hub' && activeView !== 'leaderboard'
                    ? 'border-orange-400/30'
                    : selectedGame === 'crack' && activeView !== 'hub' && activeView !== 'leaderboard'
                      ? 'border-amber-400/40'
                      : 'border-amber-400/25'
          } flex items-center justify-between gap-2 shadow-lg`}
        >
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            {activeView !== 'hub' && selectedGame === 'ludo' && activeView !== 'leaderboard' ? (
              <LudoGameIcon size={isLockedBoardMatch ? 24 : 28} live />
            ) : activeView !== 'hub' && selectedGame === 'race' && activeView !== 'leaderboard' ? (
              <RaceGameIcon size={isLockedBoardMatch ? 24 : 28} live />
            ) : activeView !== 'hub' && selectedGame === 'trivia' && activeView !== 'leaderboard' ? (
              <TriviaGameIcon size={28} live={triviaLiveCount > 0} />
            ) : activeView !== 'hub' && selectedGame === 'slots' && activeView !== 'leaderboard' ? (
              <SlotGameIcon size={28} />
            ) : activeView !== 'hub' && selectedGame === 'crack' && activeView !== 'leaderboard' ? (
              <CrackGameIcon size={28} />
            ) : activeView !== 'hub' && selectedGame === 'spin' && activeView !== 'leaderboard' ? (
              <SpinWheelIcon size={28} live />
            ) : (
              <div className="flex items-center -space-x-2 rtl:space-x-reverse shrink-0">
                <SpinWheelIcon size={19} live />
                <RaceGameIcon size={19} live />
                <LudoGameIcon size={19} live />
                <TriviaGameIcon size={19} live={triviaLiveCount > 0} />
                <SlotGameIcon size={19} />
                <CrackGameIcon size={19} />
              </div>
            )}
            <h1 className="text-[13px] sm:text-base font-black tracking-tight text-white truncate">
              {activeView !== 'hub' && selectedGame === 'ludo' && activeView !== 'leaderboard'
                ? t('phase10.arcade.ludoGameTitle', { defaultValue: 'لعبة لودو' })
                : activeView !== 'hub' && selectedGame === 'race' && activeView !== 'leaderboard'
                  ? t('phase10.arcade.raceGameTitle', { defaultValue: 'السلم والثعبان' })
                  : activeView !== 'hub' && selectedGame === 'trivia' && activeView !== 'leaderboard'
                    ? t('phase10.arcade.triviaGameTitle', { defaultValue: 'مسابقة داش' })
                    : activeView !== 'hub' && selectedGame === 'slots' && activeView !== 'leaderboard'
                      ? t('phase10.arcade.slotsGameTitle', { defaultValue: 'Lucky Slots 4×4' })
                      : activeView !== 'hub' && selectedGame === 'crack' && activeView !== 'leaderboard'
                        ? t('phase10.arcade.crackGameTitle', { defaultValue: 'Crack!' })
                        : activeView !== 'hub' && selectedGame === 'spin' && activeView !== 'leaderboard'
                          ? t('phase10.arcade.spinGameTitle', { defaultValue: 'عجلة الحظ' })
                          : t('phase10.arcade.title', { defaultValue: 'صالة ألعاب فامو' })}
            </h1>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <div
              className={`${
                isLockedBoardMatch ? 'h-7 px-2 text-[11px]' : 'h-8 px-2 sm:px-2.5 text-xs'
              } rounded-xl bg-black/45 border border-amber-400/30 flex items-center gap-1 font-black text-amber-300`}
              dir="ltr"
            >
              <span aria-hidden="true">🪙</span>
              <span>{userCoins.toLocaleString()}</span>
            </div>

            <button
              type="button"
              data-testid="arcade-mute-sound-btn"
              aria-pressed={soundMuted}
              onClick={toggleSoundMuted}
              aria-label={soundMuted ? t('s2.spinGame.unmuteSound') : t('s2.spinGame.muteSound')}
              title={soundMuted ? t('s2.spinGame.unmuteSound') : t('s2.spinGame.muteSound')}
              className={`${isLockedBoardMatch ? 'w-7 h-7' : 'w-8 h-8'} rounded-xl border flex items-center justify-center transition ${
                soundMuted
                  ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                  : 'bg-white/10 hover:bg-white/15 border-white/15 text-white/85'
              }`}
            >
              {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              data-testid="arcade-header-leaderboard-btn"
              onClick={() => setActiveView('leaderboard')}
              aria-label={t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' })}
              title={t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' })}
              className={`${isLockedBoardMatch ? 'w-7 h-7' : 'w-8 h-8'} rounded-xl border flex items-center justify-center transition ${
                activeView === 'leaderboard'
                  ? 'bg-amber-500 border-amber-400 text-slate-950'
                  : 'bg-white/10 hover:bg-white/15 border-white/15 text-amber-300'
              }`}
            >
              <Trophy className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                void refreshWallet();
                void refreshLiveRooms();
                void refreshRaceHubLobby();
                void refreshLudoHubLobby();
                void refreshTriviaDirectory();
                if (selectedGame === 'ludo' && activeView !== 'hub' && activeView !== 'leaderboard') {
                  setLudoRefreshSignal((n) => n + 1);
                } else if (selectedGame === 'race' && activeView !== 'hub' && activeView !== 'leaderboard') {
                  setRaceRefreshSignal((n) => n + 1);
                } else if (selectedGame === 'trivia' && activeView !== 'hub' && activeView !== 'leaderboard') {
                  setTriviaRefreshSignal((n) => n + 1);
                } else {
                  void refreshLobby();
                }
              }}
              aria-label={t('s2.roomsLobby.refreshRoomsAria')}
              className={`${isLockedBoardMatch ? 'w-7 h-7' : 'w-8 h-8'} rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center transition`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${selectedGame === 'spin' && loadingLobby ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {errorMsg ? (
          <div
            role="alert"
            className={`rounded-2xl bg-rose-500/20 border border-rose-400/40 font-semibold text-rose-100 flex items-center justify-between gap-2 ${
              isLockedBoardMatch ? 'px-2.5 py-1 text-xs shrink-0' : 'px-3.5 py-2 text-xs sm:text-sm'
            }`}
          >
            <span className="truncate">{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} className="p-0.5 hover:bg-white/10 rounded-full shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : null}

        {bannerNotice && !isLockedBoardMatch ? (
          <div
            role="status"
            className="rounded-2xl bg-emerald-500/20 border border-emerald-400/40 px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-100 flex items-center justify-between gap-2"
          >
            <span>{bannerNotice}</span>
            <button type="button" onClick={() => setBannerNotice('')} className="p-1 hover:bg-white/10 rounded-full">
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : null}

        {activeView === 'hub' ? (
          <div className="space-y-4">
            <section
              data-testid="arcade-games-grid"
              className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4"
            >
              {/* Bespoke Game Cover 1: Spin Wheel */}
              <button
                type="button"
                data-testid="arcade-game-card-spin"
                onClick={() => openGameHub('spin')}
                className="group relative overflow-hidden rounded-3xl border border-amber-400/50 bg-gradient-to-b from-amber-500/25 via-indigo-950 to-slate-950 p-3.5 sm:p-5 min-h-[220px] sm:min-h-[270px] flex flex-col items-center justify-between text-center shadow-[0_14px_34px_rgba(245,158,11,0.18)] transition active:scale-[0.98] hover:border-amber-300/85"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 200 200"
                  className="pointer-events-none absolute -top-10 inset-x-0 mx-auto w-52 h-52 opacity-15"
                >
                  <circle cx="100" cy="100" r="88" fill="none" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="6 6" />
                  <circle cx="100" cy="100" r="58" fill="none" stroke="#fde68a" strokeWidth="1" />
                  {Array.from({ length: 8 }, (_, idx) => {
                    const rad = (idx * Math.PI) / 4;
                    return (
                      <line
                        key={idx}
                        x1="100"
                        y1="100"
                        x2={100 + Math.cos(rad) * 88}
                        y2={100 + Math.sin(rad) * 88}
                        stroke="#fbbf24"
                        strokeWidth="0.9"
                      />
                    );
                  })}
                </svg>

                <div className="relative z-10 w-full flex items-center justify-between gap-1 min-h-[22px]">
                  {openPublicRounds.length > 0 ? (
                    <span
                      className="rounded-full bg-amber-400/20 border border-amber-300/45 px-2 py-0.5 text-[10px] font-black text-amber-200"
                      dir="ltr"
                    >
                      ● {openPublicRounds.length}
                    </span>
                  ) : (
                    <span />
                  )}
                  {lobby.my_invites?.length > 0 ? (
                    <span
                      className="rounded-full bg-purple-500/30 border border-purple-300/50 px-2 py-0.5 text-[10px] font-black text-purple-100"
                      dir="ltr"
                    >
                      +{lobby.my_invites.length}
                    </span>
                  ) : null}
                </div>

                <div className="relative z-10 my-2 flex items-center justify-center">
                  <div className="rounded-full bg-amber-400/15 border border-amber-300/35 p-2.5 shadow-[0_0_28px_rgba(245,158,11,0.3)] group-hover:scale-105 transition">
                    <SpinWheelIcon size={80} live />
                  </div>
                </div>

                <div className="relative z-10 w-full space-y-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-white leading-tight">
                      {t('phase10.arcade.spinGameTitle', { defaultValue: 'عجلة الحظ' })}
                    </h2>
                    <p className="text-[11px] font-semibold text-amber-100/80 leading-snug mt-1">
                      {t('s2.gamesLobby.spinDesc', { defaultValue: 'الفائز يأخذ الجائزة! انضم للعجلة وجرّب حظك' })}
                    </p>
                  </div>
                  <div className="w-full rounded-2xl bg-amber-500/20 group-hover:bg-amber-500/30 border border-amber-400/40 px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-xs font-black text-amber-200">
                    <span>{t('phase10.homeShelf.playNow', { defaultValue: 'العب الآن' })}</span>
                    {isRtl ? <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> : <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                </div>
              </button>

              {/* Bespoke Game Cover 2: Snakes & Ladders */}
              <button
                type="button"
                data-testid="arcade-game-card-race"
                onClick={() => openGameHub('race')}
                className="group relative overflow-hidden rounded-3xl border border-emerald-400/50 bg-gradient-to-b from-emerald-500/25 via-teal-950 to-slate-950 p-3.5 sm:p-5 min-h-[220px] sm:min-h-[270px] flex flex-col items-center justify-between text-center shadow-[0_14px_34px_rgba(16,185,129,0.18)] transition active:scale-[0.98] hover:border-emerald-300/85"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 200 200"
                  className="pointer-events-none absolute inset-0 w-full h-full opacity-15"
                >
                  {Array.from({ length: 5 }, (_, r) =>
                    Array.from({ length: 5 }, (_, c) =>
                      (r + c) % 2 === 0 ? (
                        <rect key={`${r}-${c}`} x={c * 40} y={r * 40} width="40" height="40" fill="#10b981" />
                      ) : null
                    )
                  )}
                  <g stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round">
                    <line x1="28" y1="168" x2="82" y2="52" />
                    <line x1="42" y1="174" x2="96" y2="58" />
                    <line x1="33" y1="145" x2="47" y2="151" />
                    <line x1="49" y1="111" x2="63" y2="117" />
                    <line x1="65" y1="77" x2="79" y2="83" />
                  </g>
                </svg>

                <div className="relative z-10 w-full flex items-center justify-between gap-1 min-h-[22px]">
                  {raceOpenPublicRounds.length > 0 ? (
                    <span
                      className="rounded-full bg-emerald-400/20 border border-emerald-300/45 px-2 py-0.5 text-[10px] font-black text-emerald-200"
                      dir="ltr"
                    >
                      ● {raceOpenPublicRounds.length}
                    </span>
                  ) : (
                    <span />
                  )}
                  {raceIncomingInvites.length > 0 ? (
                    <span
                      className="rounded-full bg-purple-500/30 border border-purple-300/50 px-2 py-0.5 text-[10px] font-black text-purple-100"
                      dir="ltr"
                    >
                      +{raceIncomingInvites.length}
                    </span>
                  ) : null}
                </div>

                <div className="relative z-10 my-2 flex items-center justify-center">
                  <div className="rounded-full bg-emerald-400/15 border border-emerald-300/35 p-2.5 shadow-[0_0_28px_rgba(16,185,129,0.3)] group-hover:scale-105 transition">
                    <RaceGameIcon size={80} live />
                  </div>
                </div>

                <div className="relative z-10 w-full space-y-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-white leading-tight">
                      {t('phase10.arcade.raceGameTitle', { defaultValue: 'السلم والثعبان' })}
                    </h2>
                    <p className="text-[11px] font-semibold text-emerald-100/80 leading-snug mt-1">
                      {t('s2.gamesLobby.raceDesc', { defaultValue: 'ارمِ النرد وتسابق إلى خط النهاية!' })}
                    </p>
                  </div>
                  <div className="w-full rounded-2xl bg-emerald-500/20 group-hover:bg-emerald-500/30 border border-emerald-400/40 px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-xs font-black text-emerald-200">
                    <span>{t('phase10.homeShelf.playNow', { defaultValue: 'العب الآن' })}</span>
                    {isRtl ? <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> : <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                </div>
              </button>

              {/* Bespoke Game Cover 3: Ludo (Classic & Flash) */}
              <button
                type="button"
                data-testid="arcade-game-card-ludo"
                onClick={() => openGameHub('ludo')}
                className="col-span-1 group relative overflow-hidden rounded-3xl border border-rose-400/50 bg-gradient-to-b from-rose-500/25 via-indigo-950 to-slate-950 p-3.5 sm:p-5 min-h-[220px] sm:min-h-[270px] flex flex-col items-center justify-between text-center shadow-[0_14px_34px_rgba(244,63,94,0.2)] transition active:scale-[0.98] hover:border-rose-300/85"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 200 200"
                  className="pointer-events-none absolute inset-0 w-full h-full opacity-15"
                  preserveAspectRatio="xMidYMid slice"
                >
                  <rect x="14" y="14" width="64" height="64" rx="14" fill="#f43f5e" />
                  <rect x="122" y="14" width="64" height="64" rx="14" fill="#3b82f6" />
                  <rect x="14" y="122" width="64" height="64" rx="14" fill="#22c55e" />
                  <rect x="122" y="122" width="64" height="64" rx="14" fill="#f59e0b" />
                  <path d="M100 16 L100 184 M16 100 L184 100" stroke="#fde68a" strokeWidth="2" strokeDasharray="5 5" />
                </svg>

                <div className="relative z-10 w-full flex items-center justify-between gap-1 min-h-[22px]">
                  {ludoOpenPublicRounds.length > 0 ? (
                    <span
                      className="rounded-full bg-rose-400/20 border border-rose-300/45 px-2 py-0.5 text-[10px] font-black text-rose-200"
                      dir="ltr"
                    >
                      ● {ludoOpenPublicRounds.length}
                    </span>
                  ) : (
                    <span />
                  )}
                  {ludoIncomingInvites.length > 0 ? (
                    <span
                      className="rounded-full bg-purple-500/30 border border-purple-300/50 px-2 py-0.5 text-[10px] font-black text-purple-100"
                      dir="ltr"
                    >
                      +{ludoIncomingInvites.length}
                    </span>
                  ) : null}
                </div>

                <div className="relative z-10 my-2 flex items-center justify-center">
                  <div className="rounded-full bg-rose-400/15 border border-amber-300/35 p-2.5 shadow-[0_0_28px_rgba(244,63,94,0.3)] group-hover:scale-105 transition">
                    <LudoGameIcon size={80} live />
                  </div>
                </div>

                <div className="relative z-10 w-full space-y-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-white leading-tight">
                      {t('phase10.arcade.ludoGameTitle', { defaultValue: 'لعبة لودو' })}
                    </h2>
                    <p className="text-[11px] font-semibold text-rose-100/80 leading-snug mt-1">
                      {t('phase10.homeShelf.ludoCardDesc', { defaultValue: 'لودو كلاسيك وفلاش مع فرق ٢ ضد ٢' })}
                    </p>
                  </div>
                  <div className="w-full rounded-2xl bg-rose-500/20 group-hover:bg-rose-500/30 border border-rose-400/45 px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-xs font-black text-rose-100">
                    <span>{t('phase10.homeShelf.playNow', { defaultValue: 'العب الآن' })}</span>
                    {isRtl ? <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> : <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                </div>
              </button>

              {/* Bespoke Game Cover 4: Trivia Dash (Live Rooms & Broadcasts) */}
              <button
                type="button"
                data-testid="arcade-game-card-trivia"
                onClick={() => openGameHub('trivia')}
                className="col-span-1 group relative overflow-hidden rounded-3xl border border-violet-400/55 bg-gradient-to-b from-violet-500/25 via-indigo-950 to-slate-950 p-3.5 sm:p-5 min-h-[220px] sm:min-h-[270px] flex flex-col items-center justify-between text-center shadow-[0_14px_34px_rgba(139,92,246,0.22)] transition active:scale-[0.98] hover:border-amber-300/85"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 200 200"
                  className="pointer-events-none absolute inset-0 w-full h-full opacity-15"
                  preserveAspectRatio="xMidYMid slice"
                >
                  <circle cx="100" cy="100" r="82" fill="none" stroke="#c084fc" strokeWidth="1.6" strokeDasharray="5 7" />
                  <circle cx="100" cy="100" r="52" fill="none" stroke="#fbbf24" strokeWidth="1.2" />
                  <polygon points="100,26 112,56 144,58 119,78 127,108 100,90 73,108 81,78 56,58 88,56" fill="#c084fc" opacity="0.45" />
                </svg>

                <div className="relative z-10 w-full flex items-center justify-between gap-1 min-h-[22px]">
                  {triviaLiveCount > 0 ? (
                    <span
                      className="rounded-full bg-emerald-400/20 border border-emerald-300/45 px-2 py-0.5 text-[10px] font-black text-emerald-200"
                      dir="ltr"
                    >
                      ● {triviaLiveCount}
                    </span>
                  ) : (
                    <span />
                  )}
                  <span className="rounded-full bg-amber-400/20 border border-amber-300/40 px-2 py-0.5 text-[10px] font-black text-amber-200">
                    {t('phase10.trivia.liveHostsBadgeShort', { defaultValue: 'Live' })}
                  </span>
                </div>

                <div className="relative z-10 my-2 flex items-center justify-center">
                  <div className="rounded-full bg-violet-400/15 border border-amber-300/35 p-2.5 shadow-[0_0_28px_rgba(139,92,246,0.3)] group-hover:scale-105 transition">
                    <TriviaGameIcon size={80} live={triviaLiveCount > 0} />
                  </div>
                </div>

                <div className="relative z-10 w-full space-y-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-white leading-tight">
                      {t('phase10.arcade.triviaGameTitle', { defaultValue: 'مسابقة داش' })}
                    </h2>
                    <p className="text-[11px] font-semibold text-violet-100/80 leading-snug mt-1">
                      {t('phase10.homeShelf.triviaCardDesc', { defaultValue: 'مسابقات حية سريعة في الغرف الصوتية والبث المباشر' })}
                    </p>
                  </div>
                  <div className="w-full rounded-2xl bg-violet-500/20 group-hover:bg-violet-500/30 border border-amber-300/45 px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-xs font-black text-amber-100">
                    <span>{t('phase10.homeShelf.playNow', { defaultValue: 'العب الآن' })}</span>
                    {isRtl ? <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> : <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                </div>
              </button>

              {/* Bespoke Game Cover 5: Lucky Slots 4x4 */}
              <button
                type="button"
                data-testid="arcade-game-card-slots"
                onClick={() => openGameHub('slots')}
                className="col-span-1 group relative overflow-hidden rounded-3xl border border-orange-400/55 bg-gradient-to-b from-rose-500/25 via-amber-950/80 to-slate-950 p-3.5 sm:p-5 min-h-[220px] sm:min-h-[270px] flex flex-col items-center justify-between text-center shadow-[0_14px_34px_rgba(249,115,22,0.22)] transition active:scale-[0.98] hover:border-amber-300/85"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 200 200"
                  className="pointer-events-none absolute inset-0 w-full h-full opacity-15"
                  preserveAspectRatio="xMidYMid slice"
                >
                  {Array.from({ length: 4 }, (_, col) => (
                    <rect
                      key={`slot-col-${col}`}
                      x={20 + col * 42}
                      y="22"
                      width="34"
                      height="156"
                      rx="8"
                      fill="none"
                      stroke="#fb923c"
                      strokeWidth="1.5"
                    />
                  ))}
                  {Array.from({ length: 4 }, (_, row) => (
                    <line
                      key={`slot-row-${row}`}
                      x1="14"
                      y1={42 + row * 38}
                      x2="186"
                      y2={42 + row * 38}
                      stroke="#fde047"
                      strokeWidth="1.2"
                      strokeDasharray="5 4"
                    />
                  ))}
                </svg>

                <div className="relative z-10 w-full flex items-center justify-between gap-1 min-h-[22px]">
                  <span />
                  <span className="rounded-full bg-amber-400/20 border border-amber-300/45 px-2 py-0.5 text-[10px] font-black text-amber-200" dir="ltr">
                    {t('phase10.arcade.slotsBadge', { defaultValue: '4×4' })}
                  </span>
                </div>

                <div className="relative z-10 my-2 flex items-center justify-center">
                  <div className="rounded-full bg-orange-400/15 border border-amber-300/35 p-2.5 shadow-[0_0_28px_rgba(249,115,22,0.3)] group-hover:scale-105 transition">
                    <SlotGameIcon size={80} />
                  </div>
                </div>

                <div className="relative z-10 w-full space-y-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-white leading-tight">
                      {t('phase10.arcade.slotsGameTitle', { defaultValue: 'Lucky Slots 4×4' })}
                    </h2>
                    <p className="text-[11px] font-semibold text-amber-100/80 leading-snug mt-1">
                      {t('phase10.homeShelf.slotsCardDesc', { defaultValue: 'Spin the 4×4 luxury reels & win coins or Bag gifts' })}
                    </p>
                  </div>
                  <div className="w-full rounded-2xl bg-orange-500/20 group-hover:bg-orange-500/30 border border-amber-300/45 px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-xs font-black text-amber-100">
                    <span>{t('phase10.homeShelf.playNow', { defaultValue: 'Play Now' })}</span>
                    {isRtl ? <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> : <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                </div>
              </button>

              {/* Bespoke Game Cover 6: Crack! */}
              <button
                type="button"
                data-testid="arcade-game-card-crack"
                onClick={() => openGameHub('crack')}
                className="col-span-1 group relative overflow-hidden rounded-3xl border border-amber-400/55 bg-gradient-to-b from-amber-500/25 via-amber-950/75 to-slate-950 p-3.5 sm:p-5 min-h-[220px] sm:min-h-[270px] flex flex-col items-center justify-between text-center shadow-[0_14px_34px_rgba(245,158,11,0.22)] transition active:scale-[0.98] hover:border-yellow-300/85"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 200 200"
                  className="pointer-events-none absolute inset-0 w-full h-full opacity-15"
                  preserveAspectRatio="xMidYMid slice"
                >
                  <polygon points="100,12 182,86 100,188 18,86" fill="none" stroke="#facc15" strokeWidth="1.8" />
                  <circle cx="100" cy="86" r="64" fill="none" stroke="#fde047" strokeWidth="1.2" strokeDasharray="7 6" />
                  <polyline points="42,74 78,94 64,122 108,144" fill="none" stroke="#fde047" strokeWidth="2.5" strokeLinecap="round" />
                </svg>

                <div className="relative z-10 w-full flex items-center justify-between gap-1 min-h-[22px]">
                  <span />
                  <span className="rounded-full bg-amber-400/20 border border-amber-300/45 px-2 py-0.5 text-[10px] font-black text-amber-200">
                    {t('phase10.arcade.crackBadge', { defaultValue: '12 Eggs' })}
                  </span>
                </div>

                <div className="relative z-10 my-2 flex items-center justify-center">
                  <div className="rounded-full bg-amber-400/15 border border-yellow-300/35 p-2.5 shadow-[0_0_28px_rgba(245,158,11,0.3)] group-hover:scale-105 transition">
                    <CrackGameIcon size={80} />
                  </div>
                </div>

                <div className="relative z-10 w-full space-y-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-white leading-tight">
                      {t('phase10.arcade.crackGameTitle', { defaultValue: 'Crack!' })}
                    </h2>
                    <p className="text-[11px] font-semibold text-amber-100/80 leading-snug mt-1">
                      {t('phase10.homeShelf.crackCardDesc', { defaultValue: 'Crack 12 royal eggs, unlock checkpoints & win Bag gifts' })}
                    </p>
                  </div>
                  <div className="w-full rounded-2xl bg-amber-500/20 group-hover:bg-amber-500/30 border border-yellow-300/45 px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-xs font-black text-amber-100">
                    <span>{t('phase10.homeShelf.playNow', { defaultValue: 'Play Now' })}</span>
                    {isRtl ? <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> : <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                </div>
              </button>
            </section>

            {/* Incoming Invites (Friends & Rematches) */}
            {renderIncomingInvitesBanner()}
            {renderRaceHubIncomingInvitesBanner()}
            {renderLudoHubIncomingInvitesBanner()}

            {/* Live Voice Rooms Playing Games Right Now */}
            {renderLiveRoomsStrip()}
          </div>
        ) : selectedGame === 'race' && activeView !== 'leaderboard' ? (
          <div className={isLockedRaceMatch ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : 'space-y-4'}>
            <ArcadeRaceView
              user={user}
              userCoins={userCoins}
              soundMuted={soundMuted}
              onRefreshWallet={refreshWallet}
              activeView={activeView}
              setActiveView={setActiveView}
              modeTab={modeTab}
              setModeTab={setModeTab}
              urlRaceId={urlRaceId}
              urlInviteCode={urlInviteCode}
              initialQuickMin={ENTRY_OPTIONS.includes(qMin) ? qMin : 100}
              initialQuickMax={ENTRY_OPTIONS.includes(qMax) ? qMax : 500}
              onOpenLeaderboard={() => setActiveView('leaderboard')}
              onBackToGames={() => setActiveView('hub')}
              lockedViewport={isLockedRaceMatch}
              onNotify={handleRaceNotify}
              onClearUrlParams={handleClearRaceUrlParams}
              onSyncUrlSession={handleSyncRaceUrlSession}
              onActiveSessionChange={handleRaceActiveSessionChange}
              refreshSignal={raceRefreshSignal}
            />
          </div>
        ) : selectedGame === 'ludo' && activeView !== 'leaderboard' ? (
          <div className={isLockedLudoMatch ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : 'space-y-4'}>
            <ArcadeLudoView
              user={user}
              userCoins={userCoins}
              soundMuted={soundMuted}
              onRefreshWallet={refreshWallet}
              activeView={activeView}
              setActiveView={setActiveView}
              modeTab={modeTab}
              setModeTab={setModeTab}
              urlLudoId={urlLudoId}
              urlInviteCode={urlInviteCode}
              initialQuickMin={ENTRY_OPTIONS.includes(qMin) ? qMin : 100}
              initialQuickMax={ENTRY_OPTIONS.includes(qMax) ? qMax : 500}
              onOpenLeaderboard={() => setActiveView('leaderboard')}
              onBackToGames={() => setActiveView('hub')}
              lockedViewport={isLockedLudoMatch}
              onNotify={handleRaceNotify}
              onClearUrlParams={handleClearLudoUrlParams}
              onSyncUrlSession={handleSyncLudoUrlSession}
              onActiveSessionChange={handleLudoActiveSessionChange}
              refreshSignal={ludoRefreshSignal}
            />
          </div>
        ) : selectedGame === 'trivia' && activeView !== 'leaderboard' ? (
          <div className="space-y-4">
            <section
              data-testid="arcade-game-themed-stage"
              data-game="trivia"
              className="rounded-3xl bg-gradient-to-b from-violet-950/75 via-indigo-950/90 to-slate-950/95 border border-violet-400/35 p-3.5 sm:p-5 shadow-2xl"
            >
              <ArcadeTriviaDirectory
                initialData={triviaDirectoryData}
                refreshSignal={triviaRefreshSignal}
                onBackToGames={() => setActiveView('hub')}
                onDataLoaded={setTriviaDirectoryData}
              />
            </section>
          </div>
        ) : selectedGame === 'slots' && activeView !== 'leaderboard' ? (
          <div className="space-y-4">
            <section
              data-testid="arcade-game-themed-stage"
              data-game="slots"
              className="rounded-3xl bg-gradient-to-b from-rose-950/75 via-amber-950/60 to-slate-950/95 border border-orange-400/35 p-3.5 sm:p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="arcade-back-to-games"
                  onClick={() => setActiveView('hub')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-black text-white transition shrink-0"
                >
                  {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                  <span>{t('s2.gamesLobby.title', { defaultValue: 'Games' })}</span>
                </button>
                <div className="flex items-center gap-2 min-w-0">
                  <SlotGameIcon size={28} />
                  <h2 className="text-sm sm:text-base font-black text-white truncate">
                    {t('phase10.arcade.slotsGameTitle', { defaultValue: 'Lucky Slots 4×4' })}
                  </h2>
                </div>
              </div>
              <SlotGame
                open={true}
                standalone={true}
                inlineStage={false}
                roomId={null}
                user={user}
                userCoins={userCoins}
                soundMutedExternal={soundMuted}
                onCoinsUpdated={refreshWallet}
                onClose={() => setActiveView('hub')}
              />
            </section>
          </div>
        ) : selectedGame === 'crack' && activeView !== 'leaderboard' ? (
          <div className="space-y-4">
            <section
              data-testid="arcade-game-themed-stage"
              data-game="crack"
              className="rounded-3xl bg-gradient-to-b from-amber-950/75 via-stone-950/80 to-slate-950/95 border border-amber-400/40 p-3.5 sm:p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="arcade-back-to-games"
                  onClick={() => setActiveView('hub')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-black text-white transition shrink-0"
                >
                  {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                  <span>{t('s2.gamesLobby.title', { defaultValue: 'Games' })}</span>
                </button>
                <div className="flex items-center gap-2 min-w-0">
                  <CrackGameIcon size={28} />
                  <h2 className="text-sm sm:text-base font-black text-white truncate">
                    {t('phase10.arcade.crackGameTitle', { defaultValue: 'Crack!' })}
                  </h2>
                </div>
              </div>
              <CrackGame
                open={true}
                standalone={true}
                inlineStage={false}
                roomId={null}
                user={user}
                userCoins={userCoins}
                soundMutedExternal={soundMuted}
                onCoinsUpdated={refreshWallet}
                onClose={() => setActiveView('hub')}
              />
            </section>
          </div>
        ) : activeView === 'game-hub' ? (
          <div className="space-y-4">
            <section
              data-testid="arcade-game-themed-stage"
              data-game="spin"
              className="rounded-3xl bg-gradient-to-b from-amber-950/75 via-indigo-950/90 to-slate-950/95 border border-amber-400/40 p-3.5 sm:p-5 space-y-4 shadow-2xl"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="arcade-back-to-games"
                    onClick={() => setActiveView('hub')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-black text-white transition shrink-0"
                  >
                    {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                    <span>{t('s2.gamesLobby.title', { defaultValue: 'الألعاب' })}</span>
                  </button>
                  <div className="flex items-center gap-2 min-w-0">
                    <SpinWheelIcon size={32} live />
                    <h2 className="text-sm sm:text-base font-black text-white truncate">
                      {t('phase10.arcade.spinGameTitle', { defaultValue: 'عجلة الحظ' })}
                    </h2>
                  </div>
                </div>
                <p className="text-[11px] font-semibold text-amber-200/80 leading-relaxed">
                  {t('phase10.arcade.chooseModePrompt', { defaultValue: 'اختر طريقة اللعب' })}
                </p>
              </div>

              <div data-testid="arcade-mode-hub" className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {hubCards.map((card, idx) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      data-testid={card.testId}
                      onClick={card.onClick}
                      className={`relative rounded-2xl border px-2 py-2.5 sm:py-3 flex flex-col items-center justify-center gap-1.5 text-center transition active:scale-95 min-w-0 ${
                        idx === 4 ? 'col-span-2 sm:col-span-1' : ''
                      } ${card.accent}`}
                    >
                      {card.badgeCount > 0 ? (
                        <span
                          className="absolute top-1.5 end-1.5 min-w-[16px] h-4 rounded-full bg-amber-400 text-slate-950 px-1 text-[10px] font-black flex items-center justify-center"
                          dir="ltr"
                        >
                          {card.badgeCount}
                        </span>
                      ) : null}
                      <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="text-[11px] font-black text-white leading-tight line-clamp-2 max-w-full">
                        {card.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {renderIncomingInvitesBanner()}
            {activeSession ? <section>{renderActiveStage()}</section> : null}

            {openPublicRounds.length > 0 ? (
              <section
                data-testid="arcade-hub-public-rounds"
                className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-amber-200">
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {t('phase10.arcade.hubOpenPublicTitle', {
                        defaultValue: 'جولات عامة مفتوحة للانضمام الآن',
                      })}
                    </span>
                    <span
                      className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-amber-200"
                      dir="ltr"
                    >
                      {openPublicRounds.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectHubGameMode('spin', 'public', 'public')}
                    className="text-[11px] font-bold text-amber-300 hover:text-amber-200"
                  >
                    {t('phase10.arcade.tabPublic', { defaultValue: 'الوضع العام' })}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {openPublicRounds.map((round) => {
                    const joined = (round.players || []).some(
                      (p) => String(p.user_id) === String(user?.id)
                    );
                    const playerCount = Number(round.player_count ?? (round.players || []).length ?? 0);
                    const maxPlayers = Math.max(Number(round.max_players || 2), 2);
                    const entryCost = Number(round.entry_cost || 0);
                    const pot = Math.floor(entryCost * maxPlayers * 0.9);
                    return (
                      <div
                        key={round.id}
                        className="rounded-2xl bg-slate-900/85 border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <SpinWheelIcon size={32} />
                          <div className="min-w-0">
                            <div className="text-xs font-black text-white truncate">
                              {round.creator_name || t('s2.spinGame.fallbackUser')}
                            </div>
                            <div className="text-[11px] text-amber-300 font-bold truncate" dir="ltr">
                              🪙 {entryCost.toLocaleString()} • {playerCount}/{maxPlayers} • 🏆 {pot.toLocaleString()}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            if (joined) {
                              setSelectedGame('spin');
                              setFocusedSessionId(round.id);
                              setModeTab('public');
                              setActiveView('public');
                            } else {
                              setSelectedGame('spin');
                              void handleJoinSession(round.id, round.invite_code, 'public');
                            }
                          }}
                          className="shrink-0 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1.5 text-xs font-black transition active:scale-95 disabled:opacity-50"
                        >
                          {joined
                            ? t('phase10.arcade.youJoinedBtn', { defaultValue: 'أنت منضم • عرض' })
                            : t('s2.roomsLobby.join')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </div>
        ) : (
          /* Single-Focus Mode View: Hub Completely Hidden + 1-Line Back Bar */
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/5 border border-white/10 px-2.5 py-1.5">
              <button
                type="button"
                data-testid="arcade-back-to-modes"
                onClick={() =>
                  setActiveView(
                    activeView === 'leaderboard' ? prevNonLbViewRef.current || 'hub' : 'game-hub'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-black text-white transition shrink-0"
              >
                {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                <span>{t('phase10.arcade.backToModes', { defaultValue: 'كل الأوضاع' })}</span>
              </button>

              <div className="text-xs sm:text-sm font-black text-amber-200 truncate">{activeViewTitle}</div>

              {activeView !== 'leaderboard' ? (
                <button
                  type="button"
                  onClick={() => setActiveView('leaderboard')}
                  aria-label={t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' })}
                  className="w-8 h-8 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0 transition"
                >
                  <Trophy className="w-4 h-4" />
                </button>
              ) : (
                <span className="w-8 shrink-0" aria-hidden="true" />
              )}
            </div>

            {activeView === 'public' ? (
              <div className="space-y-4">
                {!spinInActiveRound ? renderIncomingInvitesBanner() : null}
                {spinInActiveRound ? (
                  <div className="max-w-xl mx-auto w-full">{renderActiveStage()}</div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-5">{renderActiveStage()}</div>
                    <div className="lg:col-span-7">{renderRoundCardsList('public')}</div>
                  </div>
                )}
              </div>
            ) : null}

            {activeView === 'friends' ? (
              <div className="space-y-4">
                {activeSession?.status !== 'spinning' ? (
                  <form
                    onSubmit={handleJoinByCode}
                    className="rounded-3xl bg-purple-500/10 border border-purple-400/25 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3"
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
                ) : null}

                {!spinInActiveRound ? renderIncomingInvitesBanner() : null}

                {spinInActiveRound ? (
                  <div className="max-w-xl mx-auto w-full">{renderActiveStage()}</div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-5">{renderActiveStage()}</div>
                    <div className="lg:col-span-7">{renderRoundCardsList('friends')}</div>
                  </div>
                )}
              </div>
            ) : null}

            {activeView === 'create' ? (
              <section
                data-testid="arcade-create-view"
                className="rounded-3xl bg-slate-900/95 border border-amber-400/35 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-5 items-center shadow-2xl"
              >
                <div className="flex flex-col items-center justify-center rounded-2xl bg-gradient-to-b from-amber-500/10 to-transparent py-3 border border-white/10">
                  <SpinWheelCanvas
                    slots={createMaxPlayers}
                    players={EMPTY_ARRAY}
                    prizeCoins={createPreviewPot}
                    size={196}
                    staffPractice={false}
                  />
                  <div className="mt-2 text-xs font-black text-amber-300" dir="ltr">
                    {t('s2.spinGame.prizeLabel')}: 🪙 {createPreviewPot.toLocaleString()}
                  </div>
                </div>

                <div className="space-y-4">
                  <h2 className="text-base font-black text-white">
                    {createMode === 'friends'
                      ? t('phase10.arcade.setupFriendsTitle', { defaultValue: 'إعداد جولة أصدقاء خاصة' })
                      : t('phase10.arcade.setupPublicTitle', { defaultValue: 'إعداد جولة عامة جديدة' })}
                  </h2>

                  <div>
                    <div className="text-xs font-bold text-white/75 mb-1.5">
                      {t('phase10.arcade.roundTypeLabel', { defaultValue: 'نوع الجولة' })}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        data-testid="arcade-create-mode-public"
                        onClick={() => setCreateMode('public')}
                        className={`py-2 px-3 rounded-xl font-black text-xs transition flex items-center justify-center gap-1.5 ${
                          createMode === 'public'
                            ? 'bg-amber-500 text-slate-950 shadow-md'
                            : 'bg-white/10 text-white/80 hover:bg-white/20'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>{t('phase10.arcade.publicMode', { defaultValue: 'الوضع العام' })}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="arcade-create-mode-friends"
                        onClick={() => setCreateMode('friends')}
                        className={`py-2 px-3 rounded-xl font-black text-xs transition flex items-center justify-center gap-1.5 ${
                          createMode === 'friends'
                            ? 'bg-purple-500 text-white shadow-md'
                            : 'bg-white/10 text-white/80 hover:bg-white/20'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>{t('phase10.arcade.friendsMode', { defaultValue: 'وضع الأصدقاء' })}</span>
                      </button>
                    </div>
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
                            createMaxPlayers === n
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-white/10 text-white/80 hover:bg-white/20'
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
                      {ENTRY_OPTIONS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCreateCost(c)}
                          className={`py-2 rounded-xl font-bold text-xs transition ${
                            createCost === c
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-white/10 text-white/80 hover:bg-white/20'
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
              </section>
            ) : null}

            {activeView === 'quick' ? (
              <section
                data-testid="arcade-quick-join-bar"
                className="rounded-3xl bg-slate-900/90 border border-cyan-400/30 p-4 sm:p-5 space-y-4 shadow-2xl"
              >
                <div className="space-y-1">
                  <div className="text-base font-black text-cyan-200 flex items-center gap-2">
                    <Shuffle className="w-4 h-4 text-cyan-400" />
                    <span>{t('phase10.arcade.quickJoinTitle', { defaultValue: 'الالتحاق العشوائي السريع' })}</span>
                  </div>
                  <p className="text-xs text-white/65">
                    {t('phase10.arcade.quickJoinDesc', { defaultValue: 'حدد نطاق قيمة الاشتراك وسنُدخلك فوراً في أول جولة مناسبة لك' })}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs text-white/75 space-y-1">
                    <span className="block font-bold">{t('phase10.arcade.fromCoins', { defaultValue: 'من' })}</span>
                    <select
                      value={minQuickCost}
                      onChange={(e) => setMinQuickCost(Number(e.target.value))}
                      className="w-full rounded-xl bg-slate-950 border border-white/20 px-3 py-2 text-xs font-bold text-amber-300"
                      dir="ltr"
                    >
                      {ENTRY_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c.toLocaleString()} 🪙
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="text-xs text-white/75 space-y-1">
                    <span className="block font-bold">{t('phase10.arcade.toCoins', { defaultValue: 'إلى' })}</span>
                    <select
                      value={maxQuickCost}
                      onChange={(e) => setMaxQuickCost(Number(e.target.value))}
                      className="w-full rounded-xl bg-slate-950 border border-white/20 px-3 py-2 text-xs font-bold text-amber-300"
                      dir="ltr"
                    >
                      {ENTRY_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c.toLocaleString()} 🪙
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <button
                  type="button"
                  data-testid="arcade-quick-join-btn"
                  onClick={handleQuickRandomJoin}
                  disabled={quickJoining || !user?.id}
                  className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-black transition active:scale-95 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  {quickJoining ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                  <span>{t('phase10.arcade.quickJoinBtn', { defaultValue: 'التحاق عشوائي الآن' })}</span>
                </button>
              </section>
            ) : null}

            {activeView === 'leaderboard' ? (
              <ArcadeLeaderboardPanel
                onBack={() => setActiveView(prevNonLbViewRef.current || 'hub')}
                backLabel={t('phase10.arcade.backToModes', { defaultValue: 'كل الأوضاع' })}
              />
            ) : null}
          </div>
        )}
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
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10"
              >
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
                            : status === 'error'
                            ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40'
                            : 'bg-purple-500 hover:bg-purple-400 text-white'
                        }`}
                      >
                        {status === 'sent'
                          ? t('phase10.arcade.invitedBtn', { defaultValue: 'تمت الدعوة ✓' })
                          : status === 'error'
                          ? t('phase10.arcade.inviteFailed', { defaultValue: 'تعذر الإرسال، أعد المحاولة' })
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
