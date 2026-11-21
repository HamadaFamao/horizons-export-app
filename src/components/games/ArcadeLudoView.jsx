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
  Flame,
  Shield,
  Sparkles,
  Lock,
  Unlock,
} from 'lucide-react';
import LudoGameIcon from '@/components/games/LudoGameIcon';
import LudoBoardSvg from '@/components/games/LudoBoardSvg';
import LudoEmojiStage, { LudoEmojiPickerButton } from '@/components/games/LudoEmojiStage';
import { playLudoSound } from '@/components/games/ludoSoundEngine';
import {
  FALLBACK_AVATAR,
  PLAYER_COLORS,
  LUDO_PERSONAL_TARGET,
  getPlayerColorIndex,
  getEffectiveTeam,
  getControlledPlayer,
  getLudoMovablePieces,
  getLudoStepPath,
  getPieceBoardCoords,
} from '@/components/room/ludoUtils';
import { supabase } from '@/lib/supabaseClient';
import {
  fetchArcadeLudoLobby,
  createArcadeLudoSession,
  joinArcadeLudoSession,
  quickJoinArcadeLudo,
  leaveArcadeLudoSession,
  cancelArcadeLudoSession,
  startArcadeLudoSession,
  setArcadeLudoTeams,
  rollArcadeLudoDice,
  moveArcadeLudoPiece,
  resignArcadeLudoSession,
  requestArcadeLudoRematch,
  inviteFriendToArcadeLudo,
  listInvitableArcadeFriends,
} from '@/lib/gamesArcadeService';

const ENTRY_OPTIONS = [100, 200, 500, 1000, 5000, 10000];
const PLAYER_OPTIONS = [2, 3, 4];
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

function getFinishedCount(player) {
  if (!player) return 0;
  if (typeof player.pieces_finished === 'number' && Number.isFinite(player.pieces_finished)) {
    return player.pieces_finished;
  }
  return [player.piece1, player.piece2, player.piece3, player.piece4].filter(
    (pos) => Number(pos) === 57
  ).length;
}

function resolveSessionPendingRoll(session) {
  if (!session || session.status !== 'playing') return null;
  const direct =
    (Number(session.last_roll) >= 1 && Number(session.last_roll) <= 6 ? Number(session.last_roll) : null) ??
    session.pending_roll ??
    session.current_dice_roll ??
    session.current_roll ??
    null;
  if (direct != null && Number(direct) >= 1 && Number(direct) <= 6) {
    return Number(direct);
  }
  const lm = session.last_move;
  if (
    lm &&
    lm.action === 'roll' &&
    !lm.turn_passed &&
    !lm.triple_six &&
    Number(lm.roll) >= 1 &&
    Number(lm.roll) <= 6 &&
    String(lm.actor_user_id || lm.user_id || '') === String(session.current_turn_user_id || '')
  ) {
    return Number(lm.roll);
  }
  return null;
}

export default function ArcadeLudoView({
  user,
  userCoins = 0,
  soundMuted = false,
  onRefreshWallet,
  activeView = 'hub',
  setActiveView,
  modeTab = 'public',
  setModeTab,
  urlLudoId = null,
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
  const [focusedSessionId, setFocusedSessionId] = useState(urlLudoId || null);
  const [dismissedIds, setDismissedIds] = useState(() => new Set());

  // Local fallback notice/error banners when mounted without parent onNotify
  const [localError, setLocalError] = useState('');
  const [localNotice, setLocalNotice] = useState('');

  // Create form state
  const [createMode, setCreateMode] = useState(urlInviteCode ? 'friends' : 'public');
  const [createVariant, setCreateVariant] = useState('classic');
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
  const [quickVariant, setQuickVariant] = useState(null); // null = Any, 'classic', 'flash'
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
  const [moving, setMoving] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [countdownSec, setCountdownSec] = useState(null);
  const [turnRemainingSec, setTurnRemainingSec] = useState(TURN_DURATION_SEC);
  const [localPendingRoll, setLocalPendingRoll] = useState(null);
  const [localRollTurnKey, setLocalRollTurnKey] = useState('');
  const [selectedPiece, setSelectedPiece] = useState(null);
  const [diceRollingPreview, setDiceRollingPreview] = useState(null);
  const [animatingCoords, setAnimatingCoords] = useState({});
  const [anyoneMoving, setAnyoneMoving] = useState(false);
  const [bumpEffect, setBumpEffect] = useState(null);
  const [unlockEffect, setUnlockEffect] = useState(null);
  const [sixFlash, setSixFlash] = useState(false);
  const [specialEvent, setSpecialEvent] = useState(null);
  const [savingTeams, setSavingTeams] = useState(false);

  // Interactive Flying Emojis state
  const [emojiEffects, setEmojiEffects] = useState([]);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [emojiPickerTarget, setEmojiPickerTarget] = useState(null);

  const stageContainerRef = useRef(null);
  const playerCardRefs = useRef({});
  const emojiChannelRef = useRef(null);
  const emojiTimersRef = useRef(new Set());

  const serverOffsetMsRef = useRef(0);
  const triggeredAutoStartRef = useRef(null);
  const lastTickSecRef = useRef(null);
  const lastAnimatedMoveKeyRef = useRef(null);
  const seenSessionInitialMoveRef = useRef(new Set());
  const localTurnAnchorRef = useRef({ key: null, ts: Date.now() });
  const autoActionFiredTurnKeyRef = useRef(null);
  const victoryPlayedSessionRef = useRef(null);
  const hopRafRef = useRef(null);
  const settleTimerRef = useRef(null);
  const bumpTimerRef = useRef(null);
  const unlockTimerRef = useRef(null);
  const sixFlashTimerRef = useRef(null);
  const specialEventTimerRef = useRef(null);
  const autoMoveTimerRef = useRef(null);
  const diceAnimIntervalRef = useRef(null);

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

  const showSpecialEvent = useCallback((kind, durationMs = 2400) => {
    setSpecialEvent(kind);
    if (specialEventTimerRef.current) clearTimeout(specialEventTimerRef.current);
    specialEventTimerRef.current = setTimeout(() => {
      setSpecialEvent(null);
      specialEventTimerRef.current = null;
    }, durationMs);
  }, []);

  const triggerSixFlash = useCallback(() => {
    setSixFlash(true);
    if (sixFlashTimerRef.current) clearTimeout(sixFlashTimerRef.current);
    sixFlashTimerRef.current = setTimeout(() => {
      setSixFlash(false);
      sixFlashTimerRef.current = null;
    }, 850);
  }, []);

  const clearAnimationTimers = useCallback(() => {
    if (hopRafRef.current) {
      cancelAnimationFrame(hopRafRef.current);
      hopRafRef.current = null;
    }
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (bumpTimerRef.current) {
      clearTimeout(bumpTimerRef.current);
      bumpTimerRef.current = null;
    }
    if (unlockTimerRef.current) {
      clearTimeout(unlockTimerRef.current);
      unlockTimerRef.current = null;
    }
    if (sixFlashTimerRef.current) {
      clearTimeout(sixFlashTimerRef.current);
      sixFlashTimerRef.current = null;
    }
    if (specialEventTimerRef.current) {
      clearTimeout(specialEventTimerRef.current);
      specialEventTimerRef.current = null;
    }
    if (autoMoveTimerRef.current) {
      clearTimeout(autoMoveTimerRef.current);
      autoMoveTimerRef.current = null;
    }
    if (diceAnimIntervalRef.current) {
      clearInterval(diceAnimIntervalRef.current);
      diceAnimIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    const timersSet = emojiTimersRef.current;
    return () => {
      clearAnimationTimers();
      timersSet.forEach((tid) => clearTimeout(tid));
      timersSet.clear();
    };
  }, [clearAnimationTimers]);

  // Sync URL-derived inputs
  useEffect(() => {
    if (urlLudoId) {
      setFocusedSessionId(urlLudoId);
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
  }, [urlLudoId, urlInviteCode, initialQuickMin, initialQuickMax]);

  const refreshLobby = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoadingLobby(true);
      try {
        const data = await fetchArcadeLudoLobby({
          focusSessionId: focusedSessionId || urlLudoId || null,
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
    [focusedSessionId, urlLudoId, urlInviteCode, emitError, t]
  );

  useEffect(() => {
    void refreshLobby();
  }, [refreshLobby]);

  useEffect(() => {
    if (refreshSignal > 0) {
      void refreshLobby();
    }
  }, [refreshSignal, refreshLobby]);

  // Realtime sync for arcade ludo sessions, players & invites
  useEffect(() => {
    let timer = null;
    let cancelled = false;
    const schedule = () => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!cancelled) void refreshLobby({ silent: true });
      }, 240);
    };

    const ch = supabase
      .channel('arcade_ludo_lobby_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_ludo_sessions' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_ludo_players' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'arcade_ludo_invites' }, schedule)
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
    if (focusedKnownSession && (focusedKnownSession.mode === targetMode || urlLudoId)) {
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
    urlLudoId,
    lobby.friends_sessions,
    lobby.public_sessions,
    user?.id,
  ]);

  const activePlayers = useMemo(
    () => (Array.isArray(activeSession?.players) ? activeSession.players : EMPTY_ARRAY),
    [activeSession]
  );
  const activeLudoId = activeSession?.id || null;
  const activeLudoStatus = activeSession?.status || null;
  const activeVariant = activeSession?.game_variant === 'flash' ? 'flash' : 'classic';
  const personalTarget = LUDO_PERSONAL_TARGET[activeVariant] ?? 4;
  const isTeamMode = Boolean(
    activeSession?.team_mode && Number(activeSession?.max_players || 4) === 4
  );
  const isJoinedActive = activePlayers.some((p) => String(p.user_id) === String(user?.id));
  const myPlayer = activePlayers.find((p) => String(p.user_id) === String(user?.id)) || null;
  const creatorUid = activeSession?.created_by || activeSession?.creator_id || null;
  const isCreatorActive = Boolean(user?.id && creatorUid && String(creatorUid) === String(user.id));
  const isMyTurn = Boolean(
    user?.id &&
      activeSession?.status === 'playing' &&
      String(activeSession.current_turn_user_id) === String(user.id)
  );

  const turnPlayer = useMemo(
    () =>
      activePlayers.find(
        (p) => String(p.user_id) === String(activeSession?.current_turn_user_id)
      ) || null,
    [activePlayers, activeSession?.current_turn_user_id]
  );

  const controlledPlayer = useMemo(
    () => getControlledPlayer(turnPlayer, activePlayers, activeSession),
    [turnPlayer, activePlayers, activeSession]
  );

  const isHelpingTeammate = Boolean(
    isTeamMode &&
      turnPlayer &&
      controlledPlayer &&
      String(turnPlayer.user_id) !== String(controlledPlayer.user_id)
  );

  const activeTurnKey = `${activeLudoId || ''}:${activeSession?.current_turn_user_id || ''}:${activeSession?.turn_started_at || ''}`;
  const serverPendingRoll = useMemo(
    () => resolveSessionPendingRoll(activeSession),
    [activeSession]
  );
  const effectivePendingRoll =
    serverPendingRoll ?? (localRollTurnKey === activeTurnKey ? localPendingRoll : null);

  const movablePieces = useMemo(() => {
    if (
      activeLudoStatus !== 'playing' ||
      !isMyTurn ||
      !controlledPlayer ||
      !effectivePendingRoll ||
      anyoneMoving ||
      moving
    ) {
      return EMPTY_ARRAY;
    }
    return getLudoMovablePieces(controlledPlayer, effectivePendingRoll, {
      variant: activeVariant,
      hasCaptured: Boolean(controlledPlayer.has_captured),
    });
  }, [
    activeLudoStatus,
    isMyTurn,
    controlledPlayer,
    effectivePendingRoll,
    activeVariant,
    anyoneMoving,
    moving,
  ]);

  // Clear localPendingRoll whenever turn changes or server advances
  useEffect(() => {
    if (localRollTurnKey && localRollTurnKey !== activeTurnKey) {
      setLocalPendingRoll(null);
      setLocalRollTurnKey('');
      setSelectedPiece(null);
    }
  }, [activeTurnKey, localRollTurnKey]);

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
    if (!activeLudoId || activeLudoStatus !== 'playing') return;
    if (!focusedSessionId || String(focusedSessionId) !== String(activeLudoId)) {
      setFocusedSessionId(activeLudoId);
    }
  }, [activeLudoId, activeLudoStatus, focusedSessionId]);

  // Play victory sound once when activeSession transitions to finished
  useEffect(() => {
    if (activeLudoId && activeLudoStatus === 'finished') {
      if (victoryPlayedSessionRef.current !== activeLudoId) {
        victoryPlayedSessionRef.current = activeLudoId;
        playLudoSound('victory', soundMuted);
        void onRefreshWallet?.();
      }
    }
  }, [activeLudoId, activeLudoStatus, soundMuted, onRefreshWallet]);

  // Interactive Flying Emoji broadcast channel per active Ludo session
  const spawnEmojiFlight = useCallback(
    ({ senderUserId, targetUserId, emoji }) => {
      if (!emoji) return;
      playLudoSound('emoji', soundMuted);
      const baseId = `em_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const isAll = String(targetUserId) === 'all';
      let items;
      if (isAll) {
        const recipients = activePlayers.filter(
          (p) => p && !p.refunded_at && String(p.user_id) !== String(senderUserId)
        );
        if (recipients.length > 0) {
          items = recipients.map((p, idx) => ({
            id: `${baseId}_${idx}`,
            emoji,
            senderUserId: String(senderUserId || ''),
            targetUserId: String(p.user_id),
            isAll: false,
            spreadIndex: idx,
            spreadTotal: recipients.length,
          }));
        } else {
          items = [
            {
              id: baseId,
              emoji,
              senderUserId: String(senderUserId || ''),
              targetUserId: 'all',
              isAll: true,
              spreadIndex: 0,
              spreadTotal: 1,
            },
          ];
        }
      } else {
        items = [
          {
            id: baseId,
            emoji,
            senderUserId: String(senderUserId || ''),
            targetUserId: String(targetUserId || 'all'),
            isAll: false,
          },
        ];
      }

      const addedIds = new Set(items.map((x) => x.id));
      setEmojiEffects((prev) => [...prev.slice(-10), ...items]);
      const tid = setTimeout(() => {
        emojiTimersRef.current.delete(tid);
        setEmojiEffects((prev) => prev.filter((x) => !addedIds.has(x.id)));
      }, 2400);
      emojiTimersRef.current.add(tid);
    },
    [activePlayers, soundMuted]
  );

  const spawnEmojiFlightRef = useRef(spawnEmojiFlight);
  spawnEmojiFlightRef.current = spawnEmojiFlight;

  useEffect(() => {
    if (!activeLudoId) {
      emojiChannelRef.current = null;
      return undefined;
    }
    const ch = supabase
      .channel(`arcade_ludo_emoji_${activeLudoId}`)
      .on('broadcast', { event: 'ludo_emoji' }, ({ payload }) => {
        if (!payload || !payload.emojiId) return;
        if (user?.id && String(payload.senderUserId) === String(user.id)) return;
        spawnEmojiFlightRef.current({
          senderUserId: payload.senderUserId,
          targetUserId: payload.targetUserId || 'all',
          emoji: payload.emojiId,
        });
      })
      .subscribe();
    emojiChannelRef.current = ch;
    return () => {
      emojiChannelRef.current = null;
      supabase.removeChannel(ch);
    };
  }, [activeLudoId, user?.id]);

  const handleSendEmoji = useCallback(
    (targetUserId, emojiObj) => {
      if (!user?.id || !emojiObj) return;
      spawnEmojiFlight({
        senderUserId: user.id,
        targetUserId: targetUserId || 'all',
        emoji: emojiObj,
      });
      if (emojiChannelRef.current && typeof emojiChannelRef.current.send === 'function') {
        void emojiChannelRef.current.send({
          type: 'broadcast',
          event: 'ludo_emoji',
          payload: {
            senderUserId: user.id,
            targetUserId: targetUserId || 'all',
            emojiId: emojiObj.id || String(emojiObj),
          },
        });
      }
    },
    [user?.id, spawnEmojiFlight]
  );

  // 4-second pre-start countdown when table reaches max_players
  const activeAutoStartAt = activeSession?.auto_start_at || null;
  useEffect(() => {
    if (!activeLudoId || activeLudoStatus !== 'waiting' || !activeAutoStartAt) {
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
        playLudoSound('step', soundMuted);
      }

      if (remMs <= 0 && triggeredAutoStartRef.current !== activeLudoId) {
        triggeredAutoStartRef.current = activeLudoId;
        void startArcadeLudoSession(activeLudoId)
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
  }, [activeLudoId, activeLudoStatus, activeAutoStartAt, soundMuted, refreshLobby]);

  // Step-by-step hop animation for ALL players from activeSession.last_move
  const animateMove = useCallback(
    (move, sessionSnapshot = null) => {
      const sess = sessionSnapshot || activeSession;
      if (!move || !sess) return;
      const playersList = Array.isArray(sess.players) ? sess.players : activePlayers;
      const variant = sess.game_variant === 'flash' ? 'flash' : 'classic';
      const maxP = Number(sess.max_players || 4);

      if (move.triple_six || move.action === 'triple_six') {
        showSpecialEvent('tripleSix', 2200);
        return;
      }
      if (move.action === 'pass') {
        showSpecialEvent('noMoves', 1900);
        return;
      }
      if (move.action === 'roll') {
        if (Number(move.roll) === 6) {
          triggerSixFlash();
          playLudoSound('six', soundMuted);
        }
        if (move.turn_passed) {
          showSpecialEvent('noMoves', 1900);
        }
        return;
      }

      const pieceOwnerId = String(move.piece_owner_id || move.actor_user_id || move.user_id || '');
      const pieceNum = Number(move.piece_number || 0);
      if (!pieceOwnerId || pieceNum < 1 || pieceNum > 4) return;

      const ownerPlayer = playersList.find((p) => String(p.user_id) === pieceOwnerId);
      if (!ownerPlayer) return;

      const fromPos = Number(move.from_pos);
      const toPos = Number(move.new_pos);
      const rollNum = Number(move.roll || 1);
      if (!Number.isFinite(fromPos) || !Number.isFinite(toPos)) return;

      const steps = getLudoStepPath(fromPos, toPos, rollNum, {
        variant,
        hasCaptured: !move.lane_unlocked && Boolean(ownerPlayer.has_captured),
      });
      if (!steps.length) return;

      const pieceKey = `piece${pieceNum}`;
      const animKey = `${pieceOwnerId}-${pieceNum}`;
      const logicalNodes = [fromPos, ...steps];
      const waypoints = logicalNodes
        .map((pos) =>
          getPieceBoardCoords(
            { ...ownerPlayer, [pieceKey]: pos },
            pieceNum - 1,
            playersList,
            user?.id,
            maxP
          )
        )
        .filter((c) => c && !c.isRetired);

      if (waypoints.length < 2) return;

      if (hopRafRef.current) {
        cancelAnimationFrame(hopRafRef.current);
        hopRafRef.current = null;
      }
      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }

      setAnyoneMoving(true);
      const segCount = waypoints.length - 1;
      const STEP_MS = 145;
      const totalMs = segCount * STEP_MS;
      const startTime = Date.now();
      let lastHopIdx = -1;

      const finishMoveFx = () => {
        const endPt = waypoints[waypoints.length - 1];
        setAnimatingCoords({});
        setAnyoneMoving(false);

        if (move.bumped) {
          playLudoSound('bump', soundMuted);
          setBumpEffect({
            x: endPt.x,
            y: endPt.y,
            color: PLAYER_COLORS[endPt.colorIdx] || '#f43f5e',
            key: `${sess.id}:${move.seq || Date.now()}`,
          });
          if (bumpTimerRef.current) clearTimeout(bumpTimerRef.current);
          bumpTimerRef.current = setTimeout(() => setBumpEffect(null), 700);
          showSpecialEvent(move.lane_unlocked ? 'unlock' : 'capture', 2500);
        }

        if (move.lane_unlocked) {
          playLudoSound('unlock', soundMuted);
          setUnlockEffect({
            userId: pieceOwnerId,
            key: `${sess.id}:${move.seq || Date.now()}`,
          });
          if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
          unlockTimerRef.current = setTimeout(() => setUnlockEffect(null), 1150);
          showSpecialEvent('unlock', 2700);
        }

        if (move.piece_finished) {
          playLudoSound('finish', soundMuted);
          showSpecialEvent('finish', 2300);
        }

        settleTimerRef.current = setTimeout(() => {
          void onRefreshWallet?.();
          void refreshLobby({ silent: true });
        }, 160);
      };

      const frame = () => {
        const elapsed = Math.max(0, Date.now() - startTime);
        if (elapsed >= totalMs) {
          hopRafRef.current = null;
          finishMoveFx();
          return;
        }
        const segIdx = Math.min(segCount - 1, Math.floor(elapsed / STEP_MS));
        const segT = (elapsed - segIdx * STEP_MS) / STEP_MS;
        if (segIdx !== lastHopIdx) {
          lastHopIdx = segIdx;
          playLudoSound(fromPos === -1 && segIdx === 0 ? 'exit' : 'step', soundMuted);
        }
        const a = waypoints[segIdx];
        const b = waypoints[segIdx + 1];
        const x = a.x + (b.x - a.x) * segT;
        const y = a.y + (b.y - a.y) * segT;
        const hopY = Math.sin(segT * Math.PI) * 14;
        setAnimatingCoords({ [animKey]: { x, y, hopY } });
        hopRafRef.current = requestAnimationFrame(frame);
      };

      hopRafRef.current = requestAnimationFrame(frame);
    },
    [activeSession, activePlayers, user?.id, soundMuted, showSpecialEvent, triggerSixFlash, onRefreshWallet, refreshLobby]
  );

  const activeLastMove = activeSession?.last_move || null;
  const activeLastMoveSeq = activeLastMove?.seq ?? null;

  useEffect(() => {
    if (!activeLudoId) return;
    if (activeLudoStatus !== 'playing') {
      seenSessionInitialMoveRef.current.add(String(activeLudoId));
      return;
    }
    if (!activeLastMove || activeLastMoveSeq == null) {
      seenSessionInitialMoveRef.current.add(String(activeLudoId));
      return;
    }

    const moveKey = `${activeLudoId}:${activeLastMoveSeq}`;
    if (lastAnimatedMoveKeyRef.current === moveKey) return;

    const isFirstSeen = !seenSessionInitialMoveRef.current.has(String(activeLudoId));
    seenSessionInitialMoveRef.current.add(String(activeLudoId));

    if (isFirstSeen && activeLastMove.ts) {
      const parsedTs = Date.parse(activeLastMove.ts);
      const ageMs = Date.now() + serverOffsetMsRef.current - parsedTs;
      if (Number.isFinite(ageMs) && ageMs > 8000) {
        lastAnimatedMoveKeyRef.current = moveKey;
        return;
      }
    }

    lastAnimatedMoveKeyRef.current = moveKey;
    animateMove(activeLastMove, activeSession);
  }, [activeLudoId, activeLudoStatus, activeLastMove, activeLastMoveSeq, activeSession, animateMove]);

  const applySessionPatch = useCallback((updatedSess) => {
    if (!updatedSess?.id) return;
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
  }, []);

  // Execute piece move (manual click, single-move auto-move, or timeout auto-move)
  const executeMovePiece = useCallback(
    async (pieceNum, timeoutAuto = false) => {
      if (!activeSession?.id || !user?.id || moving || !pieceNum) return;
      if (!timeoutAuto && !isMyTurn) return;

      if (autoMoveTimerRef.current) {
        clearTimeout(autoMoveTimerRef.current);
        autoMoveTimerRef.current = null;
      }

      clearAlerts();
      setMoving(true);
      setSelectedPiece(pieceNum);
      try {
        const res = await moveArcadeLudoPiece(activeSession.id, Number(pieceNum), Boolean(timeoutAuto));
        if (res?.success === false) {
          if (!timeoutAuto) {
            throw new Error(res?.error || t('s2.ludoGame.errorMoveFailed'));
          }
          return;
        }
        setLocalPendingRoll(null);
        setLocalRollTurnKey('');
        setSelectedPiece(null);

        const updatedSess = res?.session || null;
        if (updatedSess?.id) {
          applySessionPatch(updatedSess);
          if (updatedSess.last_move?.seq != null) {
            const moveKey = `${updatedSess.id}:${updatedSess.last_move.seq}`;
            if (lastAnimatedMoveKeyRef.current !== moveKey) {
              lastAnimatedMoveKeyRef.current = moveKey;
              animateMove(updatedSess.last_move, updatedSess);
            }
          }
        }
        await refreshLobby({ silent: true });
      } catch (err) {
        if (!timeoutAuto) {
          emitError(err?.message || t('s2.ludoGame.errorMoveFailed'));
        }
      } finally {
        setMoving(false);
      }
    },
    [activeSession?.id, user?.id, moving, isMyTurn, clearAlerts, applySessionPatch, animateMove, refreshLobby, emitError, t]
  );

  const moveHandlerRef = useRef(executeMovePiece);
  moveHandlerRef.current = executeMovePiece;

  // Execute dice roll (manual or timeout auto-roll)
  const executeRollDice = useCallback(
    async (timeoutAuto = false) => {
      if (!activeSession?.id || !user?.id || rolling || moving) return;
      if (!timeoutAuto && (!isMyTurn || effectivePendingRoll != null)) return;

      clearAlerts();
      setRolling(true);
      if (!timeoutAuto) {
        playLudoSound('roll', soundMuted);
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
      }, 70);

      try {
        const res = await rollArcadeLudoDice(activeSession.id, Boolean(timeoutAuto));
        if (res?.success === false) {
          if (!timeoutAuto) {
            throw new Error(res?.error || t('s2.ludoGame.errorRollFailed'));
          }
          return;
        }

        const updatedSess = res?.session || null;
        if (updatedSess?.id) {
          applySessionPatch(updatedSess);
        }

        const rolledVal = Number(res?.roll ?? updatedSess?.last_move?.roll ?? 0);
        const passed = Boolean(res?.turn_passed || updatedSess?.last_move?.turn_passed);
        const tripleSix = Boolean(res?.triple_six || updatedSess?.last_move?.triple_six);

        if (tripleSix) {
          setLocalPendingRoll(null);
          setLocalRollTurnKey('');
          showSpecialEvent('tripleSix', 2200);
        } else if (passed) {
          setLocalPendingRoll(null);
          setLocalRollTurnKey('');
          showSpecialEvent('noMoves', 1900);
        } else if (rolledVal >= 1 && rolledVal <= 6) {
          if (rolledVal === 6) {
            triggerSixFlash();
            playLudoSound('six', soundMuted);
          }

          if (!timeoutAuto && isMyTurn) {
            const nextSess = updatedSess || activeSession;
            const nextTurnKey = `${nextSess.id}:${nextSess.current_turn_user_id || ''}:${nextSess.turn_started_at || ''}`;
            setLocalPendingRoll(rolledVal);
            setLocalRollTurnKey(nextTurnKey);

            const nextPlayers = Array.isArray(nextSess?.players) ? nextSess.players : activePlayers;
            const nextTurnPl = nextPlayers.find(
              (p) => String(p.user_id) === String(nextSess?.current_turn_user_id)
            );
            const nextCtrlPl = getControlledPlayer(nextTurnPl, nextPlayers, nextSess);
            const serverMovable = Array.isArray(res?.movable_pieces) ? res.movable_pieces : null;
            const legalMoves =
              serverMovable ||
              getLudoMovablePieces(nextCtrlPl, rolledVal, {
                variant: nextSess?.game_variant === 'flash' ? 'flash' : 'classic',
                hasCaptured: Boolean(nextCtrlPl?.has_captured),
              });

            // Smooth single-move auto-move after a crisp 420ms beat so player sees their roll
            if (legalMoves.length === 1) {
              const onlyPiece = legalMoves[0];
              if (autoMoveTimerRef.current) clearTimeout(autoMoveTimerRef.current);
              autoMoveTimerRef.current = setTimeout(() => {
                autoMoveTimerRef.current = null;
                void moveHandlerRef.current(onlyPiece, false);
              }, 420);
            }
          }
        }

        if (updatedSess?.last_move?.seq != null && updatedSess.last_move.action === 'move') {
          const moveKey = `${updatedSess.id}:${updatedSess.last_move.seq}`;
          if (lastAnimatedMoveKeyRef.current !== moveKey) {
            lastAnimatedMoveKeyRef.current = moveKey;
            animateMove(updatedSess.last_move, updatedSess);
          }
        }

        await refreshLobby({ silent: true });
      } catch (err) {
        if (!timeoutAuto) {
          emitError(err?.message || t('s2.ludoGame.errorRollFailed'));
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
      activeSession,
      activePlayers,
      user?.id,
      rolling,
      moving,
      isMyTurn,
      effectivePendingRoll,
      soundMuted,
      clearAlerts,
      applySessionPatch,
      showSpecialEvent,
      triggerSixFlash,
      animateMove,
      refreshLobby,
      emitError,
      t,
    ]
  );

  const rollHandlerRef = useRef(executeRollDice);
  rollHandlerRef.current = executeRollDice;

  // 15-second Turn Countdown synced via turn_started_at + serverOffsetMs
  const activeTurnUserId = activeSession?.current_turn_user_id || null;
  const activeTurnStartedAt = activeSession?.turn_started_at || activeSession?.started_at || null;

  useEffect(() => {
    if (!activeLudoId || activeLudoStatus !== 'playing' || !activeTurnUserId) {
      setTurnRemainingSec(TURN_DURATION_SEC);
      return undefined;
    }

    const phaseTag = effectivePendingRoll != null ? `m${effectivePendingRoll}` : 'r';
    const turnKey = `${activeLudoId}:${activeTurnUserId}:${activeTurnStartedAt || activeLastMoveSeq || 0}:${phaseTag}`;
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

      if (rolling || moving || anyoneMoving || !isJoinedActive || myPlayer?.left_at) return;

      if (isMyTurn && elapsedMs >= TURN_DURATION_SEC * 1000) {
        if (autoActionFiredTurnKeyRef.current !== turnKey) {
          autoActionFiredTurnKeyRef.current = turnKey;
          if (effectivePendingRoll != null && movablePieces.length > 0) {
            void moveHandlerRef.current(movablePieces[0], false);
          } else {
            void rollHandlerRef.current(false);
          }
        }
      } else if (!isMyTurn && elapsedMs >= (TURN_DURATION_SEC + 1) * 1000) {
        if (autoActionFiredTurnKeyRef.current !== turnKey) {
          autoActionFiredTurnKeyRef.current = turnKey;
          if (serverPendingRoll != null) {
            const ctrlMoves = getLudoMovablePieces(controlledPlayer, serverPendingRoll, {
              variant: activeVariant,
              hasCaptured: Boolean(controlledPlayer?.has_captured),
            });
            if (ctrlMoves.length > 0) {
              void moveHandlerRef.current(ctrlMoves[0], true);
              return;
            }
          }
          void rollHandlerRef.current(true);
        }
      }
    };

    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [
    activeLudoId,
    activeLudoStatus,
    activeTurnUserId,
    activeTurnStartedAt,
    activeLastMoveSeq,
    effectivePendingRoll,
    serverPendingRoll,
    movablePieces,
    controlledPlayer,
    activeVariant,
    isMyTurn,
    isJoinedActive,
    myPlayer?.left_at,
    rolling,
    moving,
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
      const created = await createArcadeLudoSession({
        mode: createMode,
        maxPlayers: createMaxPlayers,
        entryCost: createCost,
        teamMode: createMaxPlayers === 4 && createTeamMode,
        gameVariant: createVariant,
        autoJoin: true,
      });
      if (created?.success === false) {
        throw new Error(created?.error || t('s2.ludoGame.errorCreateFailed'));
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
      emitError(err?.message || t('s2.ludoGame.errorCreateFailed'));
    } finally {
      setCreating(false);
    }
  };

  const handleQuickRandomJoin = async () => {
    if (!user?.id || quickJoining) return;
    clearAlerts();
    setQuickJoining(true);
    try {
      const res = await quickJoinArcadeLudo(minQuickCost, maxQuickCost, quickVariant);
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
        throw new Error(res?.error || t('s2.ludoGame.errorJoinFailed'));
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
      emitError(err?.message || t('s2.ludoGame.errorJoinFailed'));
    } finally {
      setQuickJoining(false);
    }
  };

  const handleJoinSession = async (sessionId, code = null, nextMode = null) => {
    if (!user?.id || busyAction || !sessionId) return;
    clearAlerts();
    setBusyAction(true);
    try {
      const res = await joinArcadeLudoSession(sessionId, code || joinCodeInput || urlInviteCode || null);
      if (!res?.success) {
        throw new Error(res?.error || t('s2.ludoGame.errorJoinFailed'));
      }
      applyJoinedSessionState(res?.session || null, sessionId);
      if (nextMode) {
        setModeTab?.(nextMode);
        setActiveView?.(nextMode);
      }
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.ludoGame.errorJoinFailed'));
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
      const res = await joinArcadeLudoSession(null, clean);
      if (!res?.success) {
        if (res?.error === 'code_not_found' || res?.error === 'session_not_found') {
          throw new Error(
            t('phase10.arcade.codeNotFound', {
              defaultValue: 'لم يتم العثور على جولة بهذا الكود أو أنها انتهت.',
            })
          );
        }
        throw new Error(res?.error || t('s2.ludoGame.errorJoinFailed'));
      }
      const joinedSess = res?.session || null;
      applyJoinedSessionState(joinedSess, joinedSess?.id || null);
      setModeTab?.('friends');
      setActiveView?.('friends');
      if (joinedSess?.id) {
        onSyncUrlSession?.({ ludoId: joinedSess.id, code: clean, mode: 'friends' });
      }
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.ludoGame.errorJoinFailed'));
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
      const res = await leaveArcadeLudoSession(leftId);
      if (!res?.success) throw new Error(res?.error || t('s2.ludoGame.errorLeaveFailed'));
      if (String(focusedSessionId) === String(leftId)) {
        setFocusedSessionId(null);
      }
      setLobby((prev) =>
        String(prev.focused_session?.id) === String(leftId) ? { ...prev, focused_session: null } : prev
      );
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.ludoGame.errorLeaveFailed'));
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
      const res = await cancelArcadeLudoSession(cancelledId);
      if (!res?.success) throw new Error(res?.error || t('s2.ludoGame.errorCancelFailed'));
      setConfirmCancel(false);
      setFocusedSessionId(null);
      setLobby((prev) =>
        String(prev.focused_session?.id) === String(cancelledId) ? { ...prev, focused_session: null } : prev
      );
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.ludoGame.errorCancelFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleManualStart = async () => {
    if (!activeSession?.id || busyAction) return;
    clearAlerts();
    setBusyAction(true);
    try {
      const res = await startArcadeLudoSession(activeSession.id);
      if (!res?.success) throw new Error(res?.error || t('s2.ludoGame.errorStartFailed'));
      if (res?.session?.id) {
        applyJoinedSessionState(res.session, res.session.id);
      }
      await refreshLobby({ silent: true });
    } catch (err) {
      emitError(err?.message || t('s2.ludoGame.errorStartFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleSwapPlayerTeam = async (targetPlayer) => {
    if (!activeSession?.id || !isTeamMode || !isCreatorActive || savingTeams || activePlayers.length < 2) {
      return;
    }
    const targetSeat = Number(targetPlayer.seat_number || 1);
    const targetTeam = getEffectiveTeam(targetPlayer);
    const otherTeam = targetTeam === 'A' ? 'B' : 'A';
    const swapPartner = activePlayers.find(
      (p) => String(p.user_id) !== String(targetPlayer.user_id) && getEffectiveTeam(p) === otherTeam
    );

    let assignments = null;
    if (swapPartner) {
      const partnerSeat = Number(swapPartner.seat_number || 2);
      assignments = activePlayers.map((p) => {
        const uid = String(p.user_id);
        if (uid === String(targetPlayer.user_id)) {
          return { id: p.id, user_id: p.user_id, seat: partnerSeat };
        }
        if (uid === String(swapPartner.user_id)) {
          return { id: p.id, user_id: p.user_id, seat: targetSeat };
        }
        return { id: p.id, user_id: p.user_id, seat: Number(p.seat_number || 1) };
      });
    } else {
      const occupied = new Set(activePlayers.map((p) => Number(p.seat_number || 1)));
      const candidateSeats = otherTeam === 'A' ? [1, 3] : [2, 4];
      const freeSeat = candidateSeats.find((s) => !occupied.has(s));
      if (!freeSeat) return;
      assignments = activePlayers.map((p) => ({
        id: p.id,
        user_id: p.user_id,
        seat: String(p.user_id) === String(targetPlayer.user_id) ? freeSeat : Number(p.seat_number || 1),
      }));
    }

    setSavingTeams(true);
    clearAlerts();
    try {
      const res = await setArcadeLudoTeams(activeSession.id, assignments);
      if (res?.success === false) {
        throw new Error(res?.error || t('s2.ludoGame.errorSaveTeamsFailed'));
      }
      if (res?.session?.id) {
        applySessionPatch(res.session);
      }
      await refreshLobby({ silent: true });
    } catch (err) {
      emitError(err?.message || t('s2.ludoGame.errorSaveTeamsFailed'));
    } finally {
      setSavingTeams(false);
    }
  };

  const handleResignSession = async () => {
    if (!activeSession?.id || busyAction) return;
    clearAlerts();
    setBusyAction(true);
    try {
      const res = await resignArcadeLudoSession(activeSession.id);
      if (!res?.success) throw new Error(res?.error || t('s2.ludoGame.errorResignFailed'));
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.ludoGame.errorResignFailed'));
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
      const res = await requestArcadeLudoRematch(finishedSessionId);
      if (!res?.success) {
        if (res?.error === 'not_enough_coins') {
          throw new Error(
            t('s2.ludoGame.needCoinsToJoin', {
              amount: Number(activeSession?.entry_cost || 0).toLocaleString(),
            })
          );
        }
        throw new Error(res?.error || t('s2.ludoGame.errorJoinFailed'));
      }
      const nextSess = res?.session || null;
      applyJoinedSessionState(nextSess, nextSess?.id || null);
      if (nextSess?.mode) {
        setModeTab?.(nextSess.mode);
        setActiveView?.(nextSess.mode);
      }
      await Promise.all([onRefreshWallet?.(), refreshLobby({ silent: true })]);
    } catch (err) {
      emitError(err?.message || t('s2.ludoGame.errorJoinFailed'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!activeSession?.id || !activeSession?.invite_code) return;
    const shareUrl = `${window.location.origin}/games?game=ludo&ludo=${activeSession.id}&code=${activeSession.invite_code}`;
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
      const res = await inviteFriendToArcadeLudo(activeSession.id, friendId);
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

  const winningTeamPlayers = useMemo(() => {
    if (activeSession?.status !== 'finished' || !isTeamMode || !activeSession?.winner_team) {
      return EMPTY_ARRAY;
    }
    return activePlayers.filter(
      (p) => !p.refunded_at && getEffectiveTeam(p) === activeSession.winner_team
    );
  }, [activeSession?.status, activeSession?.winner_team, isTeamMode, activePlayers]);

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
      testId: 'arcade-ludo-mode-public',
      icon: Zap,
      label: t('phase10.arcade.tabPublic', { defaultValue: 'الوضع العام' }),
      badgeCount: openPublicRounds.length,
      accent: 'bg-rose-500/15 border-rose-400/35 text-rose-200 hover:bg-rose-500/25',
      iconBg: 'bg-rose-500/25 text-rose-300',
      onClick: () => {
        setModeTab?.('public');
        setActiveView?.('public');
      },
    },
    {
      id: 'friends',
      testId: 'arcade-ludo-mode-friends',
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
      testId: 'arcade-ludo-open-create-btn',
      icon: Plus,
      label: t('phase10.arcade.tabCreate', { defaultValue: 'جولة جديدة' }),
      accent: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/25',
      iconBg: 'bg-emerald-500/25 text-emerald-300',
      onClick: () => {
        setCreateMode('public');
        setActiveView?.('create');
      },
    },
    {
      id: 'quick',
      testId: 'arcade-ludo-open-quick-btn',
      icon: Shuffle,
      label: t('phase10.arcade.tabQuick', { defaultValue: 'عشوائي سريع' }),
      accent: 'bg-amber-500/15 border-amber-400/35 text-amber-200 hover:bg-amber-500/25',
      iconBg: 'bg-amber-500/25 text-amber-300',
      onClick: () => setActiveView?.('quick'),
    },
    {
      id: 'leaderboard',
      testId: 'arcade-ludo-open-leaderboard-btn',
      icon: Trophy,
      label: t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' }),
      accent: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/25',
      iconBg: 'bg-cyan-500/25 text-cyan-300',
      onClick: () => (onOpenLeaderboard ? onOpenLeaderboard() : setActiveView?.('leaderboard')),
    },
  ];

  const renderIncomingInvitesBanner = () =>
    lobby.my_invites?.length > 0 ? (
      <div
        data-testid="arcade-ludo-incoming-invites"
        className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-3 space-y-2"
      >
        <div className="text-xs font-black text-rose-200">
          {t('phase10.arcade.incomingFriendInvites', { defaultValue: 'دعوات أصدقاء بانتظارك' })}
        </div>
        <div className="flex flex-wrap gap-2">
          {lobby.my_invites.map((inv) => (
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
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-bold text-white">{inv.inviter_name}</span>
                  {inv.game_variant === 'flash' ? (
                    <span className="rounded-full bg-amber-500/20 border border-amber-400/35 px-1.5 py-0.5 text-[9px] font-black text-amber-200">
                      ⚡ {t('phase10.ludo.flashBadge', { defaultValue: 'فلاش' })}
                    </span>
                  ) : null}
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
                onClick={() => void handleJoinSession(inv.session_id, inv.invite_code, inv.mode || 'friends')}
                className="rounded-xl bg-rose-500 hover:bg-rose-400 text-white px-3 py-1.5 text-xs font-black disabled:opacity-50"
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
    const colorIdx = getPlayerColorIndex(p, activeSession?.max_players || 4);
    const colorHex = p.color || PLAYER_COLORS[colorIdx] || '#f43f5e';
    const finishedCount = getFinishedCount(p);
    const progressPct = Math.min(100, Math.round((finishedCount / Math.max(1, personalTarget)) * 100));
    const sessionDisplayRoll =
      Number(activeSession?.display_roll || 0) >= 1 &&
      Number(activeSession?.display_roll || 0) <= 6 &&
      String(activeSession?.display_roll_user_id || '') === uid
        ? Number(activeSession.display_roll)
        : null;
    const displayRoll =
      isCurrentTurn && diceRollingPreview
        ? diceRollingPreview
        : isCurrentTurn && effectivePendingRoll
          ? effectivePendingRoll
          : sessionDisplayRoll ?? p.last_roll;
    const needsPiecePick = Boolean(isCurrentTurn && isMe && effectivePendingRoll != null && movablePieces.length > 0);
    const canRoll = Boolean(
      isCurrentTurn &&
        isMe &&
        isJoinedActive &&
        !isResigned &&
        !rolling &&
        !moving &&
        !anyoneMoving &&
        effectivePendingRoll == null
    );
    return {
      uid,
      isMe,
      isResigned,
      isCurrentTurn,
      colorHex,
      finishedCount,
      progressPct,
      displayRoll,
      needsPiecePick,
      canRoll,
      teamKey: isTeamMode ? getEffectiveTeam(p) : null,
      laneLocked: activeVariant === 'flash' && !p.has_captured && finishedCount < personalTarget,
    };
  };

  const renderTurnRingSvg = (ringSize = 40, ringRadius = 17) => {
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringProgress = Math.max(0, Math.min(1, turnRemainingSec / TURN_DURATION_SEC));
    const ringDashOffset = ringCircumference * (1 - ringProgress);
    const cx = ringSize / 2;
    return (
      <svg
        data-testid="ludo-turn-timer-ring"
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
          stroke={turnRemainingSec <= 4 ? '#f43f5e' : '#fbbf24'}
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

  const renderProgressDots = (finishedCount, colorHex, sizeClass = 'w-1.5 h-1.5') => (
    <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
      {Array.from({ length: personalTarget }, (_, idx) => {
        const done = idx < finishedCount;
        return (
          <span
            key={idx}
            className={`${sizeClass} rounded-full border`}
            style={{
              backgroundColor: done ? '#fde047' : 'rgba(255,255,255,0.12)',
              borderColor: done ? '#f59e0b' : colorHex,
            }}
          />
        );
      })}
    </span>
  );

  const renderOpponentTile = (p, isDense = false) => {
    const {
      uid,
      isMe,
      isResigned,
      isCurrentTurn,
      colorHex,
      finishedCount,
      progressPct,
      displayRoll,
      teamKey,
      laneLocked,
    } = getPlayerUiState(p);
    const canQuickReact = Boolean(activeLudoStatus === 'playing' && isJoinedActive && !isMe);

    return (
      <div
        key={p.id || uid}
        ref={(el) => {
          if (el) playerCardRefs.current[uid] = el;
          else delete playerCardRefs.current[uid];
        }}
        data-testid="arcade-ludo-opponent-card"
        onClick={
          canQuickReact
            ? () => {
                setEmojiPickerTarget(uid);
                setEmojiPickerOpen(true);
              }
            : undefined
        }
        className={`relative overflow-hidden rounded-xl border ${
          isDense ? 'px-1 py-0.5 gap-1' : 'px-1.5 py-1 gap-1.5'
        } flex items-center min-w-0 transition-colors ${
          canQuickReact ? 'cursor-pointer hover:bg-white/10' : ''
        } ${
          isResigned
            ? 'bg-rose-950/40 border-rose-500/45 opacity-60'
            : isCurrentTurn
              ? 'bg-amber-500/20 border-amber-400/80 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
              : 'bg-white/5 border-white/10'
        }`}
      >
        <div
          className="absolute inset-y-0 start-0 opacity-20 pointer-events-none"
          style={{ width: `${progressPct}%`, backgroundColor: colorHex }}
        />

        <div className={`relative ${isDense ? 'w-7 h-7' : 'w-8 h-8'} flex items-center justify-center shrink-0 z-10`}>
          {isCurrentTurn ? renderTurnRingSvg(isDense ? 28 : 32, isDense ? 11.5 : 13) : null}
          <img
            src={p.avatar_url || FALLBACK_AVATAR}
            alt={p.name || 'Player'}
            className={`${isDense ? 'w-5 h-5' : 'w-6 h-6'} rounded-full object-cover border`}
            style={{ borderColor: colorHex }}
          />
          {isCurrentTurn ? (
            <span
              className={`absolute -bottom-1 -end-1 min-w-[14px] h-[13px] rounded-full px-0.5 text-[7px] font-black flex items-center justify-center border border-slate-950 ${
                turnRemainingSec <= 4 ? 'bg-rose-500 text-white' : 'bg-amber-400 text-slate-950'
              }`}
              dir="ltr"
            >
              {turnRemainingSec}s
            </span>
          ) : (
            <span
              className="absolute bottom-0 end-0 w-2 h-2 rounded-full border border-slate-950"
              style={{ backgroundColor: colorHex }}
            />
          )}
        </div>

        <div className="min-w-0 flex-1 z-10">
          <div className="flex items-center gap-0.5 min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold text-white truncate">
              {p.name || t('s2.ludoGame.fallbackUser')}
            </span>
            {teamKey && !isResigned ? (
              <span
                className={`text-[8px] font-black px-1 rounded-full shrink-0 ${
                  teamKey === 'A' ? 'bg-cyan-500/25 text-cyan-200' : 'bg-violet-500/25 text-violet-200'
                }`}
              >
                {teamKey}
              </span>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-0.5 mt-0.5 min-w-0">
            {isResigned ? (
              <span className="text-[9px] font-bold text-rose-300 truncate">
                {t('s2.ludoGame.resignedBadge', { defaultValue: 'انسحب' })}
              </span>
            ) : (
              <div className="flex items-center gap-0.5 min-w-0">
                {renderProgressDots(finishedCount, colorHex, 'w-1.5 h-1.5')}
                {activeVariant === 'flash' ? (
                  <span
                    data-testid={`arcade-ludo-opp-lock-${uid}`}
                    title={
                      laneLocked
                        ? t('phase10.ludo.laneLocked', { defaultValue: 'مسار النهاية مقفل' })
                        : t('phase10.ludo.laneUnlocked', { defaultValue: 'انفتح مسار النهاية!' })
                    }
                    className={`inline-flex items-center justify-center rounded px-0.5 py-0.5 shrink-0 ${
                      laneLocked
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {laneLocked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                  </span>
                ) : null}
              </div>
            )}
            <div className="flex items-center gap-0.5 shrink-0">
              {displayRoll ? (
                <span className="text-[9px] font-black text-amber-300" dir="ltr">
                  🎲{displayRoll}
                </span>
              ) : null}
              {canQuickReact ? (
                <button
                  type="button"
                  data-testid="arcade-ludo-opponent-emoji-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEmojiPickerTarget(uid);
                    setEmojiPickerOpen(true);
                  }}
                  aria-label={t('phase10.ludo.sendEmojiTo', {
                    name: p.name || t('s2.ludoGame.fallbackUser'),
                    defaultValue: `إرسال إيموجي إلى ${p.name || ''}`,
                  })}
                  className="w-4 h-4 rounded-full bg-white/10 hover:bg-amber-400/25 flex items-center justify-center shrink-0"
                >
                  <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderDockPlayer = (p) => {
    const {
      uid,
      isMe,
      isResigned,
      isCurrentTurn,
      colorHex,
      finishedCount,
      progressPct,
      displayRoll,
      needsPiecePick,
      canRoll,
      teamKey,
      laneLocked,
    } = getPlayerUiState(p);

    const activeTurnPlayerName =
      turnPlayer?.name || t('s2.ludoGame.fallbackPlayer', { defaultValue: 'أحد اللاعبين' });
    const showDiceControl = Boolean(
      activeSession?.status === 'playing' && (displayRoll || isCurrentTurn || (isMe && isJoinedActive))
    );

    const turnStatusText = rolling
      ? t('phase10.ludo.rollingNow', { defaultValue: 'جاري الرمي...' })
      : moving
        ? t('phase10.ludo.movingNow', { defaultValue: 'جاري التحريك...' })
        : needsPiecePick
          ? t('phase10.ludo.yourTurnMove', { defaultValue: 'اختر قطعة مضيئة للتحريك' })
          : isMyTurn
            ? t('phase10.ludo.yourTurnRoll', { defaultValue: 'دورك! اضغط على النرد' })
            : t('phase10.ludo.waitingForPlayer', {
                name: activeTurnPlayerName,
                defaultValue: `بانتظار ${activeTurnPlayerName}...`,
              });

    return (
      <div
        key={p.id || uid}
        ref={(el) => {
          if (el) playerCardRefs.current[uid] = el;
          else delete playerCardRefs.current[uid];
        }}
        data-testid="arcade-ludo-player-dock"
        className={`relative rounded-2xl border px-2 sm:px-3 py-1.5 sm:py-2 flex items-center justify-between gap-1.5 sm:gap-2 transition-colors ${
          isResigned
            ? 'bg-rose-950/45 border-rose-500/45 opacity-75'
            : canRoll || needsPiecePick
              ? 'bg-rose-500/20 border-amber-400/80 shadow-[0_0_24px_rgba(251,191,36,0.22)]'
              : isCurrentTurn
                ? 'bg-amber-500/15 border-amber-400/60'
                : 'bg-white/5 border-white/15'
        }`}
      >
        {/* Background progress bar clipped inside its own rounded layer so emoji popover never clips */}
        <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
          <div
            className="absolute inset-y-0 start-0 opacity-15"
            style={{ width: `${progressPct}%`, backgroundColor: colorHex }}
          />
        </div>

        <div className="relative w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center shrink-0 z-10">
          {isCurrentTurn ? renderTurnRingSvg(44, 19) : null}
          <img
            src={p.avatar_url || FALLBACK_AVATAR}
            alt={p.name || 'Player'}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover border-2"
            style={{ borderColor: colorHex }}
          />
          {isCurrentTurn ? (
            <span
              className={`absolute -bottom-1 -end-1 min-w-[20px] h-[16px] rounded-full px-1 text-[9px] font-black flex items-center justify-center border border-slate-950 ${
                turnRemainingSec <= 4 ? 'bg-rose-500 text-white' : 'bg-amber-400 text-slate-950'
              }`}
              dir="ltr"
            >
              {turnRemainingSec}s
            </span>
          ) : (
            <span
              className="absolute bottom-0.5 end-0.5 w-2.5 h-2.5 rounded-full border border-slate-950"
              style={{ backgroundColor: colorHex }}
            />
          )}
        </div>

        <div className="min-w-0 flex-1 z-10">
          <div className="flex items-center gap-1 min-w-0 flex-nowrap">
            <span className="text-xs sm:text-sm font-black text-white truncate min-w-0">
              {p.name || t('s2.ludoGame.fallbackUser')}
            </span>
            {isMe && !isResigned ? (
              <span className="hidden sm:inline text-[10px] text-amber-300 font-black shrink-0">
                {t('s2.ludoGame.youParen', { defaultValue: '(أنت)' })}
              </span>
            ) : null}
            {teamKey && !isResigned ? (
              <span
                className={`text-[8.5px] sm:text-[9px] font-black px-1 sm:px-1.5 py-0.5 rounded-full shrink-0 ${
                  teamKey === 'A' ? 'bg-cyan-500/25 text-cyan-200' : 'bg-violet-500/25 text-violet-200'
                }`}
              >
                {teamKey}
              </span>
            ) : null}
            {renderProgressDots(finishedCount, colorHex, 'w-1.5 h-1.5 sm:w-2 sm:h-2')}
            {activeVariant === 'flash' && !isResigned ? (
              <span
                data-testid="arcade-ludo-dock-lane-status"
                className={`inline-flex items-center gap-0.5 rounded-full px-1 sm:px-1.5 py-0.5 text-[8.5px] sm:text-[9px] font-black shrink-0 ${
                  laneLocked
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                    : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                }`}
              >
                {laneLocked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                <span>
                  {laneLocked
                    ? t('phase10.ludo.laneLockedShort', { defaultValue: 'مقفل' })
                    : t('phase10.ludo.laneUnlockedShort', { defaultValue: 'مفتوح' })}
                </span>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1 mt-0.5 min-w-0">
            {isHelpingTeammate && isMyTurn && controlledPlayer ? (
              <span
                data-testid="arcade-ludo-teammate-help-badge"
                className="rounded-full bg-cyan-500/25 border border-cyan-300/45 px-1.5 py-0.5 text-[8.5px] sm:text-[9px] font-black text-cyan-100 shrink-0"
              >
                {t('phase10.ludo.teammateHelpBadge', {
                  name: controlledPlayer.name || '',
                  defaultValue: `مساعدة ${controlledPlayer.name || ''}`,
                })}
              </span>
            ) : null}
            <span
              className={`text-[10px] sm:text-[11px] font-bold leading-tight truncate ${
                needsPiecePick
                  ? 'text-amber-300'
                  : isMyTurn
                    ? 'text-emerald-200'
                    : 'text-white/65'
              }`}
            >
              {turnStatusText}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 z-20">
          {isJoinedActive && !isResigned ? (
            <LudoEmojiPickerButton
              players={activePlayers}
              viewerUserId={user?.id}
              maxPlayers={activeSession?.max_players || 4}
              initialTargetUserId={emojiPickerTarget}
              open={emojiPickerOpen}
              onOpenChange={setEmojiPickerOpen}
              onSendEmoji={handleSendEmoji}
              compact
              popoverPlacement="top"
            />
          ) : null}

          {showDiceControl ? (
            <button
              type="button"
              data-testid={
                isCurrentTurn && isMe && isJoinedActive && !isResigned ? 'arcade-ludo-roll-btn' : undefined
              }
              disabled={!canRoll}
              onClick={canRoll ? () => void executeRollDice(false) : undefined}
              aria-label={canRoll ? t('s2.ludoGame.rollDiceAria') : `Dice ${displayRoll || ''}`}
              title={canRoll ? t('s2.ludoGame.rollDiceAria') : undefined}
              className={`relative shrink-0 w-14 h-14 rounded-2xl flex items-center justify-center border-b-4 border-e-2 transition ${
                canRoll
                  ? 'cursor-pointer ring-2 ring-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.5)] hover:scale-105 active:scale-95'
                  : needsPiecePick
                    ? 'cursor-default ring-2 ring-emerald-400/75 opacity-95'
                    : 'cursor-default opacity-70'
              } ${isCurrentTurn && rolling ? 'animate-spin' : ''}`}
              style={{
                background: 'linear-gradient(135deg, #ffffff, #e2e8f0)',
                borderColor: colorHex,
              }}
            >
              {renderDiceDots(displayRoll, colorHex, 'w-2 h-2')}
              {canRoll ? (
                <span className="absolute -top-1 -end-1 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-900 animate-pulse" />
              ) : null}
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  const renderSpecialEventBanner = () => {
    if (!specialEvent) return null;
    const toneClass =
      specialEvent === 'unlock'
        ? 'bg-amber-500/95 text-slate-950 border-amber-200'
        : specialEvent === 'capture'
          ? 'bg-rose-600/95 text-white border-rose-300'
          : specialEvent === 'finish'
            ? 'bg-emerald-600/95 text-white border-emerald-300'
            : 'bg-slate-800/95 text-white border-slate-400';

    const label =
      specialEvent === 'unlock'
        ? t('phase10.ludo.laneUnlockToast', { defaultValue: 'انفتح مسار النهاية! انطلق نحو المركز!' })
        : specialEvent === 'capture'
          ? t('phase10.ludo.captureToast', { defaultValue: 'خطف رائع! عادت قطعة الخصم للقاعدة' })
          : specialEvent === 'finish'
            ? t('phase10.ludo.pieceFinishedToast', { defaultValue: 'وصلت قطعة للمركز! ارمِ النرد مجدداً!' })
            : specialEvent === 'tripleSix'
              ? t('phase10.ludo.tripleSixToast', { defaultValue: 'ثلاث ستات متتالية — انتقل الدور!' })
              : t('phase10.ludo.noMovesToast', { defaultValue: 'لا توجد حركة متاحة — انتقل الدور' });

    return (
      <div className="pointer-events-none absolute bottom-2 inset-x-3 z-20 flex justify-center">
        <div className={`rounded-xl px-3 py-1 font-black text-xs border shadow-lg text-center ${toneClass}`}>
          {label}
        </div>
      </div>
    );
  };

  const renderActiveStage = () => {
    const isPlaying = activeSession?.status === 'playing';
    const dockFocusPlayer = isPlaying
      ? myPlayer || turnPlayer || activePlayers[0] || null
      : null;
    const topBarPlayers = dockFocusPlayer
      ? activePlayers.filter((p) => String(p.user_id) !== String(dockFocusPlayer.user_id))
      : activePlayers;
    const opponentsGridClass =
      topBarPlayers.length <= 1
        ? 'grid grid-cols-1 gap-1.5'
        : topBarPlayers.length === 2
          ? 'grid grid-cols-2 gap-1.5'
          : 'grid grid-cols-3 gap-1.5';
    const showStageBackButton = Boolean(activeView !== 'hub' && activeView !== 'game-hub');

    const totalCaptures = activePlayers.reduce((sum, pl) => sum + Number(pl.captures_count || 0), 0);
    const totalFinished = activePlayers.reduce((sum, pl) => sum + getFinishedCount(pl), 0);

    return (
      <div
        ref={stageContainerRef}
        data-testid="arcade-ludo-stage"
        className={
          lockedViewport
            ? 'relative flex-1 min-h-0 rounded-2xl sm:rounded-3xl bg-slate-900/90 border border-rose-400/30 p-2 sm:p-3 flex flex-col gap-1.5 shadow-2xl overflow-hidden'
            : 'relative rounded-3xl bg-slate-900/90 border border-rose-400/30 p-3 sm:p-4 flex flex-col gap-3 shadow-2xl'
        }
      >
        {activeSession ? (
          <>
            {/* Parabolic Flying Emoji Overlay spanning across player cards & board */}
            <LudoEmojiStage
              effects={emojiEffects}
              anchorRefs={playerCardRefs}
              stageRef={stageContainerRef}
            />

            {/* Zone 1: Compact Stage Header */}
            <div
              data-testid="arcade-ludo-stage-header"
              className="shrink-0 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                {showStageBackButton ? (
                  <button
                    type="button"
                    data-testid="arcade-ludo-back-to-modes"
                    onClick={() => setActiveView?.('game-hub')}
                    className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 px-2 py-1 text-[11px] font-black text-white transition shrink-0"
                  >
                    {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                    <span className="hidden xs:inline sm:inline">
                      {t('phase10.arcade.backToModes', { defaultValue: 'كل الأوضاع' })}
                    </span>
                  </button>
                ) : null}

                <LudoGameIcon size={24} live={isPlaying} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 min-w-0 flex-wrap">
                    <span className="text-xs sm:text-sm font-black text-white truncate">
                      {activeSession.mode === 'friends'
                        ? t('phase10.arcade.friendsMode', { defaultValue: 'وضع الأصدقاء' })
                        : t('phase10.arcade.publicMode', { defaultValue: 'الوضع العام' })}
                    </span>
                    <span
                      data-testid="arcade-ludo-variant-badge"
                      className={`rounded-full border px-1.5 py-0.5 text-[9px] font-black shrink-0 ${
                        activeVariant === 'flash'
                          ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                          : 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                      }`}
                    >
                      {activeVariant === 'flash'
                        ? `⚡ ${t('phase10.ludo.flashBadge', { defaultValue: 'فلاش' })}`
                        : t('phase10.ludo.classicBadge', { defaultValue: 'كلاسيك' })}
                    </span>
                    {isTeamMode ? (
                      <span className="rounded-full bg-cyan-500/20 border border-cyan-400/35 px-1.5 py-0.5 text-[9px] font-black text-cyan-200 shrink-0">
                        {t('phase10.arcade.ludoTeamModeBadge', { defaultValue: '٢ ضد ٢' })}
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
                    data-testid="arcade-ludo-resign-btn"
                    disabled={busyAction}
                    onClick={() => void handleResignSession()}
                    className="py-1 px-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 font-bold text-[11px] transition inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Flag className="w-3.5 h-3.5 shrink-0" />
                    <span>{String(t('s2.ludoGame.resignGame')).replace(/^\s*🚪\s*/u, '')}</span>
                  </button>
                ) : null}

                {!isJoinedActive && activeSession.status !== 'finished' ? (
                  <button
                    type="button"
                    data-testid="arcade-ludo-dismiss-stage-btn"
                    onClick={() => handleDismissStage(activeSession.id)}
                    aria-label={t('phase10.arcade.closeResultBtn', { defaultValue: 'إغلاق النتيجة' })}
                    className="w-7 h-7 rounded-full bg-white/10 hover:bg-rose-500/30 border border-white/15 flex items-center justify-center text-white/80 hover:text-white transition shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            </div>

            {/* Zone 2: Horizontal Opponents Strip (single compact row for 1-3 opponents) */}
            {topBarPlayers.length > 0 ? (
              <div data-testid="arcade-ludo-opponents-bar" className={`shrink-0 ${opponentsGridClass}`}>
                {topBarPlayers.map((pl) => renderOpponentTile(pl, topBarPlayers.length >= 3))}
              </div>
            ) : null}

            {/* Zone 3: Responsive Fluid Square Pure-SVG Ludo Board */}
            <div
              data-testid="arcade-ludo-board-frame"
              className={
                lockedViewport
                  ? 'flex-1 min-h-0 rounded-2xl bg-slate-950/95 p-1 sm:p-1.5 border border-rose-400/20 flex items-center justify-center overflow-hidden'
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
                    <LudoBoardSvg
                      players={activePlayers}
                      viewerUserId={user?.id}
                      maxPlayers={activeSession.max_players || 4}
                      teamMode={isTeamMode}
                      gameVariant={activeVariant}
                      currentTurnUserId={activeSession.current_turn_user_id}
                      controlledUserId={controlledPlayer?.user_id || null}
                      isPlaying={isPlaying}
                      movablePieces={movablePieces}
                      selectedPiece={selectedPiece}
                      lastRoll={effectivePendingRoll}
                      animatingCoords={animatingCoords}
                      bumpEffect={bumpEffect}
                      unlockEffect={unlockEffect}
                      sixFlash={sixFlash}
                      onPieceClick={(pieceNum) => void executeMovePiece(pieceNum, false)}
                    />
                    {renderSpecialEventBanner()}
                  </div>
                </div>
              ) : (
                <div className="relative w-full max-w-[520px] aspect-square">
                  <LudoBoardSvg
                    players={activePlayers}
                    viewerUserId={user?.id}
                    maxPlayers={activeSession.max_players || 4}
                    teamMode={isTeamMode}
                    gameVariant={activeVariant}
                    currentTurnUserId={activeSession.current_turn_user_id}
                    controlledUserId={controlledPlayer?.user_id || null}
                    isPlaying={isPlaying}
                    movablePieces={movablePieces}
                    selectedPiece={selectedPiece}
                    lastRoll={effectivePendingRoll}
                    animatingCoords={animatingCoords}
                    bumpEffect={bumpEffect}
                    unlockEffect={unlockEffect}
                    sixFlash={sixFlash}
                    onPieceClick={(pieceNum) => void executeMovePiece(pieceNum, false)}
                  />
                  {renderSpecialEventBanner()}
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
                    data-testid="arcade-ludo-prestart-countdown"
                    role="status"
                    className="rounded-xl bg-emerald-500/20 border border-emerald-400/45 px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-[11px] font-black text-emerald-200"
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                    <span>
                      {t('phase10.ludo.preStartCountdown', {
                        sec: Math.max(1, countdownSec),
                        defaultValue: `اكتمل العدد! تبدأ المباراة خلال ${Math.max(1, countdownSec)} ث...`,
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
                        onClick={() => void handleCopyInviteLink()}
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

                {isTeamMode && isCreatorActive && activePlayers.length >= 2 ? (
                  <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/25 px-2.5 py-1.5 space-y-1">
                    <div className="text-[10px] font-bold text-cyan-200">
                      {t('phase10.ludo.swapTeamsHint', { defaultValue: 'اضغط على لاعب لتبديل الفريق A / B' })}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {activePlayers.map((pl) => {
                        const tKey = getEffectiveTeam(pl);
                        return (
                          <button
                            key={pl.user_id}
                            type="button"
                            disabled={savingTeams}
                            onClick={() => void handleSwapPlayerTeam(pl)}
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-black border transition ${
                              tKey === 'A'
                                ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-100'
                                : 'bg-violet-500/20 border-violet-400/40 text-violet-100'
                            }`}
                          >
                            {pl.name || t('s2.ludoGame.fallbackUser')} · {tKey}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-1.5">
                  {!isJoinedActive && activePlayers.length < activeSession.max_players ? (
                    <button
                      type="button"
                      onClick={() => void handleJoinSession(activeSession.id)}
                      disabled={busyAction}
                      className="flex-1 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-xs transition disabled:opacity-50"
                    >
                      {t('s2.ludoGame.joinWithCost', {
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
                      {t('s2.ludoGame.leaveAndRefund')}
                    </button>
                  ) : null}

                  {activeSession.mode === 'friends' &&
                  isCreatorActive &&
                  activePlayers.length >= (isTeamMode ? 4 : 2) ? (
                    <button
                      type="button"
                      data-testid="arcade-ludo-start-btn"
                      onClick={() => void handleManualStart()}
                      disabled={busyAction}
                      className="flex-1 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs"
                    >
                      {t('phase10.arcade.ludoStartBtn', { defaultValue: t('s2.ludoGame.startLudo') })}
                    </button>
                  ) : activeSession.mode === 'public' ? (
                    <div className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/15 border border-rose-400/30 px-2.5 py-1.5 text-[10px] font-bold text-rose-200">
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
                      data-testid="arcade-ludo-cancel-btn"
                      onClick={() => setConfirmCancel(true)}
                      className="w-full py-1 rounded-xl text-[11px] font-bold text-rose-300 hover:bg-rose-500/15 inline-flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{String(t('s2.ludoGame.cancelGame')).replace(/^\s*🚫\s*/u, '')}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl bg-rose-500/15 border border-rose-400/30 p-1">
                      <button
                        type="button"
                        data-testid="arcade-ludo-confirm-cancel-btn"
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
                data-testid="arcade-ludo-result-box"
                className="shrink-0 space-y-2 pt-1.5 border-t border-white/10"
              >
                {isTeamMode && activeSession.winner_team ? (
                  <div className="rounded-2xl bg-amber-500/20 border border-amber-400/50 p-2.5 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="flex items-center -space-x-2 shrink-0">
                        {winningTeamPlayers.map((pl) => (
                          <img
                            key={pl.user_id}
                            src={pl.avatar_url || FALLBACK_AVATAR}
                            alt={pl.name}
                            className="w-9 h-9 rounded-full border-2 border-amber-300 object-cover"
                          />
                        ))}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-amber-300">
                          🏆{' '}
                          {t('phase10.ludo.teamWinsBanner', {
                            team: activeSession.winner_team,
                            defaultValue: `فاز الفريق ${activeSession.winner_team}!`,
                          })}
                        </div>
                        <div className="text-xs font-black text-white truncate">
                          {winningTeamPlayers.map((pl) => pl.name).join(' & ')}
                        </div>
                      </div>
                    </div>
                    <div className="text-xs sm:text-sm font-black text-amber-200 shrink-0" dir="ltr">
                      {t('phase10.ludo.eachTeammatePrize', {
                        amount: Number(activeSession.winner_coins || 0).toLocaleString(),
                        defaultValue: `+${Number(activeSession.winner_coins || 0).toLocaleString()} 🪙`,
                      })}
                    </div>
                  </div>
                ) : activeWinner ? (
                  <div className="rounded-2xl bg-amber-500/20 border border-amber-400/50 p-2.5 flex items-center gap-2.5">
                    <img
                      src={activeWinner.avatar_url || FALLBACK_AVATAR}
                      alt={activeWinner.name}
                      className="w-10 h-10 rounded-full border-2 border-amber-300 object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-bold text-amber-300">🏆 {t('s2.ludoGame.winnerTitle')}</div>
                      <div className="text-xs sm:text-sm font-black text-white truncate">{activeWinner.name}</div>
                    </div>
                    <div className="text-sm sm:text-base font-black text-amber-200 shrink-0" dir="ltr">
                      +{Number(activeSession.winner_coins || 0).toLocaleString()} 🪙
                    </div>
                  </div>
                ) : null}

                <div className="flex items-center justify-center gap-3 text-[10px] font-bold text-white/75">
                  <span>
                    {t('phase10.ludo.finishedStat', { defaultValue: 'وصلت للمركز' })}: <strong className="text-amber-300" dir="ltr">{totalFinished}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    {t('phase10.ludo.capturesStat', { defaultValue: 'عمليات الخطف' })}: <strong className="text-rose-300" dir="ltr">{totalCaptures}</strong>
                  </span>
                </div>

                {activeSession.rematch_session?.status === 'waiting' ? (
                  <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 text-center">
                    {t('phase10.ludo.rematchReadyBanner', {
                      count: Number(activeSession.rematch_session.player_count || 0),
                      max: Number(activeSession.rematch_session.max_players || activeSession.max_players),
                      defaultValue: `طلب إعادة نفس الجولة متاح (${Number(activeSession.rematch_session.player_count || 0)}/${Number(activeSession.rematch_session.max_players || activeSession.max_players)})`,
                    })}
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="arcade-ludo-rematch-btn"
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
                        ? t('phase10.ludo.acceptRematch', {
                            count: Number(activeSession.rematch_session.player_count || 0),
                            max: Number(activeSession.rematch_session.max_players || activeSession.max_players),
                            defaultValue: `قبول إعادة الجولة (${Number(activeSession.rematch_session.player_count || 0)}/${Number(activeSession.rematch_session.max_players || activeSession.max_players)})`,
                          })
                        : t('phase10.ludo.rematchSameGroup', {
                            defaultValue: 'إعادة مع نفس المجموعة',
                          })}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="arcade-ludo-close-stage-btn"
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
              <LudoBoardSvg players={EMPTY_ARRAY} compact />
            </div>
            <div className="text-sm font-black text-white">
              {t('phase10.arcade.noFocusedRound', { defaultValue: 'اختر جولة مفتوحة أو افتح جولة جديدة الآن!' })}
            </div>
            <button
              type="button"
              onClick={() => openCreateView(activeView === 'friends' ? 'friends' : 'public')}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-rose-500 hover:bg-rose-400 text-white px-4 py-2 text-xs font-black transition active:scale-95"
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
              : 'bg-rose-500 hover:bg-rose-400 text-white'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('phase10.arcade.tabCreate', { defaultValue: 'جولة جديدة' })}</span>
        </button>
      </div>

      {loadingLobby ? (
        <div className="py-10 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-rose-400" />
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
            const isFlash = round.game_variant === 'flash';
            return (
              <div
                key={round.id}
                data-testid="arcade-ludo-round-card"
                onClick={() => focusSession(round.id)}
                className={`cursor-pointer rounded-2xl border p-3.5 transition flex flex-col justify-between gap-3 ${
                  selected
                    ? 'bg-rose-500/15 border-rose-400/60 shadow-[0_0_24px_rgba(244,63,94,0.2)]'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <LudoGameIcon size={38} live={round.status === 'playing'} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 min-w-0 flex-wrap">
                        <span className="text-xs font-black text-white truncate">
                          {round.creator_name || t('s2.ludoGame.fallbackUser')}
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-black shrink-0 ${
                            isFlash
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-rose-500/20 text-rose-200'
                          }`}
                        >
                          {isFlash
                            ? `⚡ ${t('phase10.ludo.flashBadge', { defaultValue: 'فلاش' })}`
                            : t('phase10.ludo.classicBadge', { defaultValue: 'كلاسيك' })}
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
                      className="flex-1 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-xs transition"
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
            data-game="ludo"
            className="rounded-3xl bg-gradient-to-b from-rose-950/85 via-indigo-950/90 to-slate-950/95 border border-rose-400/40 p-3.5 sm:p-5 space-y-4 shadow-2xl"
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
                  <LudoGameIcon size={32} live />
                  <div className="text-sm sm:text-base font-black text-white truncate">
                    {t('phase10.arcade.ludoGameTitle', { defaultValue: 'لعبة لودو' })}
                  </div>
                </div>
              </div>
              <p className="text-[11px] font-semibold text-rose-100/85 leading-relaxed">
                {t('phase10.arcade.ludoSubtitle', {
                  defaultValue: 'العب لودو الكلاسيكية أو السريعة (فلاش) في الوضع العام أو مع الأصدقاء — أدوار ١٥ ثانية، قفل الخطف وفرق ٢ ضد ٢.',
                })}
              </p>
            </div>

            <div data-testid="arcade-ludo-mode-hub" className="grid grid-cols-2 sm:grid-cols-5 gap-2">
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
              data-testid="arcade-ludo-hub-public-rounds"
              className="rounded-2xl bg-rose-500/10 border border-rose-400/25 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black text-rose-200">
                  <Zap className="w-3.5 h-3.5 text-rose-400" />
                  <span>
                    {t('phase10.arcade.hubOpenPublicTitle', {
                      defaultValue: 'جولات عامة مفتوحة للانضمام الآن',
                    })}
                  </span>
                  <span className="rounded-full bg-rose-400/20 px-2 py-0.5 text-[10px] font-black text-rose-200" dir="ltr">
                    {openPublicRounds.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setModeTab?.('public');
                    setActiveView?.('public');
                  }}
                  className="text-[11px] font-bold text-rose-300 hover:text-rose-200"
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
                  const isFlash = round.game_variant === 'flash';
                  return (
                    <div
                      key={round.id}
                      className="rounded-2xl bg-slate-900/85 border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <LudoGameIcon size={32} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-xs font-black text-white truncate">
                              {round.creator_name || t('s2.ludoGame.fallbackUser')}
                            </span>
                            {isFlash ? (
                              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black text-amber-200 shrink-0">
                                ⚡
                              </span>
                            ) : null}
                            {round.team_mode ? (
                              <span className="rounded-full bg-cyan-500/20 px-1 py-0.5 text-[9px] font-black text-cyan-200 shrink-0">
                                2v2
                              </span>
                            ) : null}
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
                        className="shrink-0 rounded-xl bg-rose-500 hover:bg-rose-400 text-white px-3 py-1.5 text-xs font-black transition active:scale-95 disabled:opacity-50"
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
                data-testid="arcade-ludo-back-to-modes"
                onClick={() => setActiveView?.('game-hub')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-black text-white transition shrink-0"
              >
                {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                <span>{t('phase10.arcade.backToModes', { defaultValue: 'كل الأوضاع' })}</span>
              </button>

              <div className="text-xs sm:text-sm font-black text-rose-200 truncate">{activeViewTitle}</div>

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
              data-testid="arcade-ludo-create-view"
              className="rounded-3xl bg-slate-900/95 border border-rose-400/35 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-5 items-center shadow-2xl"
            >
              <div className="flex flex-col items-center justify-center rounded-2xl bg-gradient-to-b from-rose-500/10 to-transparent p-3 border border-white/10">
                <div className="w-48 max-w-full">
                  <LudoBoardSvg
                    players={EMPTY_ARRAY}
                    compact
                    gameVariant={createVariant}
                    teamMode={createMaxPlayers === 4 && createTeamMode}
                  />
                </div>
                <div className="mt-2.5 text-xs font-black text-amber-300" dir="ltr">
                  {t('s2.ludoGame.prizeLabel')}: 🪙 {createPreviewPot.toLocaleString()}
                </div>
              </div>

              <div className="space-y-3.5">
                <h2 className="text-base font-black text-white">
                  {createMode === 'friends'
                    ? t('phase10.arcade.setupFriendsTitle', { defaultValue: 'إعداد جولة أصدقاء خاصة' })
                    : t('phase10.arcade.setupPublicTitle', { defaultValue: 'إعداد جولة عامة جديدة' })}
                </h2>

                {/* Variant Selector: Classic vs Flash */}
                <div>
                  <div className="text-xs font-bold text-white/75 mb-1.5">
                    {t('phase10.ludo.variantLabel', { defaultValue: 'نمط اللعبة' })}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="arcade-ludo-variant-classic"
                      onClick={() => setCreateVariant('classic')}
                      className={`py-2 px-3 rounded-xl font-black text-xs transition flex items-center justify-center gap-1.5 ${
                        createVariant === 'classic'
                          ? 'bg-rose-500 text-white shadow-md'
                          : 'bg-white/10 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>{t('phase10.ludo.classicName', { defaultValue: 'كلاسيك' })}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="arcade-ludo-variant-flash"
                      onClick={() => setCreateVariant('flash')}
                      className={`py-2 px-3 rounded-xl font-black text-xs transition flex items-center justify-center gap-1.5 ${
                        createVariant === 'flash'
                          ? 'bg-amber-400 text-slate-950 shadow-md'
                          : 'bg-white/10 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>{t('phase10.ludo.flashName', { defaultValue: 'فلاش السريع' })}</span>
                    </button>
                  </div>
                  <p className="mt-1.5 rounded-xl bg-white/5 border border-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white/75 leading-relaxed">
                    {createVariant === 'flash'
                      ? t('phase10.ludo.flashShortDesc', {
                          defaultValue:
                            'قطعة واحدة على اللوحة • اخطف خصماً لفتح مسار النهاية • الفوز بقطعتين (٤ في ٢ ضد ٢)',
                        })
                      : t('phase10.ludo.classicShortDesc', {
                          defaultValue:
                            '٤ قطع في القاعدة • مسار النهاية مفتوح • الفوز بـ ٤ قطع (٨ في ٢ ضد ٢)',
                        })}
                  </p>
                </div>

                {/* Public / Friends Mode */}
                <div>
                  <div className="text-xs font-bold text-white/75 mb-1.5">
                    {t('phase10.arcade.roundTypeLabel', { defaultValue: 'نوع الجولة' })}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="arcade-ludo-create-mode-public"
                      onClick={() => setCreateMode('public')}
                      className={`py-2 px-3 rounded-xl font-black text-xs transition flex items-center justify-center gap-1.5 ${
                        createMode === 'public'
                          ? 'bg-rose-500 text-white shadow-md'
                          : 'bg-white/10 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{t('phase10.arcade.publicMode', { defaultValue: 'الوضع العام' })}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="arcade-ludo-create-mode-friends"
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

                {/* Player Count: 2, 3, 4 */}
                <div>
                  <div className="text-xs font-bold text-white/75 mb-1.5">{t('s2.ludoGame.numberOfPlayers')}</div>
                  <div className="grid grid-cols-3 gap-2">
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
                            ? 'bg-rose-500 text-white'
                            : 'bg-white/10 text-white/80 hover:bg-white/20'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Team 2v2 Toggle (enabled when 4 players in BOTH Classic & Flash!) */}
                <div>
                  <div className="text-xs font-bold text-white/75 mb-1.5">{t('s2.ludoGame.modeLabel')}</div>
                  <button
                    type="button"
                    data-testid="arcade-ludo-team-mode-btn"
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
                    {createTeamMode ? t('s2.ludoGame.team2v2On') : t('s2.ludoGame.team2v2Off')}
                  </button>
                  {createMaxPlayers !== 4 ? (
                    <div className="text-[10px] text-white/45 mt-1">{t('s2.ludoGame.teamModeFourOnly')}</div>
                  ) : null}
                </div>

                {/* All 6 Entry Stakes */}
                <div>
                  <div className="text-xs font-bold text-white/75 mb-1.5">{t('s2.ludoGame.entryCostLabel')}</div>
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
                  data-testid="arcade-ludo-create-submit"
                  onClick={() => void handleCreateSession()}
                  disabled={creating || !user?.id}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-400 text-slate-950 font-black text-sm shadow-lg hover:brightness-105 disabled:opacity-50"
                >
                  {creating ? (
                    <Loader2 className="w-5 h-5 animate-spin mx-auto" />
                  ) : (
                    t('phase10.arcade.ludoCreateBtn', { defaultValue: t('s2.ludoGame.createLudoGame') })
                  )}
                </button>
              </div>
            </section>
          ) : null}

          {activeView === 'quick' ? (
            <section
              data-testid="arcade-ludo-quick-join-bar"
              className="rounded-3xl bg-slate-900/90 border border-rose-400/30 p-4 sm:p-5 space-y-4 shadow-2xl"
            >
              <div className="space-y-1">
                <div className="text-base font-black text-amber-200 flex items-center gap-2">
                  <Shuffle className="w-4 h-4 text-rose-400" />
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

              <div>
                <div className="text-xs font-bold text-white/75 mb-1.5">
                  {t('phase10.ludo.variantFilterLabel', { defaultValue: 'نمط الطاولة' })}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: null, testId: 'arcade-ludo-quick-variant-any', label: t('phase10.ludo.anyVariant', { defaultValue: 'كل الأنماط' }) },
                    { id: 'classic', testId: 'arcade-ludo-quick-variant-classic', label: t('phase10.ludo.classicName', { defaultValue: 'كلاسيك' }) },
                    { id: 'flash', testId: 'arcade-ludo-quick-variant-flash', label: t('phase10.ludo.flashName', { defaultValue: 'فلاش السريع' }) },
                  ].map((opt) => (
                    <button
                      key={String(opt.id)}
                      type="button"
                      data-testid={opt.testId}
                      onClick={() => setQuickVariant(opt.id)}
                      className={`py-2 px-2 rounded-xl text-xs font-black transition ${
                        quickVariant === opt.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/10 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                data-testid="arcade-ludo-quick-join-btn"
                onClick={() => void handleQuickRandomJoin()}
                disabled={quickJoining || !user?.id}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-400 text-slate-950 text-sm font-black transition active:scale-95 disabled:opacity-50 inline-flex items-center justify-center gap-2"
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
                {t('phase10.arcade.ludoInviteTitle', { defaultValue: 'دعوة الأصدقاء للعبة لودو' })}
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
