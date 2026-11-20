import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { Loader2, X, Minimize2, Volume2, VolumeX, Trash2, Sparkles, Trophy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import SpinWheelIcon from '@/components/games/SpinWheelIcon';
import SpinWheelCanvas, { SEAT_COLORS, useSpinAudio } from '@/components/games/SpinWheelCanvas';
import ArcadeLeaderboardPanel from '@/components/games/ArcadeLeaderboardPanel';

const FALLBACK_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="64" fill="#f1f5f9"/><circle cx="64" cy="52" r="22" fill="#cbd5e1"/><path d="M24 112c8-22 28-34 40-34s32 12 40 34" fill="#cbd5e1"/></svg>'
  );

const MAX_PLAYERS_OPTIONS = [2, 4, 6, 8, 10];
const ENTRY_COST_OPTIONS = [100, 200, 500, 1000, 5000, 10000];
const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};

function areSpinSessionsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return !a && !b;
  return (
    String(a.id || '') === String(b.id || '') &&
    String(a.status || '') === String(b.status || '') &&
    Number(a.max_players || 0) === Number(b.max_players || 0) &&
    Number(a.entry_cost || 0) === Number(b.entry_cost || 0) &&
    String(a.winner_id || '') === String(b.winner_id || '') &&
    Number(a.winner_coins || 0) === Number(b.winner_coins || 0) &&
    String(a.selected_winner_id || '') === String(b.selected_winner_id || '') &&
    String(a.started_at || '') === String(b.started_at || '') &&
    Boolean(a.is_staff_practice) === Boolean(b.is_staff_practice) &&
    String(a.created_by || '') === String(b.created_by || '')
  );
}

function areSpinPlayersEqual(a, b) {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const p1 = a[i];
    const p2 = b[i];
    if (!p1 || !p2) return false;
    if (
      String(p1.id || '') !== String(p2.id || '') ||
      String(p1.user_id || '') !== String(p2.user_id || '') ||
      Number(p1.seat_number || 0) !== Number(p2.seat_number || 0) ||
      String(p1.name || '') !== String(p2.name || '') ||
      String(p1.avatar_url || '') !== String(p2.avatar_url || '')
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Awaits removal of any pre-existing Realtime channel for the same topic
 * with a tight timeout so rapid teardown never hangs on reconnecting sockets.
 */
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
      // Ignore teardown errors when replacing stale channels
    }
  }
}

function SpinGame({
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
  onSpinResult,
  initialSession = null,
  inlineStage = true,
  minimized = false,
  onMinimizeChange,
  onSessionChange,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';

  const [currentSession, setCurrentSession] = useState(initialSession || null);
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [entryCost, setEntryCost] = useState(ENTRY_COST_OPTIONS[0]);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState(null);
  const [winnerCoins, setWinnerCoins] = useState(0);
  const [showResult, setShowResult] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [startingSpin, setStartingSpin] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [soundMuted, setSoundMuted] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage?.getItem('famo_room_spin_muted') === '1';
    } catch {
      return false;
    }
  });
  const [showRoomLb, setShowRoomLb] = useState(false);

  const channelRef = useRef(null);
  const wheelDiscRef = useRef(null);
  const spinFrameRef = useRef(null);
  const finishTimeoutRef = useRef(null);
  const handledFinishRef = useRef(null);
  const snapshotReqSeqRef = useRef(0);
  const playersReqSeqRef = useRef(0);
  const creatingRef = useRef(false);
  const hasFetchedSnapshotRef = useRef(false);
  const animatedSpinSessionIdRef = useRef(null);
  const snapshotLoadedSessionIdRef = useRef(null);
  const currentSessionRef = useRef(currentSession);
  currentSessionRef.current = currentSession;
  const playersRef = useRef(players);
  playersRef.current = players;
  const canModerateRef = useRef(Boolean(canModerate));
  canModerateRef.current = Boolean(canModerate);
  const rotationRef = useRef(rotation);
  rotationRef.current = rotation;
  const participantsMapRef = useRef(participantsMap);
  participantsMapRef.current = participantsMap;
  const activeParticipantsRef = useRef(activeParticipants);
  activeParticipantsRef.current = activeParticipants;
  const onSessionChangeRef = useRef(onSessionChange);
  onSessionChangeRef.current = onSessionChange;
  const onSpinResultRef = useRef(onSpinResult);
  onSpinResultRef.current = onSpinResult;
  const initialSessionRef = useRef(initialSession);
  initialSessionRef.current = initialSession;
  const tRef = useRef(t);
  tRef.current = t;
  const lastNotifiedSessionSigRef = useRef(undefined);

  const { ensureAudioContext, startSpinSound, stopSpinSound, playResultSound } = useSpinAudio(soundMuted);

  useEffect(() => {
    setEntryCost(ENTRY_COST_OPTIONS[0]);
  }, [staffPractice]);

  const commitSession = useCallback((nextSession) => {
    const normalized = nextSession || null;
    setCurrentSession((prev) => (areSpinSessionsEqual(prev, normalized) ? prev : normalized));
  }, []);

  const commitPlayers = useCallback((nextPlayers) => {
    const normalized =
      Array.isArray(nextPlayers) && nextPlayers.length > 0 ? nextPlayers : EMPTY_ARRAY;
    setPlayers((prev) => (areSpinPlayersEqual(prev, normalized) ? prev : normalized));
  }, []);

  const notifySessionChange = useCallback((nextSession) => {
    const normalized = nextSession || null;
    const nextSig = normalized
      ? `${normalized.id ?? ''}:${normalized.status ?? ''}:${normalized.winner_id ?? ''}:${normalized.selected_winner_id ?? ''}:${normalized.started_at ?? ''}:${normalized.target_rotation ?? ''}`
      : 'null';
    if (lastNotifiedSessionSigRef.current === nextSig) return;
    lastNotifiedSessionSigRef.current = nextSig;
    onSessionChangeRef.current?.(normalized);
  }, []);

  const hydratePlayerProfiles = useCallback((rows) => {
    if (!Array.isArray(rows) || !rows.length) return EMPTY_ARRAY;
    const mapArg = participantsMapRef.current;
    const listArg = activeParticipantsRef.current;
    const fallbackById = new Map();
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
        name: p.name || known?.name || tRef.current('s2.spinGame.fallbackUser'),
        avatar_url: p.avatar_url || known?.avatar_url || known?.avatar || null,
      };
    });
  }, []);

  const loadPlayers = useCallback(
    async (sessionId) => {
      const reqSeq = ++playersReqSeqRef.current;
      if (!sessionId) {
        commitPlayers(EMPTY_ARRAY);
        return EMPTY_ARRAY;
      }
      try {
        const { data: playersData, error } = await supabase
          .from('room_spin_players')
          .select('*')
          .eq('session_id', sessionId)
          .is('refunded_at', null)
          .order('seat_number', { ascending: true });

        if (reqSeq !== playersReqSeqRef.current) {
          return playersRef.current;
        }

        if (error) {
          return playersRef.current;
        }

        if (!playersData?.length) {
          commitPlayers(EMPTY_ARRAY);
          return EMPTY_ARRAY;
        }

        const userIds = playersData.map((p) => p.user_id).filter(Boolean);
        let profiles = null;
        try {
          const { data: profilesData } = await supabase
            .from('v_user_profile_public')
            .select('id, name, avatar_url')
            .in('id', userIds);
          profiles = profilesData;
        } catch {
          profiles = null;
        }

        if (reqSeq !== playersReqSeqRef.current) {
          return playersRef.current;
        }

        const profilesMap = new Map((profiles || []).map((pr) => [String(pr.id), pr]));
        const merged = hydratePlayerProfiles(
          playersData.map((p) => ({
            ...p,
            name: profilesMap.get(String(p.user_id))?.name || p.name || null,
            avatar_url: profilesMap.get(String(p.user_id))?.avatar_url || p.avatar_url || null,
          }))
        );
        commitPlayers(merged);
        return merged;
      } catch {
        return playersRef.current;
      }
    },
    [hydratePlayerProfiles, commitPlayers]
  );

  useEffect(() => {
    if (creatingRef.current || !initialSession) return;
    const isNewSession =
      !currentSessionRef.current ||
      String(currentSessionRef.current.id) !== String(initialSession.id);
    commitSession(initialSession);
    if (isNewSession) {
      void loadPlayers(initialSession.id);
    }
  }, [initialSession, loadPlayers, commitSession]);

  const loadSnapshot = useCallback(
    async ({ silent = false } = {}) => {
      if (!roomId || !roomJoined || creatingRef.current) return;
      const seq = ++snapshotReqSeqRef.current;
      if (
        !silent &&
        !canModerateRef.current &&
        !hasFetchedSnapshotRef.current &&
        !currentSessionRef.current &&
        !initialSessionRef.current
      ) {
        setLoading(true);
      }
      try {
        const { data, error } = await supabase.rpc('get_room_spin_snapshot', {
          p_room_id: roomId,
          p_staff_practice: Boolean(staffPractice),
        });
        if (seq !== snapshotReqSeqRef.current || creatingRef.current) return;
        hasFetchedSnapshotRef.current = true;
        if (!error && data && typeof data === 'object') {
          const nextSess = data.session || null;
          snapshotLoadedSessionIdRef.current = nextSess?.id ? String(nextSess.id) : null;
          playersReqSeqRef.current += 1;
          commitSession(nextSess);
          notifySessionChange(nextSess);
          commitPlayers(hydratePlayerProfiles(Array.isArray(data.players) ? data.players : EMPTY_ARRAY));
          return;
        }
        // Safe fallback if RPC is unavailable in offline test harness
        const { data: fallbackSess } = await supabase
          .from('room_spin_sessions')
          .select('*')
          .eq('room_id', roomId)
          .eq('is_staff_practice', staffPractice)
          .in('status', ['waiting', 'spinning'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (seq !== snapshotReqSeqRef.current || creatingRef.current) return;
        commitSession(fallbackSess || null);
        notifySessionChange(fallbackSess || null);
        if (fallbackSess?.id) {
          await loadPlayers(fallbackSess.id);
        } else {
          playersReqSeqRef.current += 1;
          commitPlayers(EMPTY_ARRAY);
        }
      } catch {
        // Degrade gracefully without hanging UI
      } finally {
        setLoading(false);
      }
    },
    [roomId, roomJoined, staffPractice, hydratePlayerProfiles, loadPlayers, notifySessionChange, commitSession, commitPlayers]
  );

  const runSpinAnimation = useCallback(
    (targetRotation, duration = 8000, onDone = null) => {
      if (spinFrameRef.current) cancelAnimationFrame(spinFrameRef.current);
      if (finishTimeoutRef.current) clearTimeout(finishTimeoutRef.current);

      startSpinSound(Math.max(2, Number(duration || 8000) / 1000));
      setSpinning(true);
      setShowResult(false);
      setWinner(null);

      const startTime = Date.now();
      const startRotation = rotationRef.current;

      const animate = () => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 5);
        const currentRotation = startRotation + targetRotation * eased;
        rotationRef.current = currentRotation;
        if (inlineStage && wheelDiscRef.current?.setAngleRad) {
          wheelDiscRef.current.setAngleRad(currentRotation);
        } else {
          setRotation(currentRotation);
        }

        if (progress < 1) {
          spinFrameRef.current = requestAnimationFrame(animate);
        } else {
          spinFrameRef.current = null;
          if (inlineStage) {
            setRotation(currentRotation);
          }
          stopSpinSound();
          onDone?.();
        }
      };

      spinFrameRef.current = requestAnimationFrame(animate);
    },
    [inlineStage, startSpinSound, stopSpinSound]
  );

  const handleFinishedSession = useCallback(
    async (sessionRow) => {
      if (!sessionRow?.id) return;
      if (handledFinishRef.current === sessionRow.id) return;
      handledFinishRef.current = sessionRow.id;

      commitSession(sessionRow);
      notifySessionChange(null);
      if (spinFrameRef.current) {
        cancelAnimationFrame(spinFrameRef.current);
        spinFrameRef.current = null;
      }
      setSpinning(false);
      stopSpinSound();

      const playersList = await loadPlayers(sessionRow.id);
      const winnerPlayer = playersList.find(
        (p) => String(p.user_id) === String(sessionRow.winner_id)
      );
      if (!winnerPlayer) {
        setTimeout(() => void loadSnapshot({ silent: true }), 800);
        return;
      }

      setWinner(winnerPlayer);
      setWinnerCoins(sessionRow.winner_coins || 0);
      setShowResult(true);
      playResultSound();

      if (String(winnerPlayer.user_id) === String(user?.id)) {
        if (!staffPractice) {
          onSpinResultRef.current?.({
            winnerName: winnerPlayer.name || tRef.current('s2.spinGame.fallbackUser'),
            winnerAvatar: winnerPlayer.avatar_url || null,
            winnerId: winnerPlayer.user_id,
            winnerCoins: sessionRow.winner_coins || 0,
            totalPlayers: playersList.length,
            entryCost: sessionRow.entry_cost || 0,
          });
        }
      }

      finishTimeoutRef.current = setTimeout(() => {
        wheelDiscRef.current?.reset?.();
        rotationRef.current = 0;
        commitSession(null);
        commitPlayers(EMPTY_ARRAY);
        setShowResult(false);
        setWinner(null);
        setWinnerCoins(0);
        setRotation(0);
        setSpinning(false);
        handledFinishRef.current = null;
        animatedSpinSessionIdRef.current = null;
        finishTimeoutRef.current = null;
        void loadSnapshot({ silent: true });
      }, 4500);
    },
    [loadPlayers, loadSnapshot, notifySessionChange, playResultSound, staffPractice, stopSpinSound, user?.id, commitSession, commitPlayers]
  );

  // Reset deduplicated notification signature on room or mode switch
  useEffect(() => {
    lastNotifiedSessionSigRef.current = undefined;
    animatedSpinSessionIdRef.current = null;
    hasFetchedSnapshotRef.current = false;
  }, [roomId, staffPractice]);

  // Fast open: fetch single RPC snapshot immediately (zero sequential waterfall)
  useEffect(() => {
    if (!open || !roomId || !roomJoined) return;
    setErrorMsg('');
    setConfirmCancel(false);
    void loadSnapshot({ silent: Boolean(currentSessionRef.current || initialSessionRef.current) });
  }, [open, roomId, roomJoined, staffPractice, loadSnapshot]);

  // Room session Realtime channel (stable dependency list — no churn on session create)
  useEffect(() => {
    if (!open || !roomId) return undefined;

    let cancelled = false;
    let activeChannel = null;
    const topic = `${staffPractice ? 'staff_practice_' : ''}spin_${roomId}`;

    (async () => {
      await cleanupExistingChannel(topic);
      if (cancelled) return;

      const channel = supabase
        .channel(topic)
        .on('broadcast', { event: 'spin_started' }, ({ payload }) => {
          if (!payload) return;
          const { sessionId, targetRotation, duration } = payload;
          const activeSess = currentSessionRef.current;
          if (!activeSess?.id || String(sessionId) !== String(activeSess.id)) return;
          animatedSpinSessionIdRef.current = String(sessionId);
          runSpinAnimation(targetRotation, duration || 5000, null);
        })
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_spin_sessions',
            filter: `room_id=eq.${roomId}`,
          },
          ({ new: nextSession }) => {
            if (nextSession?.id && Boolean(nextSession.is_staff_practice) !== staffPractice) return;
            if (nextSession?.status === 'finished') {
              void handleFinishedSession(nextSession);
              return;
            }
            if (nextSession?.status === 'cancelled') {
              if (creatingRef.current) return;
              if (
                currentSessionRef.current?.id &&
                String(nextSession.id) !== String(currentSessionRef.current.id)
              ) {
                return;
              }
              snapshotReqSeqRef.current += 1;
              playersReqSeqRef.current += 1;
              animatedSpinSessionIdRef.current = null;
              snapshotLoadedSessionIdRef.current = null;
              if (spinFrameRef.current) {
                cancelAnimationFrame(spinFrameRef.current);
                spinFrameRef.current = null;
              }
              if (finishTimeoutRef.current) {
                clearTimeout(finishTimeoutRef.current);
                finishTimeoutRef.current = null;
              }
              stopSpinSound();
              wheelDiscRef.current?.reset?.();
              rotationRef.current = 0;
              commitSession(null);
              notifySessionChange(null);
              commitPlayers(EMPTY_ARRAY);
              setRotation(0);
              setSpinning(false);
              setConfirmCancel(false);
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
  }, [open, roomId, staffPractice, runSpinAnimation, handleFinishedSession, loadSnapshot, notifySessionChange, commitSession, commitPlayers, stopSpinSound]);

  // Fallback spin animation if status becomes 'spinning' via snapshot/postgres_changes without broadcast
  useEffect(() => {
    if (!open || !currentSession?.id || currentSession.status !== 'spinning' || showResult) {
      return undefined;
    }
    if (animatedSpinSessionIdRef.current === String(currentSession.id)) return undefined;

    const timer = setTimeout(() => {
      if (animatedSpinSessionIdRef.current === String(currentSession.id)) return;
      animatedSpinSessionIdRef.current = String(currentSession.id);
      const slots = Math.max(2, Number(currentSession.max_players) || 4);
      const anglePerSlice = (2 * Math.PI) / slots;
      const winnerPlayer = currentSession.selected_winner_id
        ? players.find((p) => String(p.user_id) === String(currentSession.selected_winner_id))
        : null;
      const winnerSeatIdx = Math.max(0, Number(winnerPlayer?.seat_number || 1) - 1);
      const winnerMidAngle = winnerSeatIdx * anglePerSlice + anglePerSlice / 2;
      const targetAngle = (((-Math.PI / 2 - winnerMidAngle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const startedMs = currentSession.started_at ? Date.parse(currentSession.started_at) : NaN;
      const elapsedMs = Number.isFinite(startedMs) ? Math.max(0, Date.now() - startedMs) : 0;
      const remainingMs = Math.max(1500, 8000 - elapsedMs);
      runSpinAnimation(14 * 2 * Math.PI + targetAngle, remainingMs, null);
    }, 320);

    return () => clearTimeout(timer);
  }, [
    open,
    currentSession?.id,
    currentSession?.status,
    currentSession?.max_players,
    currentSession?.selected_winner_id,
    currentSession?.started_at,
    players,
    showResult,
    runSpinAnimation,
  ]);

  // Scoped players Realtime subscription ONLY for active sessionId
  useEffect(() => {
    if (!open || !currentSession?.id) return undefined;

    let cancelled = false;
    let playersChannel = null;
    const sessionId = currentSession.id;
    const topic = `spin_players_${sessionId}`;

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
            table: 'room_spin_players',
            filter: `session_id=eq.${sessionId}`,
          },
          () => {
            if (creatingRef.current) return;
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

  // Clean reset on close
  useEffect(() => {
    if (open) return;
    lastNotifiedSessionSigRef.current = undefined;
    snapshotReqSeqRef.current += 1;
    playersReqSeqRef.current += 1;
    animatedSpinSessionIdRef.current = null;
    snapshotLoadedSessionIdRef.current = null;
    creatingRef.current = false;
    wheelDiscRef.current?.reset?.();
    rotationRef.current = 0;
    stopSpinSound();
    setConfirmCancel(false);
    setErrorMsg('');
    setShowRoomLb(false);
    if (spinFrameRef.current) {
      cancelAnimationFrame(spinFrameRef.current);
      spinFrameRef.current = null;
    }
    if (finishTimeoutRef.current) {
      clearTimeout(finishTimeoutRef.current);
      finishTimeoutRef.current = null;
    }
    setSpinning(false);
    setCreating(false);
    setJoining(false);
    setLeaving(false);
    setCancelling(false);
    setStartingSpin(false);
    setShowResult(false);
    setWinner(null);
    setWinnerCoins(0);
    setRotation(0);
    handledFinishRef.current = null;
    if (currentSessionRef.current?.status === 'finished') {
      commitSession(null);
      commitPlayers(EMPTY_ARRAY);
    }
  }, [open, stopSpinSound, commitSession, commitPlayers]);

  useEffect(() => {
    return () => {
      if (spinFrameRef.current) cancelAnimationFrame(spinFrameRef.current);
      if (finishTimeoutRef.current) clearTimeout(finishTimeoutRef.current);
      stopSpinSound();
    };
  }, [stopSpinSound]);

  const createSession = async () => {
    if (!canModerate || !roomId || !user?.id || creating) return;
    setErrorMsg('');
    setCreating(true);
    creatingRef.current = true;
    snapshotReqSeqRef.current += 1;
    let releasedViaTimeout = false;
    try {
      const { data, error } = await supabase.rpc('create_spin_session', {
        p_room_id: roomId,
        p_max_players: maxPlayers,
        p_entry_cost: staffPractice ? 0 : entryCost,
      });
      if (error) throw error;
      const createdSession = data && typeof data === 'object' ? data : null;
      if (!createdSession?.id) {
        throw new Error(t('s2.spinGame.errorCreateFailed'));
      }

      let initialPlayers = EMPTY_ARRAY;
      let autoJoinError = '';
      const canAutoJoin = Boolean(
        staffPractice ||
          Number(createdSession.entry_cost || 0) === 0 ||
          Number(userCoins || 0) >= Number(createdSession.entry_cost || 0) ||
          Number(userCoins || 0) === 0
      );
      if (canAutoJoin) {
        try {
          const { data: joinRes, error: joinErr } = await supabase.rpc('join_spin_session', {
            p_session_id: createdSession.id,
            p_user_id: user.id,
          });
          const alreadyJoined = Boolean(
            !joinErr &&
              joinRes?.error &&
              /already joined/i.test(String(joinRes.error))
          );
          if ((!joinErr && joinRes?.success) || alreadyJoined) {
            if (!alreadyJoined) {
              onCoinsUpdated?.();
            }
            const loaded = await loadPlayers(createdSession.id);
            if (loaded.length > 0) {
              initialPlayers = loaded;
            } else {
              const myKnown =
                participantsMapRef.current?.[user.id] ||
                activeParticipantsRef.current?.find((p) => String(p.user_id) === String(user.id));
              initialPlayers = hydratePlayerProfiles([
                {
                  session_id: createdSession.id,
                  user_id: user.id,
                  seat_number: Number(joinRes?.seat_number || 1),
                  name: myKnown?.name || myKnown?.display_name || user?.name || null,
                  avatar_url: myKnown?.avatar_url || user?.avatar_url || null,
                },
              ]);
            }
          } else {
            const detail = joinErr?.message || joinRes?.error || t('s2.spinGame.errorJoinFailed');
            console.warn('[SpinGame] Creator auto-join failed:', detail);
            autoJoinError = detail;
          }
        } catch (joinCatchErr) {
          const detail = joinCatchErr?.message || t('s2.spinGame.errorJoinFailed');
          console.warn('[SpinGame] Creator auto-join threw:', detail);
          autoJoinError = detail;
        }
      }

      // Apply session + initial Seat #1 players atomically so UI never flashes an empty wheel card
      snapshotReqSeqRef.current += 1;
      playersReqSeqRef.current += 1;
      snapshotLoadedSessionIdRef.current = String(createdSession.id);
      wheelDiscRef.current?.reset?.();
      rotationRef.current = 0;
      setRotation(0);
      commitPlayers(initialPlayers);
      commitSession(createdSession);
      notifySessionChange(createdSession);
      if (autoJoinError) {
        setErrorMsg(autoJoinError);
      }
      releasedViaTimeout = true;
      setTimeout(() => {
        creatingRef.current = false;
      }, 350);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorCreateFailed'));
    } finally {
      if (!releasedViaTimeout) {
        creatingRef.current = false;
      }
      setCreating(false);
    }
  };

  const joinSession = async () => {
    if (!currentSession?.id || !user?.id || joining) return;
    setErrorMsg('');
    if (
      !staffPractice &&
      Number(userCoins || 0) > 0 &&
      Number(userCoins) < Number(currentSession.entry_cost || 0)
    ) {
      setErrorMsg(t('s2.spinGame.notEnoughCoinsJoin', { amount: currentSession.entry_cost }));
      return;
    }
    setJoining(true);
    try {
      const { data, error } = await supabase.rpc('join_spin_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error) throw error;
      if (!data?.success) {
        if (/already joined/i.test(String(data?.error || ''))) {
          await loadPlayers(currentSession.id);
          return;
        }
        throw new Error(data?.error || t('s2.spinGame.errorJoinFailed'));
      }
      onCoinsUpdated?.();
      await loadPlayers(currentSession.id);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorJoinFailed'));
    } finally {
      setJoining(false);
    }
  };

  const leaveSession = async () => {
    if (!currentSession?.id || !user?.id || leaving) return;
    setErrorMsg('');
    setLeaving(true);
    try {
      const { data, error } = await supabase.rpc('leave_spin_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t('s2.spinGame.errorLeaveFailed'));
      onCoinsUpdated?.();
      await loadPlayers(currentSession.id);
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorLeaveFailed'));
    } finally {
      setLeaving(false);
    }
  };

  const cancelSession = async () => {
    if (!currentSession?.id || !user?.id || cancelling) return;
    setErrorMsg('');
    setCancelling(true);
    try {
      const { data, error } = await supabase.rpc('cancel_spin_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error || !data?.success) {
        throw new Error(
          data?.error === 'Cannot cancel after start'
            ? t('s2.spinGame.errorCancelAfterStart')
            : t('s2.spinGame.errorCancelUnconfirmed')
        );
      }
      onCoinsUpdated?.();
      snapshotReqSeqRef.current += 1;
      playersReqSeqRef.current += 1;
      animatedSpinSessionIdRef.current = null;
      snapshotLoadedSessionIdRef.current = null;
      if (spinFrameRef.current) {
        cancelAnimationFrame(spinFrameRef.current);
        spinFrameRef.current = null;
      }
      if (finishTimeoutRef.current) {
        clearTimeout(finishTimeoutRef.current);
        finishTimeoutRef.current = null;
      }
      stopSpinSound();
      wheelDiscRef.current?.reset?.();
      rotationRef.current = 0;
      commitSession(null);
      notifySessionChange(null);
      commitPlayers(EMPTY_ARRAY);
      setSpinning(false);
      setShowResult(false);
      setWinner(null);
      setRotation(0);
      setConfirmCancel(false);
      handledFinishRef.current = null;
    } catch (err) {
      setErrorMsg(err?.message || t('s2.spinGame.errorCancelFailed'));
    } finally {
      setCancelling(false);
    }
  };

  const startSpin = async () => {
    if (!currentSession?.id || !canModerate || spinning || startingSpin) return;
    setErrorMsg('');
    if (players.length < 2) {
      setErrorMsg(t('s2.spinGame.needMinPlayersToSpin'));
      return;
    }

    setStartingSpin(true);
    let started = null;
    let winnerPlayer = null;
    try {
      void ensureAudioContext();
      const { data, error: startError } = await supabase.rpc('start_spin_session', {
        p_session_id: currentSession.id,
      });
      if (startError || !data?.success) {
        setErrorMsg(t('s2.spinGame.errorSpinStartFailed'));
        return;
      }
      started = data;

      winnerPlayer = players.find((pl) => String(pl.user_id) === String(started.winner_id));
      if (!winnerPlayer) {
        const reloaded = await loadPlayers(currentSession.id);
        winnerPlayer = reloaded.find((pl) => String(pl.user_id) === String(started.winner_id));
        if (!winnerPlayer) {
          setErrorMsg(t('s2.spinGame.errorGameChanged'));
          return;
        }
      }
    } catch {
      setErrorMsg(t('s2.spinGame.errorSpinStartFailed'));
      return;
    } finally {
      setStartingSpin(false);
    }

    const slots = Math.max(2, Number(currentSession.max_players) || 4);
    const anglePerSlice = (2 * Math.PI) / slots;
    const winnerSeatIdx = winnerPlayer.seat_number - 1;
    const winnerMidAngle = winnerSeatIdx * anglePerSlice + anglePerSlice / 2;
    const pointerAngle = -Math.PI / 2;
    const targetAngle = (((pointerAngle - winnerMidAngle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const extraSpins = (13 + Math.floor(Math.random() * 4)) * 2 * Math.PI;
    const targetRotation = extraSpins + targetAngle;
    const duration = 8000;

    animatedSpinSessionIdRef.current = String(currentSession.id);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'spin_started',
      payload: {
        sessionId: currentSession.id,
        targetRotation,
        duration,
      },
    });

    runSpinAnimation(targetRotation, duration, () => {
      finishTimeoutRef.current = setTimeout(async () => {
        const { data: settled, error: settleError } = await supabase.rpc('finish_spin_session', {
          p_session_id: currentSession.id,
          p_winner_seat: winnerPlayer.seat_number,
        });
        if (settleError || !settled?.success) {
          setErrorMsg(t('s2.spinGame.errorResultUnconfirmed'));
          return;
        }
        onCoinsUpdated?.();
      }, 450);
    });
  };

  if (!open) return null;

  const isJoined = players.some((p) => String(p.user_id) === String(user?.id));
  const maxSeats = Math.max(2, Number(currentSession?.max_players || 4));
  const sessionEntryCost = Number(currentSession?.entry_cost || 0);
  const isFull = players.length >= maxSeats;
  const totalPrize = sessionEntryCost * players.length;
  const netPrize = Math.floor(totalPrize * 0.9);
  const targetNetPrize = Math.floor(sessionEntryCost * maxSeats * 0.9);
  const displayNetPrize = netPrize > 0 ? netPrize : targetNetPrize;
  const setupPreviewPrize = Math.floor(entryCost * maxPlayers * 0.9);

  // Compact minimized pill inside room so mics & chat are 100% clear
  if (inlineStage && minimized) {
    return (
      <button
        type="button"
        data-testid="spin-game-minimized-pill"
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={() => onMinimizeChange?.(false)}
        className="fixed end-3 top-[118px] sm:top-[132px] z-[75] flex items-center gap-2 rounded-full bg-slate-900/90 border border-amber-400/50 px-3 py-1.5 transition touch-manipulation"
      >
        <SpinWheelIcon className="w-6 h-6" live spinSlow={inlineStage ? false : spinning} flat={inlineStage} />
        <div className="text-start">
          <div className="text-[11px] font-black text-amber-200 leading-tight">
            {t('s2.spinGame.title')}
          </div>
          <div className="text-[10px] font-bold text-white/80 leading-tight" dir="ltr">
            {currentSession ? `${players.length}/${maxSeats}` : t('s2.gamesLobby.live')}
          </div>
        </div>
      </button>
    );
  }

  const handleCloseStage = () => {
    setShowRoomLb(false);
    const sid = currentSession?.id || null;
    const shouldCancelEmptyWaiting = Boolean(
      sid &&
        currentSession?.status === 'waiting' &&
        canModerate &&
        String(currentSession.created_by) === String(user?.id) &&
        players.length <= 1 &&
        !cancelling
    );
    if (shouldCancelEmptyWaiting) {
      void cancelSession();
    }
    onClose?.(sid);
  };

  const cardShellClass = inlineStage
    ? 'pointer-events-auto fixed inset-x-0 bottom-[4.75rem] sm:bottom-auto sm:top-[84px] mx-auto z-[75] w-[calc(100%-1.5rem)] max-w-[350px] max-h-[calc(100dvh-11.5rem)] sm:max-h-[calc(100dvh-6.25rem)] rounded-3xl bg-slate-950/60 border border-amber-400/45 flex flex-col'
    : 'relative w-full max-w-md max-h-[86dvh] rounded-3xl bg-slate-950 border border-amber-400/30 shadow-2xl flex flex-col overflow-hidden';

  const stageBody = (
    <div
      data-testid="spin-game-stage"
      dir={isRtl ? 'rtl' : 'ltr'}
      className={cardShellClass}
      onClick={(e) => e.stopPropagation()}
    >
      {staffPractice ? (
        <div
          role="status"
          title={t('s2.spinGame.staffPracticeBanner')}
          className="px-2.5 py-1 text-[10px] font-semibold text-teal-100 bg-teal-900/90 border-b border-teal-400/30 rounded-t-3xl truncate relative z-10 shrink-0"
        >
          {t('s2.spinGame.staffPracticeBanner')}
        </div>
      ) : null}

      {/* Compact Stage Header with Leaderboard, Mute, Minimize & Close targets */}
      <div
        className={`relative z-20 shrink-0 px-3 py-2 flex items-center justify-between border-b border-white/10 bg-slate-950/85 gap-1.5 ${
          staffPractice ? '' : 'rounded-t-3xl'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <SpinWheelIcon
            className="w-7 h-7 shrink-0"
            live={Boolean(currentSession)}
            spinSlow={inlineStage ? false : spinning}
            flat={inlineStage}
          />
          <div className="min-w-0">
            <div className="font-black text-white text-xs sm:text-sm truncate leading-tight">
              {t('s2.spinGame.title')}
            </div>
            <div className="text-[10px] font-bold text-amber-300 leading-tight" dir="ltr">
              🪙 {(userCoins || 0).toLocaleString()}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-testid="spin-room-leaderboard-btn"
            onClick={() => setShowRoomLb((v) => !v)}
            aria-label={t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' })}
            title={t('phase10.arcade.tabLeaderboard', { defaultValue: 'المتصدرون' })}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors touch-manipulation ${
              showRoomLb
                ? 'bg-amber-500 text-slate-950'
                : 'text-amber-300 hover:text-amber-200 hover:bg-white/15'
            }`}
          >
            <Trophy className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-testid="spin-room-mute-btn"
            aria-pressed={soundMuted}
            onClick={() =>
              setSoundMuted((v) => {
                const next = !v;
                try {
                  window.localStorage?.setItem('famo_room_spin_muted', next ? '1' : '0');
                } catch {
                  // non-fatal
                }
                return next;
              })
            }
            aria-label={soundMuted ? t('s2.spinGame.unmuteSound') : t('s2.spinGame.muteSound')}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/15 transition-colors touch-manipulation"
          >
            {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          {typeof onMinimizeChange === 'function' ? (
            <button
              type="button"
              data-testid="spin-game-minimize-btn"
              onClick={() => onMinimizeChange(true)}
              aria-label={t('phase10.spin.minimize', { defaultValue: 'تصغير' })}
              className="w-9 h-9 rounded-full flex items-center justify-center text-white/80 hover:text-amber-200 hover:bg-white/15 transition-colors touch-manipulation"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          ) : null}
          <button
            type="button"
            data-testid="spin-game-close-btn"
            onClick={handleCloseStage}
            aria-label={t('s2.spinGame.close')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-rose-500/30 transition-colors touch-manipulation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {errorMsg ? (
        <div
          role="alert"
          className="relative z-10 mx-2.5 mt-2 rounded-xl border border-rose-400/50 bg-rose-950/90 px-3 py-1.5 text-xs font-semibold text-rose-100 flex items-center justify-between gap-2 shrink-0"
        >
          <span className="truncate">{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="text-rose-200 hover:text-white shrink-0 touch-manipulation">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}

      <div
        className={`relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain rounded-b-3xl px-2.5 py-2 hide-scrollbar ${
          inlineStage ? 'max-h-[min(72dvh,calc(100dvh-10.5rem))]' : ''
        }`}
        style={{ overflowAnchor: 'none' }}
      >
        {showRoomLb ? (
          <ArcadeLeaderboardPanel
            compact
            onBack={() => setShowRoomLb(false)}
            backLabel={t('phase10.spin.backToWheel', { defaultValue: 'العودة للعجلة' })}
          />
        ) : loading ? (
          <div className="flex items-center justify-center py-8 min-h-[280px]">
            <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
          </div>
        ) : showResult && winner ? (
          /* Winner Result */
          <div className="flex flex-col items-center gap-2 py-2.5 text-center bg-slate-900/85 border border-amber-300/25 rounded-2xl px-3">
            <div className="text-4xl">🏆</div>
            <div className="text-white font-black text-base">{t('s2.spinGame.winnerTitle')}</div>
            <img
              src={winner.avatar_url || FALLBACK_AVATAR}
              alt={winner.name}
              className="w-14 h-14 rounded-full border-4 border-amber-400 object-cover"
              onError={(e) => {
                e.currentTarget.src = FALLBACK_AVATAR;
              }}
            />
            <div className="text-amber-300 font-black text-sm">{winner.name}</div>
            <div className="bg-amber-500/25 border border-amber-400/50 rounded-2xl px-4 py-1.5">
              <div className="text-amber-200 text-[11px] font-bold">{t('s2.spinGame.wonLabel')}</div>
              <div className="text-amber-100 text-xl font-black" dir="ltr">
                🪙 {Number(winnerCoins || 0).toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              data-testid="spin-room-close-result-btn"
              onClick={() => {
                if (finishTimeoutRef.current) {
                  clearTimeout(finishTimeoutRef.current);
                  finishTimeoutRef.current = null;
                }
                wheelDiscRef.current?.reset?.();
                rotationRef.current = 0;
                commitSession(null);
                commitPlayers(EMPTY_ARRAY);
                setShowResult(false);
                setWinner(null);
                setWinnerCoins(0);
                setRotation(0);
                setSpinning(false);
                handledFinishRef.current = null;
                animatedSpinSessionIdRef.current = null;
                void loadSnapshot({ silent: true });
              }}
              className="mt-1 px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-colors touch-manipulation"
            >
              {t('phase10.arcade.closeResultBtn', { defaultValue: 'إغلاق النتيجة' })}
            </button>
          </div>
        ) : currentSession ? (
          /* Active Room Session */
          <div className="flex flex-col gap-2">
            {/* Compact Stats Strip */}
            <div className="grid grid-cols-3 bg-slate-900/85 border border-white/15 rounded-2xl px-2 py-1.5 text-center gap-1">
              <div>
                <div className="text-white/75 text-[10px]">{t('s2.spinGame.entryLabel')}</div>
                <div className="text-amber-300 font-black text-xs" dir="ltr">
                  🪙 {sessionEntryCost.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-white/75 text-[10px]">{t('s2.spinGame.playersLabel')}</div>
                <div className="text-white font-black text-xs" dir="ltr">
                  {players.length} / {maxSeats}
                </div>
              </div>
              <div>
                <div className="text-white/75 text-[10px]">{t('s2.spinGame.prizeLabel')}</div>
                <div className="text-emerald-300 font-black text-xs" dir="ltr">
                  🪙 {displayNetPrize.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Live Wheel */}
            <div className="flex justify-center py-0.5">
              <SpinWheelCanvas
                slots={maxSeats}
                players={players}
                rotation={rotation}
                prizeCoins={displayNetPrize}
                size={inlineStage ? 212 : 232}
                spinning={spinning}
                staffPractice={staffPractice}
                renderer={inlineStage ? 'svg' : 'canvas'}
                discRef={inlineStage ? wheelDiscRef : null}
              />
            </div>

            {/* Compact Seats Grid */}
            <div className="grid grid-cols-2 gap-1.5">
              {Array.from({ length: maxSeats }, (_, i) => {
                const player = players.find((p) => Number(p.seat_number) === i + 1);
                return (
                  <div
                    key={i}
                    className={`rounded-xl border px-2 py-1 flex items-center gap-1.5 ${
                      player ? 'border-amber-300/40 bg-slate-800/90' : 'border-white/15 bg-slate-900/75'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: SEAT_COLORS[i % SEAT_COLORS.length] }}
                    />
                    {player ? (
                      <>
                        <img
                          src={player.avatar_url || FALLBACK_AVATAR}
                          alt={player.name}
                          className="w-5 h-5 rounded-full object-cover shrink-0"
                          onError={(e) => {
                            e.currentTarget.src = FALLBACK_AVATAR;
                          }}
                        />
                        <span dir="auto" className="text-white text-[11px] font-bold truncate flex-1">
                          {player.name}
                        </span>
                      </>
                    ) : (
                      <span className="text-white/80 text-[11px] font-medium">
                        {t('s2.spinGame.seatNumber', { seat: i + 1 })}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {currentSession.status === 'waiting' && players.length < 2 ? (
              <div
                data-testid="spin-waiting-players-hint"
                className="rounded-xl bg-amber-950/85 border border-amber-400/35 px-2.5 py-1 text-center text-[11px] font-bold text-amber-200"
              >
                {t('s2.spinGame.needMinPlayersToSpin')}
              </div>
            ) : null}

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {staffPractice && !currentSession.is_staff_practice ? (
                <div
                  data-testid="spin-spectator-note"
                  className="w-full py-1.5 px-2.5 rounded-xl bg-teal-950/85 border border-teal-400/35 text-center text-[11px] font-bold text-teal-200"
                >
                  {t('phase10.spin.spectatorOnlyNote', { defaultValue: 'وضع المشاهدة فقط (حساب إداري)' })}
                </div>
              ) : (
                <>
                  {!isJoined && !isFull && currentSession.status === 'waiting' ? (
                    <button
                      type="button"
                      data-testid="spin-game-join-btn"
                      onClick={joinSession}
                      disabled={
                        joining ||
                        (!staffPractice &&
                          Number(userCoins || 0) > 0 &&
                          Number(userCoins) < sessionEntryCost)
                      }
                      className="flex-1 min-w-[100px] py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs disabled:opacity-50 transition-colors touch-manipulation"
                    >
                      {joining ? (
                        <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                      ) : staffPractice ? (
                        t('s2.spinGame.joinFreePractice')
                      ) : (
                        t('s2.spinGame.joinWithCost', { amount: sessionEntryCost.toLocaleString() })
                      )}
                    </button>
                  ) : null}

                  {isJoined && currentSession.status === 'waiting' ? (
                    <button
                      type="button"
                      onClick={leaveSession}
                      disabled={leaving}
                      className="flex-1 min-w-[96px] py-2 px-3 rounded-xl bg-slate-800/90 border border-white/25 text-white font-bold text-xs hover:bg-slate-700 transition-colors touch-manipulation"
                    >
                      {leaving ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : t('s2.spinGame.leaveAndRefund')}
                    </button>
                  ) : null}

                  {canModerate && currentSession.status === 'waiting' ? (
                    <button
                      type="button"
                      data-testid="spin-game-start-btn"
                      onClick={startSpin}
                      disabled={spinning || startingSpin}
                      className={`flex-1 min-w-[100px] py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs disabled:opacity-50 transition-colors touch-manipulation ${
                        players.length < 2 ? 'opacity-80' : ''
                      }`}
                    >
                      {spinning || startingSpin ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : t('s2.spinGame.spinAction')}
                    </button>
                  ) : null}
                </>
              )}
            </div>

            {/* Inline Cancel Round Controls (no window.confirm) */}
            {canModerate && currentSession.status === 'waiting' ? (
              <div className="pt-0.5">
                {!confirmCancel ? (
                  <button
                    type="button"
                    data-testid="spin-game-cancel-btn"
                    onClick={() => setConfirmCancel(true)}
                    className="w-full py-1.5 rounded-xl bg-slate-900/85 border border-rose-400/35 text-[11px] font-bold text-rose-200 hover:bg-rose-950 transition-colors flex items-center justify-center gap-1 touch-manipulation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('s2.spinGame.cancelGame')}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 rounded-xl bg-slate-900/85 border border-rose-400/40 p-1.5">
                    <button
                      type="button"
                      data-testid="spin-game-confirm-cancel-btn"
                      onClick={cancelSession}
                      disabled={cancelling}
                      className="flex-1 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black transition-colors touch-manipulation"
                    >
                      {cancelling ? <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" /> : t('s2.liveRoom.confirm')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-white/20 text-white text-[11px] font-bold hover:bg-slate-700 touch-manipulation"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : canModerate ? (
          /* Luxury Live-Wheel Setup Screen */
          <div data-testid="spin-game-setup-stage" className="flex flex-col gap-1.5">
            <div className="relative flex flex-col items-center justify-center py-1 rounded-2xl bg-slate-900/85 border border-amber-300/25">
              <SpinWheelCanvas
                slots={maxPlayers}
                players={EMPTY_ARRAY}
                prizeCoins={setupPreviewPrize}
                size={inlineStage ? 152 : 208}
                staffPractice={staffPractice}
                renderer={inlineStage ? 'svg' : 'canvas'}
              />
              <div className="mt-1 flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {`${t('s2.spinGame.prizeLabel')}: ${setupPreviewPrize.toLocaleString()}`}
                </span>
              </div>
            </div>

            {/* Player Count Pills */}
            <div>
              <div className="text-white text-[11px] font-bold mb-1">
                {t('s2.spinGame.numberOfPlayers')}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {MAX_PLAYERS_OPTIONS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setMaxPlayers(n)}
                    className={`py-1 rounded-xl font-black text-xs transition-colors touch-manipulation ${
                      maxPlayers === n
                        ? 'bg-amber-500 text-slate-950 border border-amber-300'
                        : 'bg-slate-900/75 border border-white/20 text-white hover:bg-slate-800/90'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {/* Entry Cost Pills */}
            <div>
              <div className="text-white text-[11px] font-bold mb-1">
                {t('s2.spinGame.entryCostLabel')}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {ENTRY_COST_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setEntryCost(c)}
                    className={`py-1 rounded-xl font-bold text-xs transition-colors touch-manipulation ${
                      entryCost === c
                        ? 'bg-amber-500 text-slate-950 border border-amber-300'
                        : 'bg-slate-900/75 border border-white/20 text-white hover:bg-slate-800/90'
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
              onClick={createSession}
              disabled={creating}
              className="w-full py-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition-colors disabled:opacity-50 touch-manipulation"
            >
              {creating ? (
                <Loader2 className="w-4 h-4 animate-spin mx-auto" />
              ) : (
                t('s2.spinGame.createSpinGame')
              )}
            </button>
          </div>
        ) : (
          <div className="text-center text-white/80 py-5 px-3 rounded-2xl bg-slate-900/85 border border-white/15 flex flex-col items-center gap-2">
            <SpinWheelIcon className="w-12 h-12" flat={inlineStage} />
            <div className="text-xs font-bold text-white">{t('s2.spinGame.noActiveGame')}</div>
            <div className="text-[11px] text-white/80">{t('s2.spinGame.waitForHost')}</div>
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
      className="fixed inset-0 z-[85] bg-black/65 flex items-center justify-center p-4"
      dir={isRtl ? 'rtl' : 'ltr'}
      onClick={handleCloseStage}
    >
      {stageBody}
    </div>
  );
}

function areSpinGamePropsEqual(prev, next) {
  return (
    prev.open === next.open &&
    prev.minimized === next.minimized &&
    prev.inlineStage === next.inlineStage &&
    prev.roomJoined === next.roomJoined &&
    prev.roomId === next.roomId &&
    Boolean(prev.staffPractice) === Boolean(next.staffPractice) &&
    Boolean(prev.canModerate) === Boolean(next.canModerate) &&
    Number(prev.userCoins || 0) === Number(next.userCoins || 0) &&
    String(prev.user?.id || '') === String(next.user?.id || '') &&
    String(prev.user?.name || '') === String(next.user?.name || '') &&
    String(prev.user?.avatar_url || '') === String(next.user?.avatar_url || '') &&
    prev.activeParticipants === next.activeParticipants &&
    prev.participantsMap === next.participantsMap &&
    prev.onSpinResult === next.onSpinResult &&
    String(prev.initialSession?.id || '') === String(next.initialSession?.id || '') &&
    String(prev.initialSession?.status || '') === String(next.initialSession?.status || '') &&
    Number(prev.initialSession?.max_players || 0) === Number(next.initialSession?.max_players || 0) &&
    Number(prev.initialSession?.entry_cost || 0) === Number(next.initialSession?.entry_cost || 0) &&
    String(prev.initialSession?.created_by || '') === String(next.initialSession?.created_by || '') &&
    Boolean(prev.initialSession?.is_staff_practice) === Boolean(next.initialSession?.is_staff_practice) &&
    String(prev.initialSession?.winner_id || '') === String(next.initialSession?.winner_id || '') &&
    String(prev.initialSession?.selected_winner_id || '') === String(next.initialSession?.selected_winner_id || '') &&
    String(prev.initialSession?.started_at || '') === String(next.initialSession?.started_at || '')
  );
}

export default React.memo(SpinGame, areSpinGamePropsEqual);
