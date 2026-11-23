import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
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
  Lock,
  Unlock,
  Users,
  Zap,
  Crown,
  Shuffle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import LudoBoardSvg, { LudoPieceGlyph } from '@/components/games/LudoBoardSvg';
import LudoDice3D from '@/components/games/LudoDice3D';
import LudoGameIcon from '@/components/games/LudoGameIcon';
import LudoEmojiStage, { LudoEmojiPickerButton } from '@/components/games/LudoEmojiStage';
import { playLudoSound } from '@/components/games/ludoSoundEngine';
import ArcadeLeaderboardPanel from '@/components/games/ArcadeLeaderboardPanel';
import {
  FALLBACK_AVATAR,
  MAX_PLAYERS_OPTIONS,
  ENTRY_COST_OPTIONS,
  PLAYER_COLORS,
  LUDO_PERSONAL_TARGET,
  LUDO_TEAM_TARGET,
  getEffectiveBoardMaxPlayers,
  getPlayerColorIndex,
  getRelativeVisualSeat,
  getEffectiveTeam,
  getControlledPlayer,
  getLudoMovablePieces,
  getLudoStepPath,
  getPieceBoardCoords,
} from './ludoUtils';

const TURN_DURATION_SEC = 15;
const STEP_HOP_MS = 125;
const AUTO_MOVE_DELAY_MS = 420;
const TIMER_RING_RADIUS = 15.5;
const TIMER_RING_CIRCUMFERENCE = 2 * Math.PI * TIMER_RING_RADIUS;
const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};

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

export default function LudoGame({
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
  onLudoResult,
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
  const [gameVariant, setGameVariant] = useState('classic');
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [entryCost, setEntryCost] = useState(ENTRY_COST_OPTIONS[1] ?? 100);
  const [teamMode, setTeamMode] = useState(false);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [movingPiece, setMovingPiece] = useState(false);
  const [resigning, setResigning] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [assigningTeam, setAssigningTeam] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const [winner, setWinner] = useState(null);
  const [winningTeam, setWinningTeam] = useState(null);
  const [winningTeamPlayers, setWinningTeamPlayers] = useState([]);
  const [winnerCoins, setWinnerCoins] = useState(0);
  const [resultPlayers, setResultPlayers] = useState([]);
  const [showResult, setShowResult] = useState(false);
  const [lastFinishedSessionId, setLastFinishedSessionId] = useState(null);
  const [rematchInfo, setRematchInfo] = useState(null);
  const [rematchBusy, setRematchBusy] = useState(false);

  const [diceAnimating, setDiceAnimating] = useState(false);
  const [diceDisplay, setDiceDisplay] = useState(null);
  const [lastRoll, setLastRoll] = useState(null);
  const [lastRollByUserId, setLastRollByUserId] = useState({});
  const [movablePieces, setMovablePieces] = useState([]);
  const [selectedPiece, setSelectedPiece] = useState(null);
  const [animatingCoords, setAnimatingCoords] = useState({});
  const [bumpEffect, setBumpEffect] = useState(null);
  const [unlockEffect, setUnlockEffect] = useState(null);
  const [sixFlash, setSixFlash] = useState(false);
  const [turnRemainingSec, setTurnRemainingSec] = useState(null);
  const [turnIntro, setTurnIntro] = useState(null);

  const [ludoEmojiEffects, setLudoEmojiEffects] = useState([]);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [emojiTargetUserId, setEmojiTargetUserId] = useState(null);

  const [soundMuted, setSoundMuted] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage?.getItem('famo_room_ludo_muted') === '1';
    } catch {
      return false;
    }
  });
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showRoomLb, setShowRoomLb] = useState(false);

  const channelRef = useRef(null);
  const playStageRef = useRef(null);
  const playerCardRefs = useRef({});
  const resultFiredRef = useRef(null);
  const snapshotReqSeqRef = useRef(0);
  const creatingRef = useRef(false);
  const movingPieceRef = useRef(false);
  const snapshotLoadedSessionIdRef = useRef(null);
  const lastAnimatedSeqRef = useRef(0);
  const animatedSessionIdRef = useRef(null);
  const localDiceIntervalRef = useRef(null);
  const hopIntervalRef = useRef(null);
  const hopTimeoutRef = useRef(null);
  const autoMoveTimerRef = useRef(null);
  const noticeTimerRef = useRef(null);
  const bumpTimerRef = useRef(null);
  const unlockTimerRef = useRef(null);
  const sixFlashTimerRef = useRef(null);
  const turnIntroTimerRef = useRef(null);
  const emojiTimersRef = useRef(new Set());
  const serverOffsetMsRef = useRef(0);
  const localTurnStartMsRef = useRef(null);
  const autoTriggeredTurnKeyRef = useRef(null);
  const autoAdvanceBusyRef = useRef(false);
  const previousTurnRef = useRef(null);
  const previousStatusRef = useRef(null);
  const disconnectedResignRef = useRef(new Set());
  const lastTrackedRollKeyRef = useRef('');
  const lastNotifiedSessionSigRef = useRef(undefined);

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
  const onLudoResultRef = useRef(onLudoResult);
  onLudoResultRef.current = onLudoResult;
  const onCoinsUpdatedRef = useRef(onCoinsUpdated);
  onCoinsUpdatedRef.current = onCoinsUpdated;
  const tRef = useRef(t);
  tRef.current = t;
  const movePieceRef = useRef(null);
  const loadSnapshotRef = useRef(null);
  const turnAutoStateRef = useRef({});

  // Keep all stakes available even when staffPractice prop is passed
  useEffect(() => {
    void staffPractice;
  }, [staffPractice]);

  const showNotice = useCallback((text, durationMs = 2400) => {
    setNoticeMsg(text || '');
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    if (text) {
      noticeTimerRef.current = setTimeout(() => {
        setNoticeMsg('');
      }, durationMs);
    }
  }, []);

  const notifySessionChange = useCallback((nextSession) => {
    const normalized = nextSession || null;
    const nextSig = normalized
      ? `${normalized.id ?? ''}:${normalized.status ?? ''}:${normalized.current_turn_user_id ?? ''}:${normalized.winner_id ?? ''}:${normalized.winner_team ?? ''}:${normalized.last_move?.seq ?? ''}`
      : 'null';
    if (lastNotifiedSessionSigRef.current === nextSig) return;
    lastNotifiedSessionSigRef.current = nextSig;
    onSessionChangeRef.current?.(normalized);
  }, []);

  const clearTimersAndIntervals = useCallback(() => {
    if (localDiceIntervalRef.current) {
      clearInterval(localDiceIntervalRef.current);
      localDiceIntervalRef.current = null;
    }
    if (hopIntervalRef.current) {
      clearInterval(hopIntervalRef.current);
      hopIntervalRef.current = null;
    }
    if (hopTimeoutRef.current) {
      clearTimeout(hopTimeoutRef.current);
      hopTimeoutRef.current = null;
    }
    if (autoMoveTimerRef.current) {
      clearTimeout(autoMoveTimerRef.current);
      autoMoveTimerRef.current = null;
    }
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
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
    if (turnIntroTimerRef.current) {
      clearTimeout(turnIntroTimerRef.current);
      turnIntroTimerRef.current = null;
    }
    emojiTimersRef.current.forEach((timerId) => clearTimeout(timerId));
    emojiTimersRef.current.clear();
  }, []);

  useEffect(() => {
    return () => {
      clearTimersAndIntervals();
    };
  }, [clearTimersAndIntervals]);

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
        name:
          (p.name && p.name !== 'User' ? p.name : null) ||
          known?.name ||
          known?.display_name ||
          p.name ||
          tRef.current('s2.ludoGame.fallbackUser', { defaultValue: 'User' }),
        avatar_url: p.avatar_url || known?.avatar_url || known?.avatar || null,
      };
    });
  }, []);

  const triggerLastMoveAnimation = useCallback(
    (lastMove, playersList, sessionObj) => {
      if (!lastMove || typeof lastMove !== 'object') return;
      const seq = Number(lastMove.seq || 0);
      if (seq > 0) {
        if (seq <= lastAnimatedSeqRef.current) return;
        lastAnimatedSeqRef.current = seq;
      }

      const variant = sessionObj?.game_variant === 'flash' ? 'flash' : 'classic';
      const isTeam = Boolean(sessionObj?.team_mode && Number(sessionObj?.max_players || 4) === 4);
      const visibleBoardPlayers = (playersList || []).filter(
        (p) => p && !p.refunded_at && (isTeam || !p.left_at)
      );
      const maxP = getEffectiveBoardMaxPlayers(sessionObj, visibleBoardPlayers);

      if (lastMove.action === 'triple_six' || lastMove.triple_six) {
        playLudoSound('bump', soundMutedRef.current);
        showNotice(tRef.current('s2.ludoGame.threeSixesTurnLost', { defaultValue: 'Three 6s! Turn lost.' }));
        return;
      }

      if (lastMove.action === 'pass') {
        showNotice(
          tRef.current('s2.ludoGame.noValidMoveTurnPassed', {
            defaultValue: 'No valid move. Turn passed.',
          }),
          1800
        );
        return;
      }

      if (lastMove.action === 'roll') {
        if (Number(lastMove.roll) === 6) {
          playLudoSound('six', soundMutedRef.current);
          setSixFlash(true);
          if (sixFlashTimerRef.current) clearTimeout(sixFlashTimerRef.current);
          sixFlashTimerRef.current = setTimeout(() => setSixFlash(false), 550);
        }
        return;
      }

      if (lastMove.action === 'move' && lastMove.piece_number && lastMove.piece_owner_id) {
        const pieceNum = Number(lastMove.piece_number);
        const ownerPlayer = visibleBoardPlayers.find(
          (p) => String(p.user_id) === String(lastMove.piece_owner_id)
        );
        const fromPos = Number(lastMove.from_pos);
        const toPos = Number(lastMove.new_pos);
        const rollVal = Number(lastMove.roll || 1);

        if (!ownerPlayer || !Number.isFinite(fromPos) || !Number.isFinite(toPos)) {
          return;
        }

        const pieceKey = `piece${pieceNum}`;
        const animKey = `${ownerPlayer.user_id}-${pieceNum}`;
        const wasUnlocked = Boolean(ownerPlayer.has_captured) && !Boolean(lastMove.lane_unlocked);
        const steps = getLudoStepPath(fromPos, toPos, rollVal, {
          variant,
          hasCaptured: wasUnlocked,
        });

        const coordsList = (steps.length ? steps : [toPos])
          .map((posVal) =>
            getPieceBoardCoords(
              { ...ownerPlayer, [pieceKey]: posVal },
              pieceNum - 1,
              visibleBoardPlayers,
              user?.id,
              maxP
            )
          )
          .filter(Boolean);

        const finishEffects = () => {
          setAnimatingCoords((prev) => {
            if (!prev[animKey]) return prev;
            const next = { ...prev };
            delete next[animKey];
            return next;
          });

          if (lastMove.bumped) {
            const destCoords = coordsList[coordsList.length - 1];
            if (destCoords) {
              setBumpEffect({
                x: destCoords.x,
                y: destCoords.y,
                color: PLAYER_COLORS[destCoords.colorIdx] || '#f43f5e',
                key: `${seq || Date.now()}`,
              });
              if (bumpTimerRef.current) clearTimeout(bumpTimerRef.current);
              bumpTimerRef.current = setTimeout(() => setBumpEffect(null), 650);
            }
            playLudoSound('bump', soundMutedRef.current);
            showNotice(
              tRef.current('s2.ludoGame.bumpedOpponent', {
                defaultValue: 'Opponent sent home!',
              })
            );
          }

          if (lastMove.lane_unlocked) {
            setUnlockEffect({
              userId: ownerPlayer.user_id,
              key: `${seq || Date.now()}`,
            });
            if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
            unlockTimerRef.current = setTimeout(() => setUnlockEffect(null), 1150);
            playLudoSound('unlock', soundMutedRef.current);
            showNotice(
              tRef.current('phase10.ludo.laneUnlockToast', {
                defaultValue: '🔓 Home lane unlocked! Race to the center!',
              }),
              2800
            );
          }

          if (lastMove.piece_finished) {
            playLudoSound('finish', soundMutedRef.current);
            showNotice(
              tRef.current('s2.ludoGame.pieceFinishedToast', {
                defaultValue: 'Piece finished!',
              })
            );
          }
        };

        if (hopIntervalRef.current) {
          clearInterval(hopIntervalRef.current);
          hopIntervalRef.current = null;
        }
        if (hopTimeoutRef.current) {
          clearTimeout(hopTimeoutRef.current);
          hopTimeoutRef.current = null;
        }

        if (coordsList.length <= 1) {
          if (coordsList[0]) {
            setAnimatingCoords({
              [animKey]: { x: coordsList[0].x, y: coordsList[0].y, hopY: 12 },
            });
            playLudoSound(fromPos === -1 && toPos === 0 ? 'exit' : 'step', soundMutedRef.current);
            hopTimeoutRef.current = setTimeout(() => {
              hopTimeoutRef.current = null;
              finishEffects();
            }, STEP_HOP_MS);
          } else {
            finishEffects();
          }
          return;
        }

        let stepIdx = 0;
        const emitStep = (idx) => {
          const pt = coordsList[idx];
          if (!pt) return;
          const isFinal = idx === coordsList.length - 1;
          setAnimatingCoords({
            [animKey]: { x: pt.x, y: pt.y, hopY: isFinal ? 0 : 13 },
          });
          playLudoSound(fromPos === -1 && idx === 0 ? 'exit' : 'step', soundMutedRef.current);
        };

        emitStep(0);
        hopIntervalRef.current = setInterval(() => {
          stepIdx += 1;
          if (stepIdx < coordsList.length) {
            emitStep(stepIdx);
          } else {
            clearInterval(hopIntervalRef.current);
            hopIntervalRef.current = null;
            finishEffects();
          }
        }, STEP_HOP_MS);
      }
    },
    [showNotice, user?.id]
  );

  const loadPlayers = useCallback(
    async (sessionId) => {
      if (!sessionId) {
        setPlayers([]);
        return [];
      }
      try {
        const { data: playersData, error } = await supabase
          .from('room_ludo_players')
          .select('*')
          .eq('session_id', sessionId)
          .is('refunded_at', null)
          .order('seat_number', { ascending: true });

        if (error || !playersData?.length) {
          setPlayers([]);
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
        return merged;
      } catch {
        setPlayers([]);
        return [];
      }
    },
    [hydratePlayerProfiles]
  );

  const handleFinishedSession = useCallback(
    async (sessionRow, playersOverride = null) => {
      if (!sessionRow?.id) return;
      if (resultFiredRef.current === sessionRow.id) return;
      resultFiredRef.current = sessionRow.id;

      if (autoMoveTimerRef.current) {
        clearTimeout(autoMoveTimerRef.current);
        autoMoveTimerRef.current = null;
      }
      if (hopIntervalRef.current) {
        clearInterval(hopIntervalRef.current);
        hopIntervalRef.current = null;
      }

      setCurrentSession(sessionRow);
      notifySessionChange(null);
      setAnimatingCoords({});
      setMovablePieces([]);
      setSelectedPiece(null);
      setLastRoll(null);
      setDiceDisplay(null);
      setDiceAnimating(false);
      setTurnRemainingSec(null);
      setLastFinishedSessionId(sessionRow.id);
      lastFinishedSessionIdRef.current = sessionRow.id;

      let ps = Array.isArray(playersOverride) && playersOverride.length > 0
        ? hydratePlayerProfiles(playersOverride)
        : await loadPlayers(sessionRow.id);

      if (!ps.length && playersRef.current.length > 0) {
        ps = playersRef.current;
      }

      setResultPlayers(ps);

      if (sessionRow.winner_team) {
        const teamWinners = ps
          .filter((p) => getEffectiveTeam(p) === sessionRow.winner_team && !p.refunded_at)
          .sort((a, b) => Number(a.seat_number || 0) - Number(b.seat_number || 0));
        const activeTeamWinners = teamWinners.filter((p) => !p.left_at);
        const displayWinners = activeTeamWinners.length > 0 ? activeTeamWinners : teamWinners;
        const perPlayerPrize = Number(sessionRow.winner_coins || sessionRow.per_player_prize || 0);
        const totalTeamPrize = perPlayerPrize * Math.max(1, displayWinners.length);

        setWinner(null);
        setWinningTeam(sessionRow.winner_team);
        setWinningTeamPlayers(displayWinners);
        setWinnerCoins(perPlayerPrize);
        setShowResult(true);
        showResultRef.current = true;
        playLudoSound('victory', soundMutedRef.current);

        const announcerId = displayWinners[0]?.user_id;
        if (String(announcerId) === String(user?.id) && displayWinners.length > 0) {
          onLudoResultRef.current?.({
            teamMode: true,
            winnerTeam: sessionRow.winner_team,
            winningTeamPlayers: displayWinners.map((p) => ({
              user_id: p.user_id,
              name: p.name,
              avatar_url: p.avatar_url,
              seat_number: p.seat_number,
            })),
            perPlayerPrize,
            totalTeamPrize,
            winnerCoins: perPlayerPrize,
            totalPlayers: ps.length,
          });
        }
      } else {
        const w = ps.find((p) => String(p.user_id) === String(sessionRow.winner_id)) || null;
        if (!w && !sessionRow.winner_id) {
          setTimeout(() => void loadSnapshotRef.current?.({ silent: true }), 500);
          return;
        }
        const resolvedWinner = w || {
          user_id: sessionRow.winner_id,
          name: tRef.current('s2.ludoGame.fallbackPlayer', { defaultValue: 'Winner' }),
          avatar_url: null,
        };
        const prize = Number(sessionRow.winner_coins || 0);

        setWinner(resolvedWinner);
        setWinningTeam(null);
        setWinningTeamPlayers([]);
        setWinnerCoins(prize);
        setShowResult(true);
        showResultRef.current = true;
        playLudoSound('victory', soundMutedRef.current);

        if (String(sessionRow.winner_id) === String(user?.id)) {
          onLudoResultRef.current?.({
            winnerName: resolvedWinner.name,
            winnerAvatar: resolvedWinner.avatar_url,
            winnerId: resolvedWinner.user_id,
            winnerCoins: prize,
            totalPlayers: ps.length,
          });
        }
      }

      onCoinsUpdatedRef.current?.();
      void loadSnapshotRef.current?.({ silent: true });
    },
    [hydratePlayerProfiles, loadPlayers, notifySessionChange, user?.id]
  );

  const loadSnapshot = useCallback(
    async ({ silent = false, forceClearResult = false } = {}) => {
      if (!roomId || !roomJoined || creatingRef.current) return;
      const seq = ++snapshotReqSeqRef.current;
      if (!silent && !currentSessionRef.current && !initialSessionRef.current) {
        setLoading(true);
      }
      try {
        const targetFinishedId = forceClearResult ? null : lastFinishedSessionIdRef.current;
        const { data, error } = await supabase.rpc('get_room_ludo_snapshot', {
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
              showResultRef.current = false;
              setWinner(null);
              setWinningTeam(null);
              setWinningTeamPlayers([]);
              setWinnerCoins(0);
              setLastFinishedSessionId(null);
              lastFinishedSessionIdRef.current = null;
              setRematchInfo(null);
              animatedSessionIdRef.current = String(nextSess.id);
              lastAnimatedSeqRef.current = Number(nextSess.last_move?.seq || 0);
              snapshotLoadedSessionIdRef.current = String(nextSess.id);
              setCurrentSession(nextSess);
              notifySessionChange(nextSess);
              setPlayers(merged);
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
                game_variant: nextSess.game_variant,
                player_count: merged.length,
                player_ids: merged.map((p) => p.user_id),
              });
            }
            return;
          }

          if (nextSess?.status === 'finished') {
            void handleFinishedSession(nextSess, merged);
            return;
          }

          if (nextSess?.id) {
            const sidStr = String(nextSess.id);
            if (animatedSessionIdRef.current !== sidStr) {
              animatedSessionIdRef.current = sidStr;
              lastAnimatedSeqRef.current = Number(nextSess.last_move?.seq || 0);
            } else if (nextSess.last_move) {
              triggerLastMoveAnimation(nextSess.last_move, merged, nextSess);
            }
          } else {
            animatedSessionIdRef.current = null;
            lastAnimatedSeqRef.current = 0;
          }

          snapshotLoadedSessionIdRef.current = nextSess?.id ? String(nextSess.id) : null;
          setCurrentSession(nextSess);
          notifySessionChange(nextSess);
          setPlayers(merged);
          return;
        }

        // Safe fallback if snapshot RPC is unavailable in offline unit harness
        const { data: fallbackSess } = await supabase
          .from('room_ludo_sessions')
          .select('*')
          .eq('room_id', roomId)
          .in('status', ['waiting', 'playing'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (seq !== snapshotReqSeqRef.current || creatingRef.current) return;
        if (showResultRef.current && !forceClearResult) return;

        setCurrentSession(fallbackSess || null);
        notifySessionChange(fallbackSess || null);
        if (fallbackSess?.id) {
          animatedSessionIdRef.current = String(fallbackSess.id);
          lastAnimatedSeqRef.current = Number(fallbackSess.last_move?.seq || 0);
          await loadPlayers(fallbackSess.id);
        } else {
          setPlayers([]);
        }
      } catch {
        // Degrade gracefully without freezing UI
      } finally {
        setLoading(false);
      }
    },
    [
      roomId,
      roomJoined,
      user?.id,
      hydratePlayerProfiles,
      handleFinishedSession,
      loadPlayers,
      notifySessionChange,
      triggerLastMoveAnimation,
    ]
  );
  loadSnapshotRef.current = loadSnapshot;

  useEffect(() => {
    if (creatingRef.current) return;
    if (
      initialSession &&
      !showResultRef.current &&
      (!currentSessionRef.current || currentSessionRef.current.id !== initialSession.id)
    ) {
      if (initialSession.status === 'finished') {
        void handleFinishedSession(initialSession);
        return;
      }
      setCurrentSession(initialSession);
      animatedSessionIdRef.current = String(initialSession.id);
      lastAnimatedSeqRef.current = Number(initialSession.last_move?.seq || 0);
      void loadPlayers(initialSession.id);
    }
  }, [initialSession, handleFinishedSession, loadPlayers]);

  // Reset refs when switching rooms
  useEffect(() => {
    lastNotifiedSessionSigRef.current = undefined;
    snapshotLoadedSessionIdRef.current = null;
    resultFiredRef.current = null;
    animatedSessionIdRef.current = null;
    lastAnimatedSeqRef.current = 0;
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

  // Clean reset when panel closes
  useEffect(() => {
    if (open) return;
    clearTimersAndIntervals();
    setShowSettingsMenu(false);
    setShowRoomLb(false);
    setEmojiPickerOpen(false);
    setConfirmCancel(false);
    setErrorMsg('');
    setNoticeMsg('');
    setDiceAnimating(false);
    setDiceDisplay(null);
    setLastRoll(null);
    setLastRollByUserId({});
    lastTrackedRollKeyRef.current = '';
    setMovablePieces([]);
    setSelectedPiece(null);
    setAnimatingCoords({});
    setBumpEffect(null);
    setUnlockEffect(null);
    setSixFlash(false);
    setTurnIntro(null);
    setTurnRemainingSec(null);
    setLudoEmojiEffects([]);
    setShowResult(false);
    showResultRef.current = false;
    setWinner(null);
    setWinningTeam(null);
    setWinningTeamPlayers([]);
    setWinnerCoins(0);
    setResultPlayers([]);
    setLastFinishedSessionId(null);
    lastFinishedSessionIdRef.current = null;
    setRematchInfo(null);
    resultFiredRef.current = null;
    if (currentSessionRef.current?.status === 'finished') {
      setCurrentSession(null);
    }
  }, [open, clearTimersAndIntervals]);

  // Turn intro toast when game starts or turn changes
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

    // Clear stale dice UI on turn change
    if (turnChanged) {
      setLastRoll(null);
      setDiceDisplay(null);
      setMovablePieces([]);
      setSelectedPiece(null);
    }

    const activePlayer = players.find((p) => String(p.user_id) === currentTurn);
    const turnMax = getEffectiveBoardMaxPlayers(currentSession, visiblePlayers);
    const activeColorIdx = activePlayer ? getPlayerColorIndex(activePlayer, turnMax) : 0;
    setTurnIntro({
      key: `${currentTurn || 'ludo'}_${Date.now()}`,
      title: gameJustStarted
        ? t('s2.ludoGame.startLudo', { defaultValue: 'Ludo' })
        : t('phase10.ludo.waitingForPlayer', {
            name: activePlayer?.name || t('s2.ludoGame.fallbackPlayer', { defaultValue: 'Player' }),
            defaultValue: `Waiting for ${activePlayer?.name || 'Player'}...`,
          }),
      subtitle: activePlayer?.name || t('s2.ludoGame.fallbackPlayer', { defaultValue: 'Player' }),
      color: PLAYER_COLORS[activeColorIdx] || '#f43f5e',
    });

    if (turnIntroTimerRef.current) clearTimeout(turnIntroTimerRef.current);
    turnIntroTimerRef.current = setTimeout(() => setTurnIntro(null), 1600);

    previousTurnRef.current = currentTurn;
    previousStatusRef.current = currentSession?.status || null;
  }, [
    open,
    currentSession?.status,
    currentSession?.current_turn_user_id,
    currentSession?.max_players,
    players,
    showResult,
    t,
  ]);

  useEffect(() => {
    previousTurnRef.current = currentSessionRef.current?.current_turn_user_id
      ? String(currentSessionRef.current.current_turn_user_id)
      : null;
    previousStatusRef.current = currentSessionRef.current?.status || null;
    setLastRollByUserId({});
    lastTrackedRollKeyRef.current = '';
  }, [currentSession?.id]);

  // Track per-player roll values & sequence numbers so every corner 3D die tumbles cleanly
  useEffect(() => {
    const sid = currentSession?.id;
    if (!sid || currentSession?.status !== 'playing') return;
    const lm = currentSession.last_move;
    const lmActor = lm ? String(lm.actor_user_id || lm.user_id || '') : '';
    const lmRoll = Number(lm?.roll || 0);
    const lmSeq = Number(lm?.seq || 0);
    if (lmActor && lmRoll >= 1 && lmRoll <= 6) {
      const trackKey = `${sid}:${lmActor}:${lmSeq}:${lmRoll}`;
      if (lastTrackedRollKeyRef.current !== trackKey) {
        lastTrackedRollKeyRef.current = trackKey;
        setLastRollByUserId((prev) => {
          const prevEntry = prev[lmActor];
          return {
            ...prev,
            [lmActor]: {
              value: lmRoll,
              seq: lmSeq > 0 ? lmSeq : (prevEntry?.seq || 0) + 1,
            },
          };
        });
      }
      return;
    }

    const dispUid = currentSession.display_roll_user_id
      ? String(currentSession.display_roll_user_id)
      : currentSession.current_turn_user_id
        ? String(currentSession.current_turn_user_id)
        : '';
    const dispVal = Number(currentSession.display_roll || currentSession.last_roll || 0);
    if (dispUid && dispVal >= 1 && dispVal <= 6) {
      const trackKey = `${sid}:disp:${dispUid}:${currentSession.turn_started_at || ''}:${dispVal}`;
      if (lastTrackedRollKeyRef.current !== trackKey) {
        lastTrackedRollKeyRef.current = trackKey;
        setLastRollByUserId((prev) => {
          const prevEntry = prev[dispUid];
          if (prevEntry?.value === dispVal) return prev;
          return {
            ...prev,
            [dispUid]: {
              value: dispVal,
              seq: (prevEntry?.seq || 0) + 1,
            },
          };
        });
      }
    }
  }, [
    currentSession?.id,
    currentSession?.status,
    currentSession?.last_move,
    currentSession?.display_roll,
    currentSession?.display_roll_user_id,
    currentSession?.last_roll,
    currentSession?.current_turn_user_id,
    currentSession?.turn_started_at,
  ]);

  // Spawn flying emoji effects cleanly
  const spawnEmojiEffects = useCallback((senderId, targetUserIdOrAll, emojiId, ts = Date.now()) => {
    const isAll = String(targetUserIdOrAll) === 'all';
    const currentPlayers = playersRef.current || [];
    const targets = isAll
      ? currentPlayers
          .filter((p) => String(p.user_id) !== String(senderId))
          .map((p) => String(p.user_id))
      : [String(targetUserIdOrAll)];

    const effectiveTargets = isAll ? (targets.length ? targets : ['all']) : targets;
    const total = effectiveTargets.length;
    const batch = effectiveTargets.map((targetId, idx) => ({
      id: `${senderId}_${targetId}_${ts}_${idx}`,
      emoji: emojiId,
      senderUserId: String(senderId),
      targetUserId: isAll ? 'all' : targetId,
      isAll,
      spreadIndex: idx,
      spreadTotal: total,
    }));

    const createdIds = batch.map((item) => item.id);
    setLudoEmojiEffects((prev) => [...prev, ...batch]);
    playLudoSound('emoji', soundMutedRef.current);

    const timerId = setTimeout(() => {
      emojiTimersRef.current.delete(timerId);
      setLudoEmojiEffects((prev) => prev.filter((x) => !createdIds.includes(x.id)));
    }, 2400);
    emojiTimersRef.current.add(timerId);
  }, []);

  // Room-scoped Realtime channel (stable — zero unfiltered table leaks!)
  useEffect(() => {
    if (!open || !roomId) return undefined;

    let cancelled = false;
    let activeChannel = null;
    const topic = `ludo_${roomId}`;

    (async () => {
      await cleanupExistingChannel(topic);
      if (cancelled) return;

      const channel = supabase
        .channel(topic)
        .on('broadcast', { event: 'ludo_emoji' }, ({ payload }) => {
          if (!payload?.emoji || !payload?.target_user_id) return;
          const senderId = String(payload.sender_user_id || payload.sender_id || '');
          if (senderId && String(senderId) === String(user?.id)) return;
          spawnEmojiEffects(
            senderId,
            payload.is_all ? 'all' : payload.target_user_id,
            payload.emoji,
            payload.ts || Date.now()
          );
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
            table: 'room_ludo_sessions',
            filter: `room_id=eq.${roomId}`,
          },
          ({ new: nextSession }) => {
            if (!nextSession?.id) return;
            if (nextSession.status === 'finished') {
              if (nextSession.last_move) {
                triggerLastMoveAnimation(nextSession.last_move, playersRef.current, nextSession);
              }
              void handleFinishedSession(nextSession);
              return;
            }
            if (nextSession.status === 'cancelled') {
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
              setConfirmCancel(false);
              setShowSettingsMenu(false);
              setAnimatingCoords({});
              setMovablePieces([]);
              setSelectedPiece(null);
              setLastRoll(null);
              setDiceDisplay(null);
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
  }, [open, roomId, user?.id, handleFinishedSession, loadSnapshot, notifySessionChange, spawnEmojiEffects, triggerLastMoveAnimation]);

  // Session-scoped players Realtime channel (strictly filtered by session_id!)
  useEffect(() => {
    if (!open || !currentSession?.id) return undefined;

    let cancelled = false;
    let playersChannel = null;
    const sessionId = currentSession.id;
    const topic = `ludo_players_${sessionId}`;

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
            table: 'room_ludo_players',
            filter: `session_id=eq.${sessionId}`,
          },
          () => {
            void loadSnapshot({ silent: true });
          }
        )
        .subscribe();

      if (cancelled) {
        void supabase.removeChannel(channel);
        return;
      }
      playersChannel = channel;
    })();

    return () => {
      cancelled = true;
      if (playersChannel) {
        void supabase.removeChannel(playersChannel);
      }
    };
  }, [open, currentSession?.id, loadPlayers, loadSnapshot]);

  // Derived session / rules state
  const activeVariant = currentSession?.game_variant === 'flash' ? 'flash' : 'classic';
  const isTeamSession = Boolean(
    currentSession?.team_mode && Number(currentSession?.max_players || 4) === 4
  );
  const personalTarget = LUDO_PERSONAL_TARGET[activeVariant] || 4;
  const teamTarget = LUDO_TEAM_TARGET[activeVariant] || 8;
  const activePlayers = useMemo(
    () => players.filter((p) => !p.refunded_at && !p.left_at),
    [players]
  );
  const visiblePlayers = useMemo(
    () => players.filter((p) => !p.refunded_at && (isTeamSession || !p.left_at)),
    [players, isTeamSession]
  );
  const effectiveBoardMax = useMemo(
    () => getEffectiveBoardMaxPlayers(currentSession, visiblePlayers),
    [currentSession, visiblePlayers]
  );

  const myPlayer = useMemo(
    () => players.find((p) => String(p.user_id) === String(user?.id)) || null,
    [players, user?.id]
  );
  const isJoined = Boolean(myPlayer && !myPlayer.refunded_at);
  const isFull = players.length >= Number(currentSession?.max_players || 0);
  const isMyTurn = Boolean(
    currentSession?.status === 'playing' &&
      !showResult &&
      user?.id &&
      String(currentSession?.current_turn_user_id) === String(user.id) &&
      myPlayer &&
      !myPlayer.left_at &&
      !myPlayer.refunded_at
  );

  const turnPlayer = useMemo(
    () =>
      players.find((p) => String(p.user_id) === String(currentSession?.current_turn_user_id)) ||
      null,
    [players, currentSession?.current_turn_user_id]
  );

  const controlledPlayer = useMemo(() => {
    if (!turnPlayer) return null;
    return getControlledPlayer(turnPlayer, players, currentSession);
  }, [turnPlayer, players, currentSession]);

  const isTeammateHelping = Boolean(
    currentSession?.status === 'playing' &&
      isTeamSession &&
      turnPlayer &&
      controlledPlayer &&
      String(turnPlayer.user_id) !== String(controlledPlayer.user_id)
  );

  const effectiveRoll = useMemo(() => {
    if (currentSession?.status !== 'playing') return 0;
    const localVal = Number(lastRoll || 0);
    const serverVal = Number(currentSession?.last_roll || 0);
    if (isMyTurn) return localVal || serverVal;
    return serverVal || Number(currentSession?.display_roll || 0);
  }, [currentSession?.status, currentSession?.last_roll, currentSession?.display_roll, lastRoll, isMyTurn]);

  const activeMovablePieces = useMemo(() => {
    if (!isMyTurn || diceAnimating || movingPiece || !controlledPlayer) return EMPTY_ARRAY;
    if (movablePieces.length > 0) return movablePieces;
    const rollNow = Number(lastRoll || currentSession?.last_roll || 0);
    if (rollNow < 1 || rollNow > 6) return EMPTY_ARRAY;
    return getLudoMovablePieces(controlledPlayer, rollNow, {
      variant: activeVariant,
      hasCaptured: Boolean(controlledPlayer.has_captured),
    });
  }, [
    isMyTurn,
    diceAnimating,
    movingPiece,
    controlledPlayer,
    movablePieces,
    lastRoll,
    currentSession?.last_roll,
    activeVariant,
  ]);

  const netPrize = Math.floor(Number(currentSession?.entry_cost || 0) * players.length * 0.9);
  const setupPreviewPrize = Math.floor(Number(entryCost || 0) * Number(maxPlayers || 4) * 0.9);

  const activeTurnKey =
    currentSession?.status === 'playing' && !showResult
      ? `${currentSession.id || ''}:${currentSession.current_turn_user_id || ''}:${currentSession.turn_started_at || ''}:${currentSession.last_roll || 0}`
      : null;

  turnAutoStateRef.current = {
    isMyTurn,
    isJoined,
    canModerate: Boolean(canModerate),
    myLeft: Boolean(myPlayer?.left_at),
    rolling,
    movingPiece,
    sessionId: currentSession?.id || null,
  };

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

  // 15-second turn countdown ring + secure server auto_advance_room_ludo_turn on timeout
  useEffect(() => {
    if (currentSession?.status !== 'playing' || showResult) {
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
      const startMs = useServerClock ? parsedTurnStart : localTurnStartMsRef.current || nowMs;
      const elapsedMs = Math.max(0, nowMs - startMs);
      const remMs = TURN_DURATION_SEC * 1000 - elapsedMs;
      const sec = Math.max(0, Math.min(TURN_DURATION_SEC, Math.ceil(remMs / 1000)));
      setTurnRemainingSec(sec);

      const st = turnAutoStateRef.current;
      const canTriggerAuto = (st.isJoined && !st.myLeft) || st.canModerate;
      if (
        sec === 0 &&
        canTriggerAuto &&
        st.sessionId &&
        !st.rolling &&
        !st.movingPiece &&
        !autoAdvanceBusyRef.current &&
        autoTriggeredTurnKeyRef.current !== activeTurnKey
      ) {
        autoTriggeredTurnKeyRef.current = activeTurnKey;
        autoAdvanceBusyRef.current = true;
        supabase
          .rpc('auto_advance_room_ludo_turn', { p_session_id: st.sessionId })
          .then(({ data }) => {
            if (data?.last_move) {
              triggerLastMoveAnimation(data.last_move, playersRef.current, currentSessionRef.current);
            }
            if (data?.winner) {
              onCoinsUpdatedRef.current?.();
            }
            void loadSnapshotRef.current?.({ silent: true });
          })
          .catch(() => {
            // Allow retry on next cycle if RPC failed transiently
            setTimeout(() => {
              if (autoTriggeredTurnKeyRef.current === activeTurnKey) {
                autoTriggeredTurnKeyRef.current = null;
              }
            }, 2200);
          })
          .finally(() => {
            autoAdvanceBusyRef.current = false;
          });
      }
    };

    computeRemaining();
    const interval = setInterval(computeRemaining, 250);
    return () => clearInterval(interval);
  }, [activeTurnKey, currentSession?.status, currentSession?.turn_started_at, showResult, triggerLastMoveAnimation]);

  // Watchdog: auto-resign disconnected active turn player after 45s offline
  useEffect(() => {
    if (!roomId || !currentSession?.id || currentSession?.status !== 'playing') return undefined;

    let stopped = false;
    const tick = async () => {
      try {
        const turnUid = currentSession.current_turn_user_id;
        if (!turnUid) return;
        const tp = players.find((p) => String(p.user_id) === String(turnUid));
        if (!tp || tp.left_at || tp.refunded_at) return;

        const { data: participant } = await supabase
          .from('live_room_participants')
          .select('user_id,left_at,last_seen_at')
          .eq('room_id', roomId)
          .eq('user_id', turnUid)
          .maybeSingle();

        if (stopped) return;
        const lastSeen = participant?.last_seen_at ? new Date(participant.last_seen_at).getTime() : 0;
        const offlineMs = Date.now() - lastSeen;
        const isDisconnected = !participant || participant.left_at || !lastSeen || offlineMs > 45000;
        if (!isDisconnected) return;

        const key = `${currentSession.id}:${turnUid}`;
        if (disconnectedResignRef.current.has(key)) return;
        disconnectedResignRef.current.add(key);

        const { data, error } = await supabase.rpc('resign_ludo_game', {
          p_session_id: currentSession.id,
          p_user_id: turnUid,
        });
        if (error || data?.success === false) {
          disconnectedResignRef.current.delete(key);
          return;
        }
        onCoinsUpdatedRef.current?.();
        await loadSnapshot({ silent: true });
      } catch {
        // non-fatal watchdog tick
      }
    };

    const interval = setInterval(tick, 6000);
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [roomId, currentSession?.id, currentSession?.status, currentSession?.current_turn_user_id, players, loadSnapshot]);

  // ─── Actions ────────────────────────────────────────────────────────
  const createSession = async () => {
    if (!canModerate || !roomId || !user?.id || creating) return;
    setErrorMsg('');
    if (entryCost > 0 && Number(userCoins || 0) < Number(entryCost)) {
      setErrorMsg(
        t('s2.ludoGame.needCoinsToJoin', {
          amount: Number(entryCost).toLocaleString(),
          defaultValue: `Need ${Number(entryCost).toLocaleString()} coins to join`,
        })
      );
      return;
    }

    setCreating(true);
    creatingRef.current = true;
    snapshotReqSeqRef.current += 1;
    let releasedViaTimeout = false;
    try {
      const { data, error } = await supabase.rpc('create_board_game_session', {
        p_game: 'ludo',
        p_room_id: roomId,
        p_max_players: maxPlayers,
        p_entry_cost: entryCost,
        p_team_mode: maxPlayers === 4 && teamMode,
        p_game_variant: gameVariant,
      });
      if (error) throw error;
      const createdSession = data && typeof data === 'object' ? data : null;
      if (!createdSession?.id) {
        throw new Error(t('s2.ludoGame.errorCreateFailed', { defaultValue: 'Failed to create' }));
      }

      onCoinsUpdatedRef.current?.();

      // Creator is auto-joined into Seat #1 atomically in create_board_game_session
      let initialPlayers = await loadPlayers(createdSession.id);
      if (!initialPlayers.length) {
        const myKnown =
          participantsMapRef.current?.[user.id] ||
          activeParticipantsRef.current?.find((p) => String(p.user_id) === String(user.id));
        initialPlayers = hydratePlayerProfiles([
          {
            id: `local-seat-${user.id}`,
            session_id: createdSession.id,
            user_id: user.id,
            seat_number: 1,
            color: PLAYER_COLORS[0],
            team_key: createdSession.team_mode ? 'A' : null,
            piece1: -1,
            piece2: -1,
            piece3: -1,
            piece4: -1,
            pieces_finished: 0,
            has_captured: false,
            captures_count: 0,
            name: myKnown?.name || myKnown?.display_name || user?.name || null,
            avatar_url: myKnown?.avatar_url || user?.avatar_url || null,
          },
        ]);
      }

      snapshotReqSeqRef.current += 1;
      snapshotLoadedSessionIdRef.current = String(createdSession.id);
      animatedSessionIdRef.current = String(createdSession.id);
      lastAnimatedSeqRef.current = 0;
      setPlayers(initialPlayers);
      setCurrentSession(createdSession);
      notifySessionChange(createdSession);
      releasedViaTimeout = true;
      setTimeout(() => {
        creatingRef.current = false;
      }, 350);
    } catch (err) {
      const raw = String(err?.message || '');
      if (raw.includes('not_enough_coins')) {
        setErrorMsg(
          t('s2.ludoGame.needCoinsToJoin', {
            amount: Number(entryCost).toLocaleString(),
            defaultValue: `Need ${Number(entryCost).toLocaleString()} coins to join`,
          })
        );
      } else {
        setErrorMsg(raw || t('s2.ludoGame.errorCreateFailed', { defaultValue: 'Failed to create' }));
      }
    } finally {
      if (!releasedViaTimeout) creatingRef.current = false;
      setCreating(false);
    }
  };

  const joinSession = async () => {
    if (!currentSession?.id || !user?.id || joining) return;
    setErrorMsg('');
    if (Number(userCoins || 0) < Number(currentSession.entry_cost || 0)) {
      setErrorMsg(
        t('s2.ludoGame.needCoinsToJoin', {
          amount: Number(currentSession.entry_cost || 0).toLocaleString(),
          defaultValue: `Need ${Number(currentSession.entry_cost || 0).toLocaleString()} coins to join`,
        })
      );
      return;
    }
    setJoining(true);
    try {
      const { data, error } = await supabase.rpc('join_ludo_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error) throw error;
      if (data?.success === false) {
        throw new Error(data?.error || t('s2.ludoGame.errorJoinFailed', { defaultValue: 'Failed to join' }));
      }
      onCoinsUpdatedRef.current?.();
      await loadSnapshot({ silent: true });
    } catch (err) {
      setErrorMsg(err?.message || t('s2.ludoGame.errorJoinFailed', { defaultValue: 'Failed to join' }));
    } finally {
      setJoining(false);
    }
  };

  const leaveSession = async () => {
    if (!currentSession?.id || !user?.id || leaving) return;
    setErrorMsg('');
    setLeaving(true);
    try {
      const { data, error } = await supabase.rpc('leave_ludo_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error) throw error;
      if (data?.success === false) {
        throw new Error(data?.error || t('s2.ludoGame.errorLeaveFailed', { defaultValue: 'Failed to leave' }));
      }
      onCoinsUpdatedRef.current?.();
      await loadSnapshot({ silent: true });
    } catch (err) {
      setErrorMsg(err?.message || t('s2.ludoGame.errorLeaveFailed', { defaultValue: 'Failed to leave' }));
    } finally {
      setLeaving(false);
    }
  };

  const swapPlayerTeam = async (playerToMove) => {
    if (!currentSession?.id || !playerToMove || assigningTeam || players.length !== 4) return;
    setErrorMsg('');
    const currentTeam = getEffectiveTeam(playerToMove);
    const partnerFromOtherTeam = players.find(
      (p) => String(p.id) !== String(playerToMove.id) && getEffectiveTeam(p) !== currentTeam
    );
    if (!partnerFromOtherTeam) return;

    setAssigningTeam(true);
    try {
      const assignments = players.map((p) => {
        if (String(p.id) === String(playerToMove.id)) {
          return { id: p.id, seat: Number(partnerFromOtherTeam.seat_number) };
        }
        if (String(p.id) === String(partnerFromOtherTeam.id)) {
          return { id: p.id, seat: Number(playerToMove.seat_number) };
        }
        return { id: p.id, seat: Number(p.seat_number) };
      });
      const { error } = await supabase.rpc('set_board_game_teams', {
        p_game: 'ludo',
        p_session_id: currentSession.id,
        p_assignments: assignments,
      });
      if (error) throw error;
      await loadSnapshot({ silent: true });
    } catch (err) {
      setErrorMsg(
        err?.message || t('s2.ludoGame.errorSaveTeamsFailed', { defaultValue: 'Failed to save teams' })
      );
    } finally {
      setAssigningTeam(false);
    }
  };

  const assignRandomTeams = async () => {
    if (!currentSession?.id || assigningTeam || players.length !== 4) return;
    setErrorMsg('');
    setAssigningTeam(true);
    try {
      const shuffled = [...players].sort(() => Math.random() - 0.5);
      const assignments = shuffled.map((p, idx) => ({
        id: p.id,
        seat: idx + 1,
      }));
      const { error } = await supabase.rpc('set_board_game_teams', {
        p_game: 'ludo',
        p_session_id: currentSession.id,
        p_assignments: assignments,
      });
      if (error) throw error;
      await loadSnapshot({ silent: true });
    } catch (err) {
      setErrorMsg(
        err?.message || t('s2.ludoGame.errorSaveTeamsFailed', { defaultValue: 'Failed to save teams' })
      );
    } finally {
      setAssigningTeam(false);
    }
  };

  const startGame = async () => {
    if (!currentSession?.id || !canModerate || starting) return;
    setErrorMsg('');
    if (isTeamSession && activePlayers.length !== 4) {
      setErrorMsg(
        t('s2.ludoGame.teamModeRequiresFour', {
          defaultValue: 'Team mode requires exactly 4 players',
        })
      );
      return;
    }
    if (!isTeamSession && activePlayers.length < 2) {
      setErrorMsg(
        t('s2.ludoGame.needMinPlayers', { defaultValue: 'Need at least 2 players' })
      );
      return;
    }
    setStarting(true);
    try {
      const { data, error } = await supabase.rpc('start_board_game_session', {
        p_game: 'ludo',
        p_session_id: currentSession.id,
      });
      if (error) throw error;
      if (data && typeof data === 'object' && data.id) {
        setCurrentSession(data);
        notifySessionChange(data);
      }
      await loadSnapshot({ silent: true });
    } catch (err) {
      setErrorMsg(
        err?.message || t('s2.ludoGame.errorStartFailed', { defaultValue: 'Failed to start game' })
      );
    } finally {
      setStarting(false);
    }
  };

  const cancelSession = async () => {
    if (!currentSession?.id || !user?.id || cancelling) return;
    setErrorMsg('');
    setCancelling(true);
    try {
      const { data, error } = await supabase.rpc('cancel_ludo_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error || data?.success === false) {
        throw new Error(
          data?.error || t('s2.ludoGame.errorCancelFailed', { defaultValue: 'Failed to cancel' })
        );
      }
      onCoinsUpdatedRef.current?.();
      snapshotReqSeqRef.current += 1;
      snapshotLoadedSessionIdRef.current = null;
      setCurrentSession(null);
      notifySessionChange(null);
      setPlayers([]);
      setConfirmCancel(false);
      setShowSettingsMenu(false);
      setAnimatingCoords({});
      setMovablePieces([]);
      setSelectedPiece(null);
      setLastRoll(null);
      setDiceDisplay(null);
      setTurnRemainingSec(null);
    } catch (err) {
      setErrorMsg(
        err?.message || t('s2.ludoGame.errorCancelFailed', { defaultValue: 'Failed to cancel' })
      );
    } finally {
      setCancelling(false);
    }
  };

  const resignSession = async () => {
    if (!currentSession?.id || !user?.id || resigning) return;
    setErrorMsg('');
    setResigning(true);
    try {
      const { data, error } = await supabase.rpc('resign_ludo_game', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error || data?.success === false) {
        throw new Error(
          data?.error || t('s2.ludoGame.errorResignFailed', { defaultValue: 'Failed to resign' })
        );
      }
      onCoinsUpdatedRef.current?.();
      setShowSettingsMenu(false);
      if (data?.game_ended) {
        if (!data?.winner_id && !data?.winner_team) {
          setCurrentSession(null);
          notifySessionChange(null);
          setPlayers([]);
        } else {
          await handleFinishedSession({
            ...currentSession,
            status: 'finished',
            winner_id: data.winner_id || null,
            winner_team: data.winner_team || null,
            winner_coins: Number(data.winner_coins || 0),
          });
        }
      } else {
        await loadSnapshot({ silent: true });
      }
    } catch (err) {
      setErrorMsg(
        err?.message || t('s2.ludoGame.errorResignFailed', { defaultValue: 'Failed to resign' })
      );
    } finally {
      setResigning(false);
    }
  };

  const movePiece = useCallback(
    async (pieceNumber) => {
      const sess = currentSessionRef.current;
      if (!sess?.id || !user?.id || movingPieceRef.current) return;
      if (autoMoveTimerRef.current) {
        clearTimeout(autoMoveTimerRef.current);
        autoMoveTimerRef.current = null;
      }

      movingPieceRef.current = true;
      setMovingPiece(true);
      setSelectedPiece(pieceNumber);
      setMovablePieces([]);
      setErrorMsg('');

      try {
        const { data, error } = await supabase.rpc('move_ludo_piece', {
          p_session_id: sess.id,
          p_user_id: user.id,
          p_piece_number: pieceNumber,
        });
        if (error) throw error;
        if (data?.success === false) {
          throw new Error(
            data?.error || tRef.current('s2.ludoGame.errorMoveFailed', { defaultValue: 'Failed to move piece' })
          );
        }

        const ownerId = data?.piece_owner_id || controlledPlayer?.user_id || user.id;
        const pieceKey = `piece${data?.piece_number || pieceNumber}`;
        const updatedPlayers = playersRef.current.map((p) => {
          if (String(p.user_id) !== String(ownerId)) return p;
          const nextP = { ...p };
          if (typeof data?.new_pos === 'number') {
            nextP[pieceKey] = data.new_pos;
          }
          if (data?.lane_unlocked) {
            nextP.has_captured = true;
            nextP.captures_count = Number(p.captures_count || 0) + 1;
          } else if (data?.bumped) {
            nextP.captures_count = Number(p.captures_count || 0) + 1;
          }
          if (data?.piece_finished) {
            nextP.pieces_finished = Number(p.pieces_finished || 0) + 1;
          }
          return nextP;
        });

        setPlayers(updatedPlayers);

        const moveEvent = data?.last_move || {
          seq: lastAnimatedSeqRef.current + 1,
          action: 'move',
          actor_user_id: user.id,
          piece_owner_id: ownerId,
          piece_number: data?.piece_number || pieceNumber,
          roll: data?.roll || lastRoll || sess.last_roll || 1,
          from_pos: data?.from_pos,
          new_pos: data?.new_pos,
          bumped: Boolean(data?.bumped),
          lane_unlocked: Boolean(data?.lane_unlocked),
          piece_finished: Boolean(data?.piece_finished),
        };
        triggerLastMoveAnimation(moveEvent, updatedPlayers, sess);

        if (data?.extra_turn && !data?.winner) {
          setLastRoll(null);
          setDiceDisplay(null);
          if (!data?.bumped && !data?.piece_finished && !data?.lane_unlocked) {
            showNotice(
              tRef.current('s2.ludoGame.rolledSixPlayAgain', {
                defaultValue: 'Extra turn! Roll again!',
              }),
              2000
            );
          }
        } else {
          setLastRoll(null);
          setDiceDisplay(null);
        }

        if (data?.winner) {
          const finishedSession = {
            ...sess,
            status: 'finished',
            winner_id: data.winner_id || sess.winner_id || user.id,
            winner_team: data.winner_team || null,
            winner_coins: Number(data.winner_coins || data.per_player_prize || 0),
            per_player_prize: Number(data.per_player_prize || data.winner_coins || 0),
          };
          await handleFinishedSession(finishedSession, updatedPlayers);
        } else {
          onCoinsUpdatedRef.current?.();
          await loadSnapshotRef.current?.({ silent: true });
        }
      } catch (err) {
        setErrorMsg(
          err?.message ||
            tRef.current('s2.ludoGame.errorMoveFailed', { defaultValue: 'Failed to move piece' })
        );
        await loadSnapshotRef.current?.({ silent: true });
      } finally {
        setSelectedPiece(null);
        setMovingPiece(false);
        movingPieceRef.current = false;
      }
    },
    [controlledPlayer?.user_id, handleFinishedSession, lastRoll, showNotice, triggerLastMoveAnimation, user?.id]
  );
  movePieceRef.current = movePiece;

  const rollDice = async () => {
    if (!currentSession?.id || !user?.id || !isMyTurn || rolling || movingPiece) return;
    if (Number(lastRoll || currentSession.last_roll || 0) > 0 && activeMovablePieces.length > 0) {
      return;
    }

    setErrorMsg('');
    setRolling(true);
    setDiceAnimating(true);
    playLudoSound('roll', soundMutedRef.current);

    if (localDiceIntervalRef.current) clearInterval(localDiceIntervalRef.current);
    let ticks = 0;
    localDiceIntervalRef.current = setInterval(() => {
      setDiceDisplay(Math.floor(Math.random() * 6) + 1);
      ticks += 1;
      if (ticks >= 6) {
        clearInterval(localDiceIntervalRef.current);
        localDiceIntervalRef.current = null;
      }
    }, 60);

    try {
      const { data, error } = await supabase.rpc('get_ludo_roll', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (localDiceIntervalRef.current) {
        clearInterval(localDiceIntervalRef.current);
        localDiceIntervalRef.current = null;
      }
      setDiceAnimating(false);

      if (error) throw error;
      if (data?.success === false) {
        throw new Error(
          data?.error || t('s2.ludoGame.errorRollFailed', { defaultValue: 'Failed to roll' })
        );
      }

      const rollVal = Number(data?.roll || 0);
      setDiceDisplay(rollVal || null);
      setLastRoll(rollVal || null);

      const moveSeq = Number(data?.last_move?.seq || 0);
      if (moveSeq) {
        lastAnimatedSeqRef.current = Math.max(lastAnimatedSeqRef.current, moveSeq);
      }
      if (rollVal >= 1 && rollVal <= 6 && user?.id) {
        const myUid = String(user.id);
        setLastRollByUserId((prev) => ({
          ...prev,
          [myUid]: {
            value: rollVal,
            seq: moveSeq > 0 ? moveSeq : (prev[myUid]?.seq || 0) + 1,
          },
        }));
      }

      if (rollVal === 6 && !data?.triple_six) {
        playLudoSound('six', soundMutedRef.current);
        setSixFlash(true);
        if (sixFlashTimerRef.current) clearTimeout(sixFlashTimerRef.current);
        sixFlashTimerRef.current = setTimeout(() => setSixFlash(false), 550);
      }

      if (data?.triple_six) {
        playLudoSound('bump', soundMutedRef.current);
        showNotice(t('s2.ludoGame.threeSixesTurnLost', { defaultValue: 'Three 6s! Turn lost.' }));
        setLastRoll(null);
        setMovablePieces([]);
        await loadSnapshot({ silent: true });
        return;
      }

      if (data?.turn_passed) {
        showNotice(
          data?.all_in_home
            ? t('s2.ludoGame.needSixTurnPassed', { defaultValue: 'Need 6 to start. Turn passed.' })
            : t('s2.ludoGame.noValidMoveTurnPassed', { defaultValue: 'No valid move. Turn passed.' }),
          1800
        );
        setLastRoll(null);
        setMovablePieces([]);
        await loadSnapshot({ silent: true });
        return;
      }

      const targetOwnerId = data?.controlled_user_id || controlledPlayer?.user_id || user.id;
      const ownerPlayer =
        playersRef.current.find((p) => String(p.user_id) === String(targetOwnerId)) ||
        controlledPlayer;

      const movable = Array.isArray(data?.movable_pieces)
        ? data.movable_pieces.map(Number).filter((n) => n >= 1 && n <= 4)
        : ownerPlayer
          ? getLudoMovablePieces(ownerPlayer, rollVal, {
              variant: activeVariant,
              hasCaptured: Boolean(ownerPlayer.has_captured),
            })
          : [];

      setMovablePieces(movable);
      setCurrentSession((prev) =>
        prev ? { ...prev, last_roll: rollVal, display_roll: rollVal, display_roll_user_id: user.id } : prev
      );

      if (movable.length === 0) {
        setLastRoll(null);
        await loadSnapshot({ silent: true });
        return;
      }

      if (movable.length === 1) {
        if (autoMoveTimerRef.current) clearTimeout(autoMoveTimerRef.current);
        autoMoveTimerRef.current = setTimeout(() => {
          autoMoveTimerRef.current = null;
          void movePieceRef.current?.(movable[0]);
        }, AUTO_MOVE_DELAY_MS);
      } else {
        showNotice(
          t('s2.ludoGame.tapHighlightedPiece', {
            defaultValue: 'Tap a highlighted piece to move.',
          }),
          2600
        );
      }
    } catch (err) {
      if (localDiceIntervalRef.current) {
        clearInterval(localDiceIntervalRef.current);
        localDiceIntervalRef.current = null;
      }
      setDiceAnimating(false);
      setErrorMsg(
        err?.message || t('s2.ludoGame.errorRollFailed', { defaultValue: 'Failed to roll' })
      );
    } finally {
      setRolling(false);
    }
  };

  const handlePieceClick = useCallback(
    (pieceNum) => {
      if (!isMyTurn || movingPieceRef.current) return;
      if (!activeMovablePieces.includes(pieceNum)) return;
      void movePieceRef.current?.(pieceNum);
    },
    [isMyTurn, activeMovablePieces]
  );

  const handleSendLudoEmoji = useCallback(
    (targetUserIdOrAll, emojiObj) => {
      if (!currentSession?.id || !user?.id || !emojiObj) return;
      const emojiId = typeof emojiObj === 'object' ? emojiObj.id : String(emojiObj);
      const isAll = String(targetUserIdOrAll) === 'all';
      const ts = Date.now();

      spawnEmojiEffects(user.id, targetUserIdOrAll, emojiId, ts);

      channelRef.current?.send({
        type: 'broadcast',
        event: 'ludo_emoji',
        payload: {
          session_id: currentSession.id,
          room_id: roomId,
          sender_id: user.id,
          sender_user_id: user.id,
          target_user_id: targetUserIdOrAll,
          is_all: isAll,
          emoji: emojiId,
          ts,
        },
      });
    },
    [currentSession?.id, roomId, spawnEmojiEffects, user?.id]
  );

  const handleClose = () => {
    setShowSettingsMenu(false);
    setShowRoomLb(false);
    setEmojiPickerOpen(false);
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
    setWinningTeam(null);
    setWinningTeamPlayers([]);
    setWinnerCoins(0);
    setResultPlayers([]);
    setLastFinishedSessionId(null);
    lastFinishedSessionIdRef.current = null;
    setRematchInfo(null);
    setCurrentSession(null);
    setPlayers([]);
    notifySessionChange(null);
    void loadSnapshot({ silent: true, forceClearResult: true });
  };

  const handleRematch = async () => {
    const targetId = lastFinishedSessionIdRef.current || currentSession?.id;
    if (!targetId || rematchBusy) return;
    setErrorMsg('');
    setRematchBusy(true);
    try {
      const { data, error } = await supabase.rpc('request_room_ludo_rematch', {
        p_session_id: targetId,
      });
      if (error) throw error;
      if (data?.success === false) {
        throw new Error(
          data?.error || t('s2.ludoGame.errorJoinFailed', { defaultValue: 'Failed to join' })
        );
      }

      onCoinsUpdatedRef.current?.();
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
              game_variant: nextSess.game_variant,
              player_count: nextCount,
              player_ids: nextIds,
            },
          },
        });

        resultFiredRef.current = null;
        setShowResult(false);
        showResultRef.current = false;
        setWinner(null);
        setWinningTeam(null);
        setWinningTeamPlayers([]);
        setWinnerCoins(0);
        setResultPlayers([]);
        setLastFinishedSessionId(null);
        lastFinishedSessionIdRef.current = null;
        setRematchInfo(null);
        snapshotReqSeqRef.current += 1;
        snapshotLoadedSessionIdRef.current = String(nextSess.id);
        animatedSessionIdRef.current = String(nextSess.id);
        lastAnimatedSeqRef.current = Number(nextSess.last_move?.seq || 0);
        setCurrentSession(nextSess);
        notifySessionChange(nextSess);
        if (nextPlayers) {
          setPlayers(nextPlayers);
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
          t('s2.ludoGame.needCoinsToJoin', {
            amount: Number(currentSession?.entry_cost || 0).toLocaleString(),
            defaultValue: `Need ${Number(currentSession?.entry_cost || 0).toLocaleString()} coins to join`,
          })
        );
      } else {
        setErrorMsg(raw || t('s2.ludoGame.errorJoinFailed', { defaultValue: 'Failed to join' }));
      }
    } finally {
      setRematchBusy(false);
    }
  };

  const toggleSoundMute = () => {
    setSoundMuted((v) => {
      const next = !v;
      try {
        window.localStorage?.setItem('famo_room_ludo_muted', next ? '1' : '0');
      } catch {
        // non-fatal
      }
      return next;
    });
  };

  const cornerPlayers = useMemo(() => {
    const slots = { topLeft: null, topRight: null, bottomLeft: null, bottomRight: null };
    if (!visiblePlayers.length) return slots;
    for (const p of visiblePlayers) {
      const vIdx = getRelativeVisualSeat(p, visiblePlayers, user?.id, effectiveBoardMax);
      if (vIdx === 0) slots.bottomLeft = p;
      else if (vIdx === 1) slots.bottomRight = p;
      else if (vIdx === 2) slots.topRight = p;
      else if (vIdx === 3) slots.topLeft = p;
    }
    return slots;
  }, [visiblePlayers, user?.id, effectiveBoardMax]);

  // ─── Corner-Anchored Player Card + 3D Dice Renderer ─────────────────
  const renderCornerSlot = (p, cornerKey, diceSide = 'right') => {
    if (!p) {
      return (
        <div
          key={cornerKey}
          data-testid={`ludo-corner-${cornerKey}`}
          className="min-h-[42px]"
          aria-hidden="true"
        />
      );
    }

    const uid = String(p.user_id);
    const colorIdx = getPlayerColorIndex(p, effectiveBoardMax);
    const playerColor = PLAYER_COLORS[colorIdx] || '#f43f5e';
    const isPlayingSession = currentSession?.status === 'playing';
    const isCurrentTurn =
      isPlayingSession && String(currentSession?.current_turn_user_id) === uid;
    const isMe = String(user?.id) === uid;
    const isResigned = Boolean(p.left_at);
    const teamKey = isTeamSession ? getEffectiveTeam(p) : null;
    const finishedCount = Number(p.pieces_finished || 0);
    const hasCaptured = Boolean(p.has_captured);
    const isFlashLocked =
      isPlayingSession &&
      activeVariant === 'flash' &&
      !hasCaptured &&
      finishedCount < personalTarget &&
      !isResigned;

    const showCountdownRing =
      isCurrentTurn &&
      !isResigned &&
      turnRemainingSec !== null &&
      Number.isFinite(Number(turnRemainingSec));
    const ringRatio = showCountdownRing
      ? Math.max(0, Math.min(1, Number(turnRemainingSec) / TURN_DURATION_SEC))
      : 0;
    const ringDashOffset = TIMER_RING_CIRCUMFERENCE * (1 - ringRatio);

    const canRollNow =
      isCurrentTurn &&
      isMe &&
      !isResigned &&
      !rolling &&
      !movingPiece &&
      !diceAnimating &&
      activeMovablePieces.length === 0;

    const trackedRoll = lastRollByUserId[uid];
    const displayFace =
      isCurrentTurn && isMe && diceDisplay
        ? diceDisplay
        : isCurrentTurn && effectiveRoll
          ? effectiveRoll
          : trackedRoll?.value || Number(p.last_roll || 0) || 5;
    const safeFace = Math.min(6, Math.max(1, Number(displayFace) || 5));
    const rollSeq = trackedRoll?.seq || 0;
    const canTapOpponentEmoji = !isMe && isPlayingSession && Boolean(user?.id);

    const playerCardEl = (
      <div
        ref={(el) => {
          if (el) playerCardRefs.current[uid] = el;
          else delete playerCardRefs.current[uid];
        }}
        data-testid={`ludo-player-card-${uid}`}
        onClick={
          canTapOpponentEmoji
            ? (e) => {
                e.stopPropagation();
                setEmojiTargetUserId(uid);
                setEmojiPickerOpen(true);
              }
            : undefined
        }
        className={`relative flex-1 min-w-0 flex items-center gap-1 rounded-xl px-1.5 py-1 transition-colors ${
          canTapOpponentEmoji ? 'cursor-pointer hover:bg-slate-800/90' : ''
        } ${
          isResigned
            ? 'bg-rose-950/45 border border-rose-500/50 opacity-60'
            : isCurrentTurn
              ? 'bg-slate-900/95 border shadow-md z-20'
              : 'bg-slate-900/75 border border-white/15'
        }`}
        style={
          isCurrentTurn && !isResigned
            ? { borderColor: playerColor, boxShadow: `0 0 12px ${playerColor}55` }
            : undefined
        }
      >
        {/* Avatar + 15s Timer Ring */}
        <div
          className="relative w-7 h-7 flex items-center justify-center shrink-0"
          data-testid={showCountdownRing ? 'ludo-turn-timer-ring' : undefined}
        >
          {showCountdownRing ? (
            <>
              <svg
                viewBox="0 0 36 36"
                className="absolute inset-0 w-7 h-7 -rotate-90 pointer-events-none"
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
                  stroke={Number(turnRemainingSec) <= 4 ? '#f43f5e' : playerColor}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeDasharray={TIMER_RING_CIRCUMFERENCE.toFixed(2)}
                  strokeDashoffset={ringDashOffset.toFixed(2)}
                />
              </svg>
              <span
                className={`absolute -top-1 -left-1 z-20 rounded-full px-1 leading-tight text-[7.5px] font-black border ${
                  Number(turnRemainingSec) <= 4
                    ? 'bg-rose-600 text-white border-rose-200'
                    : 'bg-slate-950 text-amber-200 border-amber-400/60'
                }`}
                dir="ltr"
              >
                {turnRemainingSec}s
              </span>
            </>
          ) : teamKey ? (
            <span
              className={`absolute -top-1 -left-1 z-20 rounded-full px-1 leading-tight text-[7.5px] font-black border ${
                teamKey === 'A'
                  ? 'bg-cyan-600 text-white border-cyan-200'
                  : 'bg-violet-600 text-white border-violet-200'
              }`}
            >
              {teamKey}
            </span>
          ) : null}

          <img
            src={p.avatar_url || FALLBACK_AVATAR}
            alt={p.name}
            className="w-[22px] h-[22px] rounded-full object-cover border border-white/25"
            onError={(e) => {
              e.currentTarget.src = FALLBACK_AVATAR;
            }}
          />
          <span
            className="absolute bottom-0 right-0 w-2 h-2 rounded-full border border-slate-900"
            style={{ backgroundColor: playerColor }}
          />
        </div>

        {/* Name + Piece Glyph / Dots / Flash Lock */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-0.5 min-w-0">
            <span className="text-white text-[10px] font-black truncate leading-tight">
              {p.name}
            </span>
            {isMe && !isResigned ? (
              <span className="text-amber-300 text-[8px] font-black shrink-0 leading-tight">
                ({t('s2.ludoGame.youBadge', { defaultValue: 'You' })})
              </span>
            ) : null}
          </div>

          <div className="mt-0.5 flex items-center gap-1 flex-nowrap min-w-0">
            <LudoPieceGlyph colorIdx={colorIdx} size={11} />
            {isResigned ? (
              <span className="text-[8px] font-black text-rose-300 leading-tight truncate">
                {t('s2.raceGame.resignedBadge', { defaultValue: 'Resigned' })}
              </span>
            ) : (
              <>
                <div className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                  {Array.from({ length: personalTarget }).map((_, idx) => (
                    <span
                      key={idx}
                      className="w-1.5 h-1.5 rounded-full border"
                      style={{
                        backgroundColor: idx < finishedCount ? playerColor : 'rgba(255,255,255,0.12)',
                        borderColor: idx < finishedCount ? '#ffffff' : 'rgba(255,255,255,0.28)',
                      }}
                    />
                  ))}
                </div>

                {activeVariant === 'flash' && isPlayingSession ? (
                  isFlashLocked ? (
                    <span
                      title={t('phase10.ludo.laneLockedHint', {
                        defaultValue: 'Capture 1 opponent piece to unlock your home lane!',
                      })}
                      className="inline-flex items-center rounded px-0.5 bg-amber-500/20 text-amber-200 shrink-0"
                    >
                      <Lock className="w-2.5 h-2.5" />
                    </span>
                  ) : (
                    <span
                      title={t('phase10.ludo.laneUnlocked', { defaultValue: 'Home lane unlocked!' })}
                      className="inline-flex items-center rounded px-0.5 bg-emerald-500/20 text-emerald-200 shrink-0"
                    >
                      <Unlock className="w-2.5 h-2.5" />
                    </span>
                  )
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
    );

    const diceEl = isPlayingSession ? (
      <LudoDice3D
        value={safeFace}
        rolling={diceAnimating && isCurrentTurn && isMe}
        rollKey={rollSeq}
        color={playerColor}
        canRoll={canRollNow}
        isActiveTurn={isCurrentTurn && !isResigned}
        needsPiecePick={isCurrentTurn && isMe && activeMovablePieces.length > 0}
        size="sm"
        testId={isCurrentTurn && !isResigned ? 'ludo-roll-btn' : undefined}
        onClick={canRollNow ? () => void rollDice() : undefined}
        ariaLabel={t('s2.ludoGame.rollDiceAria', { defaultValue: 'Roll dice' })}
      />
    ) : null;

    return (
      <div
        key={p.id || `${cornerKey}-${uid}`}
        data-testid={`ludo-corner-${cornerKey}`}
        className={`flex items-center gap-1 min-w-0 ${diceSide === 'left' ? 'justify-end' : 'justify-start'}`}
      >
        {diceSide === 'left' ? (
          <>
            {diceEl}
            {playerCardEl}
          </>
        ) : (
          <>
            {playerCardEl}
            {diceEl}
          </>
        )}
      </div>
    );
  };

  if (!open) return null;

  // Compact minimized pill inside voice room so mics, gifts & chat stay clear
  if (inlineStage && minimized) {
    const pillMax = currentSession?.max_players || maxPlayers;
    return (
      <button
        type="button"
        data-testid="ludo-minimized-pill"
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={() => onMinimizeChange?.(false)}
        className="fixed end-3 top-[218px] sm:top-[232px] z-[75] flex items-center gap-2 rounded-full bg-slate-950/88 border border-rose-400/55 px-3 py-1.5 shadow-[0_8px_20px_rgba(244,63,94,0.28)] hover:scale-105 transition active:scale-95"
      >
        <LudoGameIcon className="w-6 h-6" live />
        <div className="text-start">
          <div className="text-[11px] font-black text-rose-200 leading-tight">
            {t('s2.ludoGame.title', { defaultValue: 'Ludo' })}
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
        showRoomLb ? 'bg-slate-950/[0.94]' : 'bg-slate-950/55'
      } border border-rose-300/40 shadow-[0_10px_28px_rgba(0,0,0,0.45)] flex flex-col`
    : 'relative w-full max-w-md bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-rose-400/25 shadow-2xl flex flex-col max-h-[92vh]';

  const stageBody = (
    <div
      data-testid="ludo-game-stage"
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
        className={`relative z-30 px-2.5 py-2 flex items-center justify-between border-b border-white/15 gap-1.5 ${
          inlineStage ? 'bg-slate-900/65 rounded-t-3xl' : 'px-4 py-2.5'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <LudoGameIcon className="w-7 h-7 shrink-0" live={Boolean(currentSession)} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-black text-white text-xs sm:text-sm truncate leading-tight">
                {t('s2.ludoGame.title', { defaultValue: 'Ludo' })}
              </span>
              {currentSession ? (
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-[1px] text-[9px] font-black border shrink-0 ${
                    activeVariant === 'flash'
                      ? 'bg-amber-500/25 text-amber-200 border-amber-400/45'
                      : 'bg-indigo-500/25 text-indigo-200 border-indigo-400/45'
                  }`}
                >
                  {activeVariant === 'flash' ? <Zap className="w-2.5 h-2.5" /> : <Crown className="w-2.5 h-2.5" />}
                  {activeVariant === 'flash'
                    ? t('phase10.ludo.flashBadge', { defaultValue: 'Flash' })
                    : t('phase10.ludo.classicBadge', { defaultValue: 'Classic' })}
                </span>
              ) : null}
              {isTeamSession ? (
                <span className="rounded-full px-1.5 py-[1px] text-[9px] font-black bg-cyan-500/25 text-cyan-200 border border-cyan-400/40 shrink-0">
                  2v2
                </span>
              ) : null}
            </div>
            <div className="text-[10px] font-bold text-amber-300 leading-tight" dir="ltr">
              🪙 {(userCoins || 0).toLocaleString()}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-testid="ludo-room-leaderboard-btn"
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
            data-testid="ludo-mute-btn"
            aria-pressed={soundMuted}
            onClick={toggleSoundMute}
            aria-label={
              soundMuted
                ? t('s2.ludoGame.unmuteSound', { defaultValue: 'Unmute' })
                : t('s2.ludoGame.muteSound', { defaultValue: 'Mute' })
            }
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/15 transition"
          >
            {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {currentSession ? (
            <div className="relative">
              <button
                type="button"
                data-testid="ludo-settings-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowSettingsMenu((v) => !v);
                }}
                aria-label={t('s2.ludoGame.settings', { defaultValue: 'Settings' })}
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
                    {soundMuted
                      ? t('s2.ludoGame.unmuteSound', { defaultValue: 'Unmute Sound' })
                      : t('s2.ludoGame.muteSound', { defaultValue: 'Mute Sound' })}
                  </button>
                  {currentSession?.status === 'playing' && isJoined && !myPlayer?.left_at ? (
                    <button
                      type="button"
                      data-testid="ludo-resign-btn"
                      onClick={() => void resignSession()}
                      disabled={resigning}
                      className="w-full text-start px-3.5 py-2.5 text-amber-300 font-bold text-xs hover:bg-amber-500/10 transition"
                    >
                      {resigning
                        ? '...'
                        : t('s2.ludoGame.resignGame', { defaultValue: 'Resign Game' })}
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
                      {t('s2.ludoGame.cancelGame', { defaultValue: 'Cancel Game' })}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {typeof onMinimizeChange === 'function' ? (
            <button
              type="button"
              data-testid="ludo-minimize-btn"
              onClick={() => onMinimizeChange(true)}
              aria-label={t('phase10.ludo.minimize', { defaultValue: 'تصغير' })}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-rose-200 hover:bg-white/15 transition"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          ) : null}

          <button
            type="button"
            data-testid="ludo-close-btn"
            onClick={handleClose}
            aria-label={t('s2.ludoGame.close', { defaultValue: 'Close' })}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-rose-500/30 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inline Error Alert Banner */}
      {errorMsg ? (
        <div
          role="alert"
          data-testid="ludo-error-alert"
          className="relative z-20 mx-2.5 mt-2 rounded-xl border border-rose-400/50 bg-rose-950/90 px-3 py-1.5 text-xs font-semibold text-rose-100 flex items-center justify-between gap-2"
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
            backLabel={t('phase10.ludo.backToBoard', { defaultValue: 'العودة للوحة' })}
          />
        ) : loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="w-6 h-6 animate-spin text-rose-400" />
          </div>
        ) : showResult && (winner || winningTeam) ? (
          /* ─── Result Screen ─────────────────────────────────────────── */
          <div
            data-testid="ludo-result-box"
            className="flex flex-col items-center gap-2.5 py-4 px-3 text-center rounded-2xl bg-slate-900/75 border border-amber-300/30"
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300">
              <Trophy className="w-7 h-7" />
            </div>

            {winningTeam ? (
              <>
                <div className="text-white font-black text-base">
                  {t('s2.ludoGame.teamWinsTitle', {
                    team: winningTeam,
                    defaultValue: `Team ${winningTeam} Wins!`,
                  })}
                </div>
                <div className="flex items-center justify-center gap-3">
                  {winningTeamPlayers.map((wp) => (
                    <div key={wp.user_id} className="flex flex-col items-center gap-1">
                      <img
                        src={wp.avatar_url || FALLBACK_AVATAR}
                        alt={wp.name}
                        className="w-12 h-12 rounded-full border-3 border-amber-400 shadow-lg object-cover"
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_AVATAR;
                        }}
                      />
                      <span className="text-amber-200 text-[11px] font-black max-w-[90px] truncate">
                        {wp.name}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="bg-amber-500/20 border border-amber-500/40 rounded-2xl px-4 py-2 w-full">
                  <div className="text-amber-200 text-[10px] font-bold">
                    {t('phase10.ludo.eachTeammatePrize', {
                      amount: Number(winnerCoins || 0).toLocaleString(),
                      defaultValue: `+${Number(winnerCoins || 0).toLocaleString()} 🪙 each`,
                    })}
                  </div>
                  <div className="text-amber-300 text-lg font-black" dir="ltr">
                    🪙 {Number(winnerCoins || 0).toLocaleString()}
                  </div>
                  <div className="text-[10px] text-white/70 font-semibold">
                    {t('s2.ludoGame.teamPrizeCoins', {
                      amount: Number(winnerCoins * Math.max(1, winningTeamPlayers.length)).toLocaleString(),
                      defaultValue: `Team prize: ${Number(winnerCoins * Math.max(1, winningTeamPlayers.length)).toLocaleString()} coins`,
                    })}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="text-white font-black text-lg">
                  {t('s2.ludoGame.winnerTitle', { defaultValue: 'WINNER!' })}
                </div>
                <img
                  src={winner?.avatar_url || FALLBACK_AVATAR}
                  alt={winner?.name}
                  className="w-16 h-16 rounded-full border-4 border-amber-400 shadow-lg object-cover"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_AVATAR;
                  }}
                />
                <div className="text-amber-300 font-black text-base">{winner?.name}</div>
                <div className="bg-amber-500/20 border border-amber-500/40 rounded-2xl px-5 py-2">
                  <div className="text-amber-200 text-[11px] font-bold mb-0.5">
                    {t('s2.ludoGame.wonLabel', { defaultValue: 'Won' })}
                  </div>
                  <div className="text-amber-300 text-xl font-black" dir="ltr">
                    🪙 {Number(winnerCoins || 0).toLocaleString()}
                  </div>
                </div>
              </>
            )}

            {/* Match Stats (Captures & Finished Pieces) */}
            {resultPlayers.length > 0 ? (
              <div className="w-full rounded-xl bg-slate-950/65 border border-white/10 p-2 flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10px] font-bold text-white/65 px-1">
                  <span>{t('s2.ludoGame.playersLabel', { defaultValue: 'Players' })}</span>
                  <span>
                    {t('phase10.ludo.finishedStat', { defaultValue: 'Finished' })} /{' '}
                    {t('phase10.ludo.capturesStat', { defaultValue: 'Captures' })}
                  </span>
                </div>
                {resultPlayers.map((rp) => {
                  const cIdx = getPlayerColorIndex(rp, currentSession?.max_players || 4);
                  return (
                    <div
                      key={rp.user_id}
                      className="flex items-center justify-between gap-2 text-[10px] px-1.5 py-0.5 rounded-lg bg-white/5"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: PLAYER_COLORS[cIdx] }}
                        />
                        <span className="text-white font-bold truncate">{rp.name}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-white/80 font-bold" dir="ltr">
                        <span>🏁 {Number(rp.pieces_finished || 0)}/{personalTarget}</span>
                        <span>💥 {Number(rp.captures_count || 0)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {rematchInfo?.status === 'waiting' ? (
              <div
                data-testid="ludo-rematch-banner"
                className="w-full rounded-2xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-1.5 text-[11px] font-bold text-emerald-200 text-center"
              >
                {t('phase10.ludo.rematchReadyBanner', {
                  count: Number(rematchInfo.player_count || 0),
                  max: Number(rematchInfo.max_players || currentSession?.max_players || 2),
                  defaultValue: `إعادة مباراة جاهزة (${Number(rematchInfo.player_count || 0)}/${Number(rematchInfo.max_players || currentSession?.max_players || 2)})`,
                })}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 w-full pt-1">
              <button
                type="button"
                data-testid="ludo-rematch-btn"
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
                    ? t('phase10.ludo.acceptRematch', {
                        count: Number(rematchInfo.player_count || 0),
                        max: Number(rematchInfo.max_players || currentSession?.max_players || 2),
                        defaultValue: `قبول الإعادة (${Number(rematchInfo.player_count || 0)}/${Number(rematchInfo.max_players || currentSession?.max_players || 2)})`,
                      })
                    : t('phase10.ludo.rematchSameGroup', {
                        defaultValue: 'إعادة بنفس المجموعة',
                      })}
                </span>
              </button>

              <button
                type="button"
                data-testid="ludo-close-result-btn"
                onClick={handleDismissResult}
                className="py-2 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition active:scale-95"
              >
                {t('phase10.arcade.closeResultBtn', { defaultValue: 'إغلاق النتيجة' })}
              </button>
            </div>
          </div>
        ) : currentSession ? (
          /* ─── Waiting & Playing Stage ───────────────────────────────── */
          <div ref={playStageRef} className="relative flex flex-col gap-2">
            {/* Creative Flying Interactive Emojis over Board + Player Cards */}
            <LudoEmojiStage
              effects={ludoEmojiEffects}
              anchorRefs={playerCardRefs}
              stageRef={playStageRef}
            />

            {/* Stats Strip (compact 1-line pill while playing; 4-column grid while waiting) */}
            {currentSession.status === 'playing' ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/75 border border-white/15 px-2.5 h-6 text-[10px] font-bold">
                <span className="text-amber-300" dir="ltr">
                  {Number(currentSession.entry_cost || 0) === 0
                    ? t('s2.ludoGame.freeToPlay', { defaultValue: 'Free' })
                    : `🪙 ${Number(currentSession.entry_cost || 0).toLocaleString()}`}
                </span>
                <span className="text-emerald-300" dir="ltr">
                  {Number(currentSession.entry_cost || 0) === 0 ? '🆓' : `🏆 ${netPrize.toLocaleString()}`}
                </span>
                <span className="text-rose-200" dir="ltr">
                  {isTeamSession ? `${teamTarget} (2v2)` : `🏁 ${personalTarget}`}
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-4 bg-slate-900/70 border border-white/15 rounded-xl px-2 py-1.5 text-center gap-1">
                <div>
                  <div className="text-white/65 text-[9px] font-bold">
                    {t('s2.ludoGame.entryLabel', { defaultValue: 'Entry' })}
                  </div>
                  <div className="text-amber-300 font-black text-xs" dir="ltr">
                    {Number(currentSession.entry_cost || 0) === 0
                      ? t('s2.ludoGame.freeToPlay', { defaultValue: 'Free' })
                      : `🪙 ${Number(currentSession.entry_cost || 0).toLocaleString()}`}
                  </div>
                </div>
                <div>
                  <div className="text-white/65 text-[9px] font-bold">
                    {t('s2.ludoGame.playersLabel', { defaultValue: 'Players' })}
                  </div>
                  <div className="text-white font-black text-xs" dir="ltr">
                    {players.length}/{currentSession.max_players}
                  </div>
                </div>
                <div>
                  <div className="text-white/65 text-[9px] font-bold">
                    {t('s2.ludoGame.prizeLabel', { defaultValue: 'Prize' })}
                  </div>
                  <div className="text-emerald-300 font-black text-xs" dir="ltr">
                    {Number(currentSession.entry_cost || 0) === 0 ? '🆓' : `🪙 ${netPrize.toLocaleString()}`}
                  </div>
                </div>
                <div>
                  <div className="text-white/65 text-[9px] font-bold">
                    {t('phase10.ludo.finishedStat', { defaultValue: 'Finished' })}
                  </div>
                  <div className="text-rose-200 font-black text-xs" dir="ltr">
                    {isTeamSession ? `${teamTarget} (2v2)` : `${personalTarget}`}
                  </div>
                </div>
              </div>
            )}

            {/* Playing Status & Emoji Picker Bar */}
            {currentSession.status === 'playing' ? (
              <div className="flex items-center gap-1.5">
                <div
                  className={`flex-1 min-w-0 text-center py-1 px-2 rounded-xl text-[11px] font-black transition-colors flex items-center justify-center gap-1.5 ${
                    isMyTurn
                      ? 'bg-emerald-500 text-slate-950 border border-emerald-300'
                      : 'bg-slate-900/75 text-white/85 border border-white/15'
                  }`}
                >
                  <span className="truncate">
                    {isMyTurn
                      ? activeMovablePieces.length > 0
                        ? t('phase10.ludo.yourTurnMove', { defaultValue: 'Tap a glowing piece to move' })
                        : t('phase10.ludo.yourTurnRoll', { defaultValue: 'Your turn! Tap the die' })
                      : t('phase10.ludo.waitingForPlayer', {
                          name: turnPlayer?.name || t('s2.ludoGame.fallbackPlayer', { defaultValue: 'Player' }),
                          defaultValue: `Waiting for ${turnPlayer?.name || '...'}`,
                        })}
                  </span>
                  {turnRemainingSec !== null ? (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[9px] font-black shrink-0 ${
                        isMyTurn ? 'bg-slate-950/20 text-slate-950' : 'bg-rose-500/25 text-rose-200'
                      }`}
                      dir="ltr"
                    >
                      {turnRemainingSec}s
                    </span>
                  ) : null}
                </div>

                <LudoEmojiPickerButton
                  players={players}
                  viewerUserId={user?.id}
                  maxPlayers={effectiveBoardMax}
                  initialTargetUserId={emojiTargetUserId}
                  open={emojiPickerOpen}
                  onOpenChange={setEmojiPickerOpen}
                  onSendEmoji={handleSendLudoEmoji}
                  disabled={!user?.id || players.length < 2}
                  compact
                  popoverPlacement="bottom"
                />
              </div>
            ) : null}

            {/* 2v2 Teammate Help Banner */}
            {isTeammateHelping ? (
              <div
                data-testid="ludo-teammate-help-banner"
                className="rounded-xl bg-cyan-500/20 border border-cyan-400/45 px-2.5 py-1 text-center text-[11px] font-black text-cyan-100 flex items-center justify-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span className="truncate">
                  {t('phase10.ludo.teammateHelpBadge', {
                    name: controlledPlayer?.name || '',
                    defaultValue: `Helping ${controlledPlayer?.name || ''}`,
                  })}
                </span>
              </div>
            ) : null}

            {/* Corner-Anchored Player + 3D Dice Tabletop (strict physical LTR so Me always sits bottom-left!) */}
            {currentSession.status === 'waiting' &&
            isTeamSession &&
            players.length === 4 &&
            canModerate ? (
              <>
                <div className="relative bg-slate-950/85 rounded-2xl p-1 border border-rose-400/25 flex justify-center">
                  <div
                    className={`relative w-full aspect-square ${
                      inlineStage ? 'max-w-[300px]' : 'max-w-[390px]'
                    }`}
                  >
                    <LudoBoardSvg
                      players={visiblePlayers}
                      viewerUserId={user?.id}
                      maxPlayers={effectiveBoardMax}
                      teamMode={isTeamSession}
                      gameVariant={activeVariant}
                      currentTurnUserId={currentSession.current_turn_user_id}
                      controlledUserId={controlledPlayer?.user_id || null}
                      isPlaying={false}
                      movablePieces={EMPTY_ARRAY}
                      selectedPiece={null}
                      lastRoll={0}
                      animatingCoords={animatingCoords}
                      bumpEffect={bumpEffect}
                      unlockEffect={unlockEffect}
                      sixFlash={sixFlash}
                      onPieceClick={handlePieceClick}
                    />
                  </div>
                </div>

                <div data-testid="ludo-team-swap-panel" className="flex flex-col gap-1.5 my-0.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-white/80 text-[11px] font-bold">
                      {t('s2.ludoGame.assignTeams', { defaultValue: 'Assign Teams' })}
                    </span>
                    <button
                      type="button"
                      data-testid="ludo-random-teams-btn"
                      disabled={assigningTeam}
                      onClick={() => void assignRandomTeams()}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 px-2 py-1 text-[10px] font-bold text-white transition active:scale-95 disabled:opacity-50"
                    >
                      <Shuffle className="w-3 h-3" />
                      <span>{t('s2.ludoGame.randomTeams', { defaultValue: 'Random Teams' })}</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {['A', 'B'].map((team) => (
                      <div
                        key={team}
                        className={`rounded-xl border p-1.5 ${
                          team === 'A'
                            ? 'bg-cyan-500/10 border-cyan-400/35'
                            : 'bg-violet-500/10 border-violet-400/35'
                        }`}
                      >
                        <div
                          className={`text-[10px] font-black text-center mb-1 ${
                            team === 'A' ? 'text-cyan-300' : 'text-violet-300'
                          }`}
                        >
                          {t('s2.ludoGame.teamName', { team, defaultValue: `Team ${team}` })}
                        </div>
                        <div className="flex flex-col gap-1">
                          {players
                            .filter((p) => getEffectiveTeam(p) === team)
                            .map((p) => {
                              const cIdx = getPlayerColorIndex(p, 4);
                              return (
                                <div
                                  key={p.id || p.user_id}
                                  className="flex items-center gap-1 rounded-lg bg-slate-900/75 px-1.5 py-1"
                                >
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: PLAYER_COLORS[cIdx] }}
                                  />
                                  <img
                                    src={p.avatar_url || FALLBACK_AVATAR}
                                    alt={p.name}
                                    className="w-4 h-4 rounded-full object-cover shrink-0"
                                    onError={(e) => {
                                      e.currentTarget.src = FALLBACK_AVATAR;
                                    }}
                                  />
                                  <span className="text-white text-[10px] font-bold truncate flex-1">
                                    {p.name}
                                  </span>
                                  <button
                                    type="button"
                                    data-testid={`ludo-swap-team-${p.user_id}`}
                                    disabled={assigningTeam}
                                    onClick={() => void swapPlayerTeam(p)}
                                    className="text-[9px] px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white font-black shrink-0"
                                  >
                                    {team === 'A' ? (isRtl ? '←B' : '→B') : isRtl ? '←A' : '→A'}
                                  </button>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div
                dir="ltr"
                data-testid="ludo-tabletop-grid"
                className={`w-full mx-auto flex flex-col gap-1.5 ${
                  inlineStage ? 'max-w-[324px]' : 'max-w-[390px]'
                }`}
              >
                {/* Top Houses Corner Row */}
                <div className="grid grid-cols-2 gap-1.5 items-center">
                  {renderCornerSlot(cornerPlayers.topLeft, 'top-left', 'right')}
                  {renderCornerSlot(cornerPlayers.topRight, 'top-right', 'left')}
                </div>

                {/* Pure SVG Ludo Board */}
                <div className="relative bg-slate-950/85 rounded-2xl p-1 border border-rose-400/25 flex justify-center">
                  <div className="relative w-full aspect-square">
                    <LudoBoardSvg
                      players={visiblePlayers}
                      viewerUserId={user?.id}
                      maxPlayers={effectiveBoardMax}
                      teamMode={isTeamSession}
                      gameVariant={activeVariant}
                      currentTurnUserId={currentSession.current_turn_user_id}
                      controlledUserId={controlledPlayer?.user_id || null}
                      isPlaying={currentSession.status === 'playing'}
                      movablePieces={activeMovablePieces}
                      selectedPiece={selectedPiece}
                      lastRoll={effectiveRoll}
                      animatingCoords={animatingCoords}
                      bumpEffect={bumpEffect}
                      unlockEffect={unlockEffect}
                      sixFlash={sixFlash}
                      onPieceClick={handlePieceClick}
                    />

                    {turnIntro ? (
                      <div className="pointer-events-none absolute top-2 inset-x-3 z-20 flex justify-center">
                        <div
                          className="rounded-xl border px-3 py-1 text-center bg-slate-950/90 shadow-lg"
                          style={{ borderColor: turnIntro.color || '#f43f5e' }}
                        >
                          <div className="text-[10px] font-black text-white/75">{turnIntro.title}</div>
                          <div className="text-xs font-black text-white">✨ {turnIntro.subtitle}</div>
                        </div>
                      </div>
                    ) : null}

                    {noticeMsg ? (
                      <div
                        data-testid="ludo-notice-toast"
                        className="pointer-events-none absolute bottom-2 inset-x-3 z-20 flex justify-center"
                      >
                        <div className="rounded-xl px-3 py-1 font-black text-[11px] bg-slate-950/92 text-amber-200 border border-amber-400/45 shadow-lg text-center">
                          {noticeMsg}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Bottom Houses Corner Row (Viewer ALWAYS bottom-left!) */}
                <div className="grid grid-cols-2 gap-1.5 items-center">
                  {renderCornerSlot(cornerPlayers.bottomLeft, 'bottom-left', 'right')}
                  {renderCornerSlot(cornerPlayers.bottomRight, 'bottom-right', 'left')}
                </div>
              </div>
            )}

            {/* Waiting minimum players hint */}
            {currentSession.status === 'waiting' &&
            ((isTeamSession && activePlayers.length < 4) || (!isTeamSession && activePlayers.length < 2)) ? (
              <div
                data-testid="ludo-waiting-players-hint"
                className="rounded-xl bg-amber-500/15 border border-amber-300/35 px-2.5 py-1 text-center text-[11px] font-bold text-amber-200"
              >
                {isTeamSession
                  ? t('s2.ludoGame.teamModeRequiresFour', {
                      defaultValue: 'Team mode requires exactly 4 players',
                    })
                  : t('s2.ludoGame.needMinPlayers', { defaultValue: 'Need at least 2 players' })}
              </div>
            ) : null}

            {/* Waiting Action Buttons */}
            {currentSession.status === 'waiting' ? (
              <div className="flex flex-wrap gap-1.5 mt-0.5">
                {!isJoined && !isFull ? (
                  <button
                    type="button"
                    data-testid="ludo-join-btn"
                    onClick={() => void joinSession()}
                    disabled={joining || Number(userCoins || 0) < Number(currentSession.entry_cost || 0)}
                    className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs disabled:opacity-50 transition active:scale-95"
                  >
                    {joining ? (
                      <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                    ) : Number(currentSession.entry_cost || 0) === 0 ? (
                      t('s2.ludoGame.joinFreePractice', { defaultValue: 'Join Free' })
                    ) : (
                      t('s2.ludoGame.joinWithCost', {
                        amount: Number(currentSession.entry_cost || 0).toLocaleString(),
                        defaultValue: `Join 🪙 ${Number(currentSession.entry_cost || 0).toLocaleString()}`,
                      })
                    )}
                  </button>
                ) : null}

                {isJoined ? (
                  <button
                    type="button"
                    data-testid="ludo-leave-btn"
                    onClick={() => void leaveSession()}
                    disabled={leaving}
                    className="flex-1 py-2 rounded-xl border border-white/20 text-white/85 font-bold text-xs bg-slate-900/75 hover:bg-slate-800/85 transition active:scale-95"
                  >
                    {leaving ? (
                      <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                    ) : (
                      t('s2.ludoGame.leaveAndRefund', { defaultValue: 'Leave & Refund' })
                    )}
                  </button>
                ) : null}

                {canModerate ? (
                  <button
                    type="button"
                    data-testid="ludo-start-btn"
                    onClick={() => void startGame()}
                    disabled={starting}
                    className={`flex-1 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-xs disabled:opacity-50 transition active:scale-95 ${
                      (isTeamSession && activePlayers.length < 4) ||
                      (!isTeamSession && activePlayers.length < 2)
                        ? 'opacity-80'
                        : ''
                    }`}
                  >
                    {starting ? (
                      <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                    ) : (
                      t('s2.ludoGame.startLudo', { defaultValue: 'Start Ludo' })
                    )}
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* Inline 2-step Cancel (no native browser dialogs) */}
            {canModerate && currentSession.status === 'waiting' ? (
              <div className="pt-0.5">
                {!confirmCancel ? (
                  <button
                    type="button"
                    data-testid="ludo-cancel-btn"
                    onClick={() => setConfirmCancel(true)}
                    className="w-full py-1.5 rounded-xl bg-slate-900/70 border border-rose-400/30 text-[11px] font-bold text-rose-200 hover:bg-rose-500/20 transition flex items-center justify-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('s2.ludoGame.cancelGame', { defaultValue: 'Cancel Game' })}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 rounded-xl bg-slate-900/90 border border-rose-400/45 p-1.5">
                    <button
                      type="button"
                      data-testid="ludo-confirm-cancel-btn"
                      onClick={() => void cancelSession()}
                      disabled={cancelling}
                      className="flex-1 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black transition"
                    >
                      {cancelling ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" />
                      ) : (
                        t('s2.liveRoom.confirm', { defaultValue: 'Confirm' })
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-700 border border-white/20 text-white text-[11px] font-bold hover:bg-slate-600"
                    >
                      {t('common.cancel', { defaultValue: 'Cancel' })}
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : canModerate ? (
          /* ─── Setup Screen ──────────────────────────────────────────── */
          <div data-testid="ludo-setup-stage" className="flex flex-col gap-2 py-0.5">
            {/* Compact Live SVG Board Preview + Prize & Rule Badge */}
            <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-slate-900/60 border border-rose-300/25">
              <div className="w-[104px] sm:w-[114px] shrink-0">
                <LudoBoardSvg compact gameVariant={gameVariant} />
              </div>
              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                <div className="flex items-center gap-1 text-[11px] font-black text-amber-200">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">
                    {t('s2.ludoGame.winnerGetsAfterFee', { defaultValue: 'Winner gets' })}
                  </span>
                </div>
                <div className="text-amber-300 font-black text-base leading-none" dir="ltr">
                  {entryCost === 0
                    ? t('s2.ludoGame.freeToPlay', { defaultValue: 'Free' })
                    : `🪙 ${setupPreviewPrize.toLocaleString()}`}
                </div>
                <div
                  data-testid="ludo-variant-summary"
                  className={`rounded-xl px-2 py-1 text-[10px] font-bold leading-snug border ${
                    gameVariant === 'flash'
                      ? 'bg-amber-500/15 border-amber-400/35 text-amber-100'
                      : 'bg-indigo-500/15 border-indigo-400/35 text-indigo-100'
                  }`}
                >
                  {gameVariant === 'flash'
                    ? t('phase10.ludo.flashShortDesc', {
                        defaultValue:
                          '1 piece starts out • Capture 1 opponent to unlock your home lane • 2 pieces to win (4 in 2v2)',
                      })
                    : t('phase10.ludo.classicShortDesc', {
                        defaultValue:
                          '4 pieces start in base • Open home lane • 4 pieces to win (8 in 2v2)',
                      })}
                </div>
              </div>
            </div>

            {/* Game Mode Selector: Classic vs Flash */}
            <div>
              <div className="text-white/80 text-[11px] font-bold mb-1">
                {t('phase10.ludo.variantLabel', { defaultValue: 'Game Mode' })}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="ludo-variant-classic"
                  aria-pressed={gameVariant === 'classic'}
                  onClick={() => setGameVariant('classic')}
                  className={`py-1.5 px-2 rounded-xl font-black text-xs transition active:scale-95 flex items-center justify-center gap-1.5 border ${
                    gameVariant === 'classic'
                      ? 'bg-indigo-500 text-white border-indigo-300 shadow-md'
                      : 'bg-slate-900/75 text-white/80 hover:bg-slate-800/85 border-white/15'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('phase10.ludo.classicName', { defaultValue: 'Classic' })}</span>
                </button>
                <button
                  type="button"
                  data-testid="ludo-variant-flash"
                  aria-pressed={gameVariant === 'flash'}
                  onClick={() => setGameVariant('flash')}
                  className={`py-1.5 px-2 rounded-xl font-black text-xs transition active:scale-95 flex items-center justify-center gap-1.5 border ${
                    gameVariant === 'flash'
                      ? 'bg-amber-500 text-slate-950 border-amber-200 shadow-md'
                      : 'bg-slate-900/75 text-white/80 hover:bg-slate-800/85 border-white/15'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('phase10.ludo.flashName', { defaultValue: 'Flash' })}</span>
                </button>
              </div>
            </div>

            {/* Players + Team 2v2 */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="text-white/80 text-[11px] font-bold mb-1">
                  {t('s2.ludoGame.numberOfPlayers', { defaultValue: 'Players' })}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {MAX_PLAYERS_OPTIONS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      data-testid={`ludo-max-players-${n}`}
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
                  {t('s2.ludoGame.modeLabel', { defaultValue: 'Mode' })}
                </div>
                <button
                  type="button"
                  data-testid="ludo-team-mode-btn"
                  aria-pressed={teamMode}
                  onClick={() => {
                    if (maxPlayers !== 4) return;
                    setTeamMode((v) => !v);
                  }}
                  disabled={maxPlayers !== 4}
                  className={`w-full py-1.5 px-2 rounded-xl font-bold text-xs active:scale-95 transition border ${
                    maxPlayers === 4
                      ? teamMode
                        ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-black'
                        : 'bg-slate-900/75 border-white/15 text-white/90 hover:bg-slate-800/85'
                      : 'bg-white/5 border-white/10 text-white/40 cursor-not-allowed'
                  }`}
                >
                  {teamMode
                    ? t('s2.ludoGame.team2v2On', { defaultValue: 'Team 2v2 ON' })
                    : t('s2.ludoGame.team2v2Off', { defaultValue: 'Team 2v2 OFF' })}
                </button>
              </div>
            </div>

            {/* Entry Cost (All 7 stakes ALWAYS visible & selectable!) */}
            <div>
              <div className="text-white/80 text-[11px] font-bold mb-1">
                {t('s2.ludoGame.entryCostLabel', { defaultValue: 'Entry Cost' })}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {ENTRY_COST_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    data-testid={`ludo-entry-cost-${c}`}
                    onClick={() => setEntryCost(c)}
                    className={`py-1.5 rounded-xl font-bold text-[11px] transition active:scale-95 ${
                      entryCost === c
                        ? 'bg-amber-500 text-slate-950 border border-amber-300 font-black'
                        : 'bg-slate-900/75 text-white/85 hover:bg-slate-800/85 border border-white/15'
                    }`}
                    dir="ltr"
                  >
                    {c === 0 ? t('s2.ludoGame.freeToPlay', { defaultValue: 'Free' }) : c.toLocaleString()}
                  </button>
                ))}
              </div>
            </div>

            {/* Create Submit */}
            <button
              type="button"
              data-testid="ludo-create-btn"
              onClick={() => void createSession()}
              disabled={creating}
              className="w-full py-2 rounded-2xl bg-gradient-to-r from-rose-500 via-red-500 to-amber-500 hover:brightness-110 text-white font-black text-sm shadow-lg transition active:scale-95 disabled:opacity-50"
            >
              {creating ? (
                <Loader2 className="w-4 h-4 animate-spin mx-auto" />
              ) : (
                t('s2.ludoGame.createLudoGame', { defaultValue: 'Create Ludo Game' })
              )}
            </button>
          </div>
        ) : (
          <div className="text-center text-white/80 py-6 px-3 rounded-2xl bg-slate-900/60 border border-white/15 flex flex-col items-center gap-2">
            <LudoGameIcon className="w-12 h-12" />
            <div className="text-xs font-bold text-white">
              {t('s2.ludoGame.noActiveGame', { defaultValue: 'No active Ludo game' })}
            </div>
            <div className="text-[11px] text-white/75">
              {t('s2.ludoGame.waitForHost', { defaultValue: 'Wait for the host to start one' })}
            </div>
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
