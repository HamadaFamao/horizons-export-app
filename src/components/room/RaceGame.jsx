import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabaseClient';
import {
  Loader2,
  X,
  Settings,
  Volume2,
  VolumeX,
  Trash2,
  Minimize2,
  Trophy,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import RaceBoardSvg, {
  getLadderPathPoints,
  getSnakePathPoints,
} from '@/components/games/RaceBoardSvg';
import RaceGameIcon from '@/components/games/RaceGameIcon';
import ArcadeLeaderboardPanel from '@/components/games/ArcadeLeaderboardPanel';

const FALLBACK_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="64" fill="#f1f5f9"/><circle cx="64" cy="52" r="22" fill="#cbd5e1"/><path d="M24 112c8-22 28-34 40-34s32 12 40 34" fill="#cbd5e1"/></svg>'
  );

const MAX_PLAYERS_OPTIONS = [2, 4, 6, 8];
const ENTRY_COST_OPTIONS = [100, 200, 500, 1000, 5000, 10000];
const TRACK_LENGTH = 100;
const TURN_DURATION_SEC = 15;
const PATH_STEP_MS = 68;
const TIMER_RING_RADIUS = 15.5;
const TIMER_RING_CIRCUMFERENCE = 2 * Math.PI * TIMER_RING_RADIUS;
const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};

const DICE_DOT_POSITIONS = {
  1: [[50, 50]],
  2: [[25, 25], [75, 75]],
  3: [[25, 25], [50, 50], [75, 75]],
  4: [[25, 25], [75, 25], [25, 75], [75, 75]],
  5: [[25, 25], [75, 25], [50, 50], [25, 75], [75, 75]],
  6: [[25, 20], [75, 20], [25, 50], [75, 50], [25, 80], [75, 80]],
};

async function cleanupExistingChannel(topic) {
  const channels = supabase.getChannels?.();
  const existing = Array.isArray(channels)
    ? channels.filter(
        (ch) => ch?.subTopic === topic || ch?.topic === topic || ch?.topic === `realtime:${topic}`
      )
    : [];
  for (const ch of existing) {
    try {
      await Promise.race([
        Promise.resolve(supabase.removeChannel(ch)),
        new Promise((resolve) => setTimeout(resolve, 250)),
      ]);
    } catch {
      // ignore teardown errors when replacing stale channels
    }
  }
}

export default function RaceGame({
  staffPractice = false,
  roomJoined = true,
  open,
  onClose,
  roomId,
  user,
  canModerate,
  activeParticipants = EMPTY_ARRAY,
  participantsMap = EMPTY_OBJECT,
  userCoins = 0,
  onCoinsUpdated,
  onRaceResult,
  onSessionChange,
  initialSession = null,
  inlineStage = false,
  minimized = false,
  onMinimizeChange,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';

  const [currentSession, setCurrentSession] = useState(initialSession || null);
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [starting, setStarting] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [entryCost, setEntryCost] = useState(ENTRY_COST_OPTIONS[0]);
  const [teamMode, setTeamMode] = useState(false);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [resigning, setResigning] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [assigningTeam, setAssigningTeam] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [winner, setWinner] = useState(null);
  const [winnerCoins, setWinnerCoins] = useState(0);
  const [showResult, setShowResult] = useState(false);
  const [lastFinishedSessionId, setLastFinishedSessionId] = useState(null);
  const [rematchInfo, setRematchInfo] = useState(null);
  const [rematchBusy, setRematchBusy] = useState(false);
  const [diceAnimating, setDiceAnimating] = useState(false);
  const [diceDisplay, setDiceDisplay] = useState(null);
  const [specialEvent, setSpecialEvent] = useState(null);
  const [playersLastRoll, setPlayersLastRoll] = useState({});
  const [allDiceRolls, setAllDiceRolls] = useState({});
  const [allDiceAnimating, setAllDiceAnimating] = useState({});
  const [anyoneMoving, setAnyoneMoving] = useState(false);
  const [animatingPlayer, setAnimatingPlayer] = useState(null);
  const [animatingPositions, setAnimatingPositions] = useState({});
  const [animatingCoords, setAnimatingCoords] = useState({});
  const [turnRemainingSec, setTurnRemainingSec] = useState(null);
  const [turnPausedByResign, setTurnPausedByResign] = useState(false);
  const [soundMuted, setSoundMuted] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage?.getItem('famo_room_race_muted') === '1';
    } catch {
      return false;
    }
  });
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showRoomLb, setShowRoomLb] = useState(false);
  const [turnIntro, setTurnIntro] = useState(null);

  const audioCtxRef = useRef(null);
  const animationRef = useRef(null);
  const settleTimerRef = useRef(null);
  const diceRollDelayRef = useRef(null);
  const specialEventTimerRef = useRef(null);
  const localPathIntervalRef = useRef(null);
  const spectatorPathIntervalsRef = useRef(new Map());
  const spectatorPathSigRef = useRef(new Map());
  const diceIntervalsRef = useRef(new Map());
  const localDiceIntervalRef = useRef(null);
  const channelRef = useRef(null);
  const resultFiredRef = useRef(null);
  const snapshotReqSeqRef = useRef(0);
  const creatingRef = useRef(false);
  const snapshotLoadedSessionIdRef = useRef(null);
  const currentSessionRef = useRef(currentSession);
  currentSessionRef.current = currentSession;
  const initialSessionRef = useRef(initialSession);
  initialSessionRef.current = initialSession;
  const lastFinishedSessionIdRef = useRef(lastFinishedSessionId);
  lastFinishedSessionIdRef.current = lastFinishedSessionId;
  const showResultRef = useRef(showResult);
  showResultRef.current = showResult;
  const soundMutedRef = useRef(soundMuted);
  soundMutedRef.current = soundMuted;
  const playersRef = useRef(players);
  playersRef.current = players;
  const participantsMapRef = useRef(participantsMap);
  participantsMapRef.current = participantsMap;
  const activeParticipantsRef = useRef(activeParticipants);
  activeParticipantsRef.current = activeParticipants;
  const onSessionChangeRef = useRef(onSessionChange);
  onSessionChangeRef.current = onSessionChange;
  const onRaceResultRef = useRef(onRaceResult);
  onRaceResultRef.current = onRaceResult;
  const serverOffsetMsRef = useRef(0);
  const localTurnStartMsRef = useRef(null);
  const autoTriggeredTurnKeyRef = useRef(null);
  const previousTurnRef = useRef(null);
  const previousStatusRef = useRef(null);
  const turnIntroTimeoutRef = useRef(null);
  const disconnectedResignRef = useRef(new Set());
  const autoPlayRef = useRef(false);
  const tRef = useRef(t);
  tRef.current = t;
  const lastNotifiedSessionSigRef = useRef(undefined);
  const rollDiceRef = useRef(null);
  const resignSessionRef = useRef(null);
  const turnAutoStateRef = useRef({});

  useEffect(() => {
    setEntryCost(ENTRY_COST_OPTIONS[0]);
  }, [staffPractice]);

  const notifySessionChange = useCallback((nextSession) => {
    const normalized = nextSession || null;
    const nextSig = normalized
      ? `${normalized.id ?? ''}:${normalized.status ?? ''}:${normalized.current_turn_user_id ?? ''}:${normalized.winner_id ?? ''}`
      : 'null';
    if (lastNotifiedSessionSigRef.current === nextSig) return;
    lastNotifiedSessionSigRef.current = nextSig;
    onSessionChangeRef.current?.(normalized);
  }, []);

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
            gs.gain.setValueAtTime(0.18, tStart);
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
          gb.gain.setValueAtTime(0.35, ctx.currentTime);
          gb.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
          bass.start(ctx.currentTime);
          bass.stop(ctx.currentTime + 0.36);
          return;
        }

        if (type === 'turnStart') {
          const notes = [659, 880, 1175];
          notes.forEach((freq, index) => {
            const o2 = ctx.createOscillator();
            const g2 = ctx.createGain();
            const startAt = ctx.currentTime + index * 0.08;
            o2.connect(g2);
            g2.connect(ctx.destination);
            o2.type = 'triangle';
            o2.frequency.setValueAtTime(freq, startAt);
            g2.gain.setValueAtTime(0, startAt);
            g2.gain.linearRampToValueAtTime(0.14, startAt + 0.02);
            g2.gain.exponentialRampToValueAtTime(0.001, startAt + 0.18);
            o2.start(startAt);
            o2.stop(startAt + 0.2);
          });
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
          g.gain.setValueAtTime(0.14, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
          o.start();
          o.stop(ctx.currentTime + 0.12);
        } else if (type === 'move') {
          o.type = 'sine';
          o.frequency.setValueAtTime(520, ctx.currentTime);
          o.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.06);
          g.gain.setValueAtTime(0.12, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
          o.start();
          o.stop(ctx.currentTime + 0.08);
        } else if (type === 'ladder') {
          o.type = 'triangle';
          [400, 500, 650, 800].forEach((f, i) =>
            o.frequency.setValueAtTime(f, ctx.currentTime + i * 0.07)
          );
          g.gain.setValueAtTime(0.18, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
          o.start();
          o.stop(ctx.currentTime + 0.35);
        } else if (type === 'snake') {
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(400, ctx.currentTime);
          o.frequency.exponentialRampToValueAtTime(110, ctx.currentTime + 0.35);
          g.gain.setValueAtTime(0.16, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
          o.start();
          o.stop(ctx.currentTime + 0.4);
        }
      } catch {
        // non-fatal Web Audio failure
      }
    },
    [ensureAudioContext]
  );

  const hydratePlayerProfiles = useCallback((rows) => {
    if (!Array.isArray(rows) || !rows.length) return [];
    const fallbackById = new Map();
    const mapArg = participantsMapRef.current;
    const listArg = activeParticipantsRef.current;
    if (mapArg && typeof mapArg === 'object') {
      Object.values(mapArg).forEach((p) => {
        if (p?.user_id || p?.id) fallbackById.set(String(p.user_id || p.id), p);
      });
    }
    if (Array.isArray(listArg)) {
      listArg.forEach((p) => {
        if (p?.user_id || p?.id) fallbackById.set(String(p.user_id || p.id), p);
      });
    }
    return rows.map((p) => {
      const known = fallbackById.get(String(p.user_id));
      return {
        ...p,
        name: p.name || known?.name || known?.display_name || tRef.current('s2.raceGame.fallbackUser'),
        avatar_url: p.avatar_url || known?.avatar_url || known?.avatar || null,
      };
    });
  }, []);

  const syncRollsMap = useCallback((merged) => {
    const rollsMap = {};
    (merged || []).forEach((p) => {
      if (p.last_roll) rollsMap[p.user_id] = p.last_roll;
    });
    setPlayersLastRoll(rollsMap);
  }, []);

  const loadPlayers = useCallback(
    async (sessionId) => {
      if (!sessionId) {
        setPlayers([]);
        setPlayersLastRoll({});
        return [];
      }
      try {
        const { data: playersData, error } = await supabase
          .from('room_race_players')
          .select('*')
          .eq('session_id', sessionId)
          .is('refunded_at', null)
          .order('seat_number', { ascending: true });

        if (error || !playersData?.length) {
          setPlayers([]);
          setPlayersLastRoll({});
          return [];
        }

        const userIds = playersData.map((p) => p.user_id).filter(Boolean);
        const { data: profiles } = await supabase
          .from('v_user_profile_public')
          .select('id, name, avatar_url')
          .in('id', userIds);

        const profilesMap = new Map((profiles || []).map((pr) => [String(pr.id), pr]));
        const merged = hydratePlayerProfiles(
          playersData.map((p) => ({
            ...p,
            name: profilesMap.get(String(p.user_id))?.name || p.name || null,
            avatar_url: profilesMap.get(String(p.user_id))?.avatar_url || p.avatar_url || null,
          }))
        );
        setPlayers(merged);
        syncRollsMap(merged);
        return merged;
      } catch {
        setPlayers([]);
        setPlayersLastRoll({});
        return [];
      }
    },
    [hydratePlayerProfiles, syncRollsMap]
  );

  useEffect(() => {
    if (creatingRef.current) return;
    if (
      initialSession &&
      !showResultRef.current &&
      (!currentSessionRef.current || currentSessionRef.current.id !== initialSession.id)
    ) {
      setCurrentSession(initialSession);
      void loadPlayers(initialSession.id);
    }
  }, [initialSession, loadPlayers]);

  const loadSnapshot = useCallback(
    async ({ silent = false, forceClearResult = false } = {}) => {
      if (!roomId || !roomJoined || creatingRef.current) return;
      const seq = ++snapshotReqSeqRef.current;
      if (!silent && !currentSessionRef.current && !initialSessionRef.current) {
        setLoading(true);
      }
      try {
        const targetFinishedId = forceClearResult ? null : lastFinishedSessionIdRef.current;
        const { data, error } = await supabase.rpc('get_room_race_snapshot', {
          p_room_id: roomId,
          p_last_finished_id: targetFinishedId || null,
        });
        if (seq !== snapshotReqSeqRef.current || creatingRef.current) return;
        if (!error && data && typeof data === 'object') {
          if (data.server_time) {
            const serverMs = Date.parse(data.server_time);
            if (Number.isFinite(serverMs)) {
              serverOffsetMsRef.current = serverMs - Date.now();
            }
          }

          const nextRematch = data.rematch_session || null;
          setRematchInfo(nextRematch);

          const nextSess = data.session || null;
          const merged = hydratePlayerProfiles(Array.isArray(data.players) ? data.players : []);

          if (showResultRef.current && !forceClearResult) {
            const iAmInNext = merged.some((p) => String(p.user_id) === String(user?.id));
            if (nextSess?.status === 'playing' && iAmInNext) {
              resultFiredRef.current = null;
              setShowResult(false);
              setWinner(null);
              setWinnerCoins(0);
              setLastFinishedSessionId(null);
              lastFinishedSessionIdRef.current = null;
              setRematchInfo(null);
              snapshotLoadedSessionIdRef.current = String(nextSess.id);
              setCurrentSession(nextSess);
              notifySessionChange(nextSess);
              setPlayers(merged);
              syncRollsMap(merged);
            } else if (
              !nextRematch &&
              nextSess?.status === 'waiting' &&
              nextSess.parent_session_id &&
              String(nextSess.parent_session_id) === String(lastFinishedSessionIdRef.current)
            ) {
              setRematchInfo({
                id: nextSess.id,
                status: nextSess.status,
                entry_cost: nextSess.entry_cost,
                max_players: nextSess.max_players,
                team_mode: nextSess.team_mode,
                player_count: merged.length,
                player_ids: merged.map((p) => p.user_id),
              });
            }
            return;
          }

          snapshotLoadedSessionIdRef.current = nextSess?.id ? String(nextSess.id) : null;
          setCurrentSession(nextSess);
          notifySessionChange(nextSess);
          setPlayers(merged);
          syncRollsMap(merged);
          return;
        }
        // Safe fallback if RPC is unavailable in offline test harness
        const { data: fallbackSess } = await supabase
          .from('room_race_sessions')
          .select('*')
          .eq('room_id', roomId)
          .eq('is_staff_practice', false)
          .in('status', ['waiting', 'playing'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (seq !== snapshotReqSeqRef.current || creatingRef.current) return;
        if (showResultRef.current && !forceClearResult) return;

        setCurrentSession(fallbackSess || null);
        notifySessionChange(fallbackSess || null);
        if (fallbackSess?.id) {
          await loadPlayers(fallbackSess.id);
        } else {
          setPlayers([]);
          setPlayersLastRoll({});
        }
      } catch {
        // Degrade gracefully without freezing UI
      } finally {
        setLoading(false);
      }
    },
    [roomId, roomJoined, user?.id, hydratePlayerProfiles, loadPlayers, notifySessionChange, syncRollsMap]
  );

  const clearTimersAndIntervals = useCallback(() => {
    if (animationRef.current) {
      clearTimeout(animationRef.current);
      animationRef.current = null;
    }
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (diceRollDelayRef.current) {
      clearTimeout(diceRollDelayRef.current);
      diceRollDelayRef.current = null;
    }
    if (specialEventTimerRef.current) {
      clearTimeout(specialEventTimerRef.current);
      specialEventTimerRef.current = null;
    }
    if (turnIntroTimeoutRef.current) {
      clearTimeout(turnIntroTimeoutRef.current);
      turnIntroTimeoutRef.current = null;
    }
    if (localPathIntervalRef.current) {
      clearInterval(localPathIntervalRef.current);
      localPathIntervalRef.current = null;
    }
    if (localDiceIntervalRef.current) {
      clearInterval(localDiceIntervalRef.current);
      localDiceIntervalRef.current = null;
    }
    spectatorPathIntervalsRef.current.forEach((handle) => clearInterval(handle));
    spectatorPathIntervalsRef.current.clear();
    spectatorPathSigRef.current.clear();
    diceIntervalsRef.current.forEach((handle) => clearInterval(handle));
    diceIntervalsRef.current.clear();
  }, []);

  useEffect(() => {
    return () => {
      clearTimersAndIntervals();
      try {
        if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
          audioCtxRef.current.close();
        }
      } catch {
        // ignore close errors
      }
    };
  }, [clearTimersAndIntervals]);

  useEffect(() => {
    if (showResult) void playSound('victory');
  }, [showResult, playSound]);

  useEffect(() => {
    if (!open || currentSession?.status !== 'playing' || showResult) return;

    const currentTurn = currentSession?.current_turn_user_id
      ? String(currentSession.current_turn_user_id)
      : null;
    const previousTurn = previousTurnRef.current;
    const previousStatus = previousStatusRef.current;
    const gameJustStarted = previousStatus === 'waiting' && currentSession?.status === 'playing';
    const turnChanged = previousTurn && currentTurn && previousTurn !== currentTurn;

    if (!gameJustStarted && !turnChanged) {
      previousTurnRef.current = currentTurn;
      previousStatusRef.current = currentSession?.status || null;
      return;
    }

    const activePlayer = players.find((p) => String(p.user_id) === currentTurn);
    setTurnIntro({
      key: `${currentTurn || 'race'}_${Date.now()}`,
      title: gameJustStarted ? t('s2.raceGame.raceStarted') : t('s2.raceGame.newRound'),
      subtitle: activePlayer?.name
        ? t('s2.raceGame.playerIsUp', { name: activePlayer.name })
        : t('s2.raceGame.nextPlayerTurn'),
      color: activePlayer?.color || '#38bdf8',
    });
    void playSound('turnStart');

    if (turnIntroTimeoutRef.current) clearTimeout(turnIntroTimeoutRef.current);
    turnIntroTimeoutRef.current = setTimeout(() => setTurnIntro(null), 1800);

    previousTurnRef.current = currentTurn;
    previousStatusRef.current = currentSession?.status || null;
  }, [open, currentSession?.status, currentSession?.current_turn_user_id, players, showResult, playSound, t]);

  useEffect(() => {
    previousTurnRef.current = currentSessionRef.current?.current_turn_user_id
      ? String(currentSessionRef.current.current_turn_user_id)
      : null;
    previousStatusRef.current = currentSessionRef.current?.status || null;
  }, [currentSession?.id]);

  // Reset signature on room switch
  useEffect(() => {
    lastNotifiedSessionSigRef.current = undefined;
    snapshotLoadedSessionIdRef.current = null;
    resultFiredRef.current = null;
    setLastFinishedSessionId(null);
    lastFinishedSessionIdRef.current = null;
    setRematchInfo(null);
  }, [roomId]);

  // Initial load on open
  useEffect(() => {
    if (!open || !roomId || !roomJoined) return;
    setErrorMsg('');
    setConfirmCancel(false);
    setShowSettingsMenu(false);
    void loadSnapshot({ silent: Boolean(currentSessionRef.current || initialSessionRef.current) });
  }, [open, roomId, roomJoined, loadSnapshot]);

  // Clean reset when modal closes
  useEffect(() => {
    if (open) return;
    clearTimersAndIntervals();
    setShowSettingsMenu(false);
    setShowRoomLb(false);
    setConfirmCancel(false);
    setErrorMsg('');
    setDiceAnimating(false);
    setDiceDisplay(null);
    setSpecialEvent(null);
    setTurnIntro(null);
    setAnyoneMoving(false);
    setAnimatingPlayer(null);
    setAnimatingPositions({});
    setAnimatingCoords({});
    setTurnRemainingSec(null);
    setShowResult(false);
    showResultRef.current = false;
    setWinner(null);
    setWinnerCoins(0);
    setLastFinishedSessionId(null);
    lastFinishedSessionIdRef.current = null;
    setRematchInfo(null);
    resultFiredRef.current = null;
    if (currentSessionRef.current?.status === 'finished') {
      setCurrentSession(null);
    }
  }, [open, clearTimersAndIntervals]);

  const handleFinishedSession = useCallback(
    async (sessionRow) => {
      if (!sessionRow?.id) return;
      if (resultFiredRef.current === sessionRow.id) return;
      resultFiredRef.current = sessionRow.id;

      if (localPathIntervalRef.current) {
        clearInterval(localPathIntervalRef.current);
        localPathIntervalRef.current = null;
      }
      spectatorPathIntervalsRef.current.forEach((handle) => clearInterval(handle));
      spectatorPathIntervalsRef.current.clear();
      spectatorPathSigRef.current.clear();

      setCurrentSession(sessionRow);
      notifySessionChange(null);
      setAnyoneMoving(false);
      setAnimatingPlayer(null);
      setAnimatingPositions({});
      setAnimatingCoords({});
      setTurnRemainingSec(null);
      setLastFinishedSessionId(sessionRow.id);
      lastFinishedSessionIdRef.current = sessionRow.id;

      const ps = await loadPlayers(sessionRow.id);
      const w = ps.find((p) => String(p.user_id) === String(sessionRow.winner_id));
      if (!w) {
        setTimeout(() => void loadSnapshot({ silent: true }), 600);
        return;
      }

      setWinner(w);
      setWinnerCoins(sessionRow.winner_coins || 0);
      setShowResult(true);

      if (String(sessionRow.winner_id) === String(user?.id)) {
        onRaceResultRef.current?.({
          winnerName: w.name,
          winnerAvatar: w.avatar_url,
          winnerId: w.user_id,
          winnerCoins: sessionRow.winner_coins || 0,
          totalPlayers: ps.length,
        });
      }

      void loadSnapshot({ silent: true });
    },
    [loadPlayers, loadSnapshot, notifySessionChange, user?.id]
  );

  // Room-scoped Realtime channel (stable — never thrashes on session changes)
  useEffect(() => {
    if (!open || !roomId) return undefined;

    let cancelled = false;
    let activeChannel = null;
    const topic = `race_${roomId}`;

    (async () => {
      await cleanupExistingChannel(topic);
      if (cancelled) return;

      const channel = supabase
        .channel(topic)
        .on('broadcast', { event: 'player_move' }, ({ payload }) => {
          if (!payload) return;
          const { userId, position, pathFrom, pathTo, pathType, isDone, soundType } = payload;
          if (String(userId) === String(user?.id)) return;
          const uid = String(userId);

          const hasPath =
            Number.isFinite(Number(pathFrom)) &&
            Number.isFinite(Number(pathTo)) &&
            Number(pathFrom) !== Number(pathTo);

          if (hasPath) {
            const sig = `${pathFrom}->${pathTo}:${pathType || ''}`;
            const alreadyRunning = spectatorPathIntervalsRef.current.has(uid);
            const alreadyRanSig = spectatorPathSigRef.current.get(uid) === sig;

            if (!alreadyRunning && !alreadyRanSig) {
              spectatorPathSigRef.current.set(uid, sig);
              setAnyoneMoving(true);
              setAnimatingPlayer(userId);
              if (soundType) void playSound(soundType);

              const resolvedType =
                pathType || (Number(pathTo) > Number(pathFrom) ? 'ladder' : 'snake');
              const pts =
                resolvedType === 'snake'
                  ? getSnakePathPoints(Number(pathFrom), Number(pathTo), 14)
                  : getLadderPathPoints(Number(pathFrom), Number(pathTo), 10);

              let ptIdx = 0;
              if (pts.length > 0) {
                setAnimatingCoords((prev) => ({ ...prev, [userId]: pts[0] }));
              }
              const handle = setInterval(() => {
                ptIdx += 1;
                if (ptIdx < pts.length) {
                  setAnimatingCoords((prev) => ({ ...prev, [userId]: pts[ptIdx] }));
                } else {
                  clearInterval(handle);
                  spectatorPathIntervalsRef.current.delete(uid);
                  spectatorPathSigRef.current.delete(uid);
                  setAnimatingCoords((prev) => {
                    const next = { ...prev };
                    delete next[userId];
                    return next;
                  });
                  setAnimatingPositions((prev) => {
                    const next = { ...prev };
                    delete next[userId];
                    return next;
                  });
                  setPlayers((prev) =>
                    prev.map((p) =>
                      String(p.user_id) === uid
                        ? { ...p, position: Number(position || pathTo) }
                        : p
                    )
                  );
                  setAnimatingPlayer(null);
                  setAnyoneMoving(false);
                }
              }, PATH_STEP_MS);
              spectatorPathIntervalsRef.current.set(uid, handle);
            } else if (isDone && !alreadyRunning) {
              spectatorPathSigRef.current.delete(uid);
              setAnyoneMoving(false);
              setAnimatingPlayer(null);
              setAnimatingCoords((prev) => {
                const next = { ...prev };
                delete next[userId];
                return next;
              });
              setAnimatingPositions((prev) => {
                const next = { ...prev };
                delete next[userId];
                return next;
              });
              setPlayers((prev) =>
                prev.map((p) =>
                  String(p.user_id) === uid
                    ? { ...p, position: Number(position || pathTo) }
                    : p
                )
              );
            }
            return;
          }

          const existingPath = spectatorPathIntervalsRef.current.get(uid);
          if (existingPath) {
            clearInterval(existingPath);
            spectatorPathIntervalsRef.current.delete(uid);
          }
          spectatorPathSigRef.current.delete(uid);
          setAnimatingCoords((prev) => {
            if (!prev[userId]) return prev;
            const next = { ...prev };
            delete next[userId];
            return next;
          });

          setAnyoneMoving(!isDone);
          if (soundType) void playSound(soundType);
          setAnimatingPositions((prev) => {
            const current = prev[userId];
            if (!isDone && current !== undefined && Number(position) < Number(current)) {
              return prev;
            }
            return { ...prev, [userId]: Number(position || 1) };
          });
          setAnimatingPlayer(isDone ? null : userId);
          setPlayers((prev) =>
            prev.map((p) =>
              String(p.user_id) === uid
                ? !isDone && Number(position) < Number(p.position || 0)
                  ? p
                  : { ...p, position: Number(position || 0) }
                : p
            )
          );
          if (isDone) {
            setAnimatingPositions((prev) => {
              const next = { ...prev };
              delete next[userId];
              return next;
            });
          }
        })
        .on('broadcast', { event: 'dice_roll' }, ({ payload }) => {
          if (!payload) return;
          const { userId, roll, color } = payload;
          if (String(userId) === String(user?.id)) return;
          if (roll === 0) void playSound('roll');
          const prevHandle = diceIntervalsRef.current.get(userId);
          if (prevHandle) {
            clearInterval(prevHandle);
            diceIntervalsRef.current.delete(userId);
          }
          setAnimatingPlayer(userId);
          setAllDiceAnimating((prev) => ({ ...prev, [userId]: true }));
          setAllDiceRolls((prev) => ({ ...prev, [userId]: { roll: null, color } }));
          let count = 0;
          const interval = setInterval(() => {
            setAllDiceRolls((prev) => ({
              ...prev,
              [userId]: { roll: Math.floor(Math.random() * 6) + 1, color, animating: true },
            }));
            count += 1;
            if (count > 8) {
              clearInterval(interval);
              diceIntervalsRef.current.delete(userId);
              setAllDiceRolls((prev) => ({ ...prev, [userId]: { roll, color, animating: false } }));
              setAllDiceAnimating((prev) => ({ ...prev, [userId]: false }));
            }
          }, 80);
          diceIntervalsRef.current.set(userId, interval);
        })
        .on('broadcast', { event: 'rematch_created' }, ({ payload }) => {
          if (!payload) return;
          if (payload.rematch_session) {
            setRematchInfo(payload.rematch_session);
          }
          void loadSnapshot({ silent: true });
        })
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_race_sessions',
            filter: `room_id=eq.${roomId}`,
          },
          ({ new: nextSession }) => {
            if (nextSession?.id && Boolean(nextSession.is_staff_practice)) return;
            if (nextSession?.status === 'finished') {
              void handleFinishedSession(nextSession);
              return;
            }
            if (nextSession?.status === 'cancelled') {
              if (
                showResultRef.current &&
                String(nextSession.id) !== String(currentSessionRef.current?.id)
              ) {
                void loadSnapshot({ silent: true });
                return;
              }
              snapshotReqSeqRef.current += 1;
              snapshotLoadedSessionIdRef.current = null;
              setCurrentSession(null);
              notifySessionChange(null);
              setPlayers([]);
              setPlayersLastRoll({});
              setConfirmCancel(false);
              setShowSettingsMenu(false);
              setAnimatingPositions({});
              setAnimatingCoords({});
              setAnimatingPlayer(null);
              setAnyoneMoving(false);
              setTurnRemainingSec(null);
              return;
            }
            void loadSnapshot({ silent: true });
          }
        )
        .subscribe();

      if (cancelled) {
        void supabase.removeChannel(channel);
        return;
      }
      activeChannel = channel;
      channelRef.current = channel;
    })();

    return () => {
      cancelled = true;
      if (channelRef.current === activeChannel) {
        channelRef.current = null;
      }
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
      }
    };
  }, [open, roomId, user?.id, playSound, handleFinishedSession, loadSnapshot, notifySessionChange]);

  // Scoped players Realtime channel ONLY for currentSession.id
  useEffect(() => {
    if (!open || !currentSession?.id) return undefined;

    let cancelled = false;
    let playersChannel = null;
    const sessionId = currentSession.id;
    const topic = `race_players_${sessionId}`;

    if (!creatingRef.current && snapshotLoadedSessionIdRef.current !== String(sessionId)) {
      void loadPlayers(sessionId);
    }

    (async () => {
      await cleanupExistingChannel(topic);
      if (cancelled) return;

      const channel = supabase
        .channel(topic)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_race_players',
            filter: `session_id=eq.${sessionId}`,
          },
          () => {
            void loadPlayers(sessionId);
          }
        )
        .subscribe();

      if (cancelled) {
        void supabase.removeChannel(channel);
        return;
      }
      playersChannel = channel;
      if (!creatingRef.current && snapshotLoadedSessionIdRef.current !== String(sessionId)) {
        void loadPlayers(sessionId);
      }
    })();

    return () => {
      cancelled = true;
      if (playersChannel) {
        void supabase.removeChannel(playersChannel);
      }
    };
  }, [open, currentSession?.id, loadPlayers]);

  const createSession = async () => {
    if (!canModerate || !roomId || !user?.id || creating) return;
    setErrorMsg('');
    setCreating(true);
    creatingRef.current = true;
    snapshotReqSeqRef.current += 1;
    let releasedViaTimeout = false;
    try {
      const { data, error } = await supabase.rpc('create_board_game_session', {
        p_game: 'race',
        p_room_id: roomId,
        p_max_players: maxPlayers,
        p_entry_cost: entryCost,
        p_team_mode: maxPlayers === 4 && teamMode,
      });
      if (error) throw error;
      const createdSession = data && typeof data === 'object' ? data : null;
      if (!createdSession?.id) {
        throw new Error(t('s2.raceGame.errorCreateFailed'));
      }

      let initialPlayers = [];
      const canAutoJoin = Number(userCoins || 0) >= Number(createdSession.entry_cost || 0);
      if (canAutoJoin) {
        try {
          const { data: joinRes, error: joinErr } = await supabase.rpc('join_race_session', {
            p_session_id: createdSession.id,
            p_user_id: user.id,
          });
          if (!joinErr && joinRes?.success) {
            onCoinsUpdated?.();
            const loaded = await loadPlayers(createdSession.id);
            if (loaded.length > 0) {
              initialPlayers = loaded;
            } else {
              const myKnown =
                participantsMapRef.current?.[user.id] ||
                activeParticipantsRef.current?.find((p) => String(p.user_id) === String(user.id));
              initialPlayers = hydratePlayerProfiles([
                {
                  id: `local-seat-${user.id}`,
                  session_id: createdSession.id,
                  user_id: user.id,
                  seat_number: Number(joinRes.seat_number || 1),
                  position: 0,
                  color: '#f43f5e',
                  name: myKnown?.name || myKnown?.display_name || user?.name || null,
                  avatar_url: myKnown?.avatar_url || user?.avatar_url || null,
                },
              ]);
            }
          }
        } catch {
          // Best-effort creator seat auto-join; manual Join button remains available if skipped
        }
      }

      snapshotReqSeqRef.current += 1;
      snapshotLoadedSessionIdRef.current = String(createdSession.id);
      setPlayers(initialPlayers);
      syncRollsMap(initialPlayers);
      setCurrentSession(createdSession);
      notifySessionChange(createdSession);
      releasedViaTimeout = true;
      setTimeout(() => {
        creatingRef.current = false;
      }, 350);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.raceGame.errorCreateFailed'));
    } finally {
      if (!releasedViaTimeout) creatingRef.current = false;
      setCreating(false);
    }
  };

  const joinSession = async () => {
    if (!currentSession?.id || !user?.id || joining) return;
    setErrorMsg('');
    if (userCoins < currentSession.entry_cost) {
      setErrorMsg(t('s2.raceGame.needCoinsToJoin', { amount: currentSession.entry_cost }));
      return;
    }
    setJoining(true);
    try {
      const { data, error } = await supabase.rpc('join_race_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t('s2.raceGame.errorJoinFailed'));
      onCoinsUpdated?.();
      await loadPlayers(currentSession.id);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.raceGame.errorJoinFailed'));
    } finally {
      setJoining(false);
    }
  };

  const leaveSession = async () => {
    if (!currentSession?.id || !user?.id || leaving) return;
    setErrorMsg('');
    setLeaving(true);
    try {
      const { data, error } = await supabase.rpc('leave_race_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t('s2.raceGame.errorLeaveFailed'));
      onCoinsUpdated?.();
      await loadPlayers(currentSession.id);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.raceGame.errorLeaveFailed'));
    } finally {
      setLeaving(false);
    }
  };

  const resignSession = async () => {
    if (!currentSession?.id || !user?.id || resigning) return;
    setErrorMsg('');
    setResigning(true);
    try {
      const { data, error } = await supabase.rpc('resign_race_game', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t('s2.raceGame.errorResignFailed'));
      onCoinsUpdated?.();
      setShowSettingsMenu(false);
      if (data.game_ended && !data.winner_id) {
        setCurrentSession(null);
        notifySessionChange(null);
        setPlayers([]);
        setPlayersLastRoll({});
      } else {
        await loadSnapshot({ silent: true });
      }
    } catch (err) {
      setErrorMsg(err?.message || t('s2.raceGame.errorResignFailed'));
    } finally {
      setResigning(false);
    }
  };
  resignSessionRef.current = resignSession;

  const assignPlayerTeam = async (playerId, teamKey) => {
    if (!currentSession?.id || assigningTeam) return;
    setErrorMsg('');
    const nextTeamCount = players.filter((p) => p.team_key === teamKey && p.id !== playerId).length;
    if (nextTeamCount >= 2) {
      setErrorMsg(t('s2.raceGame.teamIsFull', { team: teamKey }));
      return;
    }
    setAssigningTeam(true);
    try {
      const { error } = await supabase.rpc('set_board_game_teams', {
        p_game: 'race',
        p_session_id: currentSession.id,
        p_assignments: players.map((player) => ({
          id: player.id,
          team: player.id === playerId ? teamKey : player.team_key,
        })),
      });
      if (error) throw error;
      await loadPlayers(currentSession.id);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.raceGame.errorAssignTeamFailed'));
    } finally {
      setAssigningTeam(false);
    }
  };

  const assignRandomTeams = async () => {
    if (!currentSession?.id || assigningTeam) return;
    setErrorMsg('');
    setAssigningTeam(true);
    try {
      const shuffled = [...players].sort(() => Math.random() - 0.5);
      const { error } = await supabase.rpc('set_board_game_teams', {
        p_game: 'race',
        p_session_id: currentSession.id,
        p_assignments: shuffled.map((player, index) => ({
          id: player.id,
          team: index < 2 ? 'A' : 'B',
        })),
      });
      if (error) throw error;
      await loadPlayers(currentSession.id);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.raceGame.errorSaveTeamsFailed'));
    } finally {
      setAssigningTeam(false);
    }
  };

  const startGame = async () => {
    if (!currentSession?.id || !canModerate || starting) return;
    setErrorMsg('');
    if (players.length < 2) {
      setErrorMsg(t('s2.raceGame.needMinPlayers'));
      return;
    }
    setStarting(true);
    try {
      const { data, error } = await supabase.rpc('start_board_game_session', {
        p_game: 'race',
        p_session_id: currentSession.id,
      });
      if (error) throw error;
      if (data && typeof data === 'object') {
        setCurrentSession(data);
        notifySessionChange(data);
      } else {
        await loadSnapshot({ silent: true });
      }
    } catch (err) {
      setErrorMsg(err?.message || t('s2.raceGame.errorCreateFailed'));
    } finally {
      setStarting(false);
    }
  };

  const cancelSession = async () => {
    if (!currentSession?.id || !user?.id || cancelling) return;
    setErrorMsg('');
    setCancelling(true);
    try {
      const { data, error } = await supabase.rpc('cancel_race_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error || !data?.success) {
        throw new Error(data?.error || t('s2.raceGame.errorCancelFailed'));
      }
      onCoinsUpdated?.();
      snapshotReqSeqRef.current += 1;
      snapshotLoadedSessionIdRef.current = null;
      setCurrentSession(null);
      notifySessionChange(null);
      setPlayers([]);
      setPlayersLastRoll({});
      setConfirmCancel(false);
      setShowSettingsMenu(false);
      setAnimatingPositions({});
      setAnimatingCoords({});
      setAnimatingPlayer(null);
      setAnyoneMoving(false);
      setTurnRemainingSec(null);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.raceGame.errorCancelFailed'));
    } finally {
      setCancelling(false);
    }
  };

  const handleClose = () => {
    setShowSettingsMenu(false);
    setShowRoomLb(false);
    const sid = currentSession?.id || null;
    if (
      sid &&
      currentSession?.status === 'waiting' &&
      canModerate &&
      String(currentSession.created_by) === String(user?.id) &&
      players.length <= 1 &&
      !cancelling
    ) {
      void cancelSession();
    }
    onClose?.(sid);
  };

  const handleDismissResult = () => {
    resultFiredRef.current = null;
    setShowResult(false);
    showResultRef.current = false;
    setWinner(null);
    setWinnerCoins(0);
    setSpecialEvent(null);
    setLastFinishedSessionId(null);
    lastFinishedSessionIdRef.current = null;
    setRematchInfo(null);
    setCurrentSession(null);
    setPlayers([]);
    setPlayersLastRoll({});
    notifySessionChange(null);
    void loadSnapshot({ silent: true, forceClearResult: true });
  };

  const handleRematch = async () => {
    const targetId = lastFinishedSessionIdRef.current || currentSession?.id;
    if (!targetId || rematchBusy) return;
    setErrorMsg('');
    setRematchBusy(true);
    try {
      const { data, error } = await supabase.rpc('request_room_race_rematch', {
        p_session_id: targetId,
      });
      if (error) throw error;
      if (data?.success === false) {
        throw new Error(data?.error || t('s2.raceGame.errorJoinFailed'));
      }

      onCoinsUpdated?.();
      const nextSess = data?.session || (data?.id ? data : null);
      const nextPlayers = Array.isArray(data?.players)
        ? hydratePlayerProfiles(data.players)
        : null;

      if (nextSess?.id) {
        const nextCount = nextPlayers
          ? nextPlayers.length
          : Number(rematchInfo?.player_count || 0) + 1;
        const nextIds = nextPlayers
          ? nextPlayers.map((p) => p.user_id)
          : [...(rematchInfo?.player_ids || []), user?.id].filter(Boolean);

        channelRef.current?.send({
          type: 'broadcast',
          event: 'rematch_created',
          payload: {
            parentSessionId: targetId,
            sessionId: nextSess.id,
            rematch_session: {
              id: nextSess.id,
              status: nextSess.status || 'waiting',
              entry_cost: nextSess.entry_cost,
              max_players: nextSess.max_players,
              team_mode: nextSess.team_mode,
              player_count: nextCount,
              player_ids: nextIds,
            },
          },
        });

        resultFiredRef.current = null;
        setShowResult(false);
        showResultRef.current = false;
        setWinner(null);
        setWinnerCoins(0);
        setSpecialEvent(null);
        setLastFinishedSessionId(null);
        lastFinishedSessionIdRef.current = null;
        setRematchInfo(null);
        snapshotReqSeqRef.current += 1;
        snapshotLoadedSessionIdRef.current = String(nextSess.id);
        setCurrentSession(nextSess);
        notifySessionChange(nextSess);
        if (nextPlayers) {
          setPlayers(nextPlayers);
          syncRollsMap(nextPlayers);
        } else {
          await loadPlayers(nextSess.id);
        }
      } else {
        await loadSnapshot({ silent: true, forceClearResult: true });
      }
    } catch (err) {
      const raw = String(err?.message || '');
      if (raw.includes('not_enough_coins')) {
        setErrorMsg(
          t('s2.raceGame.needCoinsToJoin', {
            amount: Number(currentSession?.entry_cost || 0).toLocaleString(),
          })
        );
      } else {
        setErrorMsg(raw || t('s2.raceGame.errorJoinFailed'));
      }
    } finally {
      setRematchBusy(false);
    }
  };

  const animateSteps = (
    playerId,
    fromPos,
    toPos,
    finalPos,
    specialEventType,
    bumpedUserIds,
    callback
  ) => {
    if (animationRef.current) clearTimeout(animationRef.current);
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    if (localPathIntervalRef.current) {
      clearInterval(localPathIntervalRef.current);
      localPathIntervalRef.current = null;
    }
    setAnimatingPlayer(playerId);
    setAnimatingCoords((prev) => {
      if (!prev[playerId]) return prev;
      const next = { ...prev };
      delete next[playerId];
      return next;
    });

    const startPos = Math.max(1, fromPos);
    setAnimatingPositions((prev) => ({ ...prev, [playerId]: startPos }));

    let currentPos = startPos;
    const STEP_MS = 260;

    const step = () => {
      if (currentPos >= toPos) {
        setAnimatingPositions((prev) => {
          const next = { ...prev, [playerId]: toPos };
          if (bumpedUserIds?.length) {
            bumpedUserIds.forEach((uid) => {
              next[uid] = 1;
            });
          }
          return next;
        });

        if (bumpedUserIds?.length) {
          setPlayers((prev) =>
            prev.map((p) => (bumpedUserIds.includes(String(p.user_id)) ? { ...p, position: 0 } : p))
          );
        }

        if (finalPos !== toPos) {
          settleTimerRef.current = setTimeout(() => {
            const resolvedType =
              specialEventType || (Number(finalPos) > Number(toPos) ? 'ladder' : 'snake');
            if (resolvedType === 'ladder') void playSound('ladder');
            else if (resolvedType === 'snake') void playSound('snake');

            const pathPoints =
              resolvedType === 'snake'
                ? getSnakePathPoints(toPos, finalPos, 14)
                : getLadderPathPoints(toPos, finalPos, 10);

            channelRef.current?.send({
              type: 'broadcast',
              event: 'player_move',
              payload: {
                userId: playerId,
                position: finalPos,
                pathFrom: toPos,
                pathTo: finalPos,
                pathType: resolvedType,
                isDone: false,
                soundType: resolvedType,
              },
            });

            let ptIdx = 0;
            if (pathPoints.length > 0) {
              setAnimatingCoords((prev) => ({ ...prev, [playerId]: pathPoints[0] }));
            }

            localPathIntervalRef.current = setInterval(() => {
              ptIdx += 1;
              if (ptIdx < pathPoints.length) {
                setAnimatingCoords((prev) => ({ ...prev, [playerId]: pathPoints[ptIdx] }));
              } else {
                clearInterval(localPathIntervalRef.current);
                localPathIntervalRef.current = null;
                setAnimatingCoords((prev) => {
                  const next = { ...prev };
                  delete next[playerId];
                  return next;
                });
                setAnimatingPositions((prev) => ({ ...prev, [playerId]: finalPos }));
                setAnimatingPlayer(null);
                channelRef.current?.send({
                  type: 'broadcast',
                  event: 'player_move',
                  payload: {
                    userId: playerId,
                    position: finalPos,
                    pathFrom: toPos,
                    pathTo: finalPos,
                    pathType: resolvedType,
                    isDone: true,
                    soundType: null,
                  },
                });
                settleTimerRef.current = setTimeout(() => callback?.(), 220);
              }
            }, PATH_STEP_MS);
          }, 320);
        } else {
          setAnimatingPlayer(null);
          channelRef.current?.send({
            type: 'broadcast',
            event: 'player_move',
            payload: { userId: playerId, position: finalPos, isDone: true, soundType: null },
          });
          settleTimerRef.current = setTimeout(() => callback?.(), 150);
        }
        return;
      }

      currentPos += 1;
      setAnimatingPositions((prev) => ({ ...prev, [playerId]: currentPos }));
      void playSound('move');
      channelRef.current?.send({
        type: 'broadcast',
        event: 'player_move',
        payload: { userId: playerId, position: currentPos, isDone: false, soundType: 'move' },
      });
      animationRef.current = setTimeout(step, STEP_MS);
    };
    step();
  };

  const rollDice = async (actorUserId = user?.id, options = {}) => {
    const { silentTurnError = false, silentActionError = false } = options;
    if (!currentSession?.id || !actorUserId) return;
    if (String(currentSession.current_turn_user_id) !== String(actorUserId)) {
      if (!silentTurnError) setErrorMsg(t('s2.raceGame.notYourTurn'));
      return;
    }
    if (rolling) return;
    setErrorMsg('');
    setRolling(true);
    setAnyoneMoving(true);
    setDiceAnimating(true);

    const actorPlayer = players.find((p) => String(p.user_id) === String(actorUserId));
    const actorColor = actorPlayer?.color || '#ffffff';
    channelRef.current?.send({
      type: 'broadcast',
      event: 'dice_roll',
      payload: { userId: actorUserId, roll: 0, color: actorColor },
    });

    if (localDiceIntervalRef.current) clearInterval(localDiceIntervalRef.current);
    let count = 0;
    localDiceIntervalRef.current = setInterval(() => {
      setDiceDisplay(Math.floor(Math.random() * 6));
      count += 1;
      if (count > 8) {
        clearInterval(localDiceIntervalRef.current);
        localDiceIntervalRef.current = null;
        setDiceAnimating(false);
      }
    }, 80);

    void playSound('roll');
    try {
      const { data, error } = await supabase.rpc('roll_race_dice', {
        p_session_id: currentSession.id,
        p_user_id: actorUserId,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t('s2.raceGame.errorRollFailed'));

      channelRef.current?.send({
        type: 'broadcast',
        event: 'dice_roll',
        payload: { userId: actorUserId, roll: data.roll, color: actorColor },
      });

      const fromPos = Math.max(1, actorPlayer?.position || 1);
      setAnimatingPositions((prev) => ({ ...prev, [actorUserId]: fromPos }));
      setAnimatingPlayer(actorUserId);
      setAllDiceRolls((prev) => ({
        ...prev,
        [actorUserId]: { roll: data.roll, color: actorColor, animating: false },
      }));

      const specialType = data.special_event?.includes('ladder')
        ? 'ladder'
        : data.special_event?.includes('snake')
          ? 'snake'
          : null;

      const bumpedIds = data.special_event?.includes('bump')
        ? players
            .filter(
              (p) => String(p.user_id) !== String(actorUserId) && p.position === data.final_position
            )
            .map((p) => String(p.user_id))
        : [];

      if (data.special_event === 'overshoot') {
        setDiceDisplay(null);
        setAnyoneMoving(false);
        setAnimatingPlayer(null);
        setSpecialEvent('overshoot');
        if (specialEventTimerRef.current) clearTimeout(specialEventTimerRef.current);
        specialEventTimerRef.current = setTimeout(() => setSpecialEvent(null), 2400);
        await loadPlayers(currentSession.id);
        const { data: sd } = await supabase
          .from('room_race_sessions')
          .select('*')
          .eq('id', currentSession.id)
          .single();
        if (sd) setCurrentSession(sd);
        return;
      }

      diceRollDelayRef.current = setTimeout(() => {
        setDiceDisplay(null);
        animateSteps(
          actorUserId,
          fromPos,
          data.new_position,
          data.final_position,
          specialType,
          bumpedIds,
          async () => {
            setAnyoneMoving(false);
            if (data.special_event) {
              setSpecialEvent(data.special_event);
              if (specialEventTimerRef.current) clearTimeout(specialEventTimerRef.current);
              specialEventTimerRef.current = setTimeout(() => setSpecialEvent(null), 2400);
            }
            onCoinsUpdated?.();
            setAnimatingPositions((prev) => {
              const next = { ...prev };
              delete next[actorUserId];
              bumpedIds.forEach((uid) => delete next[uid]);
              return next;
            });
            setAnimatingCoords((prev) => {
              const next = { ...prev };
              delete next[actorUserId];
              return next;
            });
            await loadPlayers(currentSession.id);
            const { data: sd } = await supabase
              .from('room_race_sessions')
              .select('*')
              .eq('id', currentSession.id)
              .single();
            if (sd) setCurrentSession(sd);
          }
        );
      }, 550);
    } catch (err) {
      setAnyoneMoving(false);
      setAnimatingPlayer(null);
      if (!silentActionError) setErrorMsg(err?.message || t('s2.raceGame.errorRollFailed'));
    } finally {
      setRolling(false);
    }
  };
  rollDiceRef.current = rollDice;

  const isJoined = players.some((p) => String(p.user_id) === String(user?.id));
  const isFull = players.length >= (currentSession?.max_players || 0);
  const isMyTurn = String(currentSession?.current_turn_user_id) === String(user?.id);
  const myPlayer = players.find((p) => String(p.user_id) === String(user?.id));
  const netPrize = Math.floor((currentSession?.entry_cost || 0) * players.length * 0.9);
  const setupPreviewPrize = Math.floor(entryCost * maxPlayers * 0.9);
  const activeTurnKey =
    currentSession?.status === 'playing' && !showResult
      ? `${currentSession.id || ''}:${currentSession.current_turn_user_id || ''}:${currentSession.turn_started_at || ''}`
      : null;

  turnAutoStateRef.current = {
    isMyTurn,
    rolling,
    anyoneMoving,
    turnPausedByResign,
    myLeft: Boolean(myPlayer?.left_at),
    open: Boolean(open),
  };

  // Auto-resign disconnected current-turn player
  useEffect(() => {
    if (!roomId || !currentSession?.id || currentSession?.status !== 'playing') return undefined;

    let stopped = false;

    const tick = async () => {
      try {
        const turnUserId = currentSession.current_turn_user_id;
        if (!turnUserId) return;

        const turnPlayer = players.find((p) => String(p.user_id) === String(turnUserId));
        if (!turnPlayer || turnPlayer.left_at || turnPlayer.refunded_at) return;

        const { data: participant } = await supabase
          .from('live_room_participants')
          .select('user_id,left_at,last_seen_at')
          .eq('room_id', roomId)
          .eq('user_id', turnUserId)
          .maybeSingle();

        if (stopped) return;

        const lastSeen = participant?.last_seen_at ? new Date(participant.last_seen_at).getTime() : 0;
        const offlineMs = Date.now() - lastSeen;
        const isDisconnected = !participant || participant.left_at || !lastSeen || offlineMs > 45000;
        if (!isDisconnected) return;

        const key = `${currentSession.id}:${turnUserId}`;
        if (disconnectedResignRef.current.has(key)) return;
        disconnectedResignRef.current.add(key);

        const { data, error } = await supabase.rpc('resign_race_game', {
          p_session_id: currentSession.id,
          p_user_id: turnUserId,
        });

        if (error || data?.success === false) {
          disconnectedResignRef.current.delete(key);
          return;
        }

        onCoinsUpdated?.();
        await loadPlayers(currentSession.id);
        const { data: sd } = await supabase
          .from('room_race_sessions')
          .select('*')
          .eq('id', currentSession.id)
          .maybeSingle();
        if (sd) setCurrentSession(sd);
      } catch {
        // non-fatal watchdog tick
      }
    };

    void tick();
    const interval = setInterval(tick, 5000);
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [
    roomId,
    currentSession?.id,
    currentSession?.status,
    currentSession?.current_turn_user_id,
    players,
    loadPlayers,
    onCoinsUpdated,
  ]);

  // Track local turn anchor whenever active turn changes
  useEffect(() => {
    if (!activeTurnKey) {
      localTurnStartMsRef.current = null;
      autoTriggeredTurnKeyRef.current = null;
      setTurnRemainingSec(null);
      return;
    }
    localTurnStartMsRef.current = Date.now();
    autoTriggeredTurnKeyRef.current = null;
  }, [activeTurnKey]);

  // 15-second turn countdown ring + auto-roll when isMyTurn hits 0s
  useEffect(() => {
    if (currentSession?.status !== 'playing' || showResult || turnPausedByResign) {
      setTurnRemainingSec(null);
      return undefined;
    }

    const parsedTurnStart = currentSession?.turn_started_at
      ? Date.parse(currentSession.turn_started_at)
      : NaN;
    const useServerClock = Number.isFinite(parsedTurnStart);
    if (!useServerClock && !localTurnStartMsRef.current) {
      localTurnStartMsRef.current = Date.now();
    }

    const computeRemaining = () => {
      const nowMs = useServerClock ? Date.now() + serverOffsetMsRef.current : Date.now();
      const startMs = useServerClock
        ? parsedTurnStart
        : localTurnStartMsRef.current || nowMs;
      const elapsedMs = Math.max(0, nowMs - startMs);
      const remMs = TURN_DURATION_SEC * 1000 - elapsedMs;
      const sec = Math.max(0, Math.min(TURN_DURATION_SEC, Math.ceil(remMs / 1000)));
      setTurnRemainingSec(sec);

      const st = turnAutoStateRef.current;
      if (
        st.isMyTurn &&
        !st.myLeft &&
        !st.turnPausedByResign &&
        !st.rolling &&
        !st.anyoneMoving &&
        sec === 0 &&
        autoTriggeredTurnKeyRef.current !== activeTurnKey
      ) {
        autoTriggeredTurnKeyRef.current = activeTurnKey;
        autoPlayRef.current = true;
        void rollDiceRef.current?.();
      }
    };

    computeRemaining();
    const interval = setInterval(computeRemaining, 250);
    return () => clearInterval(interval);
  }, [
    activeTurnKey,
    currentSession?.status,
    currentSession?.turn_started_at,
    showResult,
    turnPausedByResign,
  ]);

  // Fast 2s auto-play when panel stays closed or user is already in AFK auto-play mode
  useEffect(() => {
    if (!isMyTurn || currentSession?.status !== 'playing') return undefined;
    if (myPlayer?.left_at || turnPausedByResign || rolling || anyoneMoving) return undefined;
    if (open && !autoPlayRef.current) return undefined;

    const timer = setTimeout(() => {
      const st = turnAutoStateRef.current;
      if (!st.rolling && !st.anyoneMoving && st.isMyTurn && !st.myLeft && !st.turnPausedByResign) {
        autoPlayRef.current = true;
        void rollDiceRef.current?.();
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [
    isMyTurn,
    currentSession?.status,
    activeTurnKey,
    rolling,
    anyoneMoving,
    open,
    myPlayer?.left_at,
    turnPausedByResign,
  ]);

  // Auto-resign if panel stays closed 40s during active match
  useEffect(() => {
    if (!open && currentSession?.status === 'playing' && isJoined && !myPlayer?.left_at) {
      const timer = setTimeout(() => {
        void resignSessionRef.current?.();
      }, 40000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [open, currentSession?.status, isJoined, myPlayer?.left_at]);

  // Team bot assist / 3+ player pause when turn player resigned
  useEffect(() => {
    if (!open || currentSession?.status !== 'playing') {
      setTurnPausedByResign(false);
      return undefined;
    }
    if (rolling || anyoneMoving) return undefined;
    const turnPlayer = players.find(
      (p) => String(p.user_id) === String(currentSession.current_turn_user_id)
    );
    if (!turnPlayer?.left_at) {
      setTurnPausedByResign(false);
      return undefined;
    }

    if (currentSession.team_mode) {
      setTurnPausedByResign(false);
      const timer = setTimeout(() => {
        void rollDiceRef.current?.(turnPlayer.user_id, {
          silentTurnError: true,
          silentActionError: true,
        });
      }, 900);
      return () => clearTimeout(timer);
    }

    if (players.length > 2) {
      setTurnPausedByResign(true);
      return undefined;
    }

    setTurnPausedByResign(false);
    return undefined;
  }, [
    open,
    currentSession?.status,
    currentSession?.team_mode,
    currentSession?.current_turn_user_id,
    players,
    rolling,
    anyoneMoving,
  ]);

  const markActive = () => {
    autoPlayRef.current = false;
  };

  const toggleSoundMute = () => {
    setSoundMuted((v) => {
      const next = !v;
      try {
        window.localStorage?.setItem('famo_room_race_muted', next ? '1' : '0');
      } catch {
        // non-fatal
      }
      return next;
    });
  };

  const renderPlayer = (p) => {
    const progressPct = (Number(p.position || 0) / TRACK_LENGTH) * 100;
    const isCurrentTurn =
      String(currentSession?.current_turn_user_id) === String(p.user_id) &&
      currentSession?.status === 'playing';
    const playerLastRoll = playersLastRoll[p.user_id];
    const isResigned = Boolean(p.left_at);
    const uid = p.user_id;
    const diceData = allDiceRolls[uid];
    const isDiceAnim = allDiceAnimating[uid] || (isCurrentTurn && isMyTurn && diceAnimating) || false;
    const isMe = String(uid) === String(user?.id);
    const canRoll =
      isMyTurn &&
      isMe &&
      currentSession?.status === 'playing' &&
      !rolling &&
      !anyoneMoving &&
      !isResigned &&
      !turnPausedByResign;
    const activeDiceRoll =
      isDiceAnim && isMe && diceDisplay !== null
        ? diceDisplay + 1
        : diceData?.roll;
    const num = Math.min(Math.max(Number(activeDiceRoll) || 1, 1), 6);
    const dots = DICE_DOT_POSITIONS[num] || DICE_DOT_POSITIONS[1];
    const showCountdownRing =
      isCurrentTurn &&
      !isResigned &&
      !turnPausedByResign &&
      turnRemainingSec !== null &&
      Number.isFinite(Number(turnRemainingSec));
    const ringRatio = showCountdownRing
      ? Math.max(0, Math.min(1, Number(turnRemainingSec) / TURN_DURATION_SEC))
      : 0;
    const ringDashOffset = TIMER_RING_CIRCUMFERENCE * (1 - ringRatio);

    return (
      <div
        key={p.id || uid}
        className={`relative overflow-hidden flex items-center gap-1.5 rounded-xl px-2 py-1.5 transition-colors ${
          isResigned
            ? 'bg-rose-950/45 border-2 border-rose-500/70 opacity-60'
            : isCurrentTurn
              ? 'bg-slate-900/85 border shadow-md z-20'
              : 'bg-slate-900/65 border border-white/15'
        }`}
        style={
          isCurrentTurn && !isResigned
            ? { borderColor: p.color || '#38bdf8', boxShadow: `0 0 12px ${p.color || '#38bdf8'}55` }
            : undefined
        }
      >
        <div
          className="absolute left-0 top-0 bottom-0 opacity-20 transition-all duration-300"
          style={{ width: `${progressPct}%`, backgroundColor: p.color }}
        />
        <div
          className="relative w-9 h-9 flex items-center justify-center shrink-0"
          data-testid={showCountdownRing ? 'race-turn-timer-ring' : undefined}
        >
          {showCountdownRing ? (
            <>
              <svg
                viewBox="0 0 36 36"
                className="absolute inset-0 w-9 h-9 -rotate-90 pointer-events-none"
                aria-hidden="true"
              >
                <circle
                  cx="18"
                  cy="18"
                  r={TIMER_RING_RADIUS}
                  fill="none"
                  stroke="rgba(255,255,255,0.18)"
                  strokeWidth="2.6"
                />
                <circle
                  cx="18"
                  cy="18"
                  r={TIMER_RING_RADIUS}
                  fill="none"
                  stroke={Number(turnRemainingSec) <= 4 ? '#f43f5e' : p.color || '#22d3ee'}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeDasharray={TIMER_RING_CIRCUMFERENCE.toFixed(2)}
                  strokeDashoffset={ringDashOffset.toFixed(2)}
                />
              </svg>
              <span
                className={`absolute -top-1 -start-1 z-20 rounded-full px-1 leading-tight text-[8px] font-black border ${
                  Number(turnRemainingSec) <= 4
                    ? 'bg-rose-600 text-white border-rose-200'
                    : 'bg-slate-950 text-cyan-200 border-cyan-400/60'
                }`}
                dir="ltr"
              >
                {turnRemainingSec}s
              </span>
            </>
          ) : null}
          <img
            src={p.avatar_url || FALLBACK_AVATAR}
            alt={p.name}
            className="w-7 h-7 rounded-full object-cover border border-white/25"
            onError={(e) => {
              e.currentTarget.src = FALLBACK_AVATAR;
            }}
          />
          <div
            className="absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full border-2 border-slate-900"
            style={{ backgroundColor: p.color }}
          />
        </div>
        <div className="flex-1 min-w-0 z-10">
          <div className="flex items-center gap-1">
            <span className="text-white text-[10px] font-bold truncate">{p.name}</span>
            {isMe && !isResigned ? (
              <span className="text-amber-300 text-[8px] shrink-0">{t('s2.raceGame.youParen')}</span>
            ) : null}
            {isResigned ? (
              <span className="text-rose-400 text-[8px] font-black shrink-0">
                {t('s2.raceGame.resignedBadge')}
              </span>
            ) : null}
            {p.team_key && !isResigned ? (
              <span
                className={`text-[8px] font-black px-1 py-[1px] rounded-full shrink-0 ${
                  p.team_key === 'A' ? 'bg-cyan-500/30 text-cyan-200' : 'bg-violet-500/30 text-violet-200'
                }`}
              >
                {p.team_key}
              </span>
            ) : null}
          </div>
          <div className="text-white/65 text-[9px] font-bold leading-tight" dir="ltr">
            {Number(p.position || 0)}/{TRACK_LENGTH}
          </div>
        </div>

        {(diceData || isCurrentTurn) && (
          <button
            type="button"
            disabled={!canRoll}
            onClick={
              canRoll
                ? () => {
                    markActive();
                    void rollDice();
                  }
                : undefined
            }
            aria-label={t('s2.raceGame.title')}
            className={`relative shrink-0 w-9 h-9 rounded-xl flex items-center justify-center border-b-4 border-e-2 z-10 ${
              canRoll ? 'cursor-pointer ring-2 ring-emerald-400 active:scale-90' : 'cursor-default opacity-80'
            } ${isDiceAnim ? 'animate-spin' : ''}`}
            style={{
              background: 'linear-gradient(135deg, #ffffff, #e2e8f0)',
              borderColor: p.color || '#ffffff',
            }}
          >
            {diceData || (isDiceAnim && isMe) ? (
              dots.map(([dx, dy], di) => (
                <div
                  key={di}
                  className="absolute w-1.5 h-1.5 rounded-full"
                  style={{
                    left: `${dx}%`,
                    top: `${dy}%`,
                    transform: 'translate(-50%,-50%)',
                    backgroundColor: p.color || '#1e293b',
                  }}
                />
              ))
            ) : (
              <span className="text-sm">🎲</span>
            )}
            {canRoll && !isDiceAnim ? (
              <span className="absolute -top-1 -end-1 w-3 h-3 rounded-full bg-emerald-400 border border-slate-900" />
            ) : null}
          </button>
        )}

        {playerLastRoll && currentSession?.status === 'playing' ? (
          <span className="text-[9px] text-white/65 font-bold shrink-0">🎲{playerLastRoll}</span>
        ) : null}
      </div>
    );
  };

  if (!open) return null;

  // Compact minimized pill inside room so mics & chat remain clear
  if (inlineStage && minimized) {
    const pillMax = currentSession?.max_players || maxPlayers;
    return (
      <button
        type="button"
        data-testid="race-game-minimized-pill"
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={() => onMinimizeChange?.(false)}
        className="fixed end-3 top-[168px] sm:top-[182px] z-[75] flex items-center gap-2 rounded-full bg-slate-950/85 border border-cyan-400/50 px-3 py-1.5 shadow-[0_8px_20px_rgba(34,211,238,0.28)] hover:scale-105 transition active:scale-95"
      >
        <RaceGameIcon className="w-6 h-6" live />
        <div className="text-start">
          <div className="text-[11px] font-black text-cyan-200 leading-tight">
            {t('s2.raceGame.title')}
          </div>
          <div className="text-[10px] font-bold text-white/80 leading-tight" dir="ltr">
            {currentSession
              ? `${players.length}/${pillMax}`
              : t('s2.gamesLobby.live', { defaultValue: 'Live' })}
          </div>
        </div>
      </button>
    );
  }

  const cardShellClass = inlineStage
    ? `pointer-events-auto fixed inset-x-0 bottom-[4.75rem] sm:bottom-auto sm:top-[84px] mx-auto z-[75] w-[calc(100%-1.5rem)] max-w-[356px] rounded-3xl ${
        showRoomLb ? 'bg-slate-950/[0.92]' : 'bg-slate-950/50'
      } border border-cyan-300/40 shadow-[0_10px_28px_rgba(0,0,0,0.45)] flex flex-col`
    : 'relative w-full max-w-md bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-cyan-400/25 shadow-2xl flex flex-col max-h-[92vh]';

  const stageBody = (
    <div
      data-testid="race-game-stage"
      dir={isRtl ? 'rtl' : 'ltr'}
      className={cardShellClass}
      onClick={(e) => {
        e.stopPropagation();
        if (showSettingsMenu) setShowSettingsMenu(false);
      }}
    >
      {!inlineStage ? (
        <div className="flex justify-center pt-2.5 pb-0.5 sm:hidden">
          <div className="w-12 h-1.5 rounded-full bg-white/20" />
        </div>
      ) : null}

      {/* Header */}
      <div
        className={`relative z-20 px-2.5 py-2 flex items-center justify-between border-b border-white/15 gap-1.5 ${
          inlineStage ? 'bg-slate-900/60 rounded-t-3xl' : 'px-4 py-2.5'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <RaceGameIcon className="w-7 h-7 shrink-0" live={Boolean(currentSession)} />
          <div className="min-w-0">
            <div className="font-black text-white text-xs sm:text-sm truncate leading-tight">
              {t('s2.raceGame.title')}
            </div>
            <div className="text-[10px] font-bold text-amber-300 leading-tight" dir="ltr">
              🪙 {(userCoins || 0).toLocaleString()}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-testid="race-room-leaderboard-btn"
            onClick={() => setShowRoomLb((v) => !v)}
            aria-label={t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' })}
            title={t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' })}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
              showRoomLb
                ? 'bg-amber-500 text-slate-950'
                : 'text-amber-300 hover:text-amber-200 hover:bg-white/15'
            }`}
          >
            <Trophy className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="race-mute-btn"
            aria-pressed={soundMuted}
            onClick={toggleSoundMute}
            aria-label={soundMuted ? t('s2.raceGame.unmuteSound') : t('s2.raceGame.muteSound')}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/15 transition"
          >
            {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {currentSession ? (
            <div className="relative">
              <button
                type="button"
                data-testid="race-settings-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowSettingsMenu((v) => !v);
                }}
                aria-label="settings"
                className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/15 transition"
              >
                <Settings className="w-4 h-4" />
              </button>
              {showSettingsMenu ? (
                <div
                  className="absolute end-0 top-9 z-50 bg-slate-800 border border-white/15 rounded-xl shadow-xl min-w-[170px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      toggleSoundMute();
                      setShowSettingsMenu(false);
                    }}
                    className="w-full text-start px-3.5 py-2.5 text-white font-bold text-xs hover:bg-white/10 transition rounded-t-xl"
                  >
                    {soundMuted ? t('s2.raceGame.unmuteSound') : t('s2.raceGame.muteSound')}
                  </button>
                  {currentSession?.status === 'playing' && isJoined ? (
                    <button
                      type="button"
                      onClick={() => void resignSession()}
                      disabled={resigning}
                      className="w-full text-start px-3.5 py-2.5 text-amber-300 font-bold text-xs hover:bg-amber-500/10 transition"
                    >
                      {resigning ? '...' : t('s2.raceGame.resignGame')}
                    </button>
                  ) : null}
                  {canModerate && currentSession?.status === 'waiting' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmCancel(true);
                        setShowSettingsMenu(false);
                      }}
                      className="w-full text-start px-3.5 py-2.5 text-rose-400 font-bold text-xs hover:bg-rose-500/10 transition rounded-b-xl"
                    >
                      {t('s2.raceGame.cancelGame')}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {typeof onMinimizeChange === 'function' ? (
            <button
              type="button"
              data-testid="race-game-minimize-btn"
              onClick={() => onMinimizeChange(true)}
              aria-label={t('phase10.race.minimize', { defaultValue: 'تصغير' })}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-cyan-200 hover:bg-white/15 transition"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          ) : null}

          <button
            type="button"
            data-testid="race-game-close-btn"
            onClick={handleClose}
            aria-label={t('s2.raceGame.close')}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-rose-500/30 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inline Error Alert Banner (no window.alert) */}
      {errorMsg ? (
        <div
          role="alert"
          className="relative z-10 mx-2.5 mt-2 rounded-xl border border-rose-400/50 bg-rose-950/85 px-3 py-1.5 text-xs font-semibold text-rose-100 flex items-center justify-between gap-2"
        >
          <span className="truncate">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-rose-200 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}

      {/* Body */}
      <div
        className={`relative z-10 flex-1 overflow-y-auto overscroll-contain hide-scrollbar rounded-b-3xl ${
          inlineStage ? 'px-2.5 py-2 max-h-[75vh]' : 'p-3'
        }`}
      >
        {showRoomLb ? (
          <ArcadeLeaderboardPanel
            compact
            onBack={() => setShowRoomLb(false)}
            backLabel={t('phase10.race.backToBoard', { defaultValue: 'العودة للوحة' })}
          />
        ) : loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
          </div>
        ) : showResult && winner ? (
          <div className="flex flex-col items-center gap-2.5 py-4 px-3 text-center rounded-2xl bg-slate-900/65 border border-amber-300/25">
            <div className="text-4xl">🏆</div>
            <div className="text-white font-black text-lg">{t('s2.raceGame.winnerTitle')}</div>
            <img
              src={winner.avatar_url || FALLBACK_AVATAR}
              alt={winner.name}
              className="w-16 h-16 rounded-full border-4 border-amber-400 shadow-lg object-cover"
              onError={(e) => {
                e.currentTarget.src = FALLBACK_AVATAR;
              }}
            />
            <div className="text-amber-300 font-black text-base">{winner.name}</div>
            <div className="bg-amber-500/20 border border-amber-500/40 rounded-2xl px-5 py-2">
              <div className="text-amber-200 text-[11px] font-bold mb-0.5">
                {t('s2.raceGame.prizeWon')}
              </div>
              <div className="text-amber-300 text-xl font-black" dir="ltr">
                🪙 {Number(winnerCoins || 0).toLocaleString()}
              </div>
            </div>

            {rematchInfo?.status === 'waiting' ? (
              <div
                data-testid="race-rematch-banner"
                className="w-full rounded-2xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-1.5 text-[11px] font-bold text-emerald-200 text-center"
              >
                {t('phase10.race.rematchReadyBanner', {
                  count: Number(rematchInfo.player_count || 0),
                  max: Number(rematchInfo.max_players || currentSession?.max_players || 2),
                  defaultValue: `Rematch open for this group (${Number(rematchInfo.player_count || 0)}/${Number(rematchInfo.max_players || currentSession?.max_players || 2)} joined)`,
                })}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 w-full pt-1">
              <button
                type="button"
                data-testid="race-rematch-btn"
                disabled={rematchBusy}
                onClick={() => void handleRematch()}
                className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition active:scale-95 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                {rematchBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {rematchInfo?.status === 'waiting'
                    ? t('phase10.race.acceptRematch', {
                        count: Number(rematchInfo.player_count || 0),
                        max: Number(rematchInfo.max_players || currentSession?.max_players || 2),
                        defaultValue: `Accept Rematch (${Number(rematchInfo.player_count || 0)}/${Number(rematchInfo.max_players || currentSession?.max_players || 2)})`,
                      })
                    : t('phase10.race.rematchSameGroup', {
                        defaultValue: 'Rematch Same Group',
                      })}
                </span>
              </button>

              <button
                type="button"
                data-testid="race-close-result-btn"
                onClick={handleDismissResult}
                className="py-2 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition active:scale-95"
              >
                {t('phase10.arcade.closeResultBtn', { defaultValue: 'إغلاق النتيجة' })}
              </button>
            </div>
          </div>
        ) : currentSession ? (
          <div className="flex flex-col gap-2">
            {/* Stats Strip */}
            <div className="grid grid-cols-4 bg-slate-900/65 border border-white/15 rounded-xl px-2 py-1.5 text-center gap-1">
              <div>
                <div className="text-white/65 text-[9px] font-bold">{t('s2.raceGame.entryLabel')}</div>
                <div className="text-amber-300 font-black text-xs" dir="ltr">
                  {currentSession.entry_cost === 0
                    ? t('s2.raceGame.freeEntry')
                    : `🪙 ${Number(currentSession.entry_cost || 0).toLocaleString()}`}
                </div>
              </div>
              <div>
                <div className="text-white/65 text-[9px] font-bold">
                  {t('s2.raceGame.playersLabel')}
                </div>
                <div className="text-white font-black text-xs" dir="ltr">
                  {players.length}/{currentSession.max_players}
                </div>
              </div>
              <div>
                <div className="text-white/65 text-[9px] font-bold">{t('s2.raceGame.prizeLabel')}</div>
                <div className="text-emerald-300 font-black text-xs" dir="ltr">
                  {currentSession.entry_cost === 0 ? '🆓' : `🪙 ${netPrize.toLocaleString()}`}
                </div>
              </div>
              <div>
                <div className="text-white/65 text-[9px] font-bold">
                  {t('s2.raceGame.myCoinsLabel')}
                </div>
                <div
                  className={`font-black text-xs ${
                    userCoins >= currentSession.entry_cost ? 'text-white' : 'text-rose-400'
                  }`}
                  dir="ltr"
                >
                  🪙 {(userCoins || 0).toLocaleString()}
                </div>
              </div>
            </div>

            {currentSession.status === 'playing' ? (
              <div
                className={`text-center py-1 rounded-xl text-xs font-black transition-colors flex items-center justify-center gap-2 ${
                  isMyTurn
                    ? 'bg-emerald-500 text-slate-950 border border-emerald-300'
                    : 'bg-slate-900/65 text-white/80 border border-white/15'
                }`}
              >
                <span className="truncate">
                  {isMyTurn
                    ? t('s2.raceGame.yourTurnRoll')
                    : t('s2.raceGame.waitingForPlayer', {
                        name:
                          players.find(
                            (p) => String(p.user_id) === String(currentSession.current_turn_user_id)
                          )?.name || t('s2.raceGame.fallbackPlayer'),
                      })}
                </span>
                {turnRemainingSec !== null && !turnPausedByResign ? (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                      isMyTurn
                        ? 'bg-slate-950/20 text-slate-950'
                        : 'bg-cyan-500/20 text-cyan-200'
                    }`}
                    dir="ltr"
                  >
                    {turnRemainingSec}s
                  </span>
                ) : null}
              </div>
            ) : null}

            {turnPausedByResign ? (
              <div className="text-center py-1.5 px-3 rounded-xl text-[11px] font-black bg-amber-500/20 border border-amber-400/40 text-amber-200">
                {t('s2.raceGame.turnPausedResigned')}
              </div>
            ) : null}

            {/* Pure SVG Board (GPU-friendly / zero layout-shift overlays) */}
            <div className="relative bg-slate-950/85 rounded-xl p-1 border border-cyan-400/20 flex justify-center">
              <div
                className={`relative w-full aspect-square ${
                  inlineStage ? 'max-w-[300px]' : 'max-w-[390px]'
                }`}
              >
                <RaceBoardSvg
                  players={players}
                  animatingPositions={animatingPositions}
                  animatingCoords={animatingCoords}
                  currentTurnUserId={currentSession.current_turn_user_id}
                  isPlaying={currentSession.status === 'playing'}
                  animatingPlayerId={animatingPlayer}
                  turnRemainingSec={
                    currentSession.status === 'playing' && !turnPausedByResign
                      ? turnRemainingSec
                      : null
                  }
                  turnDurationSec={TURN_DURATION_SEC}
                />

                {turnIntro ? (
                  <div className="pointer-events-none absolute top-2 inset-x-3 z-20 flex justify-center">
                    <div
                      className="rounded-xl border px-3 py-1 text-center bg-slate-950/90 shadow-lg"
                      style={{ borderColor: turnIntro.color || '#38bdf8' }}
                    >
                      <div className="text-[10px] font-black text-white/75">{turnIntro.title}</div>
                      <div className="text-xs font-black text-white">✨ {turnIntro.subtitle}</div>
                    </div>
                  </div>
                ) : null}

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
                      {specialEvent.includes('ladder') && t('s2.raceGame.eventLadder')}
                      {specialEvent.includes('snake') && t('s2.raceGame.eventSnake')}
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

            {/* Team Selection in waiting 2v2 */}
            {currentSession.status === 'waiting' &&
            currentSession.team_mode &&
            players.length === 4 &&
            canModerate ? (
              <div className="flex flex-col gap-2 my-1">
                <div className="text-center text-white/75 text-xs font-bold">
                  {t('s2.raceGame.assignTeams')}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {['A', 'B'].map((team) => (
                    <div
                      key={team}
                      className={`${
                        team === 'A'
                          ? 'bg-cyan-500/10 border-cyan-500/30'
                          : 'bg-violet-500/10 border-violet-500/30'
                      } border-2 rounded-xl p-2`}
                    >
                      <div
                        className={`${
                          team === 'A' ? 'text-cyan-300' : 'text-violet-300'
                        } font-bold text-xs text-center mb-1.5`}
                      >
                        {t('s2.raceGame.teamName', { team })}
                      </div>
                      <div className="flex flex-col gap-1">
                        {players
                          .filter((p) => p.team_key === team)
                          .map((p) => (
                            <div
                              key={p.id}
                              className={`flex items-center gap-1.5 ${
                                team === 'A' ? 'bg-cyan-400/10' : 'bg-violet-400/10'
                              } rounded-lg px-2 py-1`}
                            >
                              <img
                                src={p.avatar_url || FALLBACK_AVATAR}
                                alt={p.name}
                                className="w-5 h-5 rounded-full"
                                onError={(e) => {
                                  e.currentTarget.src = FALLBACK_AVATAR;
                                }}
                              />
                              <span className="text-white text-[10px] font-bold truncate flex-1">
                                {p.name}
                              </span>
                              {String(p.user_id) === String(user?.id) ? (
                                <span className="text-amber-300 text-[8px]">
                                  {t('s2.raceGame.youBadge')}
                                </span>
                              ) : null}
                              <button
                                type="button"
                                disabled={assigningTeam}
                                onClick={() => void assignPlayerTeam(p.id, team === 'A' ? 'B' : 'A')}
                                className="text-[8px] px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white font-black"
                              >
                                {team === 'A' ? (isRtl ? '←B' : '→B') : isRtl ? '←A' : '→A'}
                              </button>
                            </div>
                          ))}
                        {players.filter((p) => p.team_key === team).length < 2 ? (
                          <div className="text-white/45 text-[9px] text-center py-1">
                            {t('s2.raceGame.slotsOpen', {
                              count: 2 - players.filter((p) => p.team_key === team).length,
                            })}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={assigningTeam}
                  onClick={() => void assignRandomTeams()}
                  className="w-full py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs active:scale-95 transition"
                >
                  {t('s2.raceGame.randomTeams')}
                </button>
                <div className="flex flex-col gap-1.5 rounded-xl bg-white/5 border border-white/10 p-2">
                  <div className="text-white/70 text-[10px] font-bold text-center">
                    {t('s2.raceGame.manualTeamSelection')}
                  </div>
                  {players.map((p) => {
                    const countA = players.filter((x) => x.team_key === 'A' && x.id !== p.id).length;
                    const countB = players.filter((x) => x.team_key === 'B' && x.id !== p.id).length;
                    const lockA = countA >= 2 && p.team_key !== 'A';
                    const lockB = countB >= 2 && p.team_key !== 'B';
                    return (
                      <div
                        key={`manual-${p.id}`}
                        className="flex items-center gap-2 bg-white/5 rounded-lg px-2 py-1.5"
                      >
                        <img
                          src={p.avatar_url || FALLBACK_AVATAR}
                          alt={p.name}
                          className="w-5 h-5 rounded-full"
                          onError={(e) => {
                            e.currentTarget.src = FALLBACK_AVATAR;
                          }}
                        />
                        <span className="text-white text-[10px] font-bold truncate flex-1">{p.name}</span>
                        <button
                          type="button"
                          disabled={lockA || assigningTeam}
                          onClick={() => void assignPlayerTeam(p.id, 'A')}
                          className={`text-[9px] px-2 py-0.5 rounded font-black ${
                            p.team_key === 'A' ? 'bg-cyan-500 text-white' : 'bg-cyan-500/20 text-cyan-200'
                          } disabled:opacity-40`}
                        >
                          A
                        </button>
                        <button
                          type="button"
                          disabled={lockB || assigningTeam}
                          onClick={() => void assignPlayerTeam(p.id, 'B')}
                          className={`text-[9px] px-2 py-0.5 rounded font-black ${
                            p.team_key === 'B' ? 'bg-violet-500 text-white' : 'bg-violet-500/20 text-violet-200'
                          } disabled:opacity-40`}
                        >
                          B
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5 my-0.5">{players.map(renderPlayer)}</div>
            )}

            {currentSession.status === 'waiting' && players.length < 2 ? (
              <div
                data-testid="race-waiting-players-hint"
                className="rounded-xl bg-amber-500/15 border border-amber-300/30 px-2.5 py-1 text-center text-[11px] font-bold text-amber-200"
              >
                {t('s2.raceGame.needMinPlayers')}
              </div>
            ) : null}

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-1.5 mt-0.5">
              {!isJoined && !isFull && currentSession.status === 'waiting' ? (
                <button
                  type="button"
                  data-testid="race-join-btn"
                  onClick={() => void joinSession()}
                  disabled={joining || userCoins < currentSession.entry_cost}
                  className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs disabled:opacity-50 transition active:scale-95"
                >
                  {joining ? (
                    <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                  ) : currentSession.entry_cost === 0 ? (
                    t('s2.raceGame.joinFree')
                  ) : (
                    t('s2.raceGame.joinWithCost', { amount: currentSession.entry_cost.toLocaleString() })
                  )}
                </button>
              ) : null}

              {isJoined && currentSession.status === 'waiting' ? (
                <button
                  type="button"
                  data-testid="race-leave-btn"
                  onClick={() => void leaveSession()}
                  disabled={leaving}
                  className="flex-1 py-2 rounded-xl border border-white/20 text-white/85 font-bold text-xs bg-slate-900/70 hover:bg-slate-800/80 transition active:scale-95"
                >
                  {leaving ? (
                    <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                  ) : (
                    t('s2.raceGame.leaveAndRefund')
                  )}
                </button>
              ) : null}

              {canModerate && currentSession.status === 'waiting' ? (
                <button
                  type="button"
                  data-testid="race-game-start-btn"
                  onClick={() => void startGame()}
                  disabled={starting}
                  className={`flex-1 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white font-black text-xs disabled:opacity-50 transition active:scale-95 ${
                    players.length < 2 ? 'opacity-80' : ''
                  }`}
                >
                  {starting ? (
                    <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                  ) : (
                    t('s2.raceGame.startRace')
                  )}
                </button>
              ) : null}
            </div>

            {/* Inline 2-step Cancel (no window.confirm) */}
            {canModerate && currentSession.status === 'waiting' ? (
              <div className="pt-0.5">
                {!confirmCancel ? (
                  <button
                    type="button"
                    data-testid="race-game-cancel-btn"
                    onClick={() => setConfirmCancel(true)}
                    className="w-full py-1.5 rounded-xl bg-slate-900/70 border border-rose-400/30 text-[11px] font-bold text-rose-200 hover:bg-rose-500/20 transition flex items-center justify-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('s2.raceGame.cancelGame')}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 rounded-xl bg-slate-900/85 border border-rose-400/40 p-1.5">
                    <button
                      type="button"
                      data-testid="race-game-confirm-cancel-btn"
                      onClick={() => void cancelSession()}
                      disabled={cancelling}
                      className="flex-1 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black transition"
                    >
                      {cancelling ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" />
                      ) : (
                        t('s2.liveRoom.confirm')
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-700 border border-white/20 text-white text-[11px] font-bold hover:bg-slate-600"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : canModerate ? (
          <div data-testid="race-game-setup-stage" className="flex flex-col gap-2 py-0.5">
            {/* Compact live SVG Board preview + prize badge */}
            <div className="flex flex-col items-center justify-center py-1.5 px-2 rounded-2xl bg-slate-900/45 border border-cyan-300/25 gap-1.5">
              <div className="w-[140px] sm:w-[152px]">
                <RaceBoardSvg compact />
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{t('s2.raceGame.winnerGetsAfterFee')}:</span>
                <span className="text-amber-300 font-black" dir="ltr">
                  🪙 {setupPreviewPrize.toLocaleString()}
                </span>
              </div>
            </div>

            <div>
              <div className="text-white/80 text-[11px] font-bold mb-1">
                {t('s2.raceGame.numberOfPlayers')}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {MAX_PLAYERS_OPTIONS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      setMaxPlayers(n);
                      if (n !== 4) setTeamMode(false);
                    }}
                    className={`py-1.5 rounded-xl font-black text-xs transition active:scale-95 ${
                      maxPlayers === n
                        ? 'bg-amber-500 text-slate-950 border border-amber-300'
                        : 'bg-slate-900/75 text-white/85 hover:bg-slate-800/85 border border-white/15'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-white/80 text-[11px] font-bold mb-1">
                {t('s2.raceGame.modeLabel')}
              </div>
              <button
                type="button"
                data-testid="race-team-mode-btn"
                onClick={() => {
                  if (maxPlayers !== 4) return;
                  setTeamMode((v) => !v);
                }}
                disabled={maxPlayers !== 4}
                className={`w-full py-1.5 rounded-xl font-bold text-xs active:scale-95 transition ${
                  maxPlayers === 4
                    ? teamMode
                      ? 'bg-cyan-500 text-slate-950 font-black'
                      : 'bg-slate-900/75 border border-white/15 text-white/90 hover:bg-slate-800/85'
                    : 'bg-white/5 text-white/40 cursor-not-allowed'
                }`}
              >
                {teamMode ? t('s2.raceGame.team2v2On') : t('s2.raceGame.team2v2Off')}
              </button>
              {maxPlayers !== 4 ? (
                <div className="text-[10px] text-white/55 mt-0.5">
                  {t('s2.raceGame.teamModeFourOnly')}
                </div>
              ) : null}
            </div>

            <div>
              <div className="text-white/80 text-[11px] font-bold mb-1">
                {t('s2.raceGame.entryCostLabel')}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {ENTRY_COST_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setEntryCost(c)}
                    className={`py-1.5 rounded-xl font-bold text-xs transition active:scale-95 ${
                      entryCost === c
                        ? 'bg-amber-500 text-slate-950 border border-amber-300'
                        : 'bg-slate-900/75 text-white/85 hover:bg-slate-800/85 border border-white/15'
                    }`}
                    dir="ltr"
                  >
                    {c.toLocaleString()}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              data-testid="race-create-btn"
              onClick={() => void createSession()}
              disabled={creating}
              className="w-full py-2 rounded-2xl bg-blue-500 hover:bg-blue-400 text-white font-black text-sm transition active:scale-95 disabled:opacity-50"
            >
              {creating ? (
                <Loader2 className="w-4 h-4 animate-spin mx-auto" />
              ) : (
                t('s2.raceGame.createRaceGame')
              )}
            </button>
          </div>
        ) : (
          <div className="text-center text-white/80 py-6 px-3 rounded-2xl bg-slate-900/55 border border-white/15 flex flex-col items-center gap-2">
            <RaceGameIcon className="w-12 h-12" />
            <div className="text-xs font-bold text-white">{t('s2.raceGame.noActiveGame')}</div>
            <div className="text-[11px] text-white/80">{t('s2.raceGame.waitForHost')}</div>
          </div>
        )}
      </div>
    </div>
  );

  if (inlineStage) {
    return stageBody;
  }

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/65 flex items-end sm:items-center justify-center sm:p-4"
      dir={isRtl ? 'rtl' : 'ltr'}
      onClick={handleClose}
    >
      {stageBody}
    </div>
  );
}
