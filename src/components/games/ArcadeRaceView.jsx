import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
  Clock,
  RefreshCw,
  Flag,
  Trash2,
} from 'lucide-react';
import RaceGameIcon from '@/components/games/RaceGameIcon';
import RaceBoardSvg, {
  RACE_LADDERS,
  RACE_SNAKES,
  getLadderPathPoints,
  getSnakePathPoints,
} from '@/components/games/RaceBoardSvg';
import { supabase } from '@/lib/supabaseClient';
import {
  fetchArcadeRaceLobby,
  createArcadeRaceSession,
  joinArcadeRaceSession,
  quickJoinArcadeRace,
  leaveArcadeRaceSession,
  cancelArcadeRaceSession,
  startArcadeRaceSession,
  rollArcadeRaceDice,
  resignArcadeRaceSession,
  requestArcadeRaceRematch,
  inviteFriendToArcadeRace,
  listInvitableArcadeFriends,
} from '@/lib/gamesArcadeService';

const ENTRY_OPTIONS = [100, 200, 500, 1000, 5000, 10000];
const PLAYER_OPTIONS = [2, 4, 6, 8];
const TURN_DURATION_SEC = 15;
const EMPTY_ARRAY = [];

const DICE_DOT_POSITIONS = {
  1: [[50, 50]],
  2: [[25, 25], [75, 75]],
  3: [[25, 25], [50, 50], [75, 75]],
  4: [[25, 25], [75, 25], [25, 75], [75, 75]],
  5: [[25, 25], [75, 25], [50, 50], [25, 75], [75, 75]],
  6: [[25, 20], [75, 20], [25, 50], [75, 50], [25, 80], [75, 80]],
};

const FALLBACK_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="48" fill="#1e293b"/><circle cx="48" cy="38" r="16" fill="#475569"/><path d="M18 84c6-16 20-24 30-24s24 8 30 24" fill="#475569"/></svg>'
  );

function useArcadeRaceAudio(soundMuted = false) {
  const audioCtxRef = useRef(null);
  const soundMutedRef = useRef(Boolean(soundMuted));
  soundMutedRef.current = Boolean(soundMuted);

  const ensureAudioContext = useCallback(async () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume();
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const playSound = useCallback(
    async (type) => {
      if (soundMutedRef.current) return;
      try {
        const ctx = await ensureAudioContext();
        if (!ctx) return;

        if (type === 'victory') {
          const notes = [523, 659, 784, 1047, 1319];
          notes.forEach((freq, i) => {
            const os = ctx.createOscillator();
            const gs = ctx.createGain();
            os.connect(gs);
            gs.connect(ctx.destination);
            os.type = 'triangle';
            const tStart = ctx.currentTime + i * 0.08;
            os.frequency.setValueAtTime(freq, tStart);
            gs.gain.setValueAtTime(0.16, tStart);
            gs.gain.exponentialRampToValueAtTime(0.001, tStart + 0.3);
            os.start(tStart);
            os.stop(tStart + 0.32);
          });
          return;
        }

        if (type === 'bump') {
          const bass = ctx.createOscillator();
          const gb = ctx.createGain();
          bass.connect(gb);
          gb.connect(ctx.destination);
          bass.type = 'sawtooth';
          bass.frequency.setValueAtTime(160, ctx.currentTime);
          bass.frequency.exponentialRampToValueAtTime(45, ctx.currentTime + 0.35);
          gb.gain.setValueAtTime(0.28, ctx.currentTime);
          gb.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
          bass.start(ctx.currentTime);
          bass.stop(ctx.currentTime + 0.36);
          return;
        }

        if (type === 'countdownTick') {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(740, ctx.currentTime);
          gain.gain.setValueAtTime(0.001, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(0.11, ctx.currentTime + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.055);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime);
          osc.stop(ctx.currentTime + 0.06);
          return;
        }

        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.connect(g);
        g.connect(ctx.destination);

        if (type === 'roll') {
          o.type = 'square';
          o.frequency.setValueAtTime(220, ctx.currentTime);
          o.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.08);
          g.gain.setValueAtTime(0.12, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
          o.start();
          o.stop(ctx.currentTime + 0.12);
        } else if (type === 'move') {
          o.type = 'sine';
          o.frequency.setValueAtTime(520, ctx.currentTime);
          o.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.06);
          g.gain.setValueAtTime(0.1, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
          o.start();
          o.stop(ctx.currentTime + 0.08);
        } else if (type === 'ladder') {
          o.type = 'triangle';
          [400, 500, 650, 800].forEach((f, i) =>
            o.frequency.setValueAtTime(f, ctx.currentTime + i * 0.07)
          );
          g.gain.setValueAtTime(0.16, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
          o.start();
          o.stop(ctx.currentTime + 0.35);
        } else if (type === 'snake') {
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(400, ctx.currentTime);
          o.frequency.exponentialRampToValueAtTime(110, ctx.currentTime + 0.35);
          g.gain.setValueAtTime(0.14, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
          o.start();
          o.stop(ctx.currentTime + 0.4);
        }
      } catch {
        // non-fatal Web Audio error
      }
    },
    [ensureAudioContext]
  );

  useEffect(() => {
    return () => {
      try {
        if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
          audioCtxRef.current.close();
          audioCtxRef.current = null;
        }
      } catch {
        // ignore close errors
      }
    };
  }, []);

  return { ensureAudioContext, playSound };
}

export default function ArcadeRaceView({
  user,
  userCoins = 0,
  soundMuted = false,
  onRefreshWallet,
  activeView = 'hub',
  setActiveView,
  modeTab = 'public',
  setModeTab,
  urlRaceId = null,
  urlInviteCode = null,
  initialQuickMin = 100,
  initialQuickMax = 500,
  onOpenLeaderboard,
  onBackToGames,
  lockedViewport = false,
  onNotify,
  onClearUrlParams,
  onSyncUrlSession,
  onActiveSessionChange,
  refreshSignal = 0,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';

  const [lobby, setLobby] = useState({
    public_sessions: [],
    friends_sessions: [],
    my_invites: [],
    focused_session: null,
  });
  const [loadingLobby, setLoadingLobby] = useState(true);
  const [focusedSessionId, setFocusedSessionId] = useState(urlRaceId || null);
  const [dismissedIds, setDismissedIds] = useState(() => new Set());

  // Local fallback notice/error banners when mounted without parent onNotify
  const [localError, setLocalError] = useState('');
  const [localNotice, setLocalNotice] = useState('');

  // Create form state
  const [createMode, setCreateMode] = useState(urlInviteCode ? 'friends' : 'public');
  const [createMaxPlayers, setCreateMaxPlayers] = useState(4);
  const [createTeamMode, setCreateTeamMode] = useState(false);
  const [createCost, setCreateCost] = useState(100);
  const [creating, setCreating] = useState(false);

  // Quick random join state
  const [minQuickCost, setMinQuickCost] = useState(
    ENTRY_OPTIONS.includes(Number(initialQuickMin)) ? Number(initialQuickMin) : 100
  );
  const [maxQuickCost, setMaxQuickCost] = useState(
    ENTRY_OPTIONS.includes(Number(initialQuickMax)) ? Number(initialQuickMax) : 500
  );
  const [quickJoining, setQuickJoining] = useState(false);

  // Friends invite state
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [friendSearch, setFriendSearch] = useState('');
  const [friendResults, setFriendResults] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [invitingIds, setInvitingIds] = useState({});
  const [joinCodeInput, setJoinCodeInput] = useState(urlInviteCode || '');
  const [copiedCode, setCopiedCode] = useState(false);

  // Active stage & animation state
  const [busyAction, setBusyAction] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [countdownSec, setCountdownSec] = useState(null);
  const [turnRemainingSec, setTurnRemainingSec] = useState(TURN_DURATION_SEC);
  const [animatingPositions, setAnimatingPositions] = useState({});
  const [animatingCoords, setAnimatingCoords] = useState({});
  const [animatingPlayerId, setAnimatingPlayerId] = useState(null);
  const [anyoneMoving, setAnyoneMoving] = useState(false);
  const [specialEvent, setSpecialEvent] = useState(null);
  const [diceRollingPreview, setDiceRollingPreview] = useState(null);

  const serverOffsetMsRef = useRef(0);
  const triggeredAutoStartRef = useRef(null);
  const lastTickSecRef = useRef(null);
  const lastAnimatedMoveKeyRef = useRef(null);
  const seenSessionInitialMoveRef = useRef(new Set());
  const localTurnAnchorRef = useRef({ key: null, ts: Date.now() });
  const autoRollFiredTurnKeyRef = useRef(null);
  const victoryPlayedSessionRef = useRef(null);
  const hopTimerRef = useRef(null);
  const pathTimerRef = useRef(null);
  const settleTimerRef = useRef(null);
  const specialEventTimerRef = useRef(null);
  const diceAnimIntervalRef = useRef(null);

  const { ensureAudioContext, playSound } = useArcadeRaceAudio(soundMuted);

  const emitError = useCallback(
    (msg) => {
      if (onNotify) {
        onNotify({ type: 'error', message: msg });
      } else {
        setLocalNotice('');
        setLocalError(msg);
      }
    },
    [onNotify]
  );

  const emitNotice = useCallback(
    (msg) => {
      if (onNotify) {
        onNotify({ type: 'notice', message: msg });
      } else {
        setLocalError('');
        setLocalNotice(msg);
      }
    },
    [onNotify]
  );

  const clearAlerts = useCallback(() => {
    if (onNotify) {
      onNotify({ type: 'clear', message: '' });
    } else {
      setLocalError('');
      setLocalNotice('');
    }
  }, [onNotify]);

  const clearAnimationTimers = useCallback(() => {
    if (hopTimerRef.current) {
      clearTimeout(hopTimerRef.current);
      hopTimerRef.current = null;
    }
    if (pathTimerRef.current) {
      clearTimeout(pathTimerRef.current);
      pathTimerRef.current = null;
    }
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (specialEventTimerRef.current) {
      clearTimeout(specialEventTimerRef.current);
      specialEventTimerRef.current = null;
    }
    if (diceAnimIntervalRef.current) {
      clearInterval(diceAnimIntervalRef.current);
      diceAnimIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearAnimationTimers();
    };
  }, [clearAnimationTimers]);

  // Sync URL-derived inputs
  useEffect(() => {
    if (urlRaceId) {
      setFocusedSessionId(urlRaceId);
    }
    if (urlInviteCode) {
      setJoinCodeInput(urlInviteCode);
      setCreateMode('friends');
    }
    if (ENTRY_OPTIONS.includes(Number(initialQuickMin))) {
      setMinQuickCost(Number(initialQuickMin));
    }
    if (ENTRY_OPTIONS.includes(Number(initialQuickMax))) {
      setMaxQuickCost(Number(initialQuickMax));
    }
  }, [urlRaceId, urlInviteCode, initialQuickMin, initialQuickMax]);

  const refreshLobby = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoadingLobby(true);
      try {
        const data = await fetchArcadeRaceLobby({
          focusSessionId: focusedSessionId || urlRaceId || null,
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
          emitError(
            err?.message || t('phase10.arcade.loadError', { defaultValue: 'تعذر تحميل جولات اللعب' })
          );
        }
      } finally {
        if (!silent) setLoadingLobby(false);
      }
    },
    [focusedSessionId, urlRaceId, urlInviteCode, emitError, t]
  );

  useEffect(() => {
    void refreshLobby();
  }, [refreshLobby]);

  useEffect(() => {
    if (refreshSignal > 0) {
      void refreshLobby();
    }
  }, [refreshSignal, refreshLobby]);

  // Realtime sync for arcade race sessions, players & invites
  useEffect(() => {
    let timer = null;
    let cancelled = false;
    const schedule = () => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!cancelled) void refreshLobby({ silent: true });
      }, 260);
    };

    const ch = supabase
      .channel('arcade_race_lobby_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_race_sessions' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_race_players' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_race_invites' }, schedule)
      .subscribe();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      supabase.removeChannel(ch);
    };
  }, [refreshLobby]);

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
          (s.status === 'waiting' || s.status === 'playing') &&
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

  const activeSessionStatus = focusedKnownSession?.status || joinedSession?.status || null;
  useEffect(() => {
    const delayMs = activeSessionStatus === 'waiting' || activeSessionStatus === 'playing' ? 1500 : 3500;
    const timer = setInterval(() => {
      void refreshLobby({ silent: true });
    }, delayMs);
    return () => clearInterval(timer);
  }, [activeSessionStatus, refreshLobby]);

  const activeSession = useMemo(() => {
    if (activeView === 'hub' || activeView === 'game-hub') {
      return focusedKnownSession || joinedSession || null;
    }
    const targetMode = activeView === 'friends' ? 'friends' : activeView === 'public' ? 'public' : modeTab;
    if (focusedKnownSession && (focusedKnownSession.mode === targetMode || urlRaceId)) {
      return focusedKnownSession;
    }
    const pool = targetMode === 'friends' ? lobby.friends_sessions : lobby.public_sessions;
    const visiblePool = (pool || []).filter((s) => !dismissedIds.has(String(s.id)));
    if (user?.id) {
      const joinedInPool = visiblePool.find(
        (s) =>
          (s.status === 'waiting' || s.status === 'playing') &&
          (s.players || []).some((p) => String(p.user_id) === String(user.id))
      );
      if (joinedInPool) return joinedInPool;
    }
    return null;
  }, [
    activeView,
    modeTab,
    focusedKnownSession,
    joinedSession,
    dismissedIds,
    urlRaceId,
    lobby.friends_sessions,
    lobby.public_sessions,
    user?.id,
  ]);

  const activePlayers = useMemo(
    () => (Array.isArray(activeSession?.players) ? activeSession.players : EMPTY_ARRAY),
    [activeSession]
  );
  const isJoinedActive = activePlayers.some((p) => String(p.user_id) === String(user?.id));
  const myPlayer = activePlayers.find((p) => String(p.user_id) === String(user?.id)) || null;
  const isCreatorActive = Boolean(
    user?.id && activeSession?.created_by && String(activeSession.created_by) === String(user.id)
  );
  const isMyTurn = Boolean(
    user?.id &&
      activeSession?.status === 'playing' &&
      String(activeSession.current_turn_user_id) === String(user.id)
  );

  useEffect(() => {
    onActiveSessionChange?.(activeSession || null);
  }, [activeSession, onActiveSessionChange]);

  useEffect(() => {
    return () => {
      onActiveSessionChange?.(null);
    };
  }, [onActiveSessionChange]);

  // Keep playing session focused
  useEffect(() => {
    if (!activeSession?.id || activeSession?.status !== 'playing') return;
    if (!focusedSessionId || String(focusedSessionId) !== String(activeSession.id)) {
      setFocusedSessionId(activeSession.id);
    }
  }, [activeSession?.id, activeSession?.status, focusedSessionId]);

  // Play victory sound once when activeSession transitions to finished
  useEffect(() => {
    if (activeSession?.id && activeSession?.status === 'finished') {
      if (victoryPlayedSessionRef.current !== activeSession.id) {
        victoryPlayedSessionRef.current = activeSession.id;
        void playSound('victory');
        void onRefreshWallet?.();
      }
    }
  }, [activeSession?.id, activeSession?.status, playSound, onRefreshWallet]);

  // 4-second pre-start countdown when table reaches max_players
  const activeRaceId = activeSession?.id || null;
  const activeRaceStatus = activeSession?.status || null;
  const activeAutoStartAt = activeSession?.auto_start_at || null;

  useEffect(() => {
    if (!activeRaceId || activeRaceStatus !== 'waiting' || !activeAutoStartAt) {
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
        void playSound('countdownTick');
      }

      if (remMs <= 0 && triggeredAutoStartRef.current !== activeRaceId) {
        triggeredAutoStartRef.current = activeRaceId;
        void startArcadeRaceSession(activeRaceId)
          .then((res) => {
            const startedSess = res?.session || (res?.id ? res : null);
            if (startedSess?.id) {
              setLobby((prev) => ({
                ...prev,
                focused_session: startedSess,
                public_sessions: (prev.public_sessions || []).map((s) =>
                  String(s.id) === String(startedSess.id) ? startedSess : s
                ),
                friends_sessions: (prev.friends_sessions || []).map((s) =>
                  String(s.id) === String(startedSess.id) ? startedSess : s
                ),
              }));
            }
            void refreshLobby({ silent: true });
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
  }, [activeRaceId, activeRaceStatus, activeAutoStartAt, playSound, refreshLobby]);

  // Animate step-by-step cell hops + ladder/snake curve waypoints whenever last_move.seq advances
  const animateMove = useCallback(
    (move) => {
      if (!move || !move.user_id) return;
      clearAnimationTimers();

      const playerId = String(move.user_id);
      const special = String(move.special_event || '');
      const fromPos = Math.max(1, Number(move.from_pos || 1));
      const toPos = Math.max(1, Number(move.new_position || fromPos));
      const finalPos = Math.max(1, Number(move.final_position || toPos));
      const bumpedIds = Array.isArray(move.bumped_user_ids) ? move.bumped_user_ids.map(String) : [];

      if (special === 'overshoot') {
        setAnyoneMoving(false);
        setAnimatingPlayerId(null);
        setSpecialEvent('overshoot');
        specialEventTimerRef.current = setTimeout(() => setSpecialEvent(null), 2400);
        return;
      }

      setAnyoneMoving(true);
      setAnimatingPlayerId(playerId);
      setAnimatingCoords({});
      setAnimatingPositions({ [playerId]: fromPos });

      let currentPos = fromPos;
      const STEP_MS = 210;

      const finishAnimation = () => {
        setAnimatingCoords({});
        setAnimatingPositions({ [playerId]: finalPos });
        settleTimerRef.current = setTimeout(() => {
          setAnimatingPositions({});
          setAnimatingPlayerId(null);
          setAnyoneMoving(false);
          void onRefreshWallet?.();
          void refreshLobby({ silent: true });
        }, 180);
      };

      const step = () => {
        if (currentPos >= toPos) {
          setAnimatingPositions((prev) => {
            const next = { ...prev, [playerId]: toPos };
            bumpedIds.forEach((uid) => {
              next[uid] = 1;
            });
            return next;
          });
          if (bumpedIds.length > 0) {
            void playSound('bump');
          }

          if (finalPos !== toPos) {
            const isLadder = special.includes('ladder') || RACE_LADDERS[toPos] === finalPos;
            const isSnake = special.includes('snake') || RACE_SNAKES[toPos] === finalPos;
            const waypoints = isLadder
              ? getLadderPathPoints(toPos, finalPos, 10)
              : isSnake
                ? getSnakePathPoints(toPos, finalPos, 14)
                : [];

            setSpecialEvent(isLadder ? 'ladder' : isSnake ? 'snake' : special || null);
            if (specialEventTimerRef.current) clearTimeout(specialEventTimerRef.current);
            specialEventTimerRef.current = setTimeout(() => setSpecialEvent(null), 2400);

            pathTimerRef.current = setTimeout(() => {
              if (isLadder) void playSound('ladder');
              else if (isSnake) void playSound('snake');

              if (waypoints.length === 0) {
                finishAnimation();
                return;
              }
              let wIdx = 0;
              const walkPath = () => {
                if (wIdx >= waypoints.length) {
                  finishAnimation();
                  return;
                }
                setAnimatingCoords({ [playerId]: waypoints[wIdx] });
                wIdx += 1;
                pathTimerRef.current = setTimeout(walkPath, 65);
              };
              walkPath();
            }, 240);
          } else {
            if (special) {
              setSpecialEvent(special);
              if (specialEventTimerRef.current) clearTimeout(specialEventTimerRef.current);
              specialEventTimerRef.current = setTimeout(() => setSpecialEvent(null), 2400);
            }
            finishAnimation();
          }
          return;
        }

        currentPos += 1;
        setAnimatingPositions((prev) => ({ ...prev, [playerId]: currentPos }));
        void playSound('move');
        hopTimerRef.current = setTimeout(step, STEP_MS);
      };

      step();
    },
    [clearAnimationTimers, onRefreshWallet, playSound, refreshLobby]
  );

  const activeLastMove = activeSession?.last_move || null;
  const activeLastMoveSeq = activeLastMove?.seq ?? null;

  useEffect(() => {
    if (!activeRaceId) return;
    if (activeRaceStatus !== 'playing') {
      seenSessionInitialMoveRef.current.add(String(activeRaceId));
      return;
    }
    if (!activeLastMove || activeLastMoveSeq == null) {
      seenSessionInitialMoveRef.current.add(String(activeRaceId));
      return;
    }

    const moveKey = `${activeRaceId}:${activeLastMoveSeq}`;
    if (lastAnimatedMoveKeyRef.current === moveKey) return;

    const isFirstSeenForSession = !seenSessionInitialMoveRef.current.has(String(activeRaceId));
    seenSessionInitialMoveRef.current.add(String(activeRaceId));

    // Skip stale move replay only if this is the initial hydration of an older turn (> 8s ago)
    if (isFirstSeenForSession && activeLastMove.ts) {
      const parsedMoveTs = Date.parse(activeLastMove.ts);
      const ageMs = Date.now() + serverOffsetMsRef.current - parsedMoveTs;
      if (Number.isFinite(ageMs) && ageMs > 8000) {
        lastAnimatedMoveKeyRef.current = moveKey;
        return;
      }
    }

    lastAnimatedMoveKeyRef.current = moveKey;
    animateMove(activeLastMove);
  }, [activeRaceId, activeRaceStatus, activeLastMove, activeLastMoveSeq, animateMove]);

  // Execute dice roll (manual or timeout auto-roll)
  const executeRollDice = useCallback(
    async (timeoutAuto = false) => {
      if (!activeSession?.id || !user?.id || rolling) return;
      if (!timeoutAuto && !isMyTurn) return;

      clearAlerts();
      setRolling(true);
      if (!timeoutAuto) {
        void ensureAudioContext();
        void playSound('roll');
      }

      if (diceAnimIntervalRef.current) clearInterval(diceAnimIntervalRef.current);
      let tick = 0;
      diceAnimIntervalRef.current = setInterval(() => {
        setDiceRollingPreview(Math.floor(Math.random() * 6) + 1);
        tick += 1;
        if (tick > 7) {
          clearInterval(diceAnimIntervalRef.current);
          diceAnimIntervalRef.current = null;
          setDiceRollingPreview(null);
        }
      }, 75);

      try {
        const res = await rollArcadeRaceDice(activeSession.id, Boolean(timeoutAuto));
        if (res?.success === false) {
          if (!timeoutAuto) {
            throw new Error(res?.error || t('s2.raceGame.errorRollFailed'));
          }
          return;
        }
        const updatedSess = res?.session || null;
        if (updatedSess?.id) {
          setLobby((prev) => ({
            ...prev,
            focused_session: updatedSess,
            public_sessions: (prev.public_sessions || []).map((s) =>
              String(s.id) === String(updatedSess.id) ? updatedSess : s
            ),
            friends_sessions: (prev.friends_sessions || []).map((s) =>
              String(s.id) === String(updatedSess.id) ? updatedSess : s
            ),
          }));
          if (updatedSess.last_move?.seq != null) {
            const moveKey = `${updatedSess.id}:${updatedSess.last_move.seq}`;
            if (lastAnimatedMoveKeyRef.current !== moveKey) {
              lastAnimatedMoveKeyRef.current = moveKey;
              animateMove(updatedSess.last_move);
            }
          }
        } else if (res?.roll != null) {
          const synthSeq = res.seq || updatedSess?.last_move?.seq || `local_${Date.now()}`;
          const moveKey = `${activeSession.id}:${synthSeq}`;
          lastAnimatedMoveKeyRef.current = moveKey;
          animateMove({
            seq: synthSeq,
            user_id: res.user_id || activeSession.current_turn_user_id || user.id,
            roll: res.roll,
            from_pos: res.from_pos ?? myPlayer?.position ?? 1,
            new_position: res.new_position ?? res.final_position ?? 1,
            final_position: res.final_position ?? res.new_position ?? 1,
            special_event: res.special_event || null,
            bumped_user_ids: res.bumped_user_ids || [],
          });
        }
        await refreshLobby({ silent: true });
      } catch (err) {
        if (!timeoutAuto) {
          emitError(err?.message || t('s2.raceGame.errorRollFailed'));
        }
      } finally {
        setRolling(false);
        if (diceAnimIntervalRef.current) {
          clearInterval(diceAnimIntervalRef.current);
          diceAnimIntervalRef.current = null;
        }
        setDiceRollingPreview(null);
      }
    },
    [
      activeSession?.id,
      activeSession?.current_turn_user_id,
      user?.id,
      rolling,
      isMyTurn,
      myPlayer?.position,
      clearAlerts,
      ensureAudioContext,
      playSound,
      animateMove,
      refreshLobby,
      emitError,
      t,
    ]
  );

  // Keep latest roll handler in ref for turn timer effect
  const rollHandlerRef = useRef(executeRollDice);
  rollHandlerRef.current = executeRollDice;

  // 15-second Turn Countdown synced via turn_started_at + serverOffsetMs
  const activeTurnUserId = activeSession?.current_turn_user_id || null;
  const activeTurnStartedAt = activeSession?.turn_started_at || activeSession?.started_at || null;

  useEffect(() => {
    if (!activeRaceId || activeRaceStatus !== 'playing' || !activeTurnUserId) {
      setTurnRemainingSec(TURN_DURATION_SEC);
      return undefined;
    }

    const turnKey = `${activeRaceId}:${activeTurnUserId}:${activeTurnStartedAt || activeLastMoveSeq || 0}`;
    if (localTurnAnchorRef.current.key !== turnKey) {
      localTurnAnchorRef.current = { key: turnKey, ts: Date.now() + serverOffsetMsRef.current };
    }

    const parsedTurnMs = activeTurnStartedAt ? Date.parse(activeTurnStartedAt) : NaN;
    const anchorMs = Number.isFinite(parsedTurnMs) ? parsedTurnMs : localTurnAnchorRef.current.ts;

    const tick = () => {
      const nowServerMs = Date.now() + serverOffsetMsRef.current;
      const elapsedMs = Math.max(0, nowServerMs - anchorMs);
      const remSec = Math.max(0, Math.ceil((TURN_DURATION_SEC * 1000 - elapsedMs) / 1000));
      setTurnRemainingSec(remSec);

      if (rolling || anyoneMoving || !isJoinedActive || myPlayer?.left_at) return;

      if (isMyTurn && elapsedMs >= TURN_DURATION_SEC * 1000) {
        if (autoRollFiredTurnKeyRef.current !== turnKey) {
          autoRollFiredTurnKeyRef.current = turnKey;
          void rollHandlerRef.current(false);
        }
      } else if (!isMyTurn && elapsedMs >= (TURN_DURATION_SEC + 1) * 1000) {
        if (autoRollFiredTurnKeyRef.current !== turnKey) {
          autoRollFiredTurnKeyRef.current = turnKey;
          void rollHandlerRef.current(true);
        }
      }
    };

    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [
    activeRaceId,
    activeRaceStatus,
    activeTurnUserId,
    activeTurnStartedAt,
    activeLastMoveSeq,
    isMyTurn,
    isJoinedActive,
    myPlayer?.left_at,
    rolling,
    anyoneMoving,
  ]);

  // Load invitable friends when Invite Modal opens
  useEffect(() => {
    if (!inviteModalOpen || !user?.id) return undefined;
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

  const handleCreateSession = async () => {
    if (!user?.id || creating) return;
    clearAlerts();
    setCreating(true);
    try {
      await ensureAudioContext();
      const created = await createArcadeRaceSession({
        mode: createMode,
        maxPlayers: createMaxPlayers,
        entryCost: createCost,
        teamMode: createMaxPlayers === 4 && createTeamMode,
        autoJoin: true,
      });
      if (created?.success === false) {
        throw new Error(created?.error || t('s2.raceGame.errorCreateFailed'));
      }
      const createdSess = created?.session || (created?.id ? created : null);
      if (createdSess?.id) {
        applyJoinedSessionState(createdSess, createdSess.id);
        setModeTab?.(createMode);
        setActiveView?.(createMode);
        emitNotice(
          createMode === 'friends'
            ? t('phase10.arcade.friendsRoundCreated', {
                defaultValue: 'تم إنشاء جولة الأصدقاء! شارك الكود أو أرسل دعوة مباشرة',
              })
            : t('phase10.arcade.publicRoundCreated', {
                defaultValue: 'تم فتح الجولة في الوضع العام ويمكن للجميع الانضمام الآن',
              })
        );
        await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
      }
    } catch (err) {
      emitError(err?.message || t('s2.raceGame.errorCreateFailed'));
    } finally {
      setCreating(false);
    }
  };

  const handleQuickRandomJoin = async () => {
    if (!user?.id || quickJoining) return;
    clearAlerts();
    setQuickJoining(true);
    try {
      await ensureAudioContext();
      const res = await quickJoinArcadeRace(minQuickCost, maxQuickCost);
      if (!res?.success) {
        if (res?.error === 'no_matching_public_round' || res?.matched === 'none') {
          emitError(
            t('phase10.arcade.noMatchingPublicRound', {
              defaultValue:
                'لا توجد جولة عامة تنتظر لاعبين ضمن القيمة المحددة حالياً — جرّب توسيع النطاق أو افتح جولة جديدة',
            })
          );
          return;
        }
        throw new Error(res?.error || t('s2.raceGame.errorJoinFailed'));
      }
      const matchedSess = res?.session || null;
      const matchedId = matchedSess?.id || res?.session_id;
      applyJoinedSessionState(matchedSess, matchedId);
      setModeTab?.('public');
      setActiveView?.('public');
      emitNotice(
        t('phase10.arcade.quickJoinedExisting', { defaultValue: 'تم إدخالك في جولة مناسبة فوراً!' })
      );
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.raceGame.errorJoinFailed'));
    } finally {
      setQuickJoining(false);
    }
  };

  const handleJoinSession = async (sessionId, code = null, nextMode = null) => {
    if (!user?.id || busyAction || !sessionId) return;
    clearAlerts();
    setBusyAction(true);
    try {
      await ensureAudioContext();
      const res = await joinArcadeRaceSession(sessionId, code || joinCodeInput || urlInviteCode || null);
      if (!res?.success) {
        throw new Error(res?.error || t('s2.raceGame.errorJoinFailed'));
      }
      applyJoinedSessionState(res?.session || null, sessionId);
      if (nextMode) {
        setModeTab?.(nextMode);
        setActiveView?.(nextMode);
      }
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.raceGame.errorJoinFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleJoinByCode = async (e) => {
    e?.preventDefault();
    const clean = joinCodeInput.trim().toUpperCase();
    if (!clean || !user?.id || busyAction) return;
    clearAlerts();
    setBusyAction(true);
    try {
      await ensureAudioContext();
      const res = await joinArcadeRaceSession(null, clean);
      if (!res?.success) {
        if (res?.error === 'code_not_found' || res?.error === 'session_not_found') {
          throw new Error(
            t('phase10.arcade.codeNotFound', {
              defaultValue: 'لم يتم العثور على جولة بهذا الكود أو أنها انتهت.',
            })
          );
        }
        throw new Error(res?.error || t('s2.raceGame.errorJoinFailed'));
      }
      const joinedSess = res?.session || null;
      applyJoinedSessionState(joinedSess, joinedSess?.id || null);
      setModeTab?.('friends');
      setActiveView?.('friends');
      if (joinedSess?.id) {
        onSyncUrlSession?.({ raceId: joinedSess.id, code: clean, mode: 'friends' });
      }
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.raceGame.errorJoinFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleLeaveSession = async () => {
    if (!activeSession?.id || busyAction) return;
    clearAlerts();
    setBusyAction(true);
    try {
      const leftId = activeSession.id;
      const res = await leaveArcadeRaceSession(leftId);
      if (!res?.success) throw new Error(res?.error || t('s2.raceGame.errorLeaveFailed'));
      if (String(focusedSessionId) === String(leftId)) {
        setFocusedSessionId(null);
      }
      setLobby((prev) =>
        String(prev.focused_session?.id) === String(leftId) ? { ...prev, focused_session: null } : prev
      );
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.raceGame.errorLeaveFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelSession = async () => {
    if (!activeSession?.id || busyAction) return;
    clearAlerts();
    setBusyAction(true);
    try {
      const cancelledId = activeSession.id;
      const res = await cancelArcadeRaceSession(cancelledId);
      if (!res?.success) throw new Error(res?.error || t('s2.raceGame.errorCancelFailed'));
      setConfirmCancel(false);
      setFocusedSessionId(null);
      setLobby((prev) =>
        String(prev.focused_session?.id) === String(cancelledId) ? { ...prev, focused_session: null } : prev
      );
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.raceGame.errorCancelFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleManualStart = async () => {
    if (!activeSession?.id || busyAction) return;
    clearAlerts();
    setBusyAction(true);
    try {
      await ensureAudioContext();
      const res = await startArcadeRaceSession(activeSession.id);
      if (!res?.success) throw new Error(res?.error || t('s2.raceGame.errorCreateFailed'));
      if (res?.session?.id) {
        applyJoinedSessionState(res.session, res.session.id);
      }
      await refreshLobby({ silent: true });
    } catch (err) {
      emitError(err?.message || t('s2.raceGame.errorCreateFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleResignSession = async () => {
    if (!activeSession?.id || busyAction) return;
    clearAlerts();
    setBusyAction(true);
    try {
      const res = await resignArcadeRaceSession(activeSession.id);
      if (!res?.success) throw new Error(res?.error || t('s2.raceGame.errorResignFailed'));
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.raceGame.errorResignFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleDismissStage = useCallback(
    (sessionId) => {
      if (sessionId) {
        setDismissedIds((prev) => {
          const next = new Set(prev);
          next.add(String(sessionId));
          return next;
        });
        setLobby((prev) =>
          String(prev.focused_session?.id) === String(sessionId) ? { ...prev, focused_session: null } : prev
        );
      }
      if (!sessionId || String(focusedSessionId) === String(sessionId)) {
        setFocusedSessionId(null);
      }
      onClearUrlParams?.();
    },
    [focusedSessionId, onClearUrlParams]
  );

  const handleRematchSameGroup = async (finishedSessionId) => {
    if (!user?.id || !finishedSessionId || busyAction) return;
    clearAlerts();
    setBusyAction(true);
    try {
      await ensureAudioContext();
      const res = await requestArcadeRaceRematch(finishedSessionId);
      if (!res?.success) {
        if (res?.error === 'not_enough_coins') {
          throw new Error(
            t('s2.raceGame.needCoinsToJoin', {
              amount: Number(activeSession?.entry_cost || 0).toLocaleString(),
            })
          );
        }
        throw new Error(res?.error || t('s2.raceGame.errorJoinFailed'));
      }
      const nextSess = res?.session || null;
      applyJoinedSessionState(nextSess, nextSess?.id || null);
      if (nextSess?.mode) {
        setModeTab?.(nextSess.mode);
        setActiveView?.(nextSess.mode);
      }
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.raceGame.errorJoinFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!activeSession?.id || !activeSession?.invite_code) return;
    const shareUrl = `${window.location.origin}/games?game=race&race=${activeSession.id}&code=${activeSession.invite_code}`;
    try {
      await navigator.clipboard?.writeText?.(shareUrl);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      emitNotice(shareUrl);
    }
  };

  const handleSendFriendInvite = async (friendId) => {
    if (!activeSession?.id || !friendId) return;
    setInvitingIds((prev) => ({ ...prev, [friendId]: 'sending' }));
    try {
      const res = await inviteFriendToArcadeRace(activeSession.id, friendId);
      if (res?.success === false) {
        setInvitingIds((prev) => ({ ...prev, [friendId]: 'error' }));
        return;
      }
      setInvitingIds((prev) => ({ ...prev, [friendId]: 'sent' }));
    } catch {
      setInvitingIds((prev) => ({ ...prev, [friendId]: 'error' }));
    }
  };

  const openCreateView = (mode) => {
    setCreateMode(mode);
    setActiveView?.('create');
  };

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
    return '';
  }, [activeView, createMode, t]);

  const hubCards = [
    {
      id: 'public',
      testId: 'arcade-race-mode-public',
      icon: Zap,
      label: t('phase10.arcade.tabPublic', { defaultValue: 'الوضع العام' }),
      badgeCount: openPublicRounds.length,
      accent: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/25',
      iconBg: 'bg-emerald-500/25 text-emerald-300',
      onClick: () => {
        setModeTab?.('public');
        setActiveView?.('public');
      },
    },
    {
      id: 'friends',
      testId: 'arcade-race-mode-friends',
      icon: Users,
      label: t('phase10.arcade.tabFriends', { defaultValue: 'الأصدقاء' }),
      accent: 'bg-purple-500/15 border-purple-400/35 text-purple-200 hover:bg-purple-500/25',
      iconBg: 'bg-purple-500/25 text-purple-300',
      badgeCount: lobby.my_invites?.length || 0,
      onClick: () => {
        setModeTab?.('friends');
        setActiveView?.('friends');
      },
    },
    {
      id: 'create',
      testId: 'arcade-race-open-create-btn',
      icon: Plus,
      label: t('phase10.arcade.tabCreate', { defaultValue: 'جولة جديدة' }),
      accent: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/25',
      iconBg: 'bg-cyan-500/25 text-cyan-300',
      onClick: () => {
        setCreateMode('public');
        setActiveView?.('create');
      },
    },
    {
      id: 'quick',
      testId: 'arcade-race-open-quick-btn',
      icon: Shuffle,
      label: t('phase10.arcade.tabQuick', { defaultValue: 'عشوائي سريع' }),
      accent: 'bg-amber-500/15 border-amber-400/35 text-amber-200 hover:bg-amber-500/25',
      iconBg: 'bg-amber-500/25 text-amber-300',
      onClick: () => setActiveView?.('quick'),
    },
    {
      id: 'leaderboard',
      testId: 'arcade-race-open-leaderboard-btn',
      icon: Trophy,
      label: t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' }),
      accent: 'bg-rose-500/15 border-rose-400/35 text-rose-200 hover:bg-rose-500/25',
      iconBg: 'bg-rose-500/25 text-rose-300',
      onClick: () => (onOpenLeaderboard ? onOpenLeaderboard() : setActiveView?.('leaderboard')),
    },
  ];

  const renderIncomingInvitesBanner = () =>
    lobby.my_invites?.length > 0 ? (
      <div
        data-testid="arcade-race-incoming-invites"
        className="rounded-2xl bg-emerald-500/10 border border-emerald-400/30 p-3 space-y-2"
      >
        <div className="text-xs font-black text-emerald-200">
          {t('phase10.arcade.incomingFriendInvites', { defaultValue: 'دعوات أصدقاء بانتظارك' })}
        </div>
        <div className="flex flex-wrap gap-2">
          {lobby.my_invites.map((inv) => (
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
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3 py-1.5 text-xs font-black disabled:opacity-50"
              >
                {t('s2.roomsLobby.join')}
              </button>
            </div>
          ))}
        </div>
      </div>
    ) : null;

  const getPlayerUiState = (p) => {
    const uid = String(p.user_id);
    const isMe = uid === String(user?.id);
    const isResigned = Boolean(p.left_at);
    const isCurrentTurn =
      activeSession?.status === 'playing' &&
      String(activeSession?.current_turn_user_id) === uid &&
      !isResigned;
    const displayRoll = isCurrentTurn && diceRollingPreview ? diceRollingPreview : p.last_roll;
    const progressPct = Math.min(100, Math.max(0, Number(p.position || 0)));
    const canRoll = Boolean(
      isCurrentTurn && isMe && isJoinedActive && !isResigned && !rolling && !anyoneMoving
    );
    return { uid, isMe, isResigned, isCurrentTurn, displayRoll, progressPct, canRoll };
  };

  const renderTurnRingSvg = (ringSize = 40, ringRadius = 17) => {
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringProgress = Math.max(0, Math.min(1, turnRemainingSec / TURN_DURATION_SEC));
    const ringDashOffset = ringCircumference * (1 - ringProgress);
    const cx = ringSize / 2;
    return (
      <svg
        data-testid="race-turn-timer-ring"
        viewBox={`0 0 ${ringSize} ${ringSize}`}
        className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
      >
        <circle
          cx={cx}
          cy={cx}
          r={ringRadius}
          fill="none"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="3"
        />
        <circle
          cx={cx}
          cy={cx}
          r={ringRadius}
          fill="none"
          stroke={turnRemainingSec <= 4 ? '#f43f5e' : '#10b981'}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={ringCircumference}
          strokeDashoffset={ringDashOffset}
        />
      </svg>
    );
  };

  const renderDiceDots = (displayRoll, color, dotClassName = 'w-2 h-2') => {
    if (!displayRoll) {
      return <span className="text-xl leading-none select-none" aria-hidden="true">🎲</span>;
    }
    const dots =
      DICE_DOT_POSITIONS[Math.min(Math.max(Number(displayRoll) || 1, 1), 6)] || DICE_DOT_POSITIONS[1];
    return dots.map(([dx, dy], idx) => (
      <span
        key={idx}
        className={`absolute ${dotClassName} rounded-full`}
        style={{
          left: `${dx}%`,
          top: `${dy}%`,
          transform: 'translate(-50%,-50%)',
          backgroundColor: color || '#0f172a',
        }}
      />
    ));
  };

  const renderOpponentTile = (p, isDense = false) => {
    const { uid, isMe, isResigned, isCurrentTurn, displayRoll, progressPct } = getPlayerUiState(p);
    return (
      <div
        key={p.id || uid}
        data-testid="arcade-race-opponent-card"
        className={`relative overflow-hidden rounded-xl border ${
          isDense ? 'px-1 py-0.5 gap-1' : 'px-1.5 py-1 gap-1.5'
        } flex items-center min-w-0 transition-colors ${
          isResigned
            ? 'bg-rose-950/40 border-rose-500/45 opacity-60'
            : isCurrentTurn
              ? 'bg-emerald-500/20 border-emerald-400/80 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
              : 'bg-white/5 border-white/10'
        }`}
      >
        <div
          className="absolute inset-y-0 start-0 opacity-20 pointer-events-none"
          style={{ width: `${progressPct}%`, backgroundColor: p.color || '#10b981' }}
        />

        <div className={`relative ${isDense ? 'w-6 h-6' : 'w-8 h-8'} flex items-center justify-center shrink-0 z-10`}>
          {isCurrentTurn ? renderTurnRingSvg(isDense ? 24 : 32, isDense ? 10 : 13) : null}
          <img
            src={p.avatar_url || FALLBACK_AVATAR}
            alt={p.name || 'Player'}
            className={`${isDense ? 'w-5 h-5' : 'w-6 h-6'} rounded-full object-cover border border-white/30`}
          />
          {isCurrentTurn ? (
            <span
              className={`absolute -bottom-1 -end-1 min-w-[14px] h-[13px] rounded-full px-0.5 text-[7px] font-black flex items-center justify-center border border-slate-950 ${
                turnRemainingSec <= 4 ? 'bg-rose-500 text-white' : 'bg-emerald-400 text-slate-950'
              }`}
              dir="ltr"
            >
              {turnRemainingSec}s
            </span>
          ) : (
            <span
              className={`absolute bottom-0 end-0 ${isDense ? 'w-1.5 h-1.5' : 'w-2 h-2'} rounded-full border border-slate-950`}
              style={{ backgroundColor: p.color || '#10b981' }}
            />
          )}
        </div>

        <div className="min-w-0 flex-1 z-10">
          <div className="flex items-center gap-0.5 min-w-0">
            <span className={`${isDense ? 'text-[10px]' : 'text-[10px] sm:text-[11px]'} font-bold text-white truncate`}>
              {p.name || t('s2.raceGame.fallbackUser')}
            </span>
            {isMe && !isResigned ? (
              <span className="text-[8px] text-amber-300 font-bold shrink-0">
                {t('s2.raceGame.youParen')}
              </span>
            ) : null}
            {p.team_key && !isResigned ? (
              <span
                className={`text-[8px] font-black px-1 rounded-full shrink-0 ${
                  p.team_key === 'A' ? 'bg-cyan-500/25 text-cyan-200' : 'bg-violet-500/25 text-violet-200'
                }`}
              >
                {p.team_key}
              </span>
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-1 text-[9px] font-bold text-white/70" dir="ltr">
            <span>{isResigned ? t('s2.raceGame.resignedBadge') : `${Number(p.position || 0)}/100`}</span>
            {displayRoll ? <span className="text-amber-300">🎲{displayRoll}</span> : null}
          </div>
        </div>
      </div>
    );
  };

  const renderDockPlayer = (p) => {
    const { uid, isMe, isResigned, isCurrentTurn, displayRoll, progressPct, canRoll } = getPlayerUiState(p);
    const showDiceControl = Boolean(
      (activeSession?.status === 'playing' && (displayRoll || isCurrentTurn || (isMe && isJoinedActive))) ||
        displayRoll
    );
    const activeTurnPlayerName =
      activePlayers.find((pl) => String(pl.user_id) === String(activeSession?.current_turn_user_id))?.name ||
      t('s2.raceGame.fallbackPlayer');

    return (
      <div
        key={p.id || uid}
        data-testid="arcade-race-player-dock"
        className={`relative overflow-hidden rounded-2xl border px-3 py-2 flex items-center justify-between gap-2.5 transition-colors ${
          isResigned
            ? 'bg-rose-950/45 border-rose-500/45 opacity-75'
            : canRoll
              ? 'bg-emerald-500/20 border-emerald-400/75 shadow-[0_0_24px_rgba(16,185,129,0.22)]'
              : isCurrentTurn
                ? 'bg-emerald-500/15 border-emerald-400/60'
                : 'bg-white/5 border-white/15'
        }`}
      >
        <div
          className="absolute inset-y-0 start-0 opacity-15 pointer-events-none"
          style={{ width: `${progressPct}%`, backgroundColor: p.color || '#10b981' }}
        />

        <div className="relative w-11 h-11 flex items-center justify-center shrink-0 z-10">
          {isCurrentTurn ? renderTurnRingSvg(44, 19) : null}
          <img
            src={p.avatar_url || FALLBACK_AVATAR}
            alt={p.name || 'Player'}
            className="w-8 h-8 rounded-full object-cover border border-white/30"
          />
          {isCurrentTurn ? (
            <span
              className={`absolute -bottom-1 -end-1 min-w-[20px] h-[16px] rounded-full px-1 text-[9px] font-black flex items-center justify-center border border-slate-950 ${
                turnRemainingSec <= 4 ? 'bg-rose-500 text-white' : 'bg-emerald-400 text-slate-950'
              }`}
              dir="ltr"
            >
              {turnRemainingSec}s
            </span>
          ) : (
            <span
              className="absolute bottom-0.5 end-0.5 w-2.5 h-2.5 rounded-full border border-slate-950"
              style={{ backgroundColor: p.color || '#10b981' }}
            />
          )}
        </div>

        <div className="min-w-0 flex-1 z-10">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs sm:text-sm font-black text-white truncate">
              {p.name || t('s2.raceGame.fallbackUser')}
            </span>
            {isMe && !isResigned ? (
              <span className="text-[10px] text-amber-300 font-black shrink-0">
                {t('s2.raceGame.youParen')}
              </span>
            ) : null}
            {isResigned ? (
              <span className="text-[10px] text-rose-300 font-black shrink-0">
                {t('s2.raceGame.resignedBadge')}
              </span>
            ) : null}
            {p.team_key && !isResigned ? (
              <span
                className={`text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${
                  p.team_key === 'A' ? 'bg-cyan-500/25 text-cyan-200' : 'bg-violet-500/25 text-violet-200'
                }`}
              >
                {p.team_key}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2 mt-0.5 min-w-0">
            <span className="text-[11px] font-black text-emerald-300 shrink-0" dir="ltr">
              {Number(p.position || 0)}/100
            </span>
            {activeSession?.status === 'playing' ? (
              <span
                className={`text-[11px] font-bold truncate ${
                  isMyTurn ? 'text-emerald-200' : 'text-white/65'
                }`}
              >
                {isMyTurn
                  ? t('s2.raceGame.yourTurnRoll')
                  : t('s2.raceGame.waitingForPlayer', { name: activeTurnPlayerName })}
              </span>
            ) : null}
          </div>
        </div>

        {showDiceControl ? (
          <button
            type="button"
            data-testid={isCurrentTurn && isMe && isJoinedActive && !isResigned ? 'arcade-race-roll-btn' : undefined}
            disabled={!canRoll}
            onClick={canRoll ? () => void executeRollDice(false) : undefined}
            aria-label={canRoll ? t('s2.raceGame.yourTurnRoll') : `Dice ${displayRoll || ''}`}
            title={canRoll ? t('s2.raceGame.yourTurnRoll') : undefined}
            className={`relative shrink-0 w-14 h-14 rounded-2xl flex items-center justify-center border-b-4 border-e-2 z-10 transition ${
              canRoll
                ? 'cursor-pointer ring-2 ring-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.5)] hover:scale-105 active:scale-95'
                : 'cursor-default opacity-70'
            } ${isCurrentTurn && rolling ? 'animate-spin' : ''}`}
            style={{
              background: 'linear-gradient(135deg, #ffffff, #e2e8f0)',
              borderColor: p.color || '#0f172a',
            }}
          >
            {renderDiceDots(displayRoll, p.color, 'w-2 h-2')}
            {canRoll ? (
              <span className="absolute -top-1 -end-1 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-slate-900 animate-pulse" />
            ) : null}
          </button>
        ) : null}
      </div>
    );
  };

  const renderActiveStage = () => {
    const isPlaying = activeSession?.status === 'playing';
    const dockFocusPlayer = isPlaying
      ? myPlayer ||
        activePlayers.find((p) => String(p.user_id) === String(activeSession?.current_turn_user_id)) ||
        activePlayers[0] ||
        null
      : null;
    const topBarPlayers = dockFocusPlayer
      ? activePlayers.filter((p) => String(p.user_id) !== String(dockFocusPlayer.user_id))
      : activePlayers;
    const opponentsGridClass =
      topBarPlayers.length <= 1
        ? 'grid grid-cols-1 gap-1.5'
        : topBarPlayers.length === 2
          ? 'grid grid-cols-2 gap-1.5'
          : topBarPlayers.length === 3
            ? 'grid grid-cols-3 gap-1.5'
            : 'grid grid-cols-4 gap-1';
    const showStageBackButton = Boolean(activeView !== 'hub' && activeView !== 'game-hub');

    return (
      <div
        data-testid="arcade-race-stage"
        className={
          lockedViewport
            ? 'flex-1 min-h-0 rounded-2xl sm:rounded-3xl bg-slate-900/90 border border-emerald-400/30 p-2 sm:p-3 flex flex-col gap-1.5 shadow-2xl overflow-hidden'
            : 'rounded-3xl bg-slate-900/90 border border-emerald-400/30 p-3 sm:p-4 flex flex-col gap-3 shadow-2xl'
        }
      >
        {activeSession ? (
          <>
            {/* Zone 1: Compact Stage Header */}
            <div
              data-testid="arcade-race-stage-header"
              className="shrink-0 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                {showStageBackButton ? (
                  <button
                    type="button"
                    data-testid="arcade-race-back-to-modes"
                    onClick={() => setActiveView?.('game-hub')}
                    className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 px-2 py-1 text-[11px] font-black text-white transition shrink-0"
                  >
                    {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                    <span className="hidden xs:inline sm:inline">
                      {t('phase10.arcade.backToModes', { defaultValue: 'كل الأوضاع' })}
                    </span>
                  </button>
                ) : null}

                <RaceGameIcon size={26} live={isPlaying} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-xs sm:text-sm font-black text-white truncate">
                      {activeSession.mode === 'friends'
                        ? t('phase10.arcade.friendsMode', { defaultValue: 'وضع الأصدقاء' })
                        : t('phase10.arcade.publicMode', { defaultValue: 'الوضع العام' })}
                    </span>
                    {activeSession.team_mode ? (
                      <span className="rounded-full bg-cyan-500/20 border border-cyan-400/35 px-1.5 py-0.5 text-[9px] font-black text-cyan-200 shrink-0">
                        {t('phase10.arcade.raceTeamModeBadge', { defaultValue: '٢ ضد ٢' })}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-amber-300 font-bold truncate" dir="ltr">
                    🪙 {Number(activeSession.entry_cost || 0).toLocaleString()} • {activePlayers.length}/
                    {activeSession.max_players} • 🏆 {activeNetPrize.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {isPlaying && isJoinedActive && !myPlayer?.left_at ? (
                  <button
                    type="button"
                    data-testid="arcade-race-resign-btn"
                    disabled={busyAction}
                    onClick={() => void handleResignSession()}
                    className="py-1 px-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 font-bold text-[11px] transition inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Flag className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('s2.raceGame.resignGame')}</span>
                  </button>
                ) : null}

                {!isJoinedActive && activeSession.status !== 'finished' ? (
                  <button
                    type="button"
                    data-testid="arcade-race-dismiss-stage-btn"
                    onClick={() => handleDismissStage(activeSession.id)}
                    aria-label={t('phase10.arcade.closeResultBtn', { defaultValue: 'إغلاق النتيجة' })}
                    className="w-7 h-7 rounded-full bg-white/10 hover:bg-rose-500/30 border border-white/15 flex items-center justify-center text-white/80 hover:text-white transition shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            </div>

            {/* Zone 2: Horizontal Opponents Strip (single compact row up to 4p) */}
            {topBarPlayers.length > 0 ? (
              <div data-testid="arcade-race-opponents-bar" className={`shrink-0 ${opponentsGridClass}`}>
                {topBarPlayers.map((pl) => renderOpponentTile(pl, topBarPlayers.length >= 4))}
              </div>
            ) : null}

            {/* Zone 3: Responsive Fluid Square SVG Board */}
            <div
              data-testid="arcade-race-board-frame"
              className={
                lockedViewport
                  ? 'flex-1 min-h-0 rounded-2xl bg-slate-950/95 p-1 sm:p-1.5 border border-emerald-400/20 flex items-center justify-center overflow-hidden'
                  : 'relative rounded-2xl bg-slate-950 p-1.5 sm:p-2 border border-white/10 flex justify-center'
              }
            >
              {lockedViewport ? (
                <div
                  className="w-full h-full flex items-center justify-center min-h-0 min-w-0"
                  style={{ containerType: 'size' }}
                >
                  <div
                    className="relative shrink-0"
                    style={{
                      width: 'min(100cqw, 100cqh)',
                      height: 'min(100cqw, 100cqh)',
                    }}
                  >
                    <RaceBoardSvg
                      players={activePlayers}
                      animatingPositions={animatingPositions}
                      animatingCoords={animatingCoords}
                      currentTurnUserId={activeSession.current_turn_user_id}
                      isPlaying={isPlaying}
                      animatingPlayerId={animatingPlayerId}
                      turnRemainingSec={isPlaying ? turnRemainingSec : null}
                      turnDurationSec={TURN_DURATION_SEC}
                    />

                    {specialEvent ? (
                      <div className="pointer-events-none absolute bottom-2 inset-x-3 z-20 flex justify-center">
                        <div
                          className={`rounded-xl px-3 py-1 font-black text-xs border shadow-lg ${
                            specialEvent.includes('ladder')
                              ? 'bg-emerald-600/95 text-white border-emerald-300'
                              : specialEvent.includes('snake')
                                ? 'bg-rose-600/95 text-white border-rose-300'
                                : specialEvent.includes('overshoot')
                                  ? 'bg-slate-800/95 text-white border-slate-400'
                                  : 'bg-indigo-600/95 text-white border-indigo-300'
                          }`}
                        >
                          {specialEvent.includes('ladder') &&
                            t('phase10.race.climbingLadder', { defaultValue: t('s2.raceGame.eventLadder') })}
                          {specialEvent.includes('snake') &&
                            t('phase10.race.slidingSnake', { defaultValue: t('s2.raceGame.eventSnake') })}
                          {specialEvent.includes('overshoot') && t('s2.raceGame.eventOvershoot')}
                          {specialEvent.includes('bump') &&
                            !specialEvent.includes('ladder') &&
                            !specialEvent.includes('snake') &&
                            !specialEvent.includes('overshoot') &&
                            t('s2.raceGame.eventBump')}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="relative w-full max-w-[520px] aspect-square">
                  <RaceBoardSvg
                    players={activePlayers}
                    animatingPositions={animatingPositions}
                    animatingCoords={animatingCoords}
                    currentTurnUserId={activeSession.current_turn_user_id}
                    isPlaying={isPlaying}
                    animatingPlayerId={animatingPlayerId}
                    turnRemainingSec={isPlaying ? turnRemainingSec : null}
                    turnDurationSec={TURN_DURATION_SEC}
                  />

                  {specialEvent ? (
                    <div className="pointer-events-none absolute bottom-2 inset-x-3 z-20 flex justify-center">
                      <div
                        className={`rounded-xl px-3 py-1.5 font-black text-xs border shadow-lg ${
                          specialEvent.includes('ladder')
                            ? 'bg-emerald-600/95 text-white border-emerald-300'
                            : specialEvent.includes('snake')
                              ? 'bg-rose-600/95 text-white border-rose-300'
                              : specialEvent.includes('overshoot')
                                ? 'bg-slate-800/95 text-white border-slate-400'
                                : 'bg-indigo-600/95 text-white border-indigo-300'
                        }`}
                      >
                        {specialEvent.includes('ladder') &&
                          t('phase10.race.climbingLadder', { defaultValue: t('s2.raceGame.eventLadder') })}
                        {specialEvent.includes('snake') &&
                          t('phase10.race.slidingSnake', { defaultValue: t('s2.raceGame.eventSnake') })}
                        {specialEvent.includes('overshoot') && t('s2.raceGame.eventOvershoot')}
                        {specialEvent.includes('bump') &&
                          !specialEvent.includes('ladder') &&
                          !specialEvent.includes('snake') &&
                          !specialEvent.includes('overshoot') &&
                          t('s2.raceGame.eventBump')}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* Zone 4: Thumb-Friendly Bottom Player & Dice Dock / Waiting / Finished Controls */}
            {isPlaying && dockFocusPlayer ? (
              <div className="shrink-0">{renderDockPlayer(dockFocusPlayer)}</div>
            ) : null}

            {activeSession.status === 'waiting' ? (
              <div
                className={
                  lockedViewport
                    ? 'shrink-0 space-y-1.5 max-h-[38dvh] overflow-y-auto'
                    : 'shrink-0 space-y-2 pt-1'
                }
              >
                {countdownSec !== null ? (
                  <div
                    data-testid="arcade-race-prestart-countdown"
                    role="status"
                    className="rounded-xl bg-emerald-500/20 border border-emerald-400/45 px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-[11px] font-black text-emerald-200"
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                    <span>
                      {t('phase10.arcade.preSpinCountdown', {
                        sec: Math.max(1, countdownSec),
                        defaultValue: `اكتمل العدد! تبدأ الجولة خلال ${Math.max(1, countdownSec)} ث...`,
                      })}
                    </span>
                  </div>
                ) : null}

                {activeSession.mode === 'friends' && activeSession.invite_code ? (
                  <div className="rounded-xl bg-purple-500/15 border border-purple-400/30 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px]">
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
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 text-[10px] font-bold"
                      >
                        {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>
                          {copiedCode
                            ? t('s2.roomCore.copied', { defaultValue: 'تم النسخ' })
                            : t('phase10.arcade.copyLink', { defaultValue: 'نسخ الرابط' })}
                        </span>
                      </button>
                      {isCreatorActive || isJoinedActive ? (
                        <button
                          type="button"
                          onClick={() => setInviteModalOpen(true)}
                          className="inline-flex items-center gap-1 rounded-lg bg-purple-500 hover:bg-purple-400 px-2 py-1 text-[10px] font-black text-white"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>{t('phase10.arcade.inviteFriendsBtn', { defaultValue: 'دعوة أصدقاء' })}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-1.5">
                  {!isJoinedActive && activePlayers.length < activeSession.max_players ? (
                    <button
                      type="button"
                      onClick={() => void handleJoinSession(activeSession.id)}
                      disabled={busyAction}
                      className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition disabled:opacity-50"
                    >
                      {t('s2.raceGame.joinWithCost', {
                        amount: Number(activeSession.entry_cost || 0).toLocaleString(),
                      })}
                    </button>
                  ) : null}

                  {isJoinedActive ? (
                    <button
                      type="button"
                      onClick={() => void handleLeaveSession()}
                      disabled={busyAction}
                      className="flex-1 py-2 rounded-xl border border-white/20 text-white/80 font-bold text-xs hover:bg-white/10"
                    >
                      {t('s2.raceGame.leaveAndRefund')}
                    </button>
                  ) : null}

                  {activeSession.mode === 'friends' && isCreatorActive && activePlayers.length >= 2 ? (
                    <button
                      type="button"
                      data-testid="arcade-race-start-btn"
                      onClick={() => void handleManualStart()}
                      disabled={busyAction}
                      className="flex-1 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs"
                    >
                      {t('phase10.arcade.raceStartBtn', { defaultValue: t('s2.raceGame.startRace') })}
                    </button>
                  ) : activeSession.mode === 'public' ? (
                    <div className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1.5 text-[10px] font-bold text-emerald-200">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {t('phase10.arcade.autoStartWhenFull', {
                          max: activeSession.max_players,
                          defaultValue: `تبدأ الجولة تلقائياً فور اكتمال (${activeSession.max_players}) لاعبين`,
                        })}
                      </span>
                    </div>
                  ) : null}
                </div>

                {isCreatorActive ? (
                  !confirmCancel ? (
                    <button
                      type="button"
                      data-testid="arcade-race-cancel-btn"
                      onClick={() => setConfirmCancel(true)}
                      className="w-full py-1 rounded-xl text-[11px] font-bold text-rose-300 hover:bg-rose-500/15 inline-flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('s2.raceGame.cancelGame')}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl bg-rose-500/15 border border-rose-400/30 p-1">
                      <button
                        type="button"
                        data-testid="arcade-race-confirm-cancel-btn"
                        onClick={() => void handleCancelSession()}
                        disabled={busyAction}
                        className="flex-1 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-black"
                      >
                        {t('s2.liveRoom.confirm', { defaultValue: 'تأكيد' })}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancel(false)}
                        className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-bold"
                      >
                        {t('common.cancel', { defaultValue: 'إلغاء' })}
                      </button>
                    </div>
                  )
                ) : null}
              </div>
            ) : null}

            {activeSession.status === 'finished' ? (
              <div
                data-testid="arcade-race-result-box"
                className="shrink-0 space-y-2 pt-1.5 border-t border-white/10"
              >
                {activeWinner ? (
                  <div className="rounded-2xl bg-amber-500/20 border border-amber-400/50 p-2.5 flex items-center gap-2.5">
                    <img
                      src={activeWinner.avatar_url || FALLBACK_AVATAR}
                      alt={activeWinner.name}
                      className="w-10 h-10 rounded-full border-2 border-amber-300 object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-bold text-amber-300">🏆 {t('s2.raceGame.winnerTitle')}</div>
                      <div className="text-xs sm:text-sm font-black text-white truncate">{activeWinner.name}</div>
                    </div>
                    <div className="text-sm sm:text-base font-black text-amber-200 shrink-0" dir="ltr">
                      +{Number(activeSession.winner_coins || 0).toLocaleString()} 🪙
                    </div>
                  </div>
                ) : null}

                {activeSession.rematch_session?.status === 'waiting' ? (
                  <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 text-center">
                    {t('phase10.race.rematchReadyBanner', {
                      count: Number(activeSession.rematch_session.player_count || 0),
                      max: Number(activeSession.rematch_session.max_players || activeSession.max_players),
                      defaultValue: `طلب إعادة نفس الجولة متاح (${Number(activeSession.rematch_session.player_count || 0)}/${Number(activeSession.rematch_session.max_players || activeSession.max_players)})`,
                    })}
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="arcade-race-rematch-btn"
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
                          setModeTab?.(rm.mode);
                          setActiveView?.(rm.mode);
                        }
                      } else {
                        void handleRematchSameGroup(activeSession.id);
                      }
                    }}
                    className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition active:scale-95 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {activeSession.rematch_session?.status === 'waiting'
                        ? t('phase10.race.acceptRematch', {
                            count: Number(activeSession.rematch_session.player_count || 0),
                            max: Number(activeSession.rematch_session.max_players || activeSession.max_players),
                            defaultValue: `قبول إعادة الجولة (${Number(activeSession.rematch_session.player_count || 0)}/${Number(activeSession.rematch_session.max_players || activeSession.max_players)})`,
                          })
                        : t('phase10.race.rematchSameGroup', {
                            defaultValue: 'إعادة مع نفس المجموعة',
                          })}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="arcade-race-close-stage-btn"
                    onClick={() => handleDismissStage(activeSession.id)}
                    className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-bold text-xs transition active:scale-95"
                  >
                    {t('phase10.arcade.closeResultBtn', { defaultValue: 'إغلاق النتيجة' })}
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="py-6 text-center flex flex-col items-center gap-3">
            <div className="w-40">
              <RaceBoardSvg players={EMPTY_ARRAY} compact />
            </div>
            <div className="text-sm font-black text-white">
              {t('phase10.arcade.noFocusedRound', { defaultValue: 'اختر جولة مفتوحة أو افتح جولة جديدة الآن!' })}
            </div>
            <button
              type="button"
              onClick={() => openCreateView(activeView === 'friends' ? 'friends' : 'public')}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-4 py-2 text-xs font-black transition active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>{t('phase10.arcade.tabCreate', { defaultValue: 'جولة جديدة' })}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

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
            {(visibleRoundCards || []).length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => openCreateView(modeForCreate)}
          aria-label={t('phase10.arcade.tabCreate', { defaultValue: 'جولة جديدة' })}
          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-black transition active:scale-95 shrink-0 ${
            modeForCreate === 'friends'
              ? 'bg-purple-500 hover:bg-purple-400 text-white'
              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('phase10.arcade.tabCreate', { defaultValue: 'جولة جديدة' })}</span>
        </button>
      </div>

      {loadingLobby ? (
        <div className="py-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
        </div>
      ) : (visibleRoundCards || []).length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center space-y-2">
          <div className="text-sm font-bold text-white/80">
            {t('phase10.arcade.noOpenRounds', { defaultValue: 'لا توجد جولات مفتوحة حالياً في هذا الوضع' })}
          </div>
          <p className="text-xs text-white/50">
            {t('phase10.arcade.noOpenRoundsHint', {
              defaultValue: 'افتح جولة جديدة أو استخدم الالتحاق العشوائي ليبدأ التحدي!',
            })}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(visibleRoundCards || []).map((round) => {
            const joined = (round.players || []).some((p) => String(p.user_id) === String(user?.id));
            const selected = activeSession && String(activeSession.id) === String(round.id);
            const pot = Math.floor((round.entry_cost || 0) * Math.max(round.max_players, 1) * 0.9);
            return (
              <div
                key={round.id}
                data-testid="arcade-race-round-card"
                onClick={() => focusSession(round.id)}
                className={`cursor-pointer rounded-2xl border p-3.5 transition flex flex-col justify-between gap-3 ${
                  selected
                    ? 'bg-emerald-500/15 border-emerald-400/60 shadow-[0_0_24px_rgba(16,185,129,0.2)]'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <RaceGameIcon size={38} live={round.status === 'playing'} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-black text-white truncate">
                          {round.creator_name || t('s2.raceGame.fallbackUser')}
                        </span>
                        {round.team_mode ? (
                          <span className="rounded-full bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-black text-cyan-200 shrink-0">
                            2v2
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs font-black text-amber-300" dir="ltr">
                        🪙 {Number(round.entry_cost || 0).toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                      round.status === 'playing'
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
                      className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition"
                    >
                      {t('s2.roomsLobby.join')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        focusSession(round.id);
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

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className={lockedViewport ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : 'space-y-4'}>
      {!onNotify && localError ? (
        <div
          role="alert"
          className="rounded-2xl bg-rose-500/20 border border-rose-400/40 px-3.5 py-2 text-xs sm:text-sm font-semibold text-rose-100 flex items-center justify-between gap-2 shrink-0"
        >
          <span>{localError}</span>
          <button type="button" onClick={() => setLocalError('')} className="p-1 hover:bg-white/10 rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {!onNotify && localNotice ? (
        <div
          role="status"
          className="rounded-2xl bg-emerald-500/20 border border-emerald-400/40 px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-100 flex items-center justify-between gap-2 shrink-0"
        >
          <span>{localNotice}</span>
          <button type="button" onClick={() => setLocalNotice('')} className="p-1 hover:bg-white/10 rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {activeView === 'hub' || activeView === 'game-hub' ? (
        <div className="space-y-4">
          <section
            data-testid="arcade-game-themed-stage"
            data-game="race"
            className="rounded-3xl bg-gradient-to-b from-emerald-950/85 via-slate-900/90 to-slate-950/95 border border-emerald-400/35 p-3.5 sm:p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                {onBackToGames ? (
                  <button
                    type="button"
                    data-testid="arcade-back-to-games"
                    onClick={onBackToGames}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1.5 text-xs font-black text-white transition shrink-0"
                  >
                    {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                    <span>{t('s2.gamesLobby.title', { defaultValue: 'الألعاب' })}</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2 min-w-0">
                  <RaceGameIcon size={32} live />
                  <div className="text-sm sm:text-base font-black text-white truncate">
                    {t('phase10.arcade.raceGameTitle', { defaultValue: 'السلم والثعبان' })}
                  </div>
                </div>
              </div>
              <p className="text-[11px] font-semibold text-emerald-200/80 leading-relaxed">
                {t('phase10.arcade.raceSubtitle', {
                  defaultValue: 'اختر وضع السباق للبدء في السلم والثعبان فوراً',
                })}
              </p>
            </div>

            <div data-testid="arcade-race-mode-hub" className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {hubCards.map((card, idx) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    data-testid={card.testId}
                    onClick={card.onClick}
                    className={`relative rounded-2xl border px-2 py-3 sm:px-3 sm:py-3.5 flex flex-col items-center justify-center gap-1.5 text-center transition active:scale-95 min-w-0 ${
                      idx === hubCards.length - 1 ? 'col-span-2 sm:col-span-1' : ''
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
                    <span className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                      <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                    </span>
                    <span className="text-xs font-black text-white leading-tight line-clamp-2 max-w-full">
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
              data-testid="arcade-race-hub-public-rounds"
              className="rounded-2xl bg-emerald-500/10 border border-emerald-400/25 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black text-emerald-200">
                  <Zap className="w-3.5 h-3.5 text-emerald-400" />
                  <span>
                    {t('phase10.arcade.hubOpenPublicTitle', {
                      defaultValue: 'جولات عامة مفتوحة للانضمام الآن',
                    })}
                  </span>
                  <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-black text-emerald-200" dir="ltr">
                    {openPublicRounds.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setModeTab?.('public');
                    setActiveView?.('public');
                  }}
                  className="text-[11px] font-bold text-emerald-300 hover:text-emerald-200"
                >
                  {t('phase10.arcade.tabPublic', { defaultValue: 'الوضع العام' })}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {openPublicRounds.map((round) => {
                  const joined = (round.players || []).some((p) => String(p.user_id) === String(user?.id));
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
                        <RaceGameIcon size={32} />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">
                            {round.creator_name || t('s2.raceGame.fallbackUser')}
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
                            focusSession(round.id);
                            setModeTab?.('public');
                            setActiveView?.('public');
                          } else {
                            void handleJoinSession(round.id, round.invite_code, 'public');
                          }
                        }}
                        className="shrink-0 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3 py-1.5 text-xs font-black transition active:scale-95 disabled:opacity-50"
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
        <div className={lockedViewport ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : 'space-y-4'}>
          {!(activeSession && (activeView === 'public' || activeView === 'friends')) ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/5 border border-white/10 px-2.5 py-1.5 shrink-0">
              <button
                type="button"
                data-testid="arcade-race-back-to-modes"
                onClick={() => setActiveView?.('game-hub')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-black text-white transition shrink-0"
              >
                {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                <span>{t('phase10.arcade.backToModes', { defaultValue: 'كل الأوضاع' })}</span>
              </button>

              <div className="text-xs sm:text-sm font-black text-emerald-200 truncate">{activeViewTitle}</div>

              <button
                type="button"
                onClick={() => (onOpenLeaderboard ? onOpenLeaderboard() : setActiveView?.('leaderboard'))}
                aria-label={t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' })}
                className="w-8 h-8 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0 transition"
              >
                <Trophy className="w-4 h-4" />
              </button>
            </div>
          ) : null}

          {activeView === 'public' ? (
            <div className={activeSession && lockedViewport ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : 'space-y-4'}>
              {!activeSession ? renderIncomingInvitesBanner() : null}
              {activeSession ? (
                <div
                  className={
                    lockedViewport
                      ? 'max-w-2xl mx-auto w-full flex-1 min-h-0 flex flex-col overflow-hidden'
                      : 'max-w-2xl mx-auto w-full'
                  }
                >
                  {renderActiveStage()}
                </div>
              ) : (
                renderRoundCardsList('public')
              )}
            </div>
          ) : null}

          {activeView === 'friends' ? (
            <div className={activeSession && lockedViewport ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : 'space-y-4'}>
              {!activeSession ? (
                <>
                  <form
                    onSubmit={handleJoinByCode}
                    className="rounded-3xl bg-purple-500/10 border border-purple-400/25 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-black text-purple-200">
                        {t('phase10.arcade.joinByCodeTitle', { defaultValue: 'انضمام بكود جولة الأصدقاء' })}
                      </div>
                      <p className="text-xs text-white/65">
                        {t('phase10.arcade.joinByCodeDesc', {
                          defaultValue: 'أدخل كود الدعوة المكون من ٦ أحرف للالتحاق بجولة صديقك فوراً',
                        })}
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

                  {renderIncomingInvitesBanner()}

                  {renderRoundCardsList('friends')}
                </>
              ) : (
                <div
                  className={
                    lockedViewport
                      ? 'max-w-2xl mx-auto w-full flex-1 min-h-0 flex flex-col overflow-hidden'
                      : 'max-w-2xl mx-auto w-full'
                  }
                >
                  {renderActiveStage()}
                </div>
              )}
            </div>
          ) : null}

          {activeView === 'create' ? (
            <section
              data-testid="arcade-race-create-view"
              className="rounded-3xl bg-slate-900/95 border border-emerald-400/35 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-5 items-center shadow-2xl"
            >
              <div className="flex flex-col items-center justify-center rounded-2xl bg-gradient-to-b from-emerald-500/10 to-transparent p-3 border border-white/10">
                <div className="w-48 max-w-full">
                  <RaceBoardSvg players={EMPTY_ARRAY} compact />
                </div>
                <div className="mt-2.5 text-xs font-black text-amber-300" dir="ltr">
                  {t('s2.raceGame.prizeLabel')}: 🪙 {createPreviewPot.toLocaleString()}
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
                      data-testid="arcade-race-create-mode-public"
                      onClick={() => setCreateMode('public')}
                      className={`py-2 px-3 rounded-xl font-black text-xs transition flex items-center justify-center gap-1.5 ${
                        createMode === 'public'
                          ? 'bg-emerald-500 text-slate-950 shadow-md'
                          : 'bg-white/10 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{t('phase10.arcade.publicMode', { defaultValue: 'الوضع العام' })}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="arcade-race-create-mode-friends"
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
                  <div className="text-xs font-bold text-white/75 mb-1.5">{t('s2.raceGame.numberOfPlayers')}</div>
                  <div className="grid grid-cols-4 gap-2">
                    {PLAYER_OPTIONS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => {
                          setCreateMaxPlayers(n);
                          if (n !== 4) setCreateTeamMode(false);
                        }}
                        className={`py-2 rounded-xl font-black text-sm transition ${
                          createMaxPlayers === n
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-white/10 text-white/80 hover:bg-white/20'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-white/75 mb-1.5">{t('s2.raceGame.modeLabel')}</div>
                  <button
                    type="button"
                    data-testid="arcade-race-team-mode-btn"
                    onClick={() => {
                      if (createMaxPlayers !== 4) return;
                      setCreateTeamMode((v) => !v);
                    }}
                    disabled={createMaxPlayers !== 4}
                    className={`w-full py-2 rounded-xl font-bold text-xs transition ${
                      createMaxPlayers === 4
                        ? createTeamMode
                          ? 'bg-cyan-500 text-slate-950 font-black'
                          : 'bg-white/10 text-white/85 hover:bg-white/20'
                        : 'bg-white/5 text-white/40 cursor-not-allowed'
                    }`}
                  >
                    {createTeamMode ? t('s2.raceGame.team2v2On') : t('s2.raceGame.team2v2Off')}
                  </button>
                  {createMaxPlayers !== 4 ? (
                    <div className="text-[10px] text-white/45 mt-1">{t('s2.raceGame.teamModeFourOnly')}</div>
                  ) : null}
                </div>

                <div>
                  <div className="text-xs font-bold text-white/75 mb-1.5">{t('s2.raceGame.entryCostLabel')}</div>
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
                  data-testid="arcade-race-create-submit"
                  onClick={() => void handleCreateSession()}
                  disabled={creating || !user?.id}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-400 text-slate-950 font-black text-sm shadow-lg hover:brightness-105 disabled:opacity-50"
                >
                  {creating ? (
                    <Loader2 className="w-5 h-5 animate-spin mx-auto" />
                  ) : (
                    t('phase10.arcade.raceCreateBtn', { defaultValue: t('s2.raceGame.createRaceGame') })
                  )}
                </button>
              </div>
            </section>
          ) : null}

          {activeView === 'quick' ? (
            <section
              data-testid="arcade-race-quick-join-bar"
              className="rounded-3xl bg-slate-900/90 border border-cyan-400/30 p-4 sm:p-5 space-y-4 shadow-2xl"
            >
              <div className="space-y-1">
                <div className="text-base font-black text-cyan-200 flex items-center gap-2">
                  <Shuffle className="w-4 h-4 text-cyan-400" />
                  <span>{t('phase10.arcade.quickJoinTitle', { defaultValue: 'الالتحاق العشوائي السريع' })}</span>
                </div>
                <p className="text-xs text-white/65">
                  {t('phase10.arcade.quickJoinDesc', {
                    defaultValue: 'حدد نطاق قيمة الاشتراك وسنُدخلك فوراً في أول جولة مناسبة لك',
                  })}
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
                data-testid="arcade-race-quick-join-btn"
                onClick={() => void handleQuickRandomJoin()}
                disabled={quickJoining || !user?.id}
                className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-black transition active:scale-95 disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {quickJoining ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                <span>{t('phase10.arcade.quickJoinBtn', { defaultValue: 'التحاق عشوائي الآن' })}</span>
              </button>
            </section>
          ) : null}
        </div>
      )}

      {/* Friend Invite Modal */}
      {inviteModalOpen ? (
        <div
          className="fixed inset-0 z-[95] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setInviteModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-slate-900 border border-purple-400/35 p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                {t('phase10.arcade.raceInviteTitle', { defaultValue: 'دعوة الأصدقاء لسباق السلم والثعبان' })}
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
