import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/supabaseClient';
import {
  Loader2,
  X,
  Plus,
  Trash2,
  BrainCircuit,
  Target,
  Trophy,
  Sparkles,
  Timer,
  Minimize2,
  Maximize2,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Flame,
  Zap,
  Eye,
  Lock,
  AlertTriangle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import TriviaGameIcon from '@/components/games/TriviaGameIcon';
import {
  TriviaQuestionFrame,
  TriviaOptionFrame,
  TriviaCenterTimerOrb,
} from '@/components/games/TriviaStudioFrames';
import {
  getTriviaMuted,
  setTriviaMuted,
  playQuestionEnter,
  playLockAnswer,
  playCountdownTick,
  playTimeout,
  playCorrect,
  playWrong,
  playFanfare,
} from '@/components/games/triviaSoundEngine';

const FALLBACK_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="64" fill="#1e293b"/><circle cx="64" cy="52" r="22" fill="#334155"/><path d="M24 112c8-22 28-34 40-34s32 12 40 34" fill="#334155"/></svg>'
  );

const ENTRY_COST_OPTIONS = [0, 100, 200, 500, 1000, 5000];
const CUSTOM_STAKE_STEP = 1000;
const CUSTOM_STAKE_MIN = 1000;
const CUSTOM_STAKE_MAX = 1000000;
const TIME_OPTIONS = [10, 15, 20, 30];
const POINTS_OPTIONS = [50, 100, 200, 500, 1000];
const AI_QUICK_COUNTS = [5, 10, 15, 20, 30];
const DIFFICULTY_OPTIONS = ['mixed', 'easy', 'medium', 'hard'];
const OPTION_KEYS = ['A', 'B', 'C', 'D'];

const OPTION_LETTERS_LTR = { A: 'A', B: 'B', C: 'C', D: 'D' };
const OPTION_LETTERS_RTL = { A: 'أ', B: 'ب', C: 'ج', D: 'د' };

function normalizeNumericDigits(raw) {
  return String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
}

function parseCustomStakeInput(raw) {
  const normalized = normalizeNumericDigits(raw);
  if (!normalized) {
    return {
      isActive: false,
      isValid: true,
      value: null,
      numeric: NaN,
      snapTarget: CUSTOM_STAKE_MIN,
    };
  }
  const isStrictInt = /^\d+$/.test(normalized);
  const numeric = Number(normalized);
  const isValid =
    isStrictInt &&
    Number.isSafeInteger(numeric) &&
    numeric >= CUSTOM_STAKE_MIN &&
    numeric <= CUSTOM_STAKE_MAX &&
    numeric % CUSTOM_STAKE_STEP === 0;
  const snapTarget = Number.isFinite(numeric)
    ? Math.min(
        CUSTOM_STAKE_MAX,
        Math.max(CUSTOM_STAKE_MIN, Math.round(numeric / CUSTOM_STAKE_STEP) * CUSTOM_STAKE_STEP)
      )
    : CUSTOM_STAKE_MIN;

  return {
    isActive: true,
    isValid,
    value: isValid ? numeric : null,
    numeric,
    snapTarget,
  };
}

const EMPTY_BLANK_QUESTION = () => ({
  question_text: '',
  option_a: '',
  option_b: '',
  option_c: '',
  option_d: '',
  correct_answer: 'A',
});

function normalizeQuestionText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeAiQuestionItem(q) {
  if (!q || typeof q !== 'object') return null;
  const question_text = String(q.question_text || '').trim();
  const option_a = String(q.option_a || '').trim();
  const option_b = String(q.option_b || '').trim();
  const option_c = String(q.option_c || '').trim();
  const option_d = String(q.option_d || '').trim();
  const ans = String(q.correct_answer || 'A').toUpperCase();
  if (!question_text || !option_a || !option_b || !option_c || !option_d) return null;
  return {
    question_text,
    option_a,
    option_b,
    option_c,
    option_d,
    correct_answer: OPTION_KEYS.includes(ans) ? ans : 'A',
  };
}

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
      // Ignore stale channel teardown failures
    }
  }
}

export default function TriviaGame({
  staffPractice = false,
  open,
  onClose,
  roomId = null,
  broadcastId = null,
  surface = 'room',
  inlineStage = true,
  minimized = undefined,
  onMinimizeChange,
  onSessionChange,
  autoOpenSetup = false,
  user,
  canModerate,
  userCoins,
  onCoinsUpdated,
  onTriviaResult,
  channelRef: roomChannelRef,
  isVIP = false,
}) {
  void isVIP;

  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const triviaBrandName = t('s2.triviaGame.brandName', { defaultValue: 'Dash' });
  const optionLetters = isRtl ? OPTION_LETTERS_RTL : OPTION_LETTERS_LTR;

  const isBroadcastSurface = surface === 'broadcast' || (Boolean(broadcastId) && !roomId);
  const effectiveBroadcastId = isBroadcastSurface ? broadcastId : null;
  const effectiveRoomId = effectiveBroadcastId ? null : roomId;
  const hasContext = Boolean(effectiveRoomId || effectiveBroadcastId);
  const contextKey = effectiveBroadcastId
    ? `broadcast_${effectiveBroadcastId}`
    : `room_${effectiveRoomId || 'none'}`;

  const [internalMinimized, setInternalMinimized] = useState(false);
  const isControlledMinimized = typeof onMinimizeChange === 'function';
  const effectiveMinimized =
    typeof minimized === 'boolean' ? minimized : internalMinimized;

  const handleMinimizeToggle = useCallback(
    (next) => {
      const val = Boolean(next);
      if (isControlledMinimized) {
        onMinimizeChange(val);
      } else {
        setInternalMinimized(val);
      }
    },
    [isControlledMinimized, onMinimizeChange]
  );

  // Core session state
  const [currentSession, setCurrentSession] = useState(null);
  const [players, setPlayers] = useState([]);
  const [teams, setTeams] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [startingGame, setStartingGame] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Create form state
  const [entryCost, setEntryCost] = useState(staffPractice ? 0 : ENTRY_COST_OPTIONS[0]);
  const [customCostInput, setCustomCostInput] = useState('');
  useEffect(() => {
    setEntryCost(staffPractice ? 0 : ENTRY_COST_OPTIONS[0]);
    if (staffPractice) setCustomCostInput('');
  }, [staffPractice]);
  const [timePerQ, setTimePerQ] = useState(15);
  const [pointsPerQ, setPointsPerQ] = useState(100);
  const [gameMode, setGameMode] = useState('solo');
  const [topicLabel, setTopicLabel] = useState('');
  const [newQuestions, setNewQuestions] = useState([EMPTY_BLANK_QUESTION()]);
  const [expandedQIdx, setExpandedQIdx] = useState(0);
  const [newTeams, setNewTeams] = useState(() => [
    { name: t('s2.triviaGame.defaultTeamName', { letter: 'A', defaultValue: 'Team A' }), color: '#6366f1', max_members: 5 },
    { name: t('s2.triviaGame.defaultTeamName', { letter: 'B', defaultValue: 'Team B' }), color: '#ec4899', max_members: 5 },
  ]);

  // AI generator state
  const [aiTopic, setAiTopic] = useState('');
  const [aiCount, setAiCount] = useState(10);
  const [aiDifficulty, setAiDifficulty] = useState('mixed');
  const [generatingAI, setGeneratingAI] = useState(false);
  const [regeneratingIdx, setRegeneratingIdx] = useState(null);
  const [aiProgress, setAiProgress] = useState({ generated: 0, target: 0 });
  const [usedAi, setUsedAi] = useState(false);

  // Active game state
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [answerResult, setAnswerResult] = useState(null);
  const [revealedCorrectAnswer, setRevealedCorrectAnswer] = useState(null);
  const [questionStats, setQuestionStats] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [timeProgressPct, setTimeProgressPct] = useState(100);
  const [questionStartedAt, setQuestionStartedAt] = useState(null);
  const [timeExpired, setTimeExpired] = useState(false);
  const [playerAnswerCounts, setPlayerAnswerCounts] = useState({});

  // Result state
  const [showResult, setShowResult] = useState(false);
  const [winner, setWinner] = useState(null);
  const [winnerTeam, setWinnerTeam] = useState(null);
  const [winnerCoins, setWinnerCoins] = useState(0);
  const [hostFeeEarned, setHostFeeEarned] = useState(0);
  const [totalPoolAmount, setTotalPoolAmount] = useState(0);
  const [leaderboard, setLeaderboard] = useState([]);
  const [finishedSessionId, setFinishedSessionId] = useState(null);

  // Audio mute synced with triviaSoundEngine localStorage key
  const [isMuted, setIsMuted] = useState(() => getTriviaMuted());

  const internalChannelRef = useRef(null);
  const questionsRef = useRef([]);
  questionsRef.current = questions;
  const currentSessionRef = useRef(currentSession);
  currentSessionRef.current = currentSession;
  const playersRef = useRef(players);
  playersRef.current = players;
  const teamsRef = useRef(teams);
  teamsRef.current = teams;
  const showResultRef = useRef(showResult);
  showResultRef.current = showResult;
  const autoOpenSetupRef = useRef(autoOpenSetup);
  autoOpenSetupRef.current = autoOpenSetup;
  const resultFiredRef = useRef(null);
  const lastFinishedIdRef = useRef(null);
  const snapshotReqSeqRef = useRef(0);
  const creatingRef = useRef(false);
  const serverOffsetMsRef = useRef(0);
  const lastEnteredQKeyRef = useRef(null);
  const timeoutPlayedForQRef = useRef(null);
  const lastTickedSecondRef = useRef(null);
  const lastNotifiedSessionSigRef = useRef(undefined);
  const onSessionChangeRef = useRef(onSessionChange);
  onSessionChangeRef.current = onSessionChange;
  const onTriviaResultRef = useRef(onTriviaResult);
  onTriviaResultRef.current = onTriviaResult;
  const onCoinsUpdatedRef = useRef(onCoinsUpdated);
  onCoinsUpdatedRef.current = onCoinsUpdated;
  const loadSnapshotRef = useRef(null);
  const tRef = useRef(t);
  tRef.current = t;

  const getActiveBroadcastChannel = useCallback(() => {
    if (!staffPractice && roomChannelRef?.current) return roomChannelRef.current;
    return internalChannelRef.current;
  }, [staffPractice, roomChannelRef]);

  const notifySessionChange = useCallback((nextSess) => {
    const active =
      nextSess && (nextSess.status === 'waiting' || nextSess.status === 'active')
        ? nextSess
        : null;
    const sig = active
      ? `${active.id ?? ''}:${active.status ?? ''}:${active.current_question ?? 0}:${active.total_questions ?? 0}:${active.entry_cost ?? 0}`
      : 'null';
    if (lastNotifiedSessionSigRef.current === sig) return;
    lastNotifiedSessionSigRef.current = sig;
    onSessionChangeRef.current?.(active);
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = setTriviaMuted(!prev);
      return next;
    });
  }, []);

  const matchesContext = useCallback(
    (payload) => {
      if (!payload || typeof payload !== 'object') return false;
      if (effectiveBroadcastId) {
        return String(payload.broadcast_id || '') === String(effectiveBroadcastId);
      }
      return String(payload.room_id || '') === String(effectiveRoomId || '');
    },
    [effectiveBroadcastId, effectiveRoomId]
  );

  const loadPlayers = useCallback(async (sessionId) => {
    if (!sessionId) {
      setPlayers([]);
      return [];
    }
    try {
      const { data } = await supabase
        .from('room_trivia_players')
        .select('id,session_id,user_id,seat_number,score,joined_at,refunded_at,total_time_ms,team_id')
        .eq('session_id', sessionId)
        .is('refunded_at', null)
        .order('score', { ascending: false });

      if (!data?.length) {
        setPlayers([]);
        return [];
      }

      const { data: profiles } = await supabase
        .from('v_user_profile_public')
        .select('id, name, avatar_url')
        .in(
          'id',
          data.map((p) => p.user_id)
        );

      const map = new Map((profiles || []).map((p) => [String(p.id), p]));
      const merged = data.map((p) => ({
        ...p,
        name: map.get(String(p.user_id))?.name || tRef.current('s2.triviaGame.fallbackUser', { defaultValue: 'User' }),
        avatar_url: map.get(String(p.user_id))?.avatar_url || null,
      }));

      setPlayers(merged);
      return merged;
    } catch {
      return playersRef.current;
    }
  }, []);

  const loadQuestions = useCallback(async (sessionId) => {
    if (!sessionId) return [];
    try {
      const { data } = await supabase.rpc('get_trivia_questions', { p_session_id: sessionId });
      const qs = Array.isArray(data) ? data : [];
      setQuestions(qs);
      questionsRef.current = qs;
      return qs;
    } catch {
      return questionsRef.current;
    }
  }, []);

  const loadTeams = useCallback(async (sessionId) => {
    if (!sessionId) {
      setTeams([]);
      return [];
    }
    try {
      const { data } = await supabase
        .from('room_trivia_teams')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true });

      const teamsData = data || [];
      const captainIds = teamsData.map((tm) => tm.captain_user_id).filter(Boolean);
      let profilesMap = new Map();
      if (captainIds.length) {
        const { data: profiles } = await supabase
          .from('v_user_profile_public')
          .select('id, name, avatar_url')
          .in('id', captainIds);
        profilesMap = new Map((profiles || []).map((p) => [String(p.id), p]));
      }

      const merged = teamsData.map((tm) => ({
        ...tm,
        captain_name:
          profilesMap.get(String(tm.captain_user_id))?.name ||
          tRef.current('s2.triviaGame.fallbackUser', { defaultValue: 'User' }),
        captain_avatar: profilesMap.get(String(tm.captain_user_id))?.avatar_url || null,
      }));

      setTeams(merged);
      return merged;
    } catch {
      return teamsRef.current;
    }
  }, []);

  const handleSessionFinished = useCallback(
    async (sessionData, playersOverride = null, teamsOverride = null, extraMeta = null) => {
      if (!sessionData?.id) return;
      if (resultFiredRef.current === String(sessionData.id)) return;
      resultFiredRef.current = String(sessionData.id);
      setFinishedSessionId(sessionData.id);
      notifySessionChange(null);

      let playersList =
        Array.isArray(playersOverride) && playersOverride.length > 0
          ? playersOverride
          : await loadPlayers(sessionData.id);
      if (!playersList.length && playersRef.current.length > 0) {
        playersList = playersRef.current;
      }

      const teamsList =
        Array.isArray(teamsOverride) && teamsOverride.length > 0
          ? teamsOverride
          : sessionData.mode === 'team'
            ? await loadTeams(sessionData.id)
            : teamsRef.current;

      const sorted = [...playersList].sort((a, b) => {
        if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
        return (a.total_time_ms || 0) - (b.total_time_ms || 0);
      });
      setLeaderboard(sorted);
      setPlayers(sorted);

      const entry = Number(sessionData.entry_cost || 0);
      const computedPool = Number(extraMeta?.total_pool ?? entry * sorted.length);
      const computedHostFee = Number(
        extraMeta?.host_fee ??
          sessionData.host_fee ??
          (computedPool > 0 ? Math.floor((computedPool * 5) / 100) : 0)
      );
      const resolvedWinnerCoins = Number(
        extraMeta?.winner_coins ?? sessionData.winner_coins ?? 0
      );

      setTotalPoolAmount(computedPool);
      setHostFeeEarned(computedHostFee);
      setWinnerCoins(resolvedWinnerCoins);

      if (sessionData.mode === 'team' || sessionData.winner_team_id || extraMeta?.winner_team_id) {
        const wTeamId = sessionData.winner_team_id || extraMeta?.winner_team_id;
        const sortedTeams = [...(teamsList || [])].sort(
          (a, b) => Number(b.total_score || 0) - Number(a.total_score || 0)
        );
        const wTeam =
          sortedTeams.find((tm) => String(tm.id) === String(wTeamId)) ||
          sortedTeams[0] || {
            id: wTeamId,
            name:
              sessionData.winner_team_name ||
              extraMeta?.winner_team_name ||
              tRef.current('s2.triviaGame.winnerTeamFallback', { defaultValue: 'Winner Team' }),
            color: '#6366f1',
            total_score: sessionData.winner_team_score || extraMeta?.winner_team_score || 0,
          };
        setWinnerTeam(wTeam);
      } else {
        setWinnerTeam(null);
      }

      const topWinner =
        sorted.find((p) => String(p.user_id) === String(sessionData.winner_id || extraMeta?.winner_id)) ||
        sorted[0] ||
        null;

      setWinner(topWinner);
      setShowResult(true);
      showResultRef.current = true;
      playFanfare();
      onCoinsUpdatedRef.current?.();

      if (topWinner && String(topWinner.user_id) === String(user?.id)) {
        if (!staffPractice) {
          onTriviaResultRef.current?.({
            winnerName: topWinner.name,
            winnerAvatar: topWinner.avatar_url,
            winnerId: topWinner.user_id,
            winnerCoins: resolvedWinnerCoins,
            totalPlayers: sorted.length,
          });
        }
      }
    },
    [loadPlayers, loadTeams, notifySessionChange, staffPractice, user?.id]
  );

  const loadSnapshot = useCallback(
    async ({ silent = false, forceClearResult = false } = {}) => {
      if (!hasContext || creatingRef.current) return;
      const seq = ++snapshotReqSeqRef.current;
      if (!silent && !currentSessionRef.current) {
        setLoading(true);
      }

      try {
        const { data, error } = await supabase.rpc('get_trivia_snapshot', {
          p_room_id: effectiveRoomId || null,
          p_broadcast_id: effectiveBroadcastId || null,
          p_last_finished_id: forceClearResult ? null : lastFinishedIdRef.current || null,
        });

        if (seq !== snapshotReqSeqRef.current || creatingRef.current) return;

        if (!error && data && typeof data === 'object' && ('session' in data || 'server_time' in data)) {
          if (data.server_time) {
            const serverMs = Date.parse(data.server_time);
            if (Number.isFinite(serverMs)) {
              serverOffsetMsRef.current = serverMs - Date.now();
            }
          }

          const nextSess = data.session || null;
          const nextPlayers = Array.isArray(data.players) ? data.players : [];
          const nextTeams = Array.isArray(data.teams) ? data.teams : [];
          const nextQuestion = data.current_question || null;
          const nextMyAnswer = data.my_answer || null;
          const nextRevealed = data.revealed_correct_answer || null;
          const nextStats = data.question_stats || null;

          if (nextSess?.status === 'finished') {
            const wasCancelled =
              !nextSess.winner_id &&
              nextPlayers.length === 0 &&
              Number(nextSess.winner_coins || 0) === 0;

            if (wasCancelled || (autoOpenSetupRef.current && !showResultRef.current)) {
              lastFinishedIdRef.current = nextSess.id;
              setCurrentSession(null);
              notifySessionChange(null);
              setPlayers([]);
              setTeams([]);
              setCurrentQuestion(null);
              setCurrentQIndex(0);
              setShowResult(false);
              showResultRef.current = false;
              return;
            }

            setCurrentSession(nextSess);
            void handleSessionFinished(nextSess, nextPlayers, nextTeams, nextSess);
            return;
          }

          // If a brand new session started while viewing previous podium, transition cleanly
          if (showResultRef.current && !forceClearResult) {
            if (nextSess && (nextSess.status === 'waiting' || nextSess.status === 'active')) {
              resultFiredRef.current = null;
              lastFinishedIdRef.current = null;
              setShowResult(false);
              showResultRef.current = false;
              setWinner(null);
              setWinnerTeam(null);
              setWinnerCoins(0);
              setHostFeeEarned(0);
              setTotalPoolAmount(0);
              setLeaderboard([]);
            } else {
              return;
            }
          }

          setCurrentSession(nextSess);
          notifySessionChange(nextSess);
          setPlayers(nextPlayers);
          setTeams(nextTeams);
          setRevealedCorrectAnswer(nextRevealed);
          setQuestionStats(nextStats);

          if (nextSess?.status === 'active') {
            const qOrd = Number(nextSess.current_question || nextQuestion?.question_order || 1);
            const qKey = `${nextSess.id}:${qOrd}`;
            if (lastEnteredQKeyRef.current !== qKey) {
              lastEnteredQKeyRef.current = qKey;
              timeoutPlayedForQRef.current = null;
              lastTickedSecondRef.current = null;
              setQuestionStartedAt(
                nextSess.question_started_at ? Date.parse(nextSess.question_started_at) : Date.now()
              );
              if (!nextMyAnswer) {
                setSelectedAnswer(null);
                setAnswerResult(null);
              }
              if (nextQuestion) {
                playQuestionEnter();
              }
            }
            setCurrentQIndex(qOrd);
            setCurrentQuestion(nextQuestion);

            if (nextMyAnswer) {
              const chosen = nextMyAnswer.a || nextMyAnswer.answer || null;
              setSelectedAnswer(chosen);
              const isCorr = Boolean(nextMyAnswer.correct ?? nextMyAnswer.is_correct);
              const totalPts = Number(nextMyAnswer.points ?? 0);
              const basePts = Number(
                nextMyAnswer.base_points ?? (isCorr ? nextSess.points_per_question || 100 : 0)
              );
              const spdBonus = Number(
                nextMyAnswer.speed_bonus ?? Math.max(0, totalPts - basePts)
              );
              setAnswerResult({
                isCorrect: isCorr,
                correctAnswer: nextRevealed || nextMyAnswer.correct_answer || null,
                basePoints: basePts,
                speedBonus: spdBonus,
                points: totalPts,
                streak: Number(nextMyAnswer.streak ?? (isCorr ? 1 : 0)),
              });
            }
          } else {
            lastEnteredQKeyRef.current = null;
            setCurrentQIndex(0);
            setCurrentQuestion(null);
            setSelectedAnswer(null);
            setAnswerResult(null);
            setRevealedCorrectAnswer(null);
            setQuestionStats(null);
          }
          return;
        }

        // Legacy fallback when mock harness omits get_trivia_snapshot
        let query = supabase
          .from('room_trivia_sessions')
          .select('*')
          .in('status', ['waiting', 'active'])
          .order('created_at', { ascending: false })
          .limit(1);

        if (effectiveBroadcastId) {
          query = query.eq('broadcast_id', effectiveBroadcastId);
        } else {
          query = query.eq('room_id', effectiveRoomId).eq('is_staff_practice', staffPractice);
        }

        const { data: fallbackSess } = await query.maybeSingle();
        if (seq !== snapshotReqSeqRef.current || creatingRef.current) return;

        setCurrentSession(fallbackSess || null);
        notifySessionChange(fallbackSess || null);
        if (fallbackSess?.id) {
          await loadPlayers(fallbackSess.id);
          const qs = await loadQuestions(fallbackSess.id);
          if (fallbackSess.mode === 'team') await loadTeams(fallbackSess.id);
          if (fallbackSess.status === 'active' && fallbackSess.current_question) {
            const qOrd = Number(fallbackSess.current_question || 1);
            setCurrentQIndex(qOrd);
            setCurrentQuestion(qs[qOrd - 1] || null);
            setQuestionStartedAt(
              fallbackSess.question_started_at
                ? Date.parse(fallbackSess.question_started_at)
                : Date.now()
            );
          }
        } else {
          setPlayers([]);
          setTeams([]);
          setCurrentQuestion(null);
        }
      } catch {
        // Degrade gracefully without crashing UI
      } finally {
        setLoading(false);
      }
    },
    [
      hasContext,
      effectiveRoomId,
      effectiveBroadcastId,
      staffPractice,
      notifySessionChange,
      handleSessionFinished,
      loadPlayers,
      loadQuestions,
      loadTeams,
    ]
  );
  loadSnapshotRef.current = loadSnapshot;

  // Initial open & context switch hydration
  useEffect(() => {
    if (!open || !hasContext) return;
    setErrorMsg('');
    setConfirmCancel(false);
    void loadSnapshot({ silent: Boolean(currentSessionRef.current) });
  }, [open, hasContext, contextKey, staffPractice, loadSnapshot]);

  // Clear stale finished podium when autoOpenSetup is triggered and no live round exists
  useEffect(() => {
    if (!open || !autoOpenSetup || !canModerate) return;
    if (showResult && (!currentSession || currentSession.status === 'finished')) {
      if (finishedSessionId) lastFinishedIdRef.current = finishedSessionId;
      setShowResult(false);
      showResultRef.current = false;
      setCurrentSession(null);
      setWinner(null);
      setWinnerTeam(null);
      setLeaderboard([]);
      resultFiredRef.current = null;
    }
  }, [open, autoOpenSetup, canModerate, showResult, currentSession, finishedSessionId]);

  // Reset transient modal/timers on close
  useEffect(() => {
    if (open) return;
    setConfirmCancel(false);
    setErrorMsg('');
    setGeneratingAI(false);
    setRegeneratingIdx(null);
  }, [open]);

  // Server-synced countdown timer while question is active
  useEffect(() => {
    if (!open || currentSession?.status !== 'active' || !currentQuestion) {
      return undefined;
    }

    const durationSec = Math.max(1, Number(currentSession?.time_per_question || 15));
    const parsedStart = currentSession?.question_started_at
      ? Date.parse(currentSession.question_started_at)
      : NaN;
    const usingServerClock = Number.isFinite(parsedStart);
    const startMs = usingServerClock ? parsedStart : questionStartedAt || Date.now();
    const isAlreadyRevealed = Boolean(revealedCorrectAnswer || questionStats?.all_answered);

    const tick = () => {
      const nowMs = usingServerClock ? Date.now() + serverOffsetMsRef.current : Date.now();
      const elapsedMs = Math.max(0, nowMs - startMs);
      const remainingMs = Math.max(0, durationSec * 1000 - elapsedMs);
      const remainingSec = Math.ceil(remainingMs / 1000);
      setTimeLeft(remainingSec);
      setTimeProgressPct(Math.max(0, Math.min(100, (remainingMs / (durationSec * 1000)) * 100)));

      if (remainingMs <= 0) {
        setTimeExpired(true);
        const qKey = `${currentSession.id}:${currentQIndex}`;
        if (timeoutPlayedForQRef.current !== qKey) {
          timeoutPlayedForQRef.current = qKey;
          if (!isAlreadyRevealed) {
            playTimeout();
          }
          void loadSnapshotRef.current?.({ silent: true });
        }
        return true;
      }

      setTimeExpired(false);
      if (!isAlreadyRevealed && remainingSec <= 5 && remainingSec >= 1) {
        const tickKey = `${currentSession.id}:${currentQIndex}:${remainingSec}`;
        if (lastTickedSecondRef.current !== tickKey) {
          lastTickedSecondRef.current = tickKey;
          playCountdownTick();
        }
      }
      return false;
    };

    const done = tick();
    if (done) return undefined;

    const interval = setInterval(() => {
      if (tick()) {
        clearInterval(interval);
      }
    }, 250);

    return () => clearInterval(interval);
  }, [
    open,
    currentSession?.id,
    currentSession?.status,
    currentSession?.current_question,
    currentSession?.question_started_at,
    currentSession?.time_per_question,
    currentQuestion,
    currentQIndex,
    questionStartedAt,
    revealedCorrectAnswer,
    questionStats?.all_answered,
  ]);

  // Context Realtime subscription (postgres_changes + broadcast channel fallback)
  useEffect(() => {
    if (!open || !hasContext) return undefined;

    let cancelled = false;
    let activeChannel = null;
    const topic = `${staffPractice ? 'staff_practice_' : ''}trivia_ctx_${contextKey}`;
    const sessionFilter = effectiveBroadcastId
      ? `broadcast_id=eq.${effectiveBroadcastId}`
      : `room_id=eq.${effectiveRoomId}`;

    const attachBroadcastHandlers = (ch) => {
      if (!ch?.on) return;

      ch.on('broadcast', { event: 'trivia_session_created' }, ({ payload }) => {
        if (!matchesContext(payload)) return;
        resultFiredRef.current = null;
        lastFinishedIdRef.current = null;
        setShowResult(false);
        showResultRef.current = false;
        setWinner(null);
        setWinnerTeam(null);
        setCurrentQuestion(null);
        if (payload.session) {
          setCurrentSession(payload.session);
          notifySessionChange(payload.session);
        }
        void loadSnapshotRef.current?.({ silent: true, forceClearResult: true });
      });

      ch.on('broadcast', { event: 'trivia_player_joined' }, ({ payload }) => {
        if (!matchesContext(payload)) return;
        void loadSnapshotRef.current?.({ silent: true });
      });

      ch.on('broadcast', { event: 'trivia_team_updated' }, ({ payload }) => {
        if (!matchesContext(payload)) return;
        void loadSnapshotRef.current?.({ silent: true });
      });

      ch.on('broadcast', { event: 'trivia_question' }, ({ payload }) => {
        if (!matchesContext(payload)) return;
        const qOrd = Number(payload.question_order || 1);
        setCurrentSession((prev) =>
          prev
            ? {
                ...prev,
                status: 'active',
                current_question: qOrd,
                question_started_at: payload.question_started_at || prev.question_started_at,
              }
            : prev
        );
        setCurrentQIndex(qOrd);
        setCurrentQuestion(payload.question || null);
        setSelectedAnswer(null);
        setAnswerResult(null);
        setRevealedCorrectAnswer(null);
        setQuestionStats(null);
        setTimeExpired(false);
        setQuestionStartedAt(Date.now());
        setTimeLeft(Number(payload.time_per_question || 15));
        setTimeProgressPct(100);
        playQuestionEnter();
        void loadSnapshotRef.current?.({ silent: true });
      });

      ch.on('broadcast', { event: 'trivia_answer_submitted' }, ({ payload }) => {
        if (!matchesContext(payload)) return;
        if (payload.user_id) {
          setPlayerAnswerCounts((prev) => {
            const key = String(payload.user_id);
            const cur = prev[key] || { correct: 0, wrong: 0 };
            return {
              ...prev,
              [key]: {
                correct: cur.correct + (payload.is_correct ? 1 : 0),
                wrong: cur.wrong + (!payload.is_correct ? 1 : 0),
              },
            };
          });
        }
        void loadSnapshotRef.current?.({ silent: true });
      });

      ch.on('broadcast', { event: 'trivia_ended' }, ({ payload }) => {
        if (!matchesContext(payload)) return;
        void loadSnapshotRef.current?.({ silent: true });
      });

      ch.on('broadcast', { event: 'trivia_cancelled' }, ({ payload }) => {
        if (!matchesContext(payload)) return;
        if (payload?.session_id) lastFinishedIdRef.current = payload.session_id;
        setCurrentSession(null);
        notifySessionChange(null);
        setPlayers([]);
        setTeams([]);
        setCurrentQuestion(null);
        setShowResult(false);
        showResultRef.current = false;
        setConfirmCancel(false);
      });
    };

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
            table: 'room_trivia_sessions',
            filter: sessionFilter,
          },
          (payload) => {
            const s = payload?.new;
            if (s?.id && !effectiveBroadcastId && Boolean(s.is_staff_practice) !== staffPractice) {
              return;
            }
            void loadSnapshotRef.current?.({ silent: true });
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_trivia_players',
          },
          (payload) => {
            const row = payload?.new || payload?.old;
            const activeId = currentSessionRef.current?.id;
            if (activeId && row?.session_id && String(row.session_id) !== String(activeId)) {
              return;
            }
            void loadSnapshotRef.current?.({ silent: true });
          }
        );

      attachBroadcastHandlers(channel);

      if (!staffPractice && roomChannelRef?.current) {
        attachBroadcastHandlers(roomChannelRef.current);
      }

      channel.subscribe();
      if (cancelled) {
        void supabase.removeChannel(channel);
        return;
      }
      activeChannel = channel;
      internalChannelRef.current = channel;
    })();

    return () => {
      cancelled = true;
      if (internalChannelRef.current === activeChannel) {
        internalChannelRef.current = null;
      }
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
      }
    };
  }, [
    open,
    hasContext,
    contextKey,
    effectiveRoomId,
    effectiveBroadcastId,
    staffPractice,
    roomChannelRef,
    matchesContext,
    notifySessionChange,
  ]);

  // Scoped players realtime listener for active sessionId
  useEffect(() => {
    if (!open || !currentSession?.id) return undefined;

    let cancelled = false;
    let sessionPlayersChannel = null;
    const sessionId = currentSession.id;
    const topic = `trivia_players_${sessionId}`;

    (async () => {
      await cleanupExistingChannel(topic);
      if (cancelled) return;

      const ch = supabase
        .channel(topic)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_trivia_players',
            filter: `session_id=eq.${sessionId}`,
          },
          () => {
            if (creatingRef.current) return;
            void loadSnapshotRef.current?.({ silent: true });
          }
        )
        .subscribe();

      if (cancelled) {
        void supabase.removeChannel(ch);
        return;
      }
      sessionPlayersChannel = ch;
    })();

    return () => {
      cancelled = true;
      if (sessionPlayersChannel) {
        void supabase.removeChannel(sessionPlayersChannel);
      }
    };
  }, [open, currentSession?.id]);

  // Derived values
  const customCostState = useMemo(() => parseCustomStakeInput(customCostInput), [customCostInput]);
  const customCostActive = !staffPractice && customCostState.isActive;
  const hasInvalidCustomCost = customCostActive && !customCostState.isValid;
  const effectiveEntryCost = staffPractice
    ? 0
    : customCostActive
      ? customCostState.isValid
        ? customCostState.value
        : entryCost
      : entryCost;
  const isAiLocked = staffPractice || effectiveEntryCost <= 0 || hasInvalidCustomCost;
  const isJoined = players.some((p) => String(p.user_id) === String(user?.id));
  const myPlayer = players.find((p) => String(p.user_id) === String(user?.id));
  const totalQuestions = Number(currentSession?.total_questions || 0);
  const effectiveRevealedAnswer = revealedCorrectAnswer || answerResult?.correctAnswer || null;
  const isRevealed = Boolean(effectiveRevealedAnswer);
  const answeredCount = Number(
    questionStats?.answered_count ?? players.filter((p) => Boolean(p.answered_current)).length
  );
  const totalPlayersCount = Number(questionStats?.total_players ?? players.length);
  const canAdvanceEarly = Boolean(
    timeExpired ||
      questionStats?.all_answered ||
      (totalPlayersCount > 0 && answeredCount >= totalPlayersCount)
  );
  const isSpectator = Boolean(currentSession?.status === 'active' && !isJoined);

  const applyCustomCostValue = useCallback((nextAmount) => {
    const clamped = Math.min(
      CUSTOM_STAKE_MAX,
      Math.max(CUSTOM_STAKE_MIN, Math.round(Number(nextAmount || CUSTOM_STAKE_MIN) / CUSTOM_STAKE_STEP) * CUSTOM_STAKE_STEP)
    );
    setCustomCostInput(String(clamped));
    setErrorMsg('');
  }, []);

  const stepCustomCost = useCallback(
    (delta) => {
      if (staffPractice) return;
      let next;
      if (customCostState.isActive) {
        if (customCostState.isValid) {
          next = customCostState.value + delta;
        } else if (Number.isFinite(customCostState.numeric) && customCostState.numeric > 0) {
          next =
            delta > 0
              ? Math.floor(customCostState.numeric / CUSTOM_STAKE_STEP) * CUSTOM_STAKE_STEP +
                CUSTOM_STAKE_STEP
              : customCostState.numeric > CUSTOM_STAKE_MIN
                ? Math.floor((customCostState.numeric - 1) / CUSTOM_STAKE_STEP) * CUSTOM_STAKE_STEP
                : CUSTOM_STAKE_MIN;
        } else {
          next = CUSTOM_STAKE_MIN;
        }
      } else if (delta > 0) {
        const base = entryCost >= CUSTOM_STAKE_MIN ? entryCost : 0;
        next = base + CUSTOM_STAKE_STEP;
      } else {
        const base = entryCost >= CUSTOM_STAKE_MIN ? entryCost : CUSTOM_STAKE_MIN;
        next = base - CUSTOM_STAKE_STEP;
      }
      applyCustomCostValue(next);
    },
    [staffPractice, customCostState, entryCost, applyCustomCostValue]
  );

  // AI Batch Generator (Paid-Only, Any Count 1..50, Replace or Append, Deduplicated)
  const generateWithAI = async (mode = 'replace') => {
    setErrorMsg('');
    if (hasInvalidCustomCost) {
      setErrorMsg(
        t('phase10.trivia.customStakeMultipleError', {
          defaultValue:
            'Enter a whole multiple of 1,000 coins (e.g. 1,000, 2,000, 10,000) — no fractional or uneven numbers.',
        })
      );
      return;
    }
    if (isAiLocked) {
      setErrorMsg(
        t('phase10.trivia.aiPaidOnlyNotice', {
          defaultValue:
            'AI question generator requires a paid contest stake (Entry > 0). Free practice uses manual questions (+ Add Question).',
        })
      );
      return;
    }
    const cleanTopic = aiTopic.trim();
    if (!cleanTopic) return;

    const targetCount = Math.max(1, Math.min(50, Math.floor(Number(aiCount) || 5)));
    setGeneratingAI(true);
    setAiProgress({ generated: 0, target: targetCount });

    try {
      const existingValid =
        mode === 'append'
          ? newQuestions.filter(
              (q) =>
                q.question_text.trim() ||
                q.option_a.trim() ||
                q.option_b.trim() ||
                q.option_c.trim() ||
                q.option_d.trim()
            )
          : [];

      const seenNorms = new Set(
        existingValid.map((q) => normalizeQuestionText(q.question_text)).filter(Boolean)
      );
      const excludeList = existingValid
        .map((q) => q.question_text.trim())
        .filter(Boolean)
        .slice(-50);

      const collected = [];
      let attempts = 0;
      const maxAttempts = Math.ceil(targetCount / 15) + 4;

      while (collected.length < targetCount && attempts < maxAttempts) {
        attempts += 1;
        const remaining = targetCount - collected.length;
        const chunkSize = Math.min(15, remaining);

        const { data, error } = await supabase.functions.invoke('quick-worker', {
          body: {
            topic: cleanTopic,
            count: chunkSize,
            entry_cost: effectiveEntryCost,
            difficulty: aiDifficulty,
            fallback_language: i18n.language,
            exclude_questions: excludeList.slice(-50),
          },
        });

        if (error) {
          throw new Error(
            error.context?.error ||
              error.context?.message ||
              error.message ||
              t('s2.triviaGame.unknownError', { defaultValue: 'Unknown error' })
          );
        }
        if (data?.error) {
          throw new Error(data.error);
        }

        const rawList = Array.isArray(data?.questions) ? data.questions : [];
        let addedThisBatch = 0;

        for (const item of rawList) {
          if (collected.length >= targetCount) break;
          const normItem = normalizeAiQuestionItem(item);
          if (!normItem) continue;
          const normKey = normalizeQuestionText(normItem.question_text);
          if (!normKey || seenNorms.has(normKey)) continue;
          seenNorms.add(normKey);
          collected.push(normItem);
          excludeList.push(normItem.question_text);
          addedThisBatch += 1;
        }

        setAiProgress({ generated: collected.length, target: targetCount });

        if (rawList.length === 0 || addedThisBatch === 0) {
          break;
        }
      }

      if (collected.length === 0) {
        throw new Error(
          t('s2.triviaGame.errorNoQuestionsGenerated', { defaultValue: 'No questions generated' })
        );
      }

      setUsedAi(true);
      if (!topicLabel.trim()) {
        setTopicLabel(cleanTopic);
      }

      if (mode === 'append') {
        const merged = [...existingValid, ...collected].slice(0, 50);
        setNewQuestions(merged);
        setExpandedQIdx(Math.max(0, merged.length - collected.length));
      } else {
        setNewQuestions(collected.slice(0, 50));
        setExpandedQIdx(0);
      }
    } catch (err) {
      setErrorMsg(
        t('s2.triviaGame.errorGenerateFailed', {
          error: err?.message || t('s2.triviaGame.unknownError', { defaultValue: 'Unknown error' }),
          defaultValue: `Failed to generate: ${err?.message || 'Unknown error'}`,
        })
      );
    } finally {
      setGeneratingAI(false);
    }
  };

  // Per-question AI Regenerate (1)
  const regenerateSingleQuestion = async (idx) => {
    setErrorMsg('');
    if (isAiLocked || generatingAI || regeneratingIdx !== null) return;
    const currentItem = newQuestions[idx];
    const topicToUse =
      aiTopic.trim() || topicLabel.trim() || currentItem?.question_text?.trim().slice(0, 80);
    if (!topicToUse) return;

    setRegeneratingIdx(idx);
    try {
      const excludeList = newQuestions
        .map((q) => q.question_text.trim())
        .filter(Boolean)
        .slice(-50);

      const { data, error } = await supabase.functions.invoke('quick-worker', {
        body: {
          topic: topicToUse,
          count: 1,
          entry_cost: effectiveEntryCost,
          difficulty: aiDifficulty,
          fallback_language: i18n.language,
          exclude_questions: excludeList,
        },
      });

      if (error) {
        throw new Error(
          error.context?.error ||
            error.context?.message ||
            error.message ||
            t('s2.triviaGame.unknownError', { defaultValue: 'Unknown error' })
        );
      }
      if (data?.error) throw new Error(data.error);

      const firstValid = (Array.isArray(data?.questions) ? data.questions : [])
        .map(normalizeAiQuestionItem)
        .find(Boolean);

      if (!firstValid) {
        throw new Error(
          t('s2.triviaGame.errorNoQuestionsGenerated', { defaultValue: 'No questions generated' })
        );
      }

      setUsedAi(true);
      setNewQuestions((prev) => prev.map((q, qIdx) => (qIdx === idx ? firstValid : q)));
    } catch (err) {
      setErrorMsg(
        t('s2.triviaGame.errorGenerateFailed', {
          error: err?.message || t('s2.triviaGame.unknownError', { defaultValue: 'Unknown error' }),
          defaultValue: `Failed to generate: ${err?.message || 'Unknown error'}`,
        })
      );
    } finally {
      setRegeneratingIdx(null);
    }
  };

  const clearAiForFreeMode = () => {
    setUsedAi(false);
    setNewQuestions([EMPTY_BLANK_QUESTION()]);
    setExpandedQIdx(0);
    setErrorMsg('');
  };

  const createSession = async () => {
    if (!canModerate || !hasContext || !user?.id || creating) return;
    setErrorMsg('');

    if (hasInvalidCustomCost) {
      setErrorMsg(
        t('phase10.trivia.customStakeMultipleError', {
          defaultValue:
            'Enter a whole multiple of 1,000 coins (e.g. 1,000, 2,000, 10,000) — no fractional or uneven numbers.',
        })
      );
      return;
    }

    if (usedAi && effectiveEntryCost <= 0) {
      setErrorMsg(
        t('phase10.trivia.aiPaidResetWarning', {
          defaultValue:
            'AI-generated questions cannot be launched with a free (0 coin) entry. Select a paid stake or clear AI questions.',
        })
      );
      return;
    }

    const validQs = newQuestions.filter(
      (q) =>
        q.question_text.trim() &&
        q.option_a.trim() &&
        q.option_b.trim() &&
        q.option_c.trim() &&
        q.option_d.trim()
    );
    if (validQs.length === 0) {
      setErrorMsg(
        t('s2.triviaGame.addAtLeastOneQuestion', { defaultValue: 'Add at least 1 question' })
      );
      return;
    }

    const validTeams =
      gameMode === 'team' ? newTeams.filter((tm) => tm.name && tm.name.trim()) : [];
    if (gameMode === 'team' && validTeams.length < 2) {
      setErrorMsg(
        t('phase10.trivia.teamNeedsTwo', { defaultValue: 'Team mode needs at least 2 teams' })
      );
      return;
    }

    setCreating(true);
    creatingRef.current = true;
    try {
      const { data, error } = await supabase.rpc('create_trivia_session', {
        p_room_id: effectiveRoomId || null,
        p_entry_cost: effectiveEntryCost,
        p_time_per_question: timePerQ,
        p_points_per_question: pointsPerQ,
        p_mode: gameMode,
        p_questions: validQs,
        p_teams: validTeams,
        p_broadcast_id: effectiveBroadcastId || null,
        p_used_ai: Boolean(usedAi),
        p_topic_label: (topicLabel || aiTopic).trim() || null,
      });

      if (error || !data?.success) {
        throw new Error(
          error?.message ||
            data?.error ||
            t('s2.triviaGame.errorCreateGame', {
              defaultValue: 'The game could not be created. Please check the questions and try again.',
            })
        );
      }

      const session = data.session;
      resultFiredRef.current = null;
      lastFinishedIdRef.current = null;
      setShowResult(false);
      showResultRef.current = false;
      setCurrentSession(session);
      notifySessionChange(session);
      setPlayers([]);
      setQuestions(validQs);
      questionsRef.current = validQs;

      if (gameMode === 'team' && session?.id) {
        await loadTeams(session.id);
      } else {
        setTeams([]);
      }

      getActiveBroadcastChannel()?.send?.({
        type: 'broadcast',
        event: 'trivia_session_created',
        payload: {
          room_id: effectiveRoomId,
          broadcast_id: effectiveBroadcastId,
          session,
          ts: Date.now(),
        },
      });
    } catch (err) {
      setErrorMsg(
        err?.message ||
          t('s2.triviaGame.errorCreateGame', {
            defaultValue: 'The game could not be created. Please check the questions and try again.',
          })
      );
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const joinTeam = async (teamId) => {
    if (!currentSession?.id || !user?.id || joining) return;
    setErrorMsg('');
    setJoining(true);
    try {
      const { data, error } = await supabase.rpc('join_trivia_team', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
        p_team_id: teamId,
      });
      if (error) throw error;
      if (!data?.success) {
        throw new Error(
          data?.error || t('s2.triviaGame.errorJoinFailed', { defaultValue: 'Failed to join' })
        );
      }
      onCoinsUpdatedRef.current?.();
      await loadSnapshot({ silent: true });

      getActiveBroadcastChannel()?.send?.({
        type: 'broadcast',
        event: 'trivia_team_updated',
        payload: {
          room_id: effectiveRoomId,
          broadcast_id: effectiveBroadcastId,
          session_id: currentSession.id,
          ts: Date.now(),
        },
      });
    } catch (err) {
      setErrorMsg(
        err?.message || t('s2.triviaGame.errorJoinFailed', { defaultValue: 'Failed to join' })
      );
    } finally {
      setJoining(false);
    }
  };

  const joinSession = async () => {
    if (!currentSession?.id || !user?.id || joining) return;
    setErrorMsg('');
    setJoining(true);
    try {
      const { data, error } = await supabase.rpc('join_trivia_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error) throw error;
      if (!data?.success) {
        throw new Error(
          data?.error || t('s2.triviaGame.errorJoinFailed', { defaultValue: 'Failed to join' })
        );
      }
      onCoinsUpdatedRef.current?.();
      await loadSnapshot({ silent: true });

      getActiveBroadcastChannel()?.send?.({
        type: 'broadcast',
        event: 'trivia_player_joined',
        payload: {
          room_id: effectiveRoomId,
          broadcast_id: effectiveBroadcastId,
          session_id: currentSession.id,
          ts: Date.now(),
        },
      });
    } catch (err) {
      setErrorMsg(
        err?.message || t('s2.triviaGame.errorJoinFailed', { defaultValue: 'Failed to join' })
      );
    } finally {
      setJoining(false);
    }
  };

  const leaveSession = async () => {
    if (!currentSession?.id || !user?.id || leaving) return;
    setErrorMsg('');
    setLeaving(true);
    try {
      const { error } = await supabase.rpc('leave_trivia_session', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
      });
      if (error) throw error;
      onCoinsUpdatedRef.current?.();
      await loadSnapshot({ silent: true });

      getActiveBroadcastChannel()?.send?.({
        type: 'broadcast',
        event: 'trivia_player_joined',
        payload: {
          room_id: effectiveRoomId,
          broadcast_id: effectiveBroadcastId,
          session_id: currentSession.id,
          ts: Date.now(),
        },
      });
    } catch (err) {
      setErrorMsg(
        err?.message || t('s2.triviaGame.errorLeaveFailed', { defaultValue: 'Failed to leave' })
      );
    } finally {
      setLeaving(false);
    }
  };

  const startGame = async () => {
    if (!currentSession?.id || !canModerate || startingGame) return;
    setErrorMsg('');
    if (players.length < 1) {
      setErrorMsg(
        t('s2.triviaGame.needAtLeastOnePlayer', { defaultValue: 'Need at least 1 player' })
      );
      return;
    }

    setStartingGame(true);
    try {
      let qs = questionsRef.current;
      if (!qs.length) {
        qs = await loadQuestions(currentSession.id);
      }
      if (!qs.length) {
        setErrorMsg(t('s2.triviaGame.noQuestionsFound', { defaultValue: 'No questions found' }));
        return;
      }

      const { data: started, error: startError } = await supabase.rpc('advance_trivia_question', {
        p_session_id: currentSession.id,
        p_question_order: 1,
      });
      if (startError || !started?.success) {
        setErrorMsg(
          t('s2.triviaGame.errorStartGame', {
            defaultValue: 'The game could not be started. Please try again.',
          })
        );
        return;
      }

      const firstQ = qs[0];
      const questionPayload = {
        room_id: effectiveRoomId,
        broadcast_id: effectiveBroadcastId,
        question_order: 1,
        time_per_question: currentSession.time_per_question,
        question_started_at: new Date().toISOString(),
        question: {
          id: firstQ.id,
          question_order: 1,
          question_text: firstQ.question_text,
          option_a: firstQ.option_a,
          option_b: firstQ.option_b,
          option_c: firstQ.option_c,
          option_d: firstQ.option_d,
        },
      };

      getActiveBroadcastChannel()?.send?.({
        type: 'broadcast',
        event: 'trivia_question',
        payload: questionPayload,
      });

      const qKey = `${currentSession.id}:1`;
      lastEnteredQKeyRef.current = qKey;
      timeoutPlayedForQRef.current = null;
      lastTickedSecondRef.current = null;

      setCurrentSession((prev) =>
        prev
          ? {
              ...prev,
              status: 'active',
              current_question: 1,
              question_started_at: questionPayload.question_started_at,
            }
          : prev
      );
      setCurrentQIndex(1);
      setCurrentQuestion(questionPayload.question);
      setSelectedAnswer(null);
      setAnswerResult(null);
      setRevealedCorrectAnswer(null);
      setQuestionStats(null);
      setTimeExpired(false);
      setQuestionStartedAt(Date.now());
      setTimeLeft(Number(currentSession.time_per_question || 15));
      setTimeProgressPct(100);
      playQuestionEnter();

      await loadSnapshot({ silent: true });
    } finally {
      setStartingGame(false);
    }
  };

  const nextQuestion = async () => {
    if (!canModerate || !currentSession?.id || advancing) return;
    setErrorMsg('');
    setAdvancing(true);

    try {
      const nextIdx = currentQIndex + 1;

      if (nextIdx > Number(currentSession.total_questions || 0)) {
        const { data, error } = await supabase.rpc('finish_trivia_session', {
          p_session_id: currentSession.id,
        });
        if (error || !data?.success) {
          setErrorMsg(
            t('s2.triviaGame.errorResultUnconfirmed', {
              defaultValue: 'The result could not be confirmed. Please retry.',
            })
          );
          return;
        }

        getActiveBroadcastChannel()?.send?.({
          type: 'broadcast',
          event: 'trivia_ended',
          payload: {
            room_id: effectiveRoomId,
            broadcast_id: effectiveBroadcastId,
            id: currentSession.id,
            ...data,
          },
        });

        await handleSessionFinished(
          { ...currentSession, ...data, id: currentSession.id, status: 'finished' },
          playersRef.current,
          teamsRef.current,
          data
        );
        return;
      }

      let qs = questionsRef.current;
      if (!qs.length) {
        qs = await loadQuestions(currentSession.id);
      }

      const { data: advanced, error: advanceError } = await supabase.rpc('advance_trivia_question', {
        p_session_id: currentSession.id,
        p_question_order: nextIdx,
      });
      if (advanceError || !advanced?.success) {
        setErrorMsg(
          t('s2.triviaGame.errorNextQuestion', {
            defaultValue: 'The next question could not be opened. Please try again.',
          })
        );
        return;
      }

      const nextQ = qs[nextIdx - 1];
      const questionPayload = nextQ
        ? {
            room_id: effectiveRoomId,
            broadcast_id: effectiveBroadcastId,
            question_order: nextIdx,
            time_per_question: currentSession.time_per_question,
            question_started_at: new Date().toISOString(),
            question: {
              id: nextQ.id,
              question_order: nextIdx,
              question_text: nextQ.question_text,
              option_a: nextQ.option_a,
              option_b: nextQ.option_b,
              option_c: nextQ.option_c,
              option_d: nextQ.option_d,
            },
          }
        : null;

      if (questionPayload) {
        getActiveBroadcastChannel()?.send?.({
          type: 'broadcast',
          event: 'trivia_question',
          payload: questionPayload,
        });

        const qKey = `${currentSession.id}:${nextIdx}`;
        lastEnteredQKeyRef.current = qKey;
        timeoutPlayedForQRef.current = null;
        lastTickedSecondRef.current = null;

        setCurrentSession((prev) =>
          prev
            ? {
                ...prev,
                status: 'active',
                current_question: nextIdx,
                question_started_at: questionPayload.question_started_at,
              }
            : prev
        );
        setCurrentQIndex(nextIdx);
        setCurrentQuestion(questionPayload.question);
        setSelectedAnswer(null);
        setAnswerResult(null);
        setRevealedCorrectAnswer(null);
        setQuestionStats(null);
        setTimeExpired(false);
        setQuestionStartedAt(Date.now());
        setTimeLeft(Number(currentSession.time_per_question || 15));
        setTimeProgressPct(100);
        playQuestionEnter();
      }

      await loadSnapshot({ silent: true });
    } finally {
      setAdvancing(false);
    }
  };

  const submitAnswer = async (answer) => {
    if (
      !currentSession?.id ||
      !user?.id ||
      selectedAnswer ||
      !isJoined ||
      timeExpired ||
      isRevealed ||
      submittingAnswer
    ) {
      return;
    }

    setErrorMsg('');
    playLockAnswer();
    setSelectedAnswer(answer);
    setSubmittingAnswer(true);

    const timeTaken = Math.max(0, Date.now() - (questionStartedAt || Date.now()));
    try {
      const { data, error } = await supabase.rpc('submit_trivia_answer', {
        p_session_id: currentSession.id,
        p_user_id: user.id,
        p_question_order: currentQIndex,
        p_answer: answer,
        p_time_taken_ms: timeTaken,
      });

      if (error || !data?.success) {
        setSelectedAnswer(null);
        setErrorMsg(
          error?.message ||
            data?.error ||
            t('s2.triviaGame.errorNextQuestion', { defaultValue: 'Answer could not be submitted' })
        );
        return;
      }

      const isCorr = Boolean(data.is_correct);
      const totalPts = Number(data.points ?? 0);
      const basePts = Number(
        data.base_points ?? (isCorr ? currentSession.points_per_question || 100 : 0)
      );
      const spdBonus = Number(data.speed_bonus ?? Math.max(0, totalPts - basePts));
      const streakVal = Number(data.streak ?? (isCorr ? 1 : 0));

      setAnswerResult({
        isCorrect: isCorr,
        correctAnswer: data.correct_answer || null,
        basePoints: basePts,
        speedBonus: spdBonus,
        points: totalPts,
        streak: streakVal,
      });
      if (data.correct_answer) {
        setRevealedCorrectAnswer(data.correct_answer);
      }

      if (isCorr) playCorrect(streakVal);
      else playWrong();

      onCoinsUpdatedRef.current?.();

      getActiveBroadcastChannel()?.send?.({
        type: 'broadcast',
        event: 'trivia_answer_submitted',
        payload: {
          room_id: effectiveRoomId,
          broadcast_id: effectiveBroadcastId,
          session_id: currentSession.id,
          user_id: user.id,
          question_order: currentQIndex,
          answer,
          is_correct: isCorr,
          time_ms: data.time_ms ?? timeTaken,
          ts: Date.now(),
        },
      });

      await loadSnapshot({ silent: true });
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const cancelSession = async () => {
    if (!currentSession?.id || !canModerate || cancelling) return;
    setErrorMsg('');
    setCancelling(true);
    const sid = currentSession.id;
    try {
      const { data, error } = await supabase.rpc('cancel_trivia_session', {
        p_session_id: sid,
      });
      if (error || !data?.success) {
        setErrorMsg(
          t('s2.triviaGame.errorCancelGame', {
            defaultValue: 'This game could not be cancelled. It may already be settled.',
          })
        );
        return;
      }

      lastFinishedIdRef.current = sid;
      setConfirmCancel(false);
      setCurrentSession(null);
      notifySessionChange(null);
      setPlayers([]);
      setTeams([]);
      setCurrentQuestion(null);
      onCoinsUpdatedRef.current?.();

      getActiveBroadcastChannel()?.send?.({
        type: 'broadcast',
        event: 'trivia_cancelled',
        payload: {
          room_id: effectiveRoomId,
          broadcast_id: effectiveBroadcastId,
          session_id: sid,
          ts: Date.now(),
        },
      });
    } finally {
      setCancelling(false);
    }
  };

  const dismissResult = useCallback(
    (startNewRound = false) => {
      if (finishedSessionId) {
        lastFinishedIdRef.current = finishedSessionId;
      }
      resultFiredRef.current = null;
      setShowResult(false);
      showResultRef.current = false;
      setCurrentSession(null);
      notifySessionChange(null);
      setPlayers([]);
      setTeams([]);
      setCurrentQuestion(null);
      setCurrentQIndex(0);
      setSelectedAnswer(null);
      setAnswerResult(null);
      setRevealedCorrectAnswer(null);
      setQuestionStats(null);
      setWinner(null);
      setWinnerTeam(null);
      setWinnerCoins(0);
      setHostFeeEarned(0);
      setTotalPoolAmount(0);
      setLeaderboard([]);
      if (!startNewRound) {
        void loadSnapshot({ silent: true });
      }
    },
    [finishedSessionId, notifySessionChange, loadSnapshot]
  );

  const sortedPlayers = useMemo(() => {
    return [...players].sort((a, b) => {
      if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
      return (a.total_time_ms || 0) - (b.total_time_ms || 0);
    });
  }, [players]);

  const distributionTotals = useMemo(() => {
    const dist = questionStats?.distribution;
    if (!dist || typeof dist !== 'object') return null;
    const sum = OPTION_KEYS.reduce((acc, k) => acc + Number(dist[k] || 0), 0);
    return { dist, sum };
  }, [questionStats?.distribution]);

  if (!open) return null;

  // Compact Minimized Pill (Room or Broadcast)
  if (inlineStage && effectiveMinimized) {
    const pillPositionClass = isBroadcastSurface
      ? 'fixed end-3 top-[108px] z-[75]'
      : 'fixed end-3 top-[268px] sm:top-[282px] z-[75]';
    const statusText =
      currentSession?.status === 'active'
        ? `${currentQIndex}/${totalQuestions} · ${timeLeft}s`
        : currentSession?.status === 'waiting'
          ? t('phase10.trivia.waitingCount', {
              count: players.length,
              defaultValue: `${players.length} waiting`,
            })
          : triviaBrandName;

    return (
      <div
        data-testid="trivia-minimized-pill"
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={() => handleMinimizeToggle(false)}
        className={`${pillPositionClass} !min-h-0 flex items-center gap-2 rounded-full bg-slate-950/75 border border-amber-400/55 px-2.5 py-1.5 shadow-lg cursor-pointer select-none max-w-[calc(100vw-1.5rem)]`}
      >
        <TriviaGameIcon className="w-6 h-6" live={Boolean(currentSession)} />
        <div className="min-w-0 text-start">
          <div className="text-[11px] font-black text-amber-200 leading-tight truncate">
            {triviaBrandName}
          </div>
          <div className="text-[10px] font-bold text-white/85 leading-tight truncate" dir="ltr">
            {statusText}
          </div>
        </div>
        <button
          type="button"
          data-testid="trivia-mute-btn"
          aria-pressed={isMuted}
          aria-label={
            isMuted
              ? t('s2.triviaGame.unmute', { defaultValue: 'Unmute' })
              : t('s2.triviaGame.mute', { defaultValue: 'Mute' })
          }
          onClick={(e) => {
            e.stopPropagation();
            toggleMute();
          }}
          className="!min-h-0 !w-7 !h-7 !p-0 !rounded-full !bg-white/10 hover:!bg-white/20 !border !border-white/15 !text-white flex items-center justify-center shrink-0"
        >
          {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          data-testid="trivia-expand-btn"
          aria-label={t('phase10.trivia.expand', { defaultValue: 'Expand' })}
          onClick={(e) => {
            e.stopPropagation();
            handleMinimizeToggle(false);
          }}
          className="!min-h-0 !w-7 !h-7 !p-0 !rounded-full !bg-violet-500/30 hover:!bg-violet-500/50 !border !border-violet-300/40 !text-amber-200 flex items-center justify-center shrink-0"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Dual-surface sheer translucent shell classes (no glass blur or heavy filters)
  const isSetupStage = !loading && !showResult && !currentSession && Boolean(canModerate);
  const stageShellClass = isBroadcastSurface
    ? `pointer-events-auto fixed inset-x-0 bottom-[4.25rem] sm:bottom-5 mx-auto z-[75] w-[calc(100%-1rem)] max-w-[420px] max-h-[62dvh] rounded-3xl ${
        isSetupStage ? 'bg-slate-950/70' : 'bg-slate-950/[0.38]'
      } border border-amber-400/45 shadow-2xl flex flex-col overflow-hidden min-w-0`
    : inlineStage
      ? `pointer-events-auto fixed inset-x-0 bottom-[4.75rem] sm:bottom-auto sm:top-[84px] mx-auto z-[75] w-[calc(100%-1rem)] sm:w-[calc(100%-1.5rem)] max-w-[400px] max-h-[calc(100dvh-10.75rem)] sm:max-h-[calc(100dvh-6.25rem)] rounded-3xl ${
          isSetupStage ? 'bg-slate-950/[0.76]' : 'bg-slate-950/[0.48]'
        } border border-amber-400/40 shadow-2xl flex flex-col overflow-hidden min-w-0`
      : 'relative w-full max-w-md max-h-[88dvh] rounded-t-3xl sm:rounded-3xl bg-slate-950/75 border border-amber-400/40 shadow-2xl flex flex-col overflow-hidden min-w-0';

  const rowTranslucentClass = isBroadcastSurface ? 'bg-slate-950/50' : 'bg-slate-950/[0.52]';

  const stageNode = (
    <div
      data-testid="trivia-game-stage"
      data-surface={isBroadcastSurface ? 'broadcast' : 'room'}
      dir={isRtl ? 'rtl' : 'ltr'}
      className={stageShellClass}
      onClick={(e) => e.stopPropagation()}
    >
      {staffPractice ? (
        <div
          role="status"
          className="px-3 py-1 text-[10px] font-semibold text-teal-100 bg-teal-900/90 border-b border-teal-400/30 truncate shrink-0"
        >
          {t('s2.triviaGame.staffPracticeBanner', {
            defaultValue: 'Staff practice · Free entry · No Coins prizes or competition ranking',
          })}
        </div>
      ) : null}

      {/* Studio Header */}
      <div
        className={`shrink-0 px-3 py-2 flex items-center justify-between gap-2 border-b border-amber-300/20 ${
          isBroadcastSurface ? 'bg-slate-950/[0.48]' : 'bg-slate-950/55'
        } min-w-0`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <TriviaGameIcon className="w-8 h-8" live={Boolean(currentSession)} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] text-xs sm:text-sm leading-tight shrink-0">
                {triviaBrandName}
              </span>
            </div>
            <div className="text-[10px] font-semibold text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] leading-tight truncate">
              {currentSession?.status === 'active'
                ? t('s2.triviaGame.questionOfTotal', {
                    current: currentQIndex,
                    total: totalQuestions,
                    defaultValue: `Question ${currentQIndex} of ${totalQuestions}`,
                  })
                : t('s2.triviaGame.subtitle', { defaultValue: 'Quiz Arena' })}
              {currentSession?.topic_label ? ` • ${currentSession.topic_label}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div
            className="flex items-center gap-1 bg-amber-500/15 border border-amber-400/35 rounded-full px-2 py-0.5 text-[11px] font-black text-amber-300 shrink-0"
            dir="ltr"
          >
            <span>🪙</span>
            <span>{(userCoins || 0).toLocaleString()}</span>
          </div>

          <button
            type="button"
            data-testid="trivia-mute-btn"
            aria-pressed={isMuted}
            onClick={toggleMute}
            aria-label={
              isMuted
                ? t('s2.triviaGame.unmute', { defaultValue: 'Unmute' })
                : t('s2.triviaGame.mute', { defaultValue: 'Mute' })
            }
            className="!min-h-0 !w-8 !h-8 !p-0 !rounded-full !bg-white/10 hover:!bg-white/20 !border !border-white/15 !text-white/85 flex items-center justify-center shrink-0"
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {inlineStage ? (
            <button
              type="button"
              data-testid="trivia-minimize-btn"
              onClick={() => handleMinimizeToggle(true)}
              aria-label={t('phase10.trivia.minimize', { defaultValue: 'Minimize' })}
              className="!min-h-0 !w-8 !h-8 !p-0 !rounded-full !bg-white/10 hover:!bg-white/20 !border !border-white/15 !text-white/85 flex items-center justify-center shrink-0"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          ) : null}

          <button
            type="button"
            data-testid="trivia-close-btn"
            onClick={() => onClose?.(currentSession?.id || null)}
            aria-label={t('s2.triviaGame.close', { defaultValue: 'Close' })}
            className="!min-h-0 !w-8 !h-8 !p-0 !rounded-full !bg-white/10 hover:!bg-rose-500/30 !border !border-white/15 !text-white/85 hover:!text-rose-200 flex items-center justify-center shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline Error Banner */}
      {errorMsg ? (
        <div
          role="alert"
          className="mx-3 mt-2 rounded-xl border border-rose-400/50 bg-rose-950/90 px-3 py-1.5 text-xs font-semibold text-rose-100 flex items-center justify-between gap-2 shrink-0 min-w-0"
        >
          <span className="min-w-0 break-words">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            aria-label={t('s2.triviaGame.close', { defaultValue: 'Close' })}
            className="!min-h-0 !w-6 !h-6 !p-0 !rounded-full !bg-transparent !border-0 !text-rose-200 hover:!text-white shrink-0 flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}

      {/* Scrollable Stage Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3 space-y-2.5 hide-scrollbar min-w-0">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-7 h-7 animate-spin text-violet-400" />
          </div>
        ) : showResult ? (
          /* ─── Persistent Final Podium ───────────────────────────────────── */
          <div
            data-testid="trivia-result-podium"
            className="flex flex-col items-center gap-3 py-2 text-center min-w-0"
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/45 flex items-center justify-center text-amber-300">
              <Trophy className="w-7 h-7" />
            </div>

            <div className="text-xs font-black uppercase tracking-wider text-amber-300">
              {t('phase10.trivia.podiumTitle', { defaultValue: 'Final Podium' })}
            </div>

            {winnerTeam ? (
              <div className={`w-full rounded-2xl ${rowTranslucentClass} border border-amber-400/40 p-3 space-y-2 min-w-0`}>
                <div
                  className="font-black text-xl tracking-wide truncate"
                  style={{ color: winnerTeam.color || '#f59e0b' }}
                >
                  🏆 {winnerTeam.name}
                </div>
                <div className="text-xs font-bold text-white/75">
                  {t('s2.triviaGame.winsLabel', { defaultValue: 'Wins!' })} ·{' '}
                  {t('s2.triviaGame.pointsValue', {
                    points: winnerTeam.total_score || 0,
                    defaultValue: `${winnerTeam.total_score || 0} pts`,
                  })}
                </div>
                <div className="space-y-1">
                  {sortedPlayers
                    .filter((p) => String(p.team_id) === String(winnerTeam.id))
                    .map((p) => (
                      <div
                        key={p.id || p.user_id}
                        className="flex items-center gap-2 rounded-xl bg-white/5 px-2.5 py-1.5 text-xs min-w-0"
                      >
                        <img
                          src={p.avatar_url || FALLBACK_AVATAR}
                          alt={p.name}
                          className="w-6 h-6 rounded-full object-cover shrink-0"
                          onError={(e) => {
                            e.currentTarget.src = FALLBACK_AVATAR;
                          }}
                        />
                        <span className="text-white font-bold truncate flex-1 text-start">
                          {p.name}
                        </span>
                        <span className="text-amber-300 font-black shrink-0" dir="ltr">
                          {p.score}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            ) : winner ? (
              <div className="flex flex-col items-center gap-1.5 min-w-0">
                <img
                  src={winner.avatar_url || FALLBACK_AVATAR}
                  alt={winner.name}
                  className="w-16 h-16 rounded-full border-4 border-amber-400 object-cover"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_AVATAR;
                  }}
                />
                <div className="text-white font-black text-lg truncate max-w-full">
                  {winner.name}
                </div>
                <div className="text-amber-300 text-xs font-bold">
                  {t('s2.triviaGame.winnerTitle', { defaultValue: 'Winner!' })}
                </div>
              </div>
            ) : null}

            {/* Winner & Host Share Breakdown */}
            {(winnerCoins > 0 || hostFeeEarned > 0 || totalPoolAmount > 0) && (
              <div className="w-full grid grid-cols-2 gap-2 min-w-0">
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-3 py-2 min-w-0">
                  <div className="text-[10px] font-bold text-amber-200 truncate">
                    {t('phase10.trivia.winnerShareLabel', { defaultValue: 'Winner (90%)' })}
                  </div>
                  <div className="text-amber-300 font-black text-base" dir="ltr">
                    🪙 {winnerCoins.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl bg-violet-500/15 border border-violet-400/40 px-3 py-2 min-w-0">
                  <div className="text-[10px] font-bold text-violet-200 truncate">
                    {t('phase10.trivia.hostShareLabel', { defaultValue: 'Host Share (5%)' })}
                  </div>
                  <div className="text-violet-200 font-black text-base" dir="ltr">
                    🪙 {hostFeeEarned.toLocaleString()}
                  </div>
                </div>
              </div>
            )}

            {/* Top 3 Podium Cards */}
            {sortedPlayers.length > 0 ? (
              <div className="w-full grid grid-cols-3 gap-1.5 min-w-0">
                {sortedPlayers.slice(0, 3).map((p, i) => {
                  const medals = ['🥇', '🥈', '🥉'];
                  const badgeBorder =
                    i === 0
                      ? 'border-amber-400/60 bg-amber-500/10'
                      : i === 1
                        ? 'border-slate-300/40 bg-slate-800/80'
                        : 'border-orange-400/40 bg-orange-950/30';
                  return (
                    <div
                      key={p.id || p.user_id}
                      className={`rounded-xl border p-2 flex flex-col items-center gap-1 min-w-0 ${badgeBorder}`}
                    >
                      <span className="text-lg leading-none">{medals[i]}</span>
                      <img
                        src={p.avatar_url || FALLBACK_AVATAR}
                        alt={p.name}
                        className="w-9 h-9 rounded-full object-cover border border-white/20"
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_AVATAR;
                        }}
                      />
                      <span className="text-white text-[11px] font-bold truncate w-full">
                        {p.name}
                      </span>
                      <span className="text-amber-300 text-[11px] font-black" dir="ltr">
                        {t('s2.triviaGame.pointsValue', {
                          points: p.score || 0,
                          defaultValue: `${p.score || 0} pts`,
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {/* Remaining Ranks */}
            {sortedPlayers.length > 3 ? (
              <div className="w-full space-y-1 min-w-0">
                {sortedPlayers.slice(3, 8).map((p, idx) => (
                  <div
                    key={p.id || p.user_id}
                    className={`flex items-center gap-2 rounded-xl ${rowTranslucentClass} border border-white/15 px-2.5 py-1.5 text-xs min-w-0`}
                  >
                    <span className="text-white/55 font-black w-5 text-center shrink-0">
                      #{idx + 4}
                    </span>
                    <img
                      src={p.avatar_url || FALLBACK_AVATAR}
                      alt={p.name}
                      className="w-6 h-6 rounded-full object-cover shrink-0"
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_AVATAR;
                      }}
                    />
                    <span className="text-white font-bold truncate flex-1 text-start">
                      {p.name}
                    </span>
                    <span className="text-amber-300 font-black shrink-0" dir="ltr">
                      {p.score || 0}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="w-full flex flex-wrap gap-2 pt-1">
              {canModerate ? (
                <button
                  type="button"
                  data-testid="trivia-new-round-btn"
                  onClick={() => dismissResult(true)}
                  className="flex-1 min-w-[120px] !min-h-0 !py-2.5 !px-3 !rounded-xl !bg-amber-500 hover:!bg-amber-400 !text-slate-950 !border-0 font-black text-xs flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('phase10.trivia.newRoundBtn', { defaultValue: 'New Round' })}</span>
                </button>
              ) : null}
              <button
                type="button"
                data-testid="trivia-close-result-btn"
                onClick={() => dismissResult(false)}
                className="flex-1 min-w-[110px] !min-h-0 !py-2.5 !px-3 !rounded-xl !bg-slate-800 hover:!bg-slate-700 !text-white !border !border-white/20 font-bold text-xs"
              >
                {t('phase10.trivia.closeResultBtn', { defaultValue: 'Close Result' })}
              </button>
            </div>
          </div>
        ) : currentSession?.status === 'active' && currentQuestion ? (
          /* ─── Active Question Studio Arena ──────────────────────────────── */
          <div data-testid="trivia-active-stage" className="flex flex-col gap-2.5 min-w-0">
            {/* Interlocking Gold Pointed-Hex Luminous Pearl-Ivory Question Frame */}
            <TriviaQuestionFrame isRtl={isRtl}>
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 text-white px-2.5 py-0.5 text-[11px] font-black shrink-0">
                    <BrainCircuit className="w-3 h-3" />
                    <span>
                      {t('s2.triviaGame.questionShort', {
                        index: currentQIndex,
                        defaultValue: `Q ${currentQIndex}`,
                      })}{' '}
                      / {totalQuestions}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-[10px] font-black shrink-0">
                    <Zap className="w-3 h-3 text-amber-600" />
                    <span>{currentSession.points_per_question || 100}</span>
                  </span>
                </div>
              </div>

              {/* Thin Timer Progress Bar */}
              <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${timeProgressPct}%`,
                    backgroundColor: timeLeft <= 5 ? '#e11d48' : '#4f46e5',
                  }}
                />
              </div>

              {/* Crisp Dark Ink Question Copy */}
              <div className="text-[#0f172a] font-black text-base sm:text-lg leading-snug break-words">
                {currentQuestion.question_text}
              </div>
            </TriviaQuestionFrame>

            {/* Late-Joiner Spectator Banner */}
            {isSpectator ? (
              <div
                data-testid="trivia-spectator-banner"
                className="rounded-xl bg-amber-500/20 border border-amber-400/45 px-3 py-2 text-xs font-bold text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] flex items-center gap-2 min-w-0"
              >
                <Eye className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="min-w-0 break-words">
                  {t('phase10.trivia.spectatorBanner', {
                    defaultValue:
                      'Spectator Mode — Round in progress. Watch live and join the next round!',
                  })}
                </span>
              </div>
            ) : null}

            {/* 4 Interlocking Gold Option Wings + Glowing Central Timer Orb */}
            <div className="relative grid grid-cols-2 gap-2.5 min-w-0">
              {OPTION_KEYS.map((opt, idx) => {
                const optText = currentQuestion[`option_${opt.toLowerCase()}`];
                const isSelected = selectedAnswer === opt;
                const isCorrectChoice = isRevealed && effectiveRevealedAnswer === opt;
                const isWrongSelected = isRevealed && isSelected && !isCorrectChoice;
                const optionState = isRevealed
                  ? isCorrectChoice
                    ? 'correct'
                    : isWrongSelected
                      ? 'wrong'
                      : 'dimmed'
                  : isSelected
                    ? 'selected'
                    : 'idle';
                const cornerPosition = isRtl
                  ? ['tr', 'tl', 'br', 'bl'][idx]
                  : ['tl', 'tr', 'bl', 'br'][idx];
                const distCount = distributionTotals ? Number(distributionTotals.dist[opt] || 0) : 0;
                const distPct =
                  distributionTotals && distributionTotals.sum > 0
                    ? Math.round((distCount / distributionTotals.sum) * 100)
                    : 0;

                return (
                  <TriviaOptionFrame
                    key={opt}
                    optionKey={opt}
                    letterLabel={optionLetters[opt]}
                    text={optText}
                    state={optionState}
                    selected={isSelected}
                    disabled={
                      Boolean(selectedAnswer) ||
                      isSpectator ||
                      timeExpired ||
                      isRevealed ||
                      submittingAnswer
                    }
                    isRtl={isRtl}
                    cornerPosition={cornerPosition}
                    distribution={
                      isRevealed && distributionTotals
                        ? { count: distCount, pct: distPct }
                        : null
                    }
                    onClick={() => void submitAnswer(opt)}
                  />
                );
              })}

              <TriviaCenterTimerOrb
                seconds={timeLeft}
                totalSeconds={Math.max(1, Number(currentSession?.time_per_question || 15))}
              />
            </div>

            {/* Answer Feedback (Base + Speed Bonus + Streak) */}
            {answerResult ? (
              <div
                data-testid="trivia-answer-feedback"
                className={`rounded-xl border px-3 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2 min-w-0 ${
                  answerResult.isCorrect
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                    : 'bg-rose-500/15 border-rose-400/50 text-rose-200'
                }`}
              >
                <span className="font-black">
                  {answerResult.isCorrect
                    ? t('s2.triviaGame.answerCorrect', {
                        points: answerResult.points,
                        defaultValue: `✅ Correct! +${answerResult.points} pts`,
                      })
                    : t('s2.triviaGame.answerWrong', {
                        correct:
                          optionLetters[answerResult.correctAnswer] ||
                          answerResult.correctAnswer ||
                          '?',
                        defaultValue: `❌ Wrong! Correct was ${answerResult.correctAnswer || '?'}`,
                      })}
                </span>
                {answerResult.isCorrect ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-bold text-emerald-200">
                      {t('phase10.trivia.basePointsLabel', {
                        points: answerResult.basePoints,
                        defaultValue: `+${answerResult.basePoints} base`,
                      })}
                    </span>
                    {answerResult.speedBonus > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-black text-amber-200 inline-flex items-center gap-0.5">
                        <Zap className="w-3 h-3" />
                        <span>
                          {t('phase10.trivia.speedBonusLabel', {
                            bonus: answerResult.speedBonus,
                            defaultValue: `+${answerResult.speedBonus} speed`,
                          })}
                        </span>
                      </span>
                    ) : null}
                    {answerResult.streak >= 1 ? (
                      <span className="px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-400/40 text-[10px] font-black text-orange-200 inline-flex items-center gap-0.5">
                        <Flame className="w-3 h-3" />
                        <span>
                          {t('phase10.trivia.streakLabel', {
                            streak: answerResult.streak,
                            defaultValue: `${answerResult.streak} streak`,
                          })}
                        </span>
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Host Controls + Smart Early Advance */}
            {canModerate ? (
              <div
                data-testid="trivia-host-controls"
                className={`rounded-xl ${rowTranslucentClass} border border-amber-400/30 p-2.5 flex flex-wrap items-center justify-between gap-2 min-w-0`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-bold text-violet-200 truncate">
                    {t('phase10.trivia.hostControlsTitle', { defaultValue: 'Host Controls' })}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-black text-white shrink-0"
                    dir="ltr"
                  >
                    {t('phase10.trivia.answeredTally', {
                      answered: answeredCount,
                      total: totalPlayersCount,
                      defaultValue: `${answeredCount}/${totalPlayersCount}`,
                    })}
                  </span>
                </div>

                <button
                  type="button"
                  data-testid="trivia-next-btn"
                  onClick={() => void nextQuestion()}
                  disabled={!canAdvanceEarly || advancing}
                  className={`!min-h-0 !py-2 !px-3 !rounded-xl font-black text-xs transition flex items-center gap-1.5 shrink-0 ${
                    canAdvanceEarly
                      ? '!bg-indigo-500 hover:!bg-indigo-400 !text-white !border !border-indigo-300/40'
                      : '!bg-white/5 !text-white/35 !border !border-white/10 cursor-not-allowed'
                  }`}
                >
                  {advancing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : !canAdvanceEarly ? (
                    t('s2.triviaGame.waitSeconds', {
                      seconds: timeLeft,
                      defaultValue: `⏳ Wait ${timeLeft}s...`,
                    })
                  ) : currentQIndex >= totalQuestions ? (
                    t('s2.triviaGame.endGame', { defaultValue: '🏁 End Game' })
                  ) : (
                    t('s2.triviaGame.nextQuestionBtn', {
                      current: currentQIndex,
                      total: totalQuestions,
                      defaultValue: `⏭ Next Question (${currentQIndex}/${totalQuestions})`,
                    })
                  )}
                </button>
              </div>
            ) : null}

            {/* Live My Score + Leaderboard */}
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center justify-between text-[11px] font-bold text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] px-1">
                <span className="flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>{t('s2.triviaGame.liveScores', { defaultValue: 'Live Scores' })}</span>
                </span>
                {myPlayer ? (
                  <span className="text-amber-300 font-black" dir="ltr">
                    {t('s2.triviaGame.myScoreLabel', { defaultValue: 'My Score' })}:{' '}
                    {myPlayer.score || 0}
                  </span>
                ) : null}
              </div>

              {currentSession.mode === 'team' && teams.length > 0 ? (
                <div className="grid grid-cols-2 gap-1.5">
                  {[...teams]
                    .sort((a, b) => Number(b.total_score || 0) - Number(a.total_score || 0))
                    .map((team) => (
                      <div
                        key={team.id}
                        className="rounded-xl p-2 text-center border min-w-0"
                        style={{
                          borderColor: `${team.color || '#6366f1'}55`,
                          background: `${team.color || '#6366f1'}18`,
                        }}
                      >
                        <div className="text-white text-[11px] font-black truncate">{team.name}</div>
                        <div
                          className="font-black text-base"
                          style={{ color: team.color || '#a5b4fc' }}
                          dir="ltr"
                        >
                          {team.total_score || 0}
                        </div>
                      </div>
                    ))}
                </div>
              ) : null}

              <div className="space-y-1">
                {sortedPlayers.map((p, i) => {
                  const fallbackCounts = playerAnswerCounts[String(p.user_id)] || {
                    correct: 0,
                    wrong: 0,
                  };
                  const corr = p.correct_count ?? fallbackCounts.correct;
                  const wrong = p.wrong_count ?? fallbackCounts.wrong;
                  const streakVal = Number(p.streak || 0);
                  const secStr = p.total_time_ms ? (p.total_time_ms / 1000).toFixed(1) : null;

                  return (
                    <div
                      key={p.id || p.user_id}
                      className={`flex items-center gap-2 ${rowTranslucentClass} border border-white/15 rounded-xl px-2.5 py-1.5 text-xs min-w-0`}
                    >
                      <span className="w-5 text-center font-black text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] shrink-0">
                        {['🥇', '🥈', '🥉'][i] || `${i + 1}`}
                      </span>
                      <img
                        src={p.avatar_url || FALLBACK_AVATAR}
                        alt={p.name}
                        className="w-6 h-6 rounded-full object-cover border border-white/20 shrink-0"
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_AVATAR;
                        }}
                      />
                      <span className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] font-bold truncate flex-1 min-w-0">
                        {p.name}
                      </span>
                      {p.answered_current ? (
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                      ) : null}
                      {streakVal >= 2 ? (
                        <span className="text-[10px] font-black text-orange-300 shrink-0" dir="ltr">
                          🔥{streakVal}
                        </span>
                      ) : null}
                      <div className="flex items-center gap-1 text-[10px] font-bold shrink-0" dir="ltr">
                        <span className="text-emerald-400">✓{corr}</span>
                        <span className="text-rose-400">✗{wrong}</span>
                        {secStr ? <span className="text-sky-300">{secStr}s</span> : null}
                      </div>
                      <span className="text-amber-300 font-black w-9 text-end shrink-0" dir="ltr">
                        {p.score || 0}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : currentSession ? (
          /* ─── Waiting Room Stage ────────────────────────────────────────── */
          <div data-testid="trivia-waiting-stage" className="flex flex-col gap-2.5 min-w-0">
            {/* Compact Stats Grid */}
            <div className="grid grid-cols-4 gap-1.5 text-center min-w-0">
              <div className={`${rowTranslucentClass} border border-white/15 rounded-xl p-2 min-w-0`}>
                <div className="text-white/75 text-[9px] font-bold uppercase truncate">
                  {t('s2.triviaGame.entryLabel', { defaultValue: 'Entry' })}
                </div>
                <div className="text-amber-300 font-black text-xs truncate" dir="ltr">
                  {currentSession.entry_cost > 0
                    ? `🪙 ${currentSession.entry_cost}`
                    : t('s2.triviaGame.free', { defaultValue: 'Free' })}
                </div>
              </div>
              <div className={`${rowTranslucentClass} border border-white/15 rounded-xl p-2 min-w-0`}>
                <div className="text-white/75 text-[9px] font-bold uppercase truncate">
                  {t('s2.triviaGame.questionsLabel', { defaultValue: 'Questions' })}
                </div>
                <div className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] font-black text-xs">{currentSession.total_questions}</div>
              </div>
              <div className={`${rowTranslucentClass} border border-white/15 rounded-xl p-2 min-w-0`}>
                <div className="text-white/75 text-[9px] font-bold uppercase truncate">
                  {t('s2.triviaGame.timePerQuestionShort', { defaultValue: 'Time/Q' })}
                </div>
                <div className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] font-black text-xs" dir="ltr">
                  {currentSession.time_per_question}s
                </div>
              </div>
              <div className={`${rowTranslucentClass} border border-white/15 rounded-xl p-2 min-w-0`}>
                <div className="text-white/75 text-[9px] font-bold uppercase truncate">
                  {t('s2.triviaGame.modeLabel', { defaultValue: 'Mode' })}
                </div>
                <div className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] font-black text-xs">
                  {currentSession.mode === 'team' ? '👥' : '🎯'}
                </div>
              </div>
            </div>

            {/* Transparent 90/5/5 Prize Split Strip */}
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] min-w-0">
              <span className="font-bold text-amber-200">
                {t('phase10.trivia.prizeSplitLabel', {
                  defaultValue: '90% Winner • 5% Host • 5% Platform',
                })}
              </span>
              {Number(currentSession.entry_cost || 0) > 0 ? (
                <span className="font-black text-amber-300" dir="ltr">
                  {t('phase10.trivia.prizePoolLabel', { defaultValue: 'Pool' })}: 🪙{' '}
                  {(Number(currentSession.entry_cost) * players.length).toLocaleString()}
                </span>
              ) : null}
            </div>

            {/* Teams or Solo Players */}
            {currentSession.mode === 'team' ? (
              <div className="space-y-2 min-w-0">
                <div className="text-white/65 text-[11px] font-bold uppercase flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-sky-400" />
                  <span>{t('s2.triviaGame.chooseYourTeam', { defaultValue: 'Choose Your Team' })}</span>
                </div>
                {teams.map((team) => {
                  const teamPlayers = players.filter((p) => String(p.team_id) === String(team.id));
                  const myTeam = players.find(
                    (p) => String(p.user_id) === String(user?.id) && String(p.team_id) === String(team.id)
                  );
                  const isFull = teamPlayers.length >= team.max_members;

                  return (
                    <div
                      key={team.id}
                      className="border rounded-2xl p-2.5 space-y-2 min-w-0"
                      style={{
                        borderColor: `${team.color || '#6366f1'}50`,
                        background: `${team.color || '#6366f1'}14`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: team.color || '#6366f1' }}
                          />
                          <span className="text-white font-black text-xs truncate">{team.name}</span>
                          <span className="text-white/50 text-[10px]" dir="ltr">
                            {teamPlayers.length}/{team.max_members}
                          </span>
                        </div>
                        {!myTeam && !isFull ? (
                          <button
                            type="button"
                            onClick={() => void joinTeam(team.id)}
                            disabled={joining}
                            className="!min-h-0 !px-3 !py-1 !rounded-lg !text-white !border-0 font-black text-[11px]"
                            style={{ backgroundColor: team.color || '#6366f1' }}
                          >
                            {joining ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              t('s2.triviaGame.joinButton', { defaultValue: 'Join' })
                            )}
                          </button>
                        ) : myTeam ? (
                          <span
                            className="px-2.5 py-0.5 rounded-lg text-[10px] font-black text-white"
                            style={{ backgroundColor: team.color || '#6366f1' }}
                          >
                            {t('s2.triviaGame.youJoinedTeam', { defaultValue: '✓ You' })}
                          </span>
                        ) : (
                          <span className="text-white/40 text-[10px] font-bold">
                            {t('s2.triviaGame.teamFull', { defaultValue: 'Full' })}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {teamPlayers.map((p) => (
                          <div
                            key={p.id || p.user_id}
                            className="flex items-center gap-1 bg-black/30 rounded-full px-2 py-0.5 text-[11px]"
                          >
                            <img
                              src={p.avatar_url || FALLBACK_AVATAR}
                              alt={p.name}
                              className="w-4 h-4 rounded-full object-cover"
                              onError={(e) => {
                                e.currentTarget.src = FALLBACK_AVATAR;
                              }}
                            />
                            <span className="text-white font-bold truncate max-w-[100px]">
                              {p.name}
                            </span>
                          </div>
                        ))}
                        {teamPlayers.length === 0 ? (
                          <span className="text-white/40 text-[11px]">
                            {t('s2.triviaGame.noMembersYet', { defaultValue: 'No members yet' })}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-1.5 min-w-0">
                <div className="text-white/65 text-[11px] font-bold uppercase flex items-center justify-between px-1">
                  <span>
                    {t('s2.triviaGame.playersJoined', { defaultValue: 'Players Joined' })}
                  </span>
                  <span dir="ltr">{players.length}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 min-w-0">
                  {players.map((p) => (
                    <div
                      key={p.id || p.user_id}
                      className={`flex items-center gap-2 ${rowTranslucentClass} border border-white/15 rounded-xl p-2 min-w-0`}
                    >
                      <img
                        src={p.avatar_url || FALLBACK_AVATAR}
                        alt={p.name}
                        className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0"
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_AVATAR;
                        }}
                      />
                      <span className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] text-xs font-bold truncate flex-1 min-w-0">
                        {p.name}
                      </span>
                      {String(p.user_id) === String(user?.id) ? (
                        <span className="bg-amber-500/20 border border-amber-400/35 text-amber-300 text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0">
                          {t('s2.triviaGame.youBadge', { defaultValue: 'You' })}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
                {players.length === 0 ? (
                  <div className={`rounded-xl ${rowTranslucentClass} border border-white/15 px-3 py-2 text-center text-[11px] text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]`}>
                    {t('phase10.trivia.minPlayersHint', {
                      defaultValue: 'Waiting for at least 1 player to join before starting.',
                    })}
                  </div>
                ) : null}
              </div>
            )}

            {/* Waiting Actions */}
            <div className="flex flex-wrap gap-2 pt-1">
              {currentSession.mode === 'solo' && !isJoined ? (
                <button
                  type="button"
                  data-testid="trivia-join-btn"
                  onClick={() => void joinSession()}
                  disabled={joining}
                  className="flex-1 min-w-[110px] !min-h-0 !py-2.5 !px-3 !rounded-xl !bg-amber-500 hover:!bg-amber-400 !text-slate-950 !border-0 font-black text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {joining ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : currentSession.entry_cost > 0 ? (
                    t('s2.triviaGame.joinWithCost', {
                      amount: currentSession.entry_cost,
                      defaultValue: `Join 🪙 ${currentSession.entry_cost}`,
                    })
                  ) : (
                    t('s2.triviaGame.joinFree', { defaultValue: 'Join Free' })
                  )}
                </button>
              ) : null}

              {isJoined ? (
                <button
                  type="button"
                  data-testid="trivia-leave-btn"
                  onClick={() => void leaveSession()}
                  disabled={leaving}
                  className="flex-1 min-w-[100px] !min-h-0 !py-2.5 !px-3 !rounded-xl !border !border-white/20 !text-white !bg-slate-800 hover:!bg-slate-700 font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  {leaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    t('s2.triviaGame.leaveGame', { defaultValue: 'Leave Game' })
                  )}
                </button>
              ) : null}

              {canModerate && players.length >= 1 ? (
                <button
                  type="button"
                  data-testid="trivia-start-btn"
                  onClick={() => void startGame()}
                  disabled={startingGame}
                  className="flex-1 min-w-[110px] !min-h-0 !py-2.5 !px-3 !rounded-xl !bg-emerald-500 hover:!bg-emerald-400 !text-slate-950 !border-0 font-black text-xs flex items-center justify-center gap-1.5"
                >
                  {startingGame ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Target className="w-4 h-4" />
                      <span>
                        {t('s2.triviaGame.startBrand', {
                          brand: triviaBrandName,
                          defaultValue: `Start ${triviaBrandName}`,
                        })}
                      </span>
                    </>
                  )}
                </button>
              ) : null}
            </div>

            {/* Inline Cancel Confirm Bar */}
            {canModerate ? (
              <div className="pt-0.5">
                {!confirmCancel ? (
                  <button
                    type="button"
                    data-testid="trivia-cancel-btn"
                    onClick={() => setConfirmCancel(true)}
                    className="w-full !min-h-0 !py-2 !px-3 !rounded-xl !border !border-rose-400/35 !text-rose-200 !bg-slate-900/90 hover:!bg-rose-950 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('s2.triviaGame.cancelButton', { defaultValue: 'Cancel' })}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 rounded-xl bg-slate-900 border border-rose-400/45 p-1.5">
                    <span className="text-[11px] font-bold text-rose-200 px-1 truncate flex-1">
                      {t('phase10.trivia.waitingConfirmCancel', { defaultValue: 'Confirm Cancel?' })}
                    </span>
                    <button
                      type="button"
                      data-testid="trivia-confirm-cancel-btn"
                      onClick={() => void cancelSession()}
                      disabled={cancelling}
                      className="!min-h-0 !py-1.5 !px-3 !rounded-lg !bg-rose-600 hover:!bg-rose-500 !text-white !border-0 text-xs font-black shrink-0"
                    >
                      {cancelling ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        t('s2.liveRoom.confirm', { defaultValue: 'Confirm' })
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="!min-h-0 !py-1.5 !px-2.5 !rounded-lg !bg-slate-800 !border !border-white/20 !text-white text-xs font-bold shrink-0"
                    >
                      {t('common.cancel', { defaultValue: 'Cancel' })}
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : canModerate ? (
          /* ─── Setup Studio Form ─────────────────────────────────────────── */
          <div data-testid="trivia-setup-stage" className="flex flex-col gap-3 min-w-0">
            {/* Transparent 90/5/5 Prize Split Strip */}
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] min-w-0">
              <span className="font-bold text-amber-200 truncate">
                {t('phase10.trivia.prizeSplitLabel', {
                  defaultValue: '90% Winner • 5% Host • 5% Platform',
                })}
              </span>
              <span className="text-[10px] font-black text-amber-300 shrink-0">90/5/5</span>
            </div>

            {/* Game Mode + Topic Label */}
            <div className="grid grid-cols-2 gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setGameMode('solo')}
                className={`!min-h-0 !py-2 !px-2 !rounded-xl font-bold text-xs border transition ${
                  gameMode === 'solo'
                    ? '!bg-violet-500/25 !border-violet-400 !text-violet-100'
                    : '!bg-slate-900/80 !border-white/15 !text-white/70 hover:!bg-slate-800'
                }`}
              >
                {t('s2.triviaGame.modeSolo', { defaultValue: '🎯 Solo' })}
              </button>
              <button
                type="button"
                onClick={() => setGameMode('team')}
                className={`!min-h-0 !py-2 !px-2 !rounded-xl font-bold text-xs border transition ${
                  gameMode === 'team'
                    ? '!bg-sky-500/25 !border-sky-400 !text-sky-100'
                    : '!bg-slate-900/80 !border-white/15 !text-white/70 hover:!bg-slate-800'
                }`}
              >
                {t('s2.triviaGame.modeTeams', { defaultValue: '👥 Teams' })}
              </button>
            </div>

            {gameMode === 'team' ? (
              <div className="bg-sky-500/10 border border-sky-400/30 rounded-2xl p-2.5 space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sky-200 text-xs font-bold">
                    {t('s2.triviaGame.teamsSetup', { defaultValue: '👥 Teams Setup' })}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setNewTeams((prev) => [
                        ...prev,
                        {
                          name: t('s2.triviaGame.defaultTeamName', {
                            letter: String.fromCharCode(65 + prev.length),
                            defaultValue: `Team ${String.fromCharCode(65 + prev.length)}`,
                          }),
                          color: ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#ef4444'][prev.length] || '#6366f1',
                          max_members: 5,
                        },
                      ])
                    }
                    className="!min-h-0 !px-2 !py-1 !rounded-lg !bg-sky-500/20 !border !border-sky-400/30 !text-sky-200 text-[11px] font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{t('s2.triviaGame.addTeam', { defaultValue: 'Add Team' })}</span>
                  </button>
                </div>
                <div className="space-y-1.5">
                  {newTeams.map((team, i) => (
                    <div key={i} className="flex items-center gap-1.5 min-w-0">
                      <input
                        type="color"
                        value={team.color}
                        aria-label={t('s2.triviaGame.teamColorAria', { defaultValue: 'Team color' })}
                        onChange={(e) =>
                          setNewTeams((prev) =>
                            prev.map((tm, idx) => (idx === i ? { ...tm, color: e.target.value } : tm))
                          )
                        }
                        className="!w-8 !h-8 !p-0.5 !rounded-lg !border !border-white/20 !bg-slate-900 shrink-0 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={team.name}
                        onChange={(e) =>
                          setNewTeams((prev) =>
                            prev.map((tm, idx) => (idx === i ? { ...tm, name: e.target.value } : tm))
                          )
                        }
                        placeholder={t('s2.triviaGame.teamNamePlaceholder', { defaultValue: 'Team name...' })}
                        className="flex-1 min-w-0 !bg-slate-900/90 !border !border-white/15 !rounded-lg !px-2.5 !py-1.5 !text-white text-xs outline-none"
                      />
                      <input
                        type="number"
                        value={team.max_members}
                        aria-label={t('s2.triviaGame.maxMembersAria', { defaultValue: 'Max members' })}
                        onChange={(e) =>
                          setNewTeams((prev) =>
                            prev.map((tm, idx) =>
                              idx === i ? { ...tm, max_members: Number(e.target.value) } : tm
                            )
                          )
                        }
                        min="2"
                        max="20"
                        className="!w-12 !bg-slate-900/90 !border !border-white/15 !rounded-lg !px-1.5 !py-1.5 !text-white text-xs text-center outline-none shrink-0"
                      />
                      {newTeams.length > 2 ? (
                        <button
                          type="button"
                          onClick={() => setNewTeams((prev) => prev.filter((_, idx) => idx !== i))}
                          aria-label={t('s2.triviaGame.removeTeamAria', { defaultValue: 'Remove team' })}
                          className="!min-h-0 !p-1.5 !rounded-lg !bg-rose-500/15 !border !border-rose-400/30 !text-rose-300 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Entry Cost Selector */}
            <div className="min-w-0">
              <div className="text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] text-[11px] font-bold mb-1 flex items-center gap-1">
                <span>🪙</span>
                <span>{t('s2.triviaGame.entryCostLabel', { defaultValue: 'Entry Cost' })}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 min-w-0">
                {(staffPractice ? [0] : ENTRY_COST_OPTIONS).map((c) => {
                  const isPresetActive = customCostActive
                    ? customCostState.isValid && customCostState.value === c
                    : entryCost === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      data-testid={`trivia-entry-cost-${c}`}
                      onClick={() => {
                        setEntryCost(c);
                        setCustomCostInput(c >= CUSTOM_STAKE_MIN ? String(c) : '');
                        setErrorMsg('');
                      }}
                      className={`!min-h-0 !py-1.5 !px-2 !rounded-xl font-bold text-xs border transition ${
                        isPresetActive
                          ? '!bg-amber-500 !text-slate-950 !border-amber-300 font-black'
                          : '!bg-slate-900/85 !border-white/15 !text-white/80 hover:!bg-slate-800'
                      }`}
                    >
                      {c === 0
                        ? t('s2.triviaGame.free', { defaultValue: 'Free' })
                        : c >= 1000
                          ? t('s2.triviaGame.compactK', { value: c / 1000, defaultValue: `${c / 1000}k` })
                          : c}
                    </button>
                  );
                })}
              </div>

              {!staffPractice ? (
                <div
                  data-testid="trivia-custom-entry-cost"
                  className="mt-2 rounded-xl bg-slate-900/75 border border-white/15 p-2 space-y-1.5 min-w-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 min-w-0">
                    <span className="text-[11px] font-bold text-amber-200">
                      {t('phase10.trivia.customStakeLabel', {
                        defaultValue: 'Custom Stake (×1,000)',
                      })}
                    </span>
                    <span className="text-[10px] font-semibold text-white/65">
                      {t('phase10.trivia.customStakeStepHint', {
                        defaultValue: 'Multiples of 1,000 coins (1,000 – 1,000,000)',
                      })}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0" dir="ltr">
                    <button
                      type="button"
                      data-testid="trivia-custom-cost-dec"
                      onClick={() => stepCustomCost(-CUSTOM_STAKE_STEP)}
                      disabled={
                        customCostActive
                          ? customCostState.isValid && customCostState.value <= CUSTOM_STAKE_MIN
                          : entryCost <= CUSTOM_STAKE_MIN
                      }
                      className="!min-h-0 !px-2.5 !py-1.5 !rounded-lg !bg-slate-800 hover:!bg-slate-700 !border !border-white/15 !text-amber-200 text-xs font-black disabled:opacity-40 shrink-0"
                    >
                      -1,000
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      data-testid="trivia-custom-cost-input"
                      value={customCostInput}
                      onChange={(e) => {
                        setCustomCostInput(e.target.value);
                        setErrorMsg('');
                      }}
                      aria-label={t('phase10.trivia.customStakeLabel', {
                        defaultValue: 'Custom Stake (×1,000)',
                      })}
                      placeholder={t('phase10.trivia.customStakePlaceholder', {
                        defaultValue: 'e.g. 2000, 10000...',
                      })}
                      className={`flex-1 min-w-0 !bg-slate-950/90 !border rounded-lg !px-2.5 !py-1.5 !text-white text-xs font-black text-center outline-none placeholder:text-white/35 ${
                        hasInvalidCustomCost
                          ? '!border-rose-400/80'
                          : '!border-white/15 focus:!border-amber-400/65'
                      }`}
                    />
                    <button
                      type="button"
                      data-testid="trivia-custom-cost-inc"
                      onClick={() => stepCustomCost(CUSTOM_STAKE_STEP)}
                      disabled={
                        customCostState.isValid && customCostState.value >= CUSTOM_STAKE_MAX
                      }
                      className="!min-h-0 !px-2.5 !py-1.5 !rounded-lg !bg-amber-500/20 hover:!bg-amber-500/35 !border !border-amber-400/45 !text-amber-200 text-xs font-black disabled:opacity-40 shrink-0"
                    >
                      +1,000
                    </button>
                  </div>

                  {hasInvalidCustomCost ? (
                    <div
                      role="alert"
                      data-testid="trivia-custom-cost-error"
                      className="rounded-lg bg-rose-950/85 border border-rose-400/55 px-2.5 py-1.5 text-[11px] font-semibold text-rose-100 flex flex-wrap items-center justify-between gap-2 min-w-0"
                    >
                      <span className="min-w-0 break-words flex-1">
                        {t('phase10.trivia.customStakeMultipleError', {
                          defaultValue:
                            'Enter a whole multiple of 1,000 coins (e.g. 1,000, 2,000, 10,000) — no fractional or uneven numbers.',
                        })}
                      </span>
                      <button
                        type="button"
                        data-testid="trivia-custom-cost-snap"
                        onClick={() => applyCustomCostValue(customCostState.snapTarget)}
                        className="!min-h-0 !px-2.5 !py-1 !rounded-md !bg-amber-500 hover:!bg-amber-400 !text-slate-950 !border-0 font-black text-[11px] shrink-0"
                      >
                        {t('phase10.trivia.snapToValidStake', {
                          amount: customCostState.snapTarget.toLocaleString(),
                          defaultValue: `Snap to ${customCostState.snapTarget.toLocaleString()}`,
                        })}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Warning if AI questions exist and user switched back to Free */}
            {usedAi && effectiveEntryCost <= 0 ? (
              <div
                role="alert"
                className="rounded-xl bg-amber-500/15 border border-amber-400/50 p-2.5 space-y-2 text-xs text-amber-100"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span className="min-w-0 break-words">
                    {t('phase10.trivia.aiPaidResetWarning', {
                      defaultValue:
                        'AI-generated questions cannot be launched with a free (0 coin) entry. Select a paid stake or clear AI questions.',
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={clearAiForFreeMode}
                  className="!min-h-0 !w-full !py-1.5 !px-2.5 !rounded-lg !bg-amber-500 !text-slate-950 !border-0 font-black text-[11px]"
                >
                  {t('phase10.trivia.clearAiForFree', {
                    defaultValue: 'Clear AI & Switch to Free',
                  })}
                </button>
              </div>
            ) : null}

            {/* Seconds & Points per Question */}
            <div className="grid grid-cols-1 gap-2 min-w-0">
              <div className="min-w-0">
                <div className="text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] text-[11px] font-bold mb-1 flex items-center gap-1 min-w-0">
                  <Timer className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="truncate">
                    {t('s2.triviaGame.secondsPerQuestion', { defaultValue: 'Seconds / Q' })}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 min-w-0">
                  {TIME_OPTIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setTimePerQ(sec)}
                      className={`min-w-0 !min-h-0 !py-1.5 !px-1 !rounded-lg font-bold text-[11px] border truncate ${
                        timePerQ === sec
                          ? '!bg-sky-500 !text-slate-950 !border-sky-300 font-black'
                          : '!bg-slate-900/85 !border-white/15 !text-white/80'
                      }`}
                    >
                      {t('s2.triviaGame.secondsShort', { seconds: sec, defaultValue: `${sec}s` })}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] text-[11px] font-bold mb-1 flex items-center gap-1 min-w-0">
                  <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">
                    {t('s2.triviaGame.pointsPerQuestion', { defaultValue: 'Points / Q' })}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5 min-w-0">
                  {POINTS_OPTIONS.map((pts) => (
                    <button
                      key={pts}
                      type="button"
                      onClick={() => setPointsPerQ(pts)}
                      className={`min-w-0 !min-h-0 !py-1.5 !px-1 !rounded-lg font-bold text-[11px] border truncate ${
                        pointsPerQ === pts
                          ? '!bg-emerald-500 !text-slate-950 !border-emerald-300 font-black'
                          : '!bg-slate-900/85 !border-white/15 !text-white/80'
                      }`}
                    >
                      {pts}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Topic Label */}
            <input
              type="text"
              value={topicLabel}
              onChange={(e) => setTopicLabel(e.target.value)}
              maxLength={60}
              placeholder={t('phase10.trivia.topicLabelInput', {
                defaultValue: 'Quiz Topic Label (optional)',
              })}
              className="w-full min-w-0 !bg-slate-900/90 !border !border-white/15 !rounded-xl !px-3 !py-2 !text-white text-xs outline-none placeholder:text-white/35"
            />

            {/* Paid-Only Multi-Batch AI Generator Panel (NO VIP gate) */}
            <div
              data-testid="trivia-ai-panel"
              className="rounded-2xl bg-violet-950/35 border border-violet-400/35 p-3 space-y-2.5 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-violet-200 text-xs font-black">
                  <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{t('s2.triviaGame.generateWithAI', { defaultValue: 'Generate with AI' })}</span>
                </div>
                {isAiLocked ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 bg-amber-500/15 border border-amber-400/35 rounded-full px-2 py-0.5">
                    <Lock className="w-3 h-3" />
                    <span>{t('phase10.trivia.paidOnlyBadge', { defaultValue: 'Paid Only' })}</span>
                  </span>
                ) : null}
              </div>

              {isAiLocked && !hasInvalidCustomCost ? (
                <div
                  data-testid="trivia-ai-paid-only-notice"
                  className="rounded-xl bg-slate-900/90 border border-amber-400/35 px-2.5 py-2 text-[11px] font-semibold text-amber-200 leading-snug"
                >
                  {t('phase10.trivia.aiPaidOnlyNotice', {
                    defaultValue:
                      'AI question generator requires a paid contest stake (Entry > 0). Free practice uses manual questions (+ Add Question).',
                  })}
                </div>
              ) : null}

              <input
                type="text"
                data-testid="trivia-ai-topic-input"
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                disabled={isAiLocked || generatingAI}
                placeholder={t('s2.triviaGame.topicPlaceholder', {
                  defaultValue: 'Topic (e.g. Football, Science...)',
                })}
                className="w-full min-w-0 !bg-slate-900/90 !border !border-white/15 !rounded-xl !px-3 !py-2 !text-white text-xs outline-none placeholder:text-white/35 disabled:opacity-50"
              />

              <div
                data-testid="trivia-ai-prompt-lang-hint"
                className="text-[10px] font-semibold text-violet-200/85 leading-snug px-0.5"
              >
                {t('phase10.trivia.aiPromptLangHint', {
                  defaultValue: 'Questions are generated in the language of your topic prompt.',
                })}
              </div>

              {/* Difficulty Chips */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold text-white/60">
                  {t('phase10.trivia.aiDifficultyLabel', { defaultValue: 'Difficulty' })}:
                </span>
                {DIFFICULTY_OPTIONS.map((diff) => {
                  const labelKey =
                    diff === 'mixed'
                      ? 'difficultyMixed'
                      : diff === 'easy'
                        ? 'difficultyEasy'
                        : diff === 'medium'
                          ? 'difficultyMedium'
                          : 'difficultyHard';
                  return (
                    <button
                      key={diff}
                      type="button"
                      disabled={isAiLocked || generatingAI}
                      onClick={() => setAiDifficulty(diff)}
                      className={`!min-h-0 !px-2 !py-1 !rounded-lg text-[10px] font-bold border disabled:opacity-45 ${
                        aiDifficulty === diff
                          ? '!bg-violet-500 !text-white !border-violet-300'
                          : '!bg-slate-900/80 !text-white/70 !border-white/15'
                      }`}
                    >
                      {t(`phase10.trivia.${labelKey}`, {
                        defaultValue: diff.charAt(0).toUpperCase() + diff.slice(1),
                      })}
                    </button>
                  );
                })}
              </div>

              {/* Count Quick Chips + Free Numeric Input (1..50) */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {AI_QUICK_COUNTS.map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    disabled={isAiLocked || generatingAI}
                    onClick={() => setAiCount(cnt)}
                    className={`!min-h-0 !px-2 !py-1 !rounded-lg text-[11px] font-black border disabled:opacity-45 ${
                      Number(aiCount) === cnt
                        ? '!bg-amber-500 !text-slate-950 !border-amber-300'
                        : '!bg-slate-900/80 !text-white/80 !border-white/15'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
                <input
                  type="number"
                  data-testid="trivia-ai-count-input"
                  min={1}
                  max={50}
                  value={aiCount}
                  disabled={isAiLocked || generatingAI}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      setAiCount('');
                      return;
                    }
                    const n = Math.max(1, Math.min(50, Math.floor(Number(raw) || 1)));
                    setAiCount(n);
                  }}
                  aria-label={t('s2.triviaGame.aiQuestionsCountLabel', { defaultValue: 'Questions:' })}
                  className="!w-16 !bg-slate-900/90 !border !border-white/15 !rounded-lg !px-2 !py-1 !text-white text-xs text-center font-black outline-none disabled:opacity-45"
                />
                <span dir="ltr" className="text-[10px] text-white/60 font-semibold">
                  {t('phase10.trivia.aiCountRangeHint', { defaultValue: '1–50' })}
                </span>
              </div>

              {/* Replace & Append Actions */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="trivia-ai-generate-btn"
                  disabled={isAiLocked || hasInvalidCustomCost || generatingAI || !aiTopic.trim()}
                  onClick={() => void generateWithAI('replace')}
                  className="!min-h-0 !py-2 !px-2.5 !rounded-xl !bg-violet-500 hover:!bg-violet-400 !text-white !border-0 font-black text-xs disabled:opacity-45 flex items-center justify-center gap-1.5"
                >
                  {generatingAI ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span className="truncate">
                    {t('phase10.trivia.aiReplaceBtn', { defaultValue: 'Generate (Replace)' })}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="trivia-ai-append-btn"
                  disabled={isAiLocked || hasInvalidCustomCost || generatingAI || !aiTopic.trim()}
                  onClick={() => void generateWithAI('append')}
                  className="!min-h-0 !py-2 !px-2.5 !rounded-xl !bg-slate-800 hover:!bg-slate-700 !text-violet-100 !border !border-violet-400/35 font-black text-xs disabled:opacity-45 flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="truncate">
                    {t('phase10.trivia.aiAppendBtn', { defaultValue: 'Append' })}
                  </span>
                </button>
              </div>

              {generatingAI || aiProgress.target > 0 ? (
                <div
                  data-testid="trivia-ai-progress"
                  className="text-[11px] font-bold text-violet-200 flex items-center gap-2 px-1"
                >
                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-400 transition-all duration-200"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (aiProgress.generated / Math.max(1, aiProgress.target)) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <span className="shrink-0" dir="ltr">
                    {t('phase10.trivia.aiProgressLabel', {
                      generated: aiProgress.generated,
                      target: aiProgress.target,
                      defaultValue: `${aiProgress.generated}/${aiProgress.target}`,
                    })}
                  </span>
                </div>
              ) : null}
            </div>

            {/* Collapsible Questions List */}
            <div className="space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-white/75 text-xs font-bold flex items-center gap-1.5">
                  <BrainCircuit className="w-4 h-4 text-emerald-400" />
                  <span>
                    {t('s2.triviaGame.questionsCountHeader', {
                      count: newQuestions.length,
                      defaultValue: `Questions (${newQuestions.length})`,
                    })}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setNewQuestions((prev) => {
                      const next = [...prev, EMPTY_BLANK_QUESTION()];
                      setExpandedQIdx(next.length - 1);
                      return next;
                    });
                  }}
                  className="!min-h-0 !px-2.5 !py-1 !rounded-lg !bg-sky-500/15 hover:!bg-sky-500/25 !border !border-sky-400/30 !text-sky-300 text-xs font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('s2.triviaGame.addQuestion', { defaultValue: 'Add Question' })}</span>
                </button>
              </div>

              <div className="space-y-2">
                {newQuestions.map((q, i) => {
                  const isExpanded = expandedQIdx === i;
                  return (
                    <div
                      key={i}
                      className="bg-slate-900/80 border border-white/15 rounded-xl overflow-hidden min-w-0"
                    >
                      {/* Collapsible Header */}
                      <div className="flex items-center justify-between gap-2 px-3 py-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => setExpandedQIdx(isExpanded ? -1 : i)}
                          aria-expanded={isExpanded}
                          aria-label={
                            isExpanded
                              ? t('phase10.trivia.collapseQuestion', { defaultValue: 'Collapse question' })
                              : t('phase10.trivia.expandQuestion', { defaultValue: 'Expand question' })
                          }
                          className="flex items-center gap-2 min-w-0 flex-1 !min-h-0 !p-0 !bg-transparent !border-0 text-start"
                        >
                          <span className="bg-white/10 text-white text-[11px] font-black px-2 py-0.5 rounded shrink-0">
                            {t('s2.triviaGame.questionShort', {
                              index: i + 1,
                              defaultValue: `Q ${i + 1}`,
                            })}
                          </span>
                          <span className="text-white/85 text-xs font-semibold truncate flex-1 min-w-0">
                            {q.question_text.trim() ||
                              t('phase10.trivia.untitledQuestion', {
                                defaultValue: 'Untitled question',
                              })}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black shrink-0">
                            {optionLetters[q.correct_answer] || q.correct_answer}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 text-white/60 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-white/60 shrink-0" />
                          )}
                        </button>

                        {newQuestions.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setNewQuestions((prev) => prev.filter((_, idx) => idx !== i));
                              setExpandedQIdx((prevIdx) => (prevIdx === i ? 0 : prevIdx > i ? prevIdx - 1 : prevIdx));
                            }}
                            aria-label={t('s2.triviaGame.deleteQuestionAria', {
                              defaultValue: 'Delete question',
                            })}
                            className="!min-h-0 !p-1 !rounded-lg !bg-rose-500/15 !border !border-rose-400/30 !text-rose-300 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                      </div>

                      {/* Expanded Question Fields */}
                      {isExpanded ? (
                        <div className="px-3 pb-3 pt-1 border-t border-white/10 space-y-2 min-w-0">
                          <input
                            type="text"
                            value={q.question_text}
                            onChange={(e) =>
                              setNewQuestions((prev) =>
                                prev.map((x, idx) =>
                                  idx === i ? { ...x, question_text: e.target.value } : x
                                )
                              )
                            }
                            placeholder={t('s2.triviaGame.enterQuestionPlaceholder', {
                              defaultValue: 'Enter question here...',
                            })}
                            className="w-full min-w-0 !bg-slate-950/90 !border !border-white/15 !rounded-lg !px-3 !py-2 !text-white text-xs outline-none placeholder:text-white/35"
                          />

                          <div className="grid grid-cols-1 gap-1.5 min-w-0">
                            {['a', 'b', 'c', 'd'].map((opt) => {
                              const upper = opt.toUpperCase();
                              const isCorrectAns = q.correct_answer === upper;
                              return (
                                <div key={opt} className="flex items-center gap-1.5 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setNewQuestions((prev) =>
                                        prev.map((x, idx) =>
                                          idx === i ? { ...x, correct_answer: upper } : x
                                        )
                                      )
                                    }
                                    className={`!min-h-0 !w-8 !h-8 !p-0 !rounded-lg text-xs font-black shrink-0 border ${
                                      isCorrectAns
                                        ? '!bg-emerald-500/25 !border-emerald-400 !text-emerald-300'
                                        : '!bg-slate-950/80 !border-white/15 !text-white/50'
                                    }`}
                                  >
                                    {optionLetters[upper]}
                                  </button>
                                  <input
                                    type="text"
                                    value={q[`option_${opt}`]}
                                    onChange={(e) =>
                                      setNewQuestions((prev) =>
                                        prev.map((x, idx) =>
                                          idx === i ? { ...x, [`option_${opt}`]: e.target.value } : x
                                        )
                                      )
                                    }
                                    placeholder={t('s2.triviaGame.optionPlaceholder', {
                                      option: optionLetters[upper],
                                      defaultValue: `Option ${upper}`,
                                    })}
                                    className="flex-1 min-w-0 !bg-slate-950/90 !border !border-white/15 !rounded-lg !px-2.5 !py-1.5 !text-white text-xs outline-none placeholder:text-white/35"
                                  />
                                </div>
                              );
                            })}
                          </div>

                          <div className="flex justify-end pt-0.5">
                            <button
                              type="button"
                              disabled={
                                isAiLocked ||
                                generatingAI ||
                                regeneratingIdx !== null ||
                                (!aiTopic.trim() && !topicLabel.trim() && !q.question_text.trim())
                              }
                              onClick={() => void regenerateSingleQuestion(i)}
                              className="!min-h-0 !px-2.5 !py-1 !rounded-lg !bg-violet-500/20 hover:!bg-violet-500/35 !border !border-violet-400/35 !text-violet-200 text-[11px] font-bold disabled:opacity-40 flex items-center gap-1"
                            >
                              {regeneratingIdx === i ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3 h-3" />
                              )}
                              <span>
                                {t('phase10.trivia.aiRegenerateOne', {
                                  defaultValue: 'Regenerate (1)',
                                })}
                              </span>
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Submit Create Game */}
            <button
              type="button"
              data-testid="trivia-create-btn"
              onClick={() => void createSession()}
              disabled={creating || hasInvalidCustomCost || (usedAi && effectiveEntryCost <= 0)}
              className="w-full !min-h-0 !py-2.5 !px-3 !rounded-2xl !bg-amber-500 hover:!bg-amber-400 !text-slate-950 !border-0 font-black text-sm disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {creating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <BrainCircuit className="w-4 h-4" />
                  <span>
                    {t('s2.triviaGame.createBrandGame', {
                      brand: triviaBrandName,
                      defaultValue: `Create ${triviaBrandName} Game`,
                    })}
                  </span>
                </>
              )}
            </button>
          </div>
        ) : (
          /* ─── Idle State for Non-Host Audience ──────────────────────────── */
          <div className={`text-center text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] py-8 px-4 rounded-2xl ${rowTranslucentClass} border border-white/15 flex flex-col items-center gap-2`}>
            <TriviaGameIcon className="w-12 h-12" />
            <div className="text-sm font-black text-white">
              {t('s2.triviaGame.noActiveGame', { defaultValue: 'No Active Game' })}
            </div>
            <div className="text-xs text-white/80">
              {t('s2.triviaGame.waitForHost', {
                brand: triviaBrandName,
                defaultValue: `Wait for the host to start a new ${triviaBrandName} session`,
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (inlineStage || isBroadcastSurface) {
    return stageNode;
  }

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/70 flex items-end sm:items-center justify-center sm:p-4"
      dir={isRtl ? 'rtl' : 'ltr'}
      onClick={() => onClose?.(currentSession?.id || null)}
    >
      {stageNode}
    </div>
  );
}
