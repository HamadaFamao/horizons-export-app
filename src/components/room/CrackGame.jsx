import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Loader2,
  Lock,
  Minimize2,
  Package,
  RefreshCw,
  Shield,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import CrackGameIcon from '@/components/games/CrackGameIcon';
import CrackEggSvg from '@/components/games/CrackEggSvg';
import CrackHammerSvg from '@/components/games/CrackHammerSvg';
import {
  isCrackMuted,
  playCrackCheckpointSaved,
  playCrackFracture,
  playCrackRoyalVictory,
  playCrackStepBack,
  playCrackStrike,
  playCrackWin,
  setCrackMuted,
} from '@/components/games/crackSoundEngine';
import {
  CRACK_DEFAULT_EGGS,
  CRACK_EVENT_BANNER_MIN_EXCLUSIVE,
  CRACK_GIFT_TIERS,
  CRACK_GLOBAL_BANNER_MIN,
  CRACK_MULTIPLIERS,
  computeCrackDamageStage,
  getCrackCheckpointFloor,
  isCrackCheckpoint,
  resolveCrackGiftName,
  resolveCrackTierGift,
} from '@/lib/crackPolicy';

const TIER_META = Object.freeze({
  1: Object.freeze({
    value: 1,
    badge: '×1',
    labelKey: 's2.crackGame.tierBasic',
    defaultLabel: 'Basic',
    accentText: 'text-slate-100',
    accentBorder: 'border-slate-300/60',
    accentBg: 'from-slate-600/35 to-slate-800/65',
  }),
  3: Object.freeze({
    value: 3,
    badge: '×3',
    labelKey: 's2.crackGame.tierPro',
    defaultLabel: 'Pro',
    accentText: 'text-indigo-200',
    accentBorder: 'border-indigo-400/70',
    accentBg: 'from-indigo-600/30 to-slate-900/75',
  }),
  10: Object.freeze({
    value: 10,
    badge: '×10',
    labelKey: 's2.crackGame.tierElite',
    defaultLabel: 'Elite',
    accentText: 'text-amber-200',
    accentBorder: 'border-amber-400/80',
    accentBg: 'from-amber-500/30 to-orange-950/75',
  }),
});

const GROUP_STYLES = Object.freeze({
  normal: {
    labelKey: 's2.crackGame.groupNormal',
    defaultLabel: 'Normal',
    pillClass: 'bg-slate-400/20 border-slate-300/40 text-slate-100',
    cardBg: 'from-slate-800/75 to-slate-900/75 border-slate-400/30',
  },
  bronze: {
    labelKey: 's2.crackGame.groupBronze',
    defaultLabel: 'Bronze',
    pillClass: 'bg-amber-700/30 border-amber-500/50 text-amber-200',
    cardBg: 'from-amber-950/70 to-stone-900/75 border-amber-600/40',
  },
  silver: {
    labelKey: 's2.crackGame.groupSilver',
    defaultLabel: 'Silver',
    pillClass: 'bg-sky-400/20 border-sky-300/45 text-sky-100',
    cardBg: 'from-slate-700/65 to-slate-900/80 border-slate-300/40',
  },
  gold: {
    labelKey: 's2.crackGame.groupGold',
    defaultLabel: '🏆 Gold',
    pillClass: 'bg-amber-400/25 border-amber-300/75 text-amber-200',
    cardBg: 'from-amber-900/65 via-yellow-900/45 to-slate-950/85 border-amber-400/65',
  },
});

const CRACK_KEYFRAMES = `
@keyframes crackWinFloat {
  0% { transform: translateY(8px) scale(0.7); opacity: 0; }
  22% { transform: translateY(-10px) scale(1.08); opacity: 1; }
  75% { transform: translateY(-28px) scale(1); opacity: 1; }
  100% { transform: translateY(-44px) scale(0.9); opacity: 0; }
}
@keyframes crackArenaImpact {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-4px) rotate(-1.5deg); }
  55% { transform: translateX(4px) rotate(1.5deg); }
  80% { transform: translateX(-2px); }
}
`;

function normalizeCatalogEggs(rawEggs) {
  if (!Array.isArray(rawEggs) || rawEggs.length === 0) {
    return [...CRACK_DEFAULT_EGGS];
  }
  const normalized = rawEggs
    .map((egg, idx) => {
      const fallback = CRACK_DEFAULT_EGGS[idx] || CRACK_DEFAULT_EGGS[0];
      const order = Number(egg?.egg_order ?? egg?.order ?? fallback.egg_order);
      return {
        id: Number(egg?.id ?? order),
        egg_order: order,
        group_name: String(egg?.group_name || egg?.group || fallback.group_name),
        base_cost: Number(egg?.base_cost ?? fallback.base_cost),
        base_win: Number(egg?.base_win ?? fallback.base_win),
        max_attempts: Math.max(1, Number(egg?.max_attempts ?? egg?.attempts ?? fallback.max_attempts)),
        win_prob: Number(egg?.win_prob ?? fallback.win_prob),
        is_checkpoint:
          egg?.is_checkpoint !== undefined
            ? Boolean(egg.is_checkpoint)
            : isCrackCheckpoint(order),
        color: egg?.color || fallback.color,
      };
    })
    .sort((a, b) => a.egg_order - b.egg_order);
  return normalized.length === 12 ? normalized : [...CRACK_DEFAULT_EGGS];
}

function formatCompactCoins(t, amount) {
  const num = Number(amount || 0);
  if (num >= 1000) {
    const val = Number((num / 1000).toFixed(2));
    return t('s2.crackGame.compactK', {
      value: val,
      defaultValue: `${val}k`,
    });
  }
  return num.toLocaleString();
}

function GiftAssetThumb({ src, alt, className = 'w-10 h-10', giftCode = '' }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  const isImageSrc =
    typeof src === 'string' &&
    /^(https?:\/\/|\/|data:image\/)/i.test(src.trim()) &&
    !broken;

  if (isImageSrc) {
    return (
      <img
        src={src}
        alt={alt}
        className={`${className} object-contain shrink-0`}
        onError={() => setBroken(true)}
      />
    );
  }

  if (giftCode === 'crack_royal_hammer') {
    return <CrackHammerSvg state="idle" className={className} />;
  }
  return <CrackEggSvg group="gold" crackStage={0} state="idle" eggOrder={12} className={className} />;
}

export default function CrackGame({
  open,
  onClose,
  roomId = null,
  user,
  userCoins = 0,
  inlineStage = false,
  standalone = false,
  minimized = undefined,
  onMinimizeChange,
  soundMutedExternal = undefined,
  onCoinsUpdated,
  onCrackResult,
  instantReveal = false,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';

  const [eggs, setEggs] = useState(() => [...CRACK_DEFAULT_EGGS]);
  const [catalogGifts, setCatalogGifts] = useState(() => Object.values(CRACK_GIFT_TIERS));
  const [bagItems, setBagItems] = useState([]);
  const [loadingBag, setLoadingBag] = useState(false);

  const [session, setSession] = useState(null);
  const [loadingSession, setLoadingSession] = useState(false);
  const [startingSession, setStartingSession] = useState(false);
  const [striking, setStriking] = useState(false);
  const [resettingTier, setResettingTier] = useState(false);

  const [selectedMultiplier, setSelectedMultiplier] = useState(1);
  const [paytableMultiplier, setPaytableMultiplier] = useState(1);
  const [activeTab, setActiveTab] = useState('play');
  const [fastStrike, setFastStrike] = useState(false);
  const [confirmSwitchOpen, setConfirmSwitchOpen] = useState(false);
  const [internalMinimized, setInternalMinimized] = useState(false);

  const [eggVisualState, setEggVisualState] = useState('idle');
  const [hammerVisualState, setHammerVisualState] = useState('idle');
  const [floatingWin, setFloatingWin] = useState(null);
  const [statusToast, setStatusToast] = useState(null);
  const [victorySummary, setVictorySummary] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [muted, setMuted] = useState(() =>
    soundMutedExternal !== undefined ? Boolean(soundMutedExternal) : isCrackMuted()
  );
  const [displayedCoins, setDisplayedCoins] = useState(() => Number(userCoins || 0));

  const mountedRef = useRef(true);
  const openRef = useRef(open);
  const coinsRef = useRef(displayedCoins);
  const reqIdRef = useRef(0);
  const impactTimerRef = useRef(null);
  const winFloatTimerRef = useRef(null);

  const clearActionTimers = useCallback(() => {
    if (impactTimerRef.current) {
      clearTimeout(impactTimerRef.current);
      impactTimerRef.current = null;
    }
    if (winFloatTimerRef.current) {
      clearTimeout(winFloatTimerRef.current);
      winFloatTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearActionTimers();
    };
  }, [clearActionTimers]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    setDisplayedCoins(Number(userCoins || 0));
    coinsRef.current = Number(userCoins || 0);
  }, [userCoins]);

  useEffect(() => {
    if (soundMutedExternal !== undefined) {
      const next = Boolean(soundMutedExternal);
      setMuted(next);
      setCrackMuted(next);
    }
  }, [soundMutedExternal]);

  const effectiveMinimized =
    minimized !== undefined ? Boolean(minimized) : internalMinimized;

  const handleSetMinimized = (nextVal) => {
    const next = Boolean(nextVal);
    setInternalMinimized(next);
    onMinimizeChange?.(next);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setCrackMuted(next);
  };

  const loadCatalog = useCallback(async () => {
    if (typeof supabase?.rpc !== 'function') return;
    try {
      const res = await supabase.rpc('get_crack_catalog');
      if (!mountedRef.current) return;
      if (res?.data?.success) {
        if (Array.isArray(res.data.eggs) && res.data.eggs.length > 0) {
          setEggs(normalizeCatalogEggs(res.data.eggs));
        }
        if (Array.isArray(res.data.gifts) && res.data.gifts.length > 0) {
          setCatalogGifts(res.data.gifts);
        }
      }
    } catch {
      // Keep CRACK_DEFAULT_EGGS & CRACK_GIFT_TIERS fallback when RPC is unavailable in partial mocks
    }
  }, []);

  const loadBag = useCallback(async () => {
    if (!user?.id || typeof supabase?.rpc !== 'function') return;
    setLoadingBag(true);
    try {
      const res = await supabase.rpc('get_user_bag', { p_user_id: user.id });
      if (!mountedRef.current) return;
      if (res?.data?.success && Array.isArray(res.data.items)) {
        setBagItems(res.data.items);
      }
    } catch {
      // Non-fatal in partial mock environments
    } finally {
      if (mountedRef.current) setLoadingBag(false);
    }
  }, [user?.id]);

  const loadActiveSession = useCallback(async () => {
    if (!user?.id || typeof supabase?.from !== 'function') {
      setSession(null);
      return;
    }
    const myReqId = reqIdRef.current;
    setLoadingSession(true);
    try {
      const res = await supabase
        .from('crack_sessions')
        .select('*')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!mountedRef.current || reqIdRef.current !== myReqId) return;
      const data = res?.data;
      if (data && data.id) {
        setSession(data);
        setSelectedMultiplier(Number(data.multiplier || 1));
        setVictorySummary(null);
      } else {
        setSession(null);
      }
    } catch {
      if (mountedRef.current && reqIdRef.current === myReqId) setSession(null);
    } finally {
      if (mountedRef.current) setLoadingSession(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (open && user?.id) {
      void loadCatalog();
      void loadBag();
      void loadActiveSession();
    }
  }, [open, user?.id, loadCatalog, loadBag, loadActiveSession]);

  useEffect(() => {
    if (!open) {
      reqIdRef.current += 1;
      clearActionTimers();
      setStriking(false);
      setStartingSession(false);
      setResettingTier(false);
      setConfirmSwitchOpen(false);
      setEggVisualState('idle');
      setHammerVisualState('idle');
      setFloatingWin(null);
      setStatusToast(null);
      setVictorySummary(null);
      setErrorMsg('');
      setActiveTab('play');
      setInternalMinimized(false);
    }
  }, [open, clearActionTimers]);

  const currentEgg = useMemo(() => {
    if (!session) return null;
    const targetId = Number(session.current_egg_id || 1);
    return (
      eggs.find((e) => Number(e.id) === targetId) ||
      eggs.find((e) => Number(e.egg_order) === targetId) ||
      eggs[0] ||
      CRACK_DEFAULT_EGGS[0]
    );
  }, [eggs, session]);

  const startSession = useCallback(
    async (multiplierOverride = null) => {
      if (!user?.id || startingSession) return;
      const chosenMult = Number(multiplierOverride ?? selectedMultiplier) || 1;
      const myReqId = ++reqIdRef.current;

      setErrorMsg('');
      setStatusToast(null);
      setVictorySummary(null);
      setConfirmSwitchOpen(false);
      setEggVisualState('idle');
      setHammerVisualState('idle');
      setStartingSession(true);

      try {
        const res = await supabase.rpc('start_crack_session', {
          p_user_id: user.id,
          p_multiplier: chosenMult,
          p_room_id: roomId || null,
        });
        if (!mountedRef.current || !openRef.current || reqIdRef.current !== myReqId) return;

        const rpcErr = res?.error;
        const data = res?.data;
        if (rpcErr) throw rpcErr;
        if (!data?.success) {
          throw new Error(
            data?.error ||
              t('s2.crackGame.errorStartFailed', {
                defaultValue: 'Failed to start Crack session',
              })
          );
        }

        const parsedSession =
          typeof data.session === 'string' ? JSON.parse(data.session) : data.session;
        setSession(parsedSession);
        setSelectedMultiplier(Number(parsedSession?.multiplier || chosenMult));

        if (data.wallet_coins !== undefined && data.wallet_coins !== null) {
          const nextW = Number(data.wallet_coins);
          if (Number.isFinite(nextW)) {
            setDisplayedCoins(nextW);
            coinsRef.current = nextW;
          }
        }
      } catch (err) {
        if (!mountedRef.current || reqIdRef.current !== myReqId) return;
        setErrorMsg(
          err?.message ||
            t('s2.crackGame.errorStartFailed', {
              defaultValue: 'Failed to start Crack session',
            })
        );
      } finally {
        if (mountedRef.current) setStartingSession(false);
      }
    },
    [roomId, selectedMultiplier, startingSession, t, user?.id]
  );

  const handleConfirmSwitchTier = useCallback(async () => {
    if (!user?.id || resettingTier || striking) return;
    const myReqId = ++reqIdRef.current;
    clearActionTimers();
    setErrorMsg('');
    setResettingTier(true);

    try {
      const res = await supabase.rpc('reset_crack_session', {
        p_user_id: user.id,
      });
      if (!mountedRef.current || reqIdRef.current !== myReqId) return;
      const rpcErr = res?.error;
      const data = res?.data;
      if (rpcErr) throw rpcErr;
      if (data && data.success === false) {
        throw new Error(
          data.error ||
            t('s2.crackGame.errorStartFailed', {
              defaultValue: 'Failed to start Crack session',
            })
        );
      }

      setSession(null);
      setVictorySummary(null);
      setStatusToast(null);
      setFloatingWin(null);
      setConfirmSwitchOpen(false);
      setActiveTab('play');
      setEggVisualState('idle');
      setHammerVisualState('idle');
    } catch (err) {
      if (!mountedRef.current || reqIdRef.current !== myReqId) return;
      setErrorMsg(
        err?.message ||
          t('s2.crackGame.errorStartFailed', {
            defaultValue: 'Failed to start Crack session',
          })
      );
    } finally {
      if (mountedRef.current) setResettingTier(false);
    }
  }, [clearActionTimers, resettingTier, striking, t, user?.id]);

  const applyStrikeSettlement = useCallback(
    (data, activeSession, eggSnapshot, startCoins, activeCost) => {
      if (!mountedRef.current || !openRef.current) return;

      const winAmount = Number(data.win_amount || 0);
      const costPaid = Number(data.cost_paid ?? data.cost ?? activeCost);
      const nextCoins =
        data.wallet_coins !== undefined && data.wallet_coins !== null
          ? Number(data.wallet_coins)
          : Math.max(0, startCoins - costPaid + (data.cracked ? winAmount : 0));

      setDisplayedCoins(nextCoins);
      coinsRef.current = nextCoins;
      onCoinsUpdated?.(
        data.wallet_coins !== undefined && data.wallet_coins !== null
          ? Number(data.wallet_coins)
          : nextCoins
      );

      setHammerVisualState('idle');
      setEggVisualState('idle');
      setStriking(false);

      if (data.cracked) {
        const eggOrder = Number(data.egg_order || eggSnapshot.egg_order);
        const eggGroup = data.egg_group || eggSnapshot.group_name;
        const completedAll = Boolean(data.completed_all);

        const resolvedGiftName =
          data.gift_code || data.gift_name
            ? resolveCrackGiftName(t, data.gift_code, data.gift_name)
            : null;
        const giftGems = Number(data.gift_gems || 0);
        const effectiveWinValue =
          data.effective_win_value !== undefined && data.effective_win_value !== null
            ? Number(data.effective_win_value)
            : winAmount + giftGems;
        const isRoomBanner =
          data.is_room_banner !== undefined && data.is_room_banner !== null
            ? Boolean(data.is_room_banner)
            : effectiveWinValue > CRACK_EVENT_BANNER_MIN_EXCLUSIVE;
        const isGlobal =
          data.is_global !== undefined && data.is_global !== null
            ? Boolean(data.is_global)
            : effectiveWinValue >= CRACK_GLOBAL_BANNER_MIN;

        if (completedAll) {
          playCrackRoyalVictory();
        } else {
          playCrackWin(eggGroup);
        }

        if (data.gift_id) {
          void loadBag();
        }

        onCrackResult?.({
          attemptId: data.attempt_id || null,
          cracked: true,
          winAmount,
          costPaid,
          eggGroup,
          eggOrder,
          multiplier: Number(activeSession.multiplier || 1),
          completedAll,
          giftId: data.gift_id || null,
          giftCode: data.gift_code || null,
          giftName: resolvedGiftName,
          giftIcon: data.gift_icon || null,
          giftGems,
          effectiveWinValue,
          isRoomBanner,
          isGlobal,
        });

        setFloatingWin({ amount: winAmount, key: Date.now() });
        if (winFloatTimerRef.current) clearTimeout(winFloatTimerRef.current);
        winFloatTimerRef.current = setTimeout(() => {
          if (mountedRef.current) setFloatingWin(null);
        }, instantReveal ? 1200 : 1800);

        const nextTotalWon = Number(
          data.total_won ?? Number(activeSession.total_won || 0) + winAmount
        );
        const nextTotalSpent = Number(
          data.total_spent ?? Number(activeSession.total_spent || 0) + costPaid
        );

        if (completedAll) {
          setSession(null);
          setStatusToast(null);
          setVictorySummary({
            multiplier: Number(activeSession.multiplier || 1),
            winAmount,
            totalWon: nextTotalWon,
            totalSpent: nextTotalSpent,
            giftId: data.gift_id || null,
            giftCode: data.gift_code || null,
            giftName: resolvedGiftName,
            giftIcon: data.gift_icon || null,
            giftGems,
          });
        } else {
          const nextOrder = Number(data.next_egg_order || eggOrder + 1);
          const nextEggObj =
            eggs.find((e) => Number(e.egg_order) === nextOrder) ||
            eggs.find((e) => Number(e.id) === Number(data.next_egg_id));
          const nextEggId = data.next_egg_id ?? nextEggObj?.id ?? nextOrder;
          const nextMaxAttempts = Number(
            data.next_max_attempts ?? nextEggObj?.max_attempts ?? 2
          );
          const nextAttemptsLeft = Number(data.attempts_left ?? nextMaxAttempts);

          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  current_egg_id: nextEggId,
                  attempts_left: nextAttemptsLeft,
                  total_won: nextTotalWon,
                  total_spent: nextTotalSpent,
                }
              : prev
          );

          setStatusToast({
            kind: 'win',
            eggOrder,
            winAmount,
            giftId: data.gift_id || null,
            giftCode: data.gift_code || null,
            giftName: resolvedGiftName,
            giftIcon: data.gift_icon || null,
            giftGems,
          });
        }
        return;
      }

      // Miss / Fracture / Checkpoint Saved / Step Back
      const steppedBack = Boolean(data.stepped_back ?? data.go_back);
      const checkpointSaved = Boolean(data.checkpoint_saved);
      const checkpointFloor = Number(
        data.checkpoint_floor || getCrackCheckpointFloor(eggSnapshot.egg_order)
      );
      const maxAtt = Number(data.max_attempts ?? eggSnapshot.max_attempts ?? 1);
      const attemptsLeftAfter = Number(data.attempts_left ?? 0);
      const nextTotalSpent = Number(
        data.total_spent ?? Number(activeSession.total_spent || 0) + costPaid
      );

      if (checkpointSaved) {
        playCrackCheckpointSaved();
        setSession((prev) =>
          prev
            ? {
                ...prev,
                current_egg_id: data.next_egg_id ?? prev.current_egg_id,
                attempts_left: Number(data.attempts_left ?? maxAtt),
                total_spent: nextTotalSpent,
              }
            : prev
        );
        setStatusToast({
          kind: 'checkpoint',
          checkpointFloor,
        });
      } else if (steppedBack) {
        playCrackStepBack();
        const targetId = data.next_egg_id ?? data.back_to_egg_id;
        const targetOrder = Number(
          data.next_egg_order || Math.max(1, eggSnapshot.egg_order - 1)
        );
        const targetEggObj =
          eggs.find((e) => Number(e.egg_order) === targetOrder) ||
          eggs.find((e) => Number(e.id) === Number(targetId));
        const resolvedTargetId = targetId ?? targetEggObj?.id ?? targetOrder;
        const restoredAttempts = Number(
          data.next_max_attempts ?? targetEggObj?.max_attempts ?? 2
        );
        setSession((prev) =>
          prev
            ? {
                ...prev,
                current_egg_id: resolvedTargetId,
                attempts_left:
                  attemptsLeftAfter > 0 ? attemptsLeftAfter : restoredAttempts,
                total_spent: nextTotalSpent,
              }
            : prev
        );
        setStatusToast({
          kind: 'step_back',
          targetOrder,
        });
      } else {
        const fracturedSameEgg = attemptsLeftAfter > 0 && attemptsLeftAfter < maxAtt;
        if (fracturedSameEgg) {
          playCrackFracture();
        } else {
          playCrackStepBack();
        }
        setSession((prev) =>
          prev
            ? {
                ...prev,
                attempts_left: attemptsLeftAfter > 0 ? attemptsLeftAfter : maxAtt,
                total_spent: nextTotalSpent,
              }
            : prev
        );
        setStatusToast({
          kind: fracturedSameEgg ? 'fracture' : 'miss',
          attemptsLeft: attemptsLeftAfter,
        });
      }
    },
    [eggs, instantReveal, loadBag, onCoinsUpdated, onCrackResult, t]
  );

  const handleStrike = useCallback(async () => {
    if (!session?.id || !user?.id || !currentEgg || striking || victorySummary) return;

    const mult = Number(session.multiplier || 1);
    const activeCost = Number(currentEgg.base_cost || 100) * mult;
    const startCoins = Number(coinsRef.current || 0);

    if (startCoins < activeCost) {
      setErrorMsg(
        t('s2.crackGame.notEnoughCoins', {
          defaultValue: 'Not enough coins!',
        })
      );
      return;
    }

    const myReqId = ++reqIdRef.current;
    clearActionTimers();
    setErrorMsg('');
    setStatusToast(null);
    setConfirmSwitchOpen(false);
    setStriking(true);
    setHammerVisualState('striking');
    setEggVisualState('striking');
    setDisplayedCoins(Math.max(0, startCoins - activeCost));
    coinsRef.current = Math.max(0, startCoins - activeCost);

    playCrackStrike(currentEgg.group_name);

    try {
      const res = await supabase.rpc('crack_egg', {
        p_user_id: user.id,
        p_session_id: session.id,
        p_room_id: roomId || null,
      });

      if (!mountedRef.current || !openRef.current || reqIdRef.current !== myReqId) return;

      const rpcErr = res?.error;
      const data = res?.data;
      if (rpcErr) throw rpcErr;
      if (!data?.success) {
        throw new Error(
          data?.error ||
            t('s2.crackGame.errorCrackFailed', {
              defaultValue: 'Failed to crack egg',
            })
        );
      }

      if (instantReveal) {
        applyStrikeSettlement(data, session, currentEgg, startCoins, activeCost);
        return;
      }

      setHammerVisualState('impact');
      setEggVisualState(data.cracked ? 'cracked' : 'fail');

      const delayMs = fastStrike ? 150 : 360;
      impactTimerRef.current = setTimeout(() => {
        if (!mountedRef.current || !openRef.current || reqIdRef.current !== myReqId) return;
        applyStrikeSettlement(data, session, currentEgg, startCoins, activeCost);
      }, delayMs);
    } catch (err) {
      if (!mountedRef.current || reqIdRef.current !== myReqId) return;
      setDisplayedCoins(startCoins);
      coinsRef.current = startCoins;
      setHammerVisualState('idle');
      setEggVisualState('idle');
      setStriking(false);
      setErrorMsg(
        err?.message ||
          t('s2.crackGame.errorCrackFailed', {
            defaultValue: 'Failed to crack egg',
          })
      );
    }
  }, [
    applyStrikeSettlement,
    clearActionTimers,
    currentEgg,
    fastStrike,
    instantReveal,
    roomId,
    session,
    striking,
    t,
    user?.id,
    victorySummary,
  ]);

  const totalBagItems = useMemo(
    () => bagItems.reduce((sum, item) => sum + Number(item?.quantity || 0), 0),
    [bagItems]
  );

  if (!open) return null;

  const isBusy = striking || startingSession || resettingTier;
  const activeMultiplier = Number(session?.multiplier || selectedMultiplier || 1);
  const currentOrder = Number(currentEgg?.egg_order || 1);
  const currentMaxAttempts = Number(currentEgg?.max_attempts || 1);
  const currentAttemptsLeft = session
    ? Math.max(0, Math.min(currentMaxAttempts, Number(session.attempts_left ?? currentMaxAttempts)))
    : currentMaxAttempts;
  const currentDamageStage = session
    ? computeCrackDamageStage(currentAttemptsLeft, currentMaxAttempts)
    : 0;
  const currentCost = currentEgg ? Number(currentEgg.base_cost || 0) * activeMultiplier : 0;
  const currentWin = currentEgg ? Number(currentEgg.base_win || 0) * activeMultiplier : 0;
  const insufficientCoins = Boolean(session && currentEgg && displayedCoins < currentCost);
  const egg12BaseWin = Number(eggs[11]?.base_win || 28800);
  const currentTierGift = resolveCrackTierGift(activeMultiplier, catalogGifts);
  const currentTierGiftName = resolveCrackGiftName(
    t,
    currentTierGift.code,
    currentTierGift.name_en
  );
  const checkpointFloor = getCrackCheckpointFloor(currentOrder);
  const totalSpent = Number(session?.total_spent || 0);
  const totalWon = Number(session?.total_won || 0);
  const netProfit = totalWon - totalSpent;

  // Minimized Voice Room Floating Pill
  if (inlineStage && !standalone && effectiveMinimized) {
    return (
      <button
        type="button"
        data-testid="crack-minimized-pill"
        dir={isRtl ? 'rtl' : 'ltr'}
        aria-label={t('s2.crackGame.restore', { defaultValue: 'Restore Crack!' })}
        onClick={() => handleSetMinimized(false)}
        className="fixed end-3 top-[318px] sm:top-[332px] z-[75] flex items-center gap-2 rounded-full bg-slate-950/90 border border-amber-400/55 px-3 py-1.5 shadow-xl transition hover:border-amber-300 touch-manipulation max-w-[calc(100vw-1.5rem)]"
      >
        <CrackGameIcon
          className="w-6 h-6"
          live={Boolean((session || victorySummary) && !striking)}
        />
        <div className="min-w-0 text-start">
          <div className="text-[11px] font-black text-amber-200 leading-tight truncate">
            {t('s2.crackGame.title', { defaultValue: 'Crack!' })}
          </div>
          <div className="text-[10px] font-bold text-white/80 leading-tight" dir="ltr">
            {session && currentEgg
              ? `#${currentEgg.egg_order}/12 · 🪙 ${displayedCoins.toLocaleString()}`
              : `🪙 ${displayedCoins.toLocaleString()}`}
          </div>
        </div>
      </button>
    );
  }

  const stageShellClass = standalone
    ? 'w-full max-w-[450px] mx-auto rounded-3xl bg-slate-950/85 border border-amber-400/40 shadow-2xl flex flex-col overflow-x-hidden'
    : inlineStage
      ? 'pointer-events-auto fixed inset-x-0 bottom-[4.75rem] sm:bottom-auto sm:top-[84px] mx-auto z-[75] w-[calc(100%-1rem)] max-w-[400px] max-h-[calc(100dvh-10.75rem)] sm:max-h-[calc(100dvh-6.25rem)] rounded-3xl bg-slate-950/[0.72] border border-amber-400/40 shadow-2xl flex flex-col overflow-hidden'
      : 'relative w-full max-w-[450px] mx-auto max-h-[90dvh] rounded-t-3xl sm:rounded-3xl bg-slate-950/90 border border-amber-400/40 shadow-2xl flex flex-col overflow-hidden';

  const stageCard = (
    <div
      data-testid="crack-game-stage"
      dir={isRtl ? 'rtl' : 'ltr'}
      className={stageShellClass}
      onClick={(e) => e.stopPropagation()}
    >
      <style>{CRACK_KEYFRAMES}</style>

      {/* Header */}
      <div className="shrink-0 px-3 py-2.5 border-b border-amber-300/20 bg-slate-950/60 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CrackGameIcon className="w-8 h-8" live={Boolean(session && !victorySummary)} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-black text-sm text-white truncate leading-tight">
                  {t('s2.crackGame.title', { defaultValue: 'Crack!' })}
                </span>
                <span
                  className="shrink-0 rounded-full bg-amber-400/20 border border-amber-300/40 px-1.5 py-0.5 text-[9px] font-black text-amber-200"
                  dir="ltr"
                >
                  {t('s2.crackGame.soloBadge', { defaultValue: 'Solo 12' })}
                </span>
              </div>
              <div className="text-[10px] font-semibold text-white/70 truncate leading-tight">
                {t('s2.crackGame.subtitle', { defaultValue: 'Break eggs, win coins' })}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div
              className="flex items-center gap-1 bg-amber-500/15 border border-amber-400/40 rounded-full px-2 py-0.5 text-[11px] font-black text-amber-300"
              dir="ltr"
            >
              <span>🪙</span>
              <span>{displayedCoins.toLocaleString()}</span>
            </div>

            <button
              type="button"
              data-testid="crack-mute-btn"
              aria-pressed={muted}
              onClick={toggleMute}
              aria-label={
                muted
                  ? t('s2.crackGame.unmuteSound', { defaultValue: 'Unmute sound' })
                  : t('s2.crackGame.muteSound', { defaultValue: 'Mute sound' })
              }
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white/85 flex items-center justify-center transition touch-manipulation shrink-0"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            {inlineStage && !standalone ? (
              <button
                type="button"
                data-testid="crack-minimize-btn"
                onClick={() => handleSetMinimized(true)}
                aria-label={t('s2.crackGame.minimize', { defaultValue: 'Minimize' })}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white/85 flex items-center justify-center transition touch-manipulation shrink-0"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            ) : null}

            {!standalone && typeof onClose === 'function' ? (
              <button
                type="button"
                data-testid="crack-close-btn"
                onClick={onClose}
                aria-label={t('s2.crackGame.close', { defaultValue: 'Close' })}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500/30 border border-white/15 text-white/85 hover:text-rose-100 flex items-center justify-center transition touch-manipulation shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Compact Control Bar: Fast Strike + Active Tier Switch */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            data-testid="crack-fast-toggle"
            aria-pressed={fastStrike}
            onClick={() => setFastStrike((v) => !v)}
            className={`px-2.5 py-1 rounded-full border text-[10px] font-black flex items-center gap-1 transition touch-manipulation ${
              fastStrike
                ? 'bg-cyan-500/25 border-cyan-300/70 text-cyan-200'
                : 'bg-white/5 hover:bg-white/10 border-white/15 text-white/75'
            }`}
          >
            <Zap className="w-3 h-3 shrink-0" />
            <span>{t('s2.crackGame.fastStrike', { defaultValue: 'Fast Strike' })}</span>
          </button>

          {session && !victorySummary ? (
            <button
              type="button"
              data-testid="crack-switch-tier-btn"
              disabled={isBusy}
              onClick={() => setConfirmSwitchOpen((prev) => !prev)}
              className="px-2.5 py-1 rounded-full border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-[10px] font-black flex items-center gap-1 transition touch-manipulation disabled:opacity-50"
            >
              <RefreshCw className="w-3 h-3 shrink-0" />
              <span>{t('s2.crackGame.switchTier', { defaultValue: 'Switch Tier' })}</span>
              <span className="opacity-75" dir="ltr">
                (×{activeMultiplier})
              </span>
            </button>
          ) : null}
        </div>

        {/* Inline Two-Step Switch Tier Confirmation (ZERO window.confirm) */}
        {confirmSwitchOpen && session && !victorySummary ? (
          <div
            data-testid="crack-switch-tier-confirm-box"
            className="rounded-xl border border-amber-400/50 bg-slate-900/90 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="text-[11px] font-bold text-amber-100">
              {t('s2.crackGame.switchTierDesc', {
                defaultValue: 'Start a fresh journey in another tier?',
              })}
            </span>
            <div className="flex items-center gap-1.5 ms-auto">
              <button
                type="button"
                data-testid="crack-switch-tier-cancel"
                disabled={resettingTier}
                onClick={() => setConfirmSwitchOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-white/80"
              >
                {t('common.cancel', { defaultValue: 'Cancel' })}
              </button>
              <button
                type="button"
                data-testid="crack-switch-tier-confirm"
                disabled={resettingTier}
                onClick={() => void handleConfirmSwitchTier()}
                className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black flex items-center gap-1"
              >
                {resettingTier ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                <span>
                  {t('s2.crackGame.switchTierConfirm', { defaultValue: 'Confirm Switch' })}
                </span>
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Compact 3-Tab Switcher */}
      <div className="shrink-0 px-3 pt-2 pb-1.5 border-b border-white/10 bg-slate-950/45">
        <div className="flex items-center gap-1 rounded-xl bg-white/5 p-1 border border-white/10">
          <button
            type="button"
            data-testid="crack-tab-play"
            aria-pressed={activeTab === 'play'}
            onClick={() => setActiveTab('play')}
            className={`flex-1 min-w-0 py-1.5 px-1.5 rounded-lg text-[11px] sm:text-xs font-black transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
              activeTab === 'play'
                ? 'bg-amber-400 !text-slate-950 shadow'
                : 'text-white/75 hover:text-white hover:bg-white/5'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{t('s2.crackGame.tabPlay', { defaultValue: 'Play' })}</span>
          </button>

          <button
            type="button"
            data-testid="crack-tab-paytable"
            aria-pressed={activeTab === 'paytable'}
            onClick={() => setActiveTab('paytable')}
            className={`flex-[1.2] min-w-0 py-1.5 px-1.5 rounded-lg text-[11px] sm:text-xs font-black transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
              activeTab === 'paytable'
                ? 'bg-amber-400 !text-slate-950 shadow'
                : 'text-white/75 hover:text-white hover:bg-white/5'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 shrink-0" />
            <span>{t('s2.crackGame.tabPaytable', { defaultValue: 'Prize Table' })}</span>
          </button>

          <button
            type="button"
            data-testid="crack-tab-bag"
            aria-pressed={activeTab === 'bag'}
            onClick={() => setActiveTab('bag')}
            className={`relative flex-[1.2] min-w-0 py-1.5 px-1.5 rounded-lg text-[11px] sm:text-xs font-black transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
              activeTab === 'bag'
                ? 'bg-amber-400 !text-slate-950 shadow'
                : 'text-white/75 hover:text-white hover:bg-white/5'
            }`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span>{t('s2.crackGame.tabBag', { defaultValue: 'Gift Bag' })}</span>
            {totalBagItems > 0 ? (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[9px] font-black leading-none ${
                  activeTab === 'bag'
                    ? 'bg-slate-950 text-amber-300'
                    : 'bg-pink-500 text-white'
                }`}
                dir="ltr"
              >
                {totalBagItems}
              </span>
            ) : null}
          </button>
        </div>
      </div>

      {/* Inline Error Banner (ZERO window.alert) */}
      {errorMsg ? (
        <div
          role="alert"
          data-testid="crack-error-banner"
          className="mx-3 mt-2 rounded-xl border border-rose-400/55 bg-rose-950/90 px-3 py-1.5 text-xs font-semibold text-rose-100 flex items-center justify-between gap-2 shrink-0"
        >
          <span className="min-w-0 break-words">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            aria-label={t('s2.crackGame.close', { defaultValue: 'Close' })}
            className="w-6 h-6 rounded-full flex items-center justify-center text-rose-200 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}

      {/* Scrollable Body */}
      <div
        className={
          standalone
            ? 'p-3 space-y-2.5'
            : 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3 space-y-2.5 hide-scrollbar'
        }
      >
        {activeTab === 'paytable' ? (
          <div data-testid="crack-paytable-panel" className="space-y-3">
            {/* Tier Preview Switcher */}
            <div className="grid grid-cols-3 gap-1.5">
              {CRACK_MULTIPLIERS.map((mult) => {
                const tier = TIER_META[mult] || TIER_META[1];
                const active = paytableMultiplier === mult;
                return (
                  <button
                    key={mult}
                    type="button"
                    data-testid={`crack-paytable-tier-${mult}`}
                    aria-pressed={active}
                    onClick={() => setPaytableMultiplier(mult)}
                    className={`py-1.5 px-2 rounded-xl border text-xs font-black transition flex items-center justify-center gap-1 ${
                      active
                        ? 'bg-amber-400 border-amber-200 text-slate-950 shadow'
                        : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/75'
                    }`}
                  >
                    <span dir="ltr">{tier.badge}</span>
                    <span>{t(tier.labelKey, { defaultValue: tier.defaultLabel })}</span>
                  </button>
                );
              })}
            </div>

            {/* 12-Egg Prize Table */}
            <div className="rounded-2xl bg-slate-900/75 border border-white/10 overflow-hidden">
              <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between">
                <span className="text-xs font-black text-white">
                  {t('s2.crackGame.paytableTitle', { defaultValue: '12-Egg Prize Table' })}
                </span>
                <span className="text-[11px] font-black text-amber-300" dir="ltr">
                  ×{paytableMultiplier}
                </span>
              </div>

              <div className="divide-y divide-white/5">
                <div className="grid grid-cols-[1.1fr_1fr_1fr_0.7fr_1.3fr] gap-1 px-2.5 py-1.5 text-[10px] font-black uppercase text-white/50">
                  <span>{t('s2.crackGame.paytableColEgg', { defaultValue: 'Egg' })}</span>
                  <span>{t('s2.crackGame.paytableColCost', { defaultValue: 'Strike' })}</span>
                  <span>{t('s2.crackGame.paytableColWin', { defaultValue: 'Reward' })}</span>
                  <span className="text-center">
                    {t('s2.crackGame.paytableColAttempts', { defaultValue: 'Tries' })}
                  </span>
                  <span className="text-end">
                    {t('s2.crackGame.paytableColBonus', { defaultValue: 'Feature' })}
                  </span>
                </div>

                {eggs.map((egg) => {
                  const gStyle = GROUP_STYLES[egg.group_name] || GROUP_STYLES.normal;
                  const scaledCost = egg.base_cost * paytableMultiplier;
                  const scaledWin = egg.base_win * paytableMultiplier;
                  return (
                    <div
                      key={egg.egg_order}
                      className={`grid grid-cols-[1.1fr_1fr_1fr_0.7fr_1.3fr] gap-1 items-center px-2.5 py-1.5 text-[11px] ${
                        egg.egg_order === 12
                          ? 'bg-amber-500/10'
                          : egg.is_checkpoint
                            ? 'bg-emerald-500/10'
                            : ''
                      }`}
                    >
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="font-black text-white" dir="ltr">
                          #{egg.egg_order}
                        </span>
                        <span
                          className={`rounded-md border px-1 py-0.5 text-[9px] font-bold truncate ${gStyle.pillClass}`}
                        >
                          {t(gStyle.labelKey, { defaultValue: gStyle.defaultLabel })}
                        </span>
                      </div>
                      <span className="font-bold text-amber-300" dir="ltr">
                        🪙{scaledCost.toLocaleString()}
                      </span>
                      <span className="font-black text-emerald-300" dir="ltr">
                        🪙{scaledWin.toLocaleString()}
                      </span>
                      <span className="text-center font-black text-white/85" dir="ltr">
                        {egg.max_attempts}
                      </span>
                      <div className="text-end text-[10px] font-bold truncate">
                        {egg.egg_order === 12 ? (
                          <span className="text-amber-300">
                            👑 {t('s2.crackGame.royalEggBadge', { defaultValue: 'Royal Finale' })}
                          </span>
                        ) : egg.is_checkpoint ? (
                          <span className="text-emerald-300">
                            🛡️ {t('s2.crackGame.checkpointLabel', { defaultValue: 'Safety Checkpoint' })}
                          </span>
                        ) : (
                          <span className="text-white/35">—</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Checkpoints & Rules Summary */}
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/35 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-black text-emerald-200">
                <Shield className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>
                  {t('s2.crackGame.checkpointRuleTitle', {
                    defaultValue: 'Checkpoints & Attempts',
                  })}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-white/75">
                {t('s2.crackGame.checkpointRuleDesc', {
                  defaultValue:
                    'Attempts scale with material (1→5). Reaching Egg #6 or #9 locks a Safety Checkpoint so you never drop below it, and you can switch tiers anytime.',
                })}
              </p>
            </div>
          </div>
        ) : activeTab === 'bag' ? (
          <div data-testid="crack-bag-panel" className="space-y-3">
            {/* Egg #12 Exclusive Crack Bag Gifts Showcase */}
            <div className="rounded-2xl bg-gradient-to-br from-amber-500/15 via-slate-900/80 to-orange-950/50 border border-amber-400/40 p-3 space-y-2.5">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-black text-amber-200">
                  <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>
                    {t('s2.crackGame.bagShowcaseTitle', {
                      defaultValue: 'Exclusive Egg #12 Bag Gifts',
                    })}
                  </span>
                </div>
                <div className="text-[11px] text-white/70 mt-0.5">
                  {t('s2.crackGame.bagShowcaseDesc', {
                    defaultValue: '35% drop chance whenever you shatter Egg #12',
                  })}
                </div>
              </div>

              <div className="space-y-2">
                {CRACK_MULTIPLIERS.map((mult) => {
                  const tier = TIER_META[mult] || TIER_META[1];
                  const gift = resolveCrackTierGift(mult, catalogGifts);
                  const giftName = resolveCrackGiftName(t, gift.code, gift.name_en);
                  return (
                    <div
                      key={mult}
                      className="rounded-xl bg-slate-950/70 border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GiftAssetThumb
                          src={gift.icon_url}
                          alt={giftName}
                          giftCode={gift.code}
                          className="w-10 h-10"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">{giftName}</div>
                          <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-200/85">
                            <span dir="ltr">{tier.badge}</span>
                            <span>·</span>
                            <span>{t(tier.labelKey, { defaultValue: tier.defaultLabel })}</span>
                          </div>
                        </div>
                      </div>
                      <div
                        className="shrink-0 rounded-full bg-purple-500/20 border border-purple-300/40 px-2 py-0.5 text-[11px] font-black text-purple-200"
                        dir="ltr"
                      >
                        💎 {Number(gift.gems_awarded || 0).toLocaleString()}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Player's Owned Bag Gifts */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-white font-black text-xs">
                  <Package className="w-4 h-4 text-purple-300" />
                  <span>{t('s2.crackGame.myBagTitle', { defaultValue: 'Your Gift Bag' })}</span>
                </div>
                <span className="text-[11px] font-bold text-white/60" dir="ltr">
                  {totalBagItems}
                </span>
              </div>

              {loadingBag ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-300" />
                </div>
              ) : bagItems.length === 0 ? (
                <div className="rounded-2xl bg-white/5 border border-white/10 p-5 text-center space-y-2">
                  <div className="flex justify-center">
                    <CrackEggSvg
                      group="gold"
                      crackStage={0}
                      state="idle"
                      eggOrder={12}
                      className="w-14 h-16"
                    />
                  </div>
                  <div className="text-xs font-bold text-white/75">
                    {t('s2.crackGame.myBagEmpty', {
                      defaultValue: 'Crack Egg #12 or spin Slots to earn exclusive Bag gifts!',
                    })}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {bagItems.map((item) => {
                    const iconStr = String(item.gift_icon || '');
                    const rawNameEn = String(item.gift_name || '').trim();
                    const inferredCrackTier = Object.values(CRACK_GIFT_TIERS).find(
                      (g) =>
                        g.code === (item.gift_code || item.code) ||
                        (iconStr && g.icon_url === iconStr) ||
                        (rawNameEn && g.name_en.toLowerCase() === rawNameEn.toLowerCase())
                    );
                    const giftCode =
                      item.gift_code ||
                      item.code ||
                      inferredCrackTier?.code ||
                      '';
                    const isSlotGift = giftCode.startsWith('slot_');
                    const fallbackBagName =
                      isRtl && item.gift_name_ar ? item.gift_name_ar : item.gift_name;
                    const displayName = isSlotGift
                      ? t(`s2.slotGame.gifts.${giftCode}`, {
                          defaultValue: fallbackBagName || giftCode,
                        })
                      : giftCode
                        ? resolveCrackGiftName(t, giftCode, fallbackBagName)
                        : fallbackBagName || '';
                    const qty = Number(item.quantity || 0);
                    return (
                      <div
                        key={item.id || `${giftCode}-${displayName}`}
                        className="relative rounded-2xl bg-slate-900/75 border border-white/15 p-2.5 flex flex-col items-center gap-1 text-center"
                      >
                        {qty > 1 ? (
                          <span
                            className="absolute top-2 end-2 rounded-full bg-pink-500 text-white text-[10px] font-black px-1.5 py-0.5"
                            dir="ltr"
                          >
                            ×{qty}
                          </span>
                        ) : null}
                        <GiftAssetThumb
                          src={item.gift_icon}
                          alt={displayName}
                          giftCode={giftCode}
                          className="w-11 h-11"
                        />
                        <div className="text-white text-xs font-bold line-clamp-1">
                          {displayName}
                        </div>
                        <div className="text-purple-300 text-[11px] font-bold" dir="ltr">
                          💎 {Number(item.gems_awarded || 0).toLocaleString()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : loadingSession && !session && !victorySummary ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
          </div>
        ) : victorySummary ? (
          /* Persistent Egg #12 Royal Victory Summary Card (never auto-dismissed!) */
          <div
            data-testid="crack-victory-card"
            className="rounded-2xl border border-amber-300/75 bg-gradient-to-b from-amber-500/25 via-slate-900/90 to-slate-950/95 p-4 text-center space-y-3"
          >
            <div className="flex justify-center">
              <CrackEggSvg
                group="gold"
                crackStage={4}
                state="cracked"
                eggOrder={12}
                className="w-28 h-32"
              />
            </div>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-300/60 px-2.5 py-0.5 text-[11px] font-black text-amber-200">
                <Crown className="w-3.5 h-3.5 text-amber-300" />
                <span>{t('s2.crackGame.royalEggBadge', { defaultValue: 'Royal Finale' })}</span>
              </div>
              <h3 className="text-lg font-black text-amber-200 leading-tight">
                {t('s2.crackGame.royalVictoryTitle', {
                  defaultValue: 'Royal Golden Egg Shattered!',
                })}
              </h3>
              <p className="text-xs font-medium text-white/75">
                {t('s2.crackGame.royalVictoryDesc', {
                  defaultValue: 'You completed the 12-egg journey!',
                })}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-white/5 border border-white/10 p-2">
                <div className="text-[10px] font-bold text-white/55">
                  {t('s2.crackGame.eggNumber', { order: 12, defaultValue: 'Egg #12' })}
                </div>
                <div className="text-sm font-black text-amber-300" dir="ltr">
                  +🪙 {Number(victorySummary.winAmount || 0).toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl bg-white/5 border border-white/10 p-2">
                <div className="text-[10px] font-bold text-white/55">
                  {t('s2.crackGame.statWon', { defaultValue: 'Won' })}
                </div>
                <div className="text-sm font-black text-emerald-300" dir="ltr">
                  🪙 {Number(victorySummary.totalWon || 0).toLocaleString()}
                </div>
              </div>
            </div>

            {victorySummary.giftName || victorySummary.giftCode ? (
              <div className="rounded-xl border border-pink-400/55 bg-pink-500/15 p-2.5 flex items-center justify-center gap-2.5">
                <GiftAssetThumb
                  src={victorySummary.giftIcon}
                  alt={victorySummary.giftName || ''}
                  giftCode={victorySummary.giftCode || ''}
                  className="w-11 h-11"
                />
                <div className="text-start min-w-0">
                  <div className="text-xs font-black text-amber-100">
                    {t('s2.crackGame.tierGiftWin', {
                      name: resolveCrackGiftName(
                        t,
                        victorySummary.giftCode,
                        victorySummary.giftName
                      ),
                      defaultValue: `Bonus Bag Gift: ${resolveCrackGiftName(
                        t,
                        victorySummary.giftCode,
                        victorySummary.giftName
                      )}!`,
                    })}
                  </div>
                  {Number(victorySummary.giftGems || 0) > 0 ? (
                    <div className="text-[11px] font-bold text-purple-200" dir="ltr">
                      💎 {Number(victorySummary.giftGems).toLocaleString()}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                data-testid="crack-victory-play-again"
                disabled={startingSession}
                onClick={() => void startSession(victorySummary.multiplier)}
                className="h-11 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-black text-xs px-3 flex items-center justify-center gap-1.5 shadow-lg hover:brightness-105 active:scale-[0.98] transition disabled:opacity-55"
              >
                {startingSession ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span className="truncate">
                  {t('s2.crackGame.playAgainSameTier', {
                    tier: `×${victorySummary.multiplier}`,
                    defaultValue: `Play Again (×${victorySummary.multiplier})`,
                  })}
                </span>
              </button>

              <button
                type="button"
                data-testid="crack-victory-switch-tier"
                disabled={startingSession}
                onClick={() => {
                  setVictorySummary(null);
                  setSession(null);
                  setStatusToast(null);
                }}
                className="h-11 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-black text-xs px-3 flex items-center justify-center gap-1.5 transition"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>{t('s2.crackGame.switchTier', { defaultValue: 'Switch Tier' })}</span>
              </button>
            </div>
          </div>
        ) : !session ? (
          /* Tier Selection Screen */
          <div data-testid="crack-tier-select" className="space-y-2">
            <div className="flex items-center gap-3 rounded-2xl bg-white/5 border border-white/10 p-2.5">
              <CrackEggSvg
                group="gold"
                crackStage={0}
                state="idle"
                eggOrder={12}
                className="w-14 h-16"
              />
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-black text-white">
                  {t('s2.crackGame.chooseTier', { defaultValue: 'Choose your tier' })}
                </div>
                <div className="text-[11px] text-white/70 leading-snug">
                  {t('s2.crackGame.higherTierDesc', {
                    defaultValue: 'Higher tier = higher cost & bigger rewards!',
                  })}
                </div>
                <div className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 pt-0.5">
                  <Shield className="w-3 h-3 shrink-0" />
                  <span>
                    {t('s2.crackGame.checkpointShieldHint', {
                      defaultValue: 'Eggs #6 & #9 are Safety Checkpoints',
                    })}
                  </span>
                </div>
              </div>
            </div>

            {/* 3 Tier Cards */}
            <div className="space-y-2">
              {CRACK_MULTIPLIERS.map((mult) => {
                const tier = TIER_META[mult] || TIER_META[1];
                const startCost = Number(eggs[0]?.base_cost || 100) * mult;
                const egg12Max = egg12BaseWin * mult;
                const tierGift = resolveCrackTierGift(mult, catalogGifts);
                const tierGiftName = resolveCrackGiftName(t, tierGift.code, tierGift.name_en);
                const selected = selectedMultiplier === mult;

                return (
                  <button
                    key={mult}
                    type="button"
                    data-testid={`crack-tier-${mult}`}
                    aria-pressed={selected}
                    onClick={() => setSelectedMultiplier(mult)}
                    className={`w-full p-2.5 rounded-2xl border-2 text-start transition active:scale-[0.99] bg-gradient-to-r ${
                      selected
                        ? `${tier.accentBorder} ${tier.accentBg} shadow-lg`
                        : 'border-white/10 from-white/5 to-white/[0.02] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`text-xl font-black shrink-0 ${tier.accentText}`}
                          dir="ltr"
                        >
                          {tier.badge}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-black text-white leading-tight">
                            {t(tier.labelKey, { defaultValue: tier.defaultLabel })}
                          </div>
                          <div className="text-[11px] font-semibold text-white/65">
                            {t('s2.crackGame.startCost', {
                              amount: startCost.toLocaleString(),
                              defaultValue: `Start: 🪙${startCost.toLocaleString()}`,
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="text-end shrink-0">
                        <div className="text-[10px] font-bold text-white/50">
                          {t('s2.crackGame.maxWin', { defaultValue: 'Max win' })}
                        </div>
                        <div className={`text-sm font-black ${tier.accentText}`} dir="ltr">
                          🪙{formatCompactCoins(t, egg12Max)}
                        </div>
                      </div>
                    </div>

                    {/* Exclusive Egg #12 Bag Gift Preview Badge */}
                    <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <GiftAssetThumb
                          src={tierGift.icon_url}
                          alt={tierGiftName}
                          giftCode={tierGift.code}
                          className="w-6 h-6"
                        />
                        <span className="text-[11px] font-bold text-amber-200 truncate">
                          {t('s2.crackGame.tierGiftBadge', {
                            name: tierGiftName,
                            defaultValue: `Gift: ${tierGiftName}`,
                          })}
                        </span>
                      </div>
                      <span
                        className="shrink-0 text-[10px] font-black text-purple-200"
                        dir="ltr"
                      >
                        💎 {Number(tierGift.gems_awarded || 0).toLocaleString()}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="crack-start-btn"
              disabled={startingSession || !user?.id}
              onClick={() => void startSession(selectedMultiplier)}
              className="w-full h-12 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 !text-slate-950 font-black text-sm shadow-[0_6px_24px_rgba(251,191,36,0.35)] hover:brightness-105 active:scale-[0.98] transition flex items-center justify-center gap-2 disabled:opacity-55"
            >
              {startingSession ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>
                {t('s2.crackGame.startCracking', { defaultValue: '🔨 Start Cracking!' })}
              </span>
            </button>

            {/* Compact 12-Egg Journey Preview */}
            <div className="rounded-2xl bg-white/5 border border-white/10 p-2.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-white/55 mb-2">
                {t('s2.crackGame.eggJourney', { defaultValue: '12-Egg Journey' })}
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {eggs.map((egg) => {
                  const previewCost = egg.base_cost * selectedMultiplier;
                  return (
                    <div
                      key={egg.egg_order}
                      className={`rounded-lg px-1 py-1 text-center border text-[10px] ${
                        egg.egg_order === 12
                          ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                          : egg.is_checkpoint
                            ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                            : 'bg-white/5 border-white/10 text-white/75'
                      }`}
                    >
                      <div className="font-black leading-tight" dir="ltr">
                        {egg.is_checkpoint ? '🛡️' : egg.egg_order === 12 ? '👑' : ''}#{egg.egg_order}
                      </div>
                      <div className="text-[9px] font-bold opacity-75 truncate" dir="ltr">
                        {formatCompactCoins(t, previewCost)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* Active Game Stage */
          <div data-testid="crack-active-stage" className="space-y-2.5">
            {/* Compact Session Stats Strip */}
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-white/5 border border-white/10 px-2.5 py-1.5 text-[11px]">
              <div className="text-center">
                <div className="text-white/50 text-[10px]">
                  {t('s2.crackGame.statTier', { defaultValue: 'Tier' })}
                </div>
                <div className="font-black text-amber-300" dir="ltr">
                  ×{activeMultiplier}
                </div>
              </div>
              <div className="text-center">
                <div className="text-white/50 text-[10px]">
                  {t('s2.crackGame.totalSpentStat', { defaultValue: 'Spent' })}
                </div>
                <div className="font-black text-rose-300" dir="ltr">
                  🪙{totalSpent.toLocaleString()}
                </div>
              </div>
              <div className="text-center">
                <div className="text-white/50 text-[10px]">
                  {t('s2.crackGame.statWon', { defaultValue: 'Won' })}
                </div>
                <div className="font-black text-emerald-300" dir="ltr">
                  🪙{totalWon.toLocaleString()}
                </div>
              </div>
              <div className="text-center">
                <div className="text-white/50 text-[10px]">
                  {t('s2.crackGame.profitNet', { defaultValue: 'Net' })}
                </div>
                <div
                  className={`font-black ${
                    netProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                  dir="ltr"
                >
                  {netProfit >= 0 ? '+' : ''}
                  {netProfit.toLocaleString()}
                </div>
              </div>
            </div>

            {/* 1..12 Journey Rail */}
            <div
              data-testid="crack-journey-rail"
              className="rounded-2xl bg-white/5 border border-white/10 p-2 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                <span className="text-white/65 uppercase tracking-wider">
                  {t('s2.crackGame.eggJourney', { defaultValue: '12-Egg Journey' })}
                </span>
                {checkpointFloor >= 6 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-emerald-200 font-black">
                    <Shield className="w-3 h-3 shrink-0" />
                    <span>
                      {t('s2.crackGame.checkpointBadge', {
                        order: checkpointFloor,
                        defaultValue: `Safe #${checkpointFloor}`,
                      })}
                    </span>
                  </span>
                ) : (
                  <span className="text-emerald-300/85">
                    {t('s2.crackGame.checkpointShieldHint', {
                      defaultValue: 'Eggs #6 & #9 are Safety Checkpoints',
                    })}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-6 gap-1">
                {eggs.map((egg) => {
                  const isCurrent = egg.egg_order === currentOrder;
                  const isCracked = egg.egg_order < currentOrder;
                  const isLocked = egg.egg_order > currentOrder;
                  const isCp = Boolean(egg.is_checkpoint);

                  return (
                    <div
                      key={egg.egg_order}
                      data-testid={`crack-rail-egg-${egg.egg_order}`}
                      data-checkpoint={isCp ? 'true' : 'false'}
                      data-active={isCurrent ? 'true' : 'false'}
                      data-cracked={isCracked ? 'true' : 'false'}
                      className={`relative rounded-xl border px-1 py-1 text-center transition ${
                        isCurrent
                          ? 'bg-amber-400/25 border-amber-300 text-amber-100 ring-1 ring-amber-300/80'
                          : isCracked
                            ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                            : isCp
                              ? 'bg-emerald-950/50 border-emerald-500/35 text-white/65'
                              : 'bg-white/[0.03] border-white/10 text-white/45'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-0.5 text-[10px] font-black leading-tight">
                        {isCracked ? (
                          <CheckCircle2 className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
                        ) : isCp ? (
                          <Shield className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
                        ) : egg.egg_order === 12 ? (
                          <Crown className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                        ) : isLocked ? (
                          <Lock className="w-2.5 h-2.5 opacity-55 shrink-0" />
                        ) : null}
                        <span dir="ltr">#{egg.egg_order}</span>
                      </div>
                      <div className="text-[9px] font-bold opacity-80 truncate" dir="ltr">
                        {formatCompactCoins(t, egg.base_win * activeMultiplier)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Hero Interactive Egg & Hammer Stage */}
            {currentEgg ? (
              <div
                className={`rounded-2xl border bg-gradient-to-b p-3 space-y-2.5 ${
                  (GROUP_STYLES[currentEgg.group_name] || GROUP_STYLES.normal).cardBg
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-black text-white">
                        {t('s2.crackGame.eggNumber', {
                          order: currentEgg.egg_order,
                          defaultValue: `Egg #${currentEgg.egg_order}`,
                        })}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${
                          (GROUP_STYLES[currentEgg.group_name] || GROUP_STYLES.normal).pillClass
                        }`}
                      >
                        {t(
                          (GROUP_STYLES[currentEgg.group_name] || GROUP_STYLES.normal).labelKey,
                          {
                            defaultValue: (
                              GROUP_STYLES[currentEgg.group_name] || GROUP_STYLES.normal
                            ).defaultLabel,
                          }
                        )}
                      </span>
                      {currentEgg.is_checkpoint ? (
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-400/55 px-2 py-0.5 text-[10px] font-black text-emerald-200 inline-flex items-center gap-1">
                          <Shield className="w-3 h-3" />
                          <span>
                            {t('s2.crackGame.checkpointLabel', {
                              defaultValue: 'Safety Checkpoint',
                            })}
                          </span>
                        </span>
                      ) : null}
                      {currentEgg.egg_order === 12 ? (
                        <span className="rounded-full bg-amber-400/25 border border-amber-300/70 px-2 py-0.5 text-[10px] font-black text-amber-200 inline-flex items-center gap-1">
                          <Crown className="w-3 h-3" />
                          <span>
                            {t('s2.crackGame.royalEggBadge', { defaultValue: 'Royal Finale' })}
                          </span>
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5 text-xs font-bold" dir="ltr">
                      <span className="text-amber-300">🪙{currentCost.toLocaleString()}</span>
                      <span className="text-white/40">→</span>
                      <span className="text-emerald-300 font-black">
                        🪙{currentWin.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* Attempts Hearts / Pips & Damage Stage */}
                  <div className="text-end shrink-0 space-y-1">
                    <div
                      data-testid="crack-attempts-pips"
                      aria-label={`${currentAttemptsLeft}/${currentMaxAttempts}`}
                      className="flex items-center justify-end gap-0.5"
                    >
                      {Array.from({ length: currentMaxAttempts }, (_, idx) => {
                        const activePip = idx < currentAttemptsLeft;
                        return (
                          <span
                            key={idx}
                            data-pip-active={activePip ? 'true' : 'false'}
                            className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center text-[8px] font-black transition ${
                              activePip
                                ? 'bg-rose-500 border-rose-200 text-white'
                                : 'bg-slate-900/80 border-white/20 text-white/30'
                            }`}
                          >
                            ♥
                          </span>
                        );
                      })}
                    </div>
                    <div className="text-[10px] font-bold text-white/65" dir="ltr">
                      {currentAttemptsLeft}/{currentMaxAttempts}
                    </div>
                  </div>
                </div>

                {currentEgg.egg_order === 12 ? (
                  <div className="rounded-xl bg-amber-400/15 border border-amber-300/45 px-2.5 py-1.5 flex items-center justify-center gap-2 text-[11px] font-black text-amber-100">
                    <GiftAssetThumb
                      src={currentTierGift.icon_url}
                      alt={currentTierGiftName}
                      giftCode={currentTierGift.code}
                      className="w-5 h-5"
                    />
                    <span className="truncate">
                      {t('s2.crackGame.royalGiftBannerHint', {
                        gift: currentTierGiftName,
                        defaultValue: `Crack Egg #12 for 35% chance to win ${currentTierGiftName}!`,
                      })}
                    </span>
                  </div>
                ) : null}

                {/* Clickable Hero Egg + Hammer Arena */}
                <div className="relative flex items-center justify-center py-1">
                  <button
                    type="button"
                    data-testid="crack-egg-hit-btn"
                    disabled={isBusy || insufficientCoins || !user?.id}
                    onClick={() => void handleStrike()}
                    aria-label={t('s2.crackGame.strikeAction', {
                      order: currentEgg.egg_order,
                      defaultValue: `Strike Egg #${currentEgg.egg_order}`,
                    })}
                    className="relative inline-flex items-center justify-center px-6 py-1 rounded-2xl cursor-pointer disabled:cursor-not-allowed transition active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    style={{
                      animation:
                        hammerVisualState === 'impact'
                          ? 'crackArenaImpact 0.25s ease-out'
                          : 'none',
                    }}
                  >
                    <CrackEggSvg
                      group={currentEgg.group_name}
                      crackStage={currentDamageStage}
                      state={eggVisualState}
                      isCheckpoint={currentEgg.is_checkpoint}
                      eggOrder={currentEgg.egg_order}
                      className="w-36 h-44"
                    />
                    <div className="absolute -top-1 end-0 pointer-events-none">
                      <CrackHammerSvg state={hammerVisualState} className="w-20 h-20" />
                    </div>

                    {floatingWin ? (
                      <div
                        key={floatingWin.key}
                        className="absolute inset-0 flex items-center justify-center pointer-events-none z-20"
                      >
                        <div
                          className="rounded-2xl border-2 border-amber-300 bg-slate-950/90 px-3 py-1.5 text-lg font-black text-amber-300 shadow-xl"
                          style={{ animation: 'crackWinFloat 1.5s ease-out forwards' }}
                          dir="ltr"
                        >
                          +🪙{Number(floatingWin.amount || 0).toLocaleString()}
                        </div>
                      </div>
                    ) : null}
                  </button>
                </div>

                {/* Status Toast / Feedback */}
                {statusToast ? (
                  <div
                    data-testid="crack-status-toast"
                    className={`rounded-xl border px-3 py-2 text-center space-y-1 ${
                      statusToast.kind === 'win'
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                        : statusToast.kind === 'checkpoint'
                          ? 'bg-emerald-500/20 border-emerald-300/70 text-emerald-100'
                          : statusToast.kind === 'step_back'
                            ? 'bg-rose-500/20 border-rose-400/60 text-rose-100'
                            : 'bg-amber-500/15 border-amber-400/45 text-amber-100'
                    }`}
                  >
                    {statusToast.kind === 'win' ? (
                      <>
                        <div className="text-xs font-black">
                          🎉{' '}
                          {t('s2.crackGame.eggNumber', {
                            order: statusToast.eggOrder,
                            defaultValue: `Egg #${statusToast.eggOrder}`,
                          })}{' '}
                          <span dir="ltr">
                            +🪙{Number(statusToast.winAmount || 0).toLocaleString()}
                          </span>
                        </div>
                        {statusToast.giftName || statusToast.giftCode ? (
                          <div className="flex items-center justify-center gap-2 pt-0.5">
                            <GiftAssetThumb
                              src={statusToast.giftIcon}
                              alt={statusToast.giftName || ''}
                              giftCode={statusToast.giftCode || ''}
                              className="w-7 h-7"
                            />
                            <span className="text-xs font-black text-amber-200">
                              {t('s2.crackGame.tierGiftWin', {
                                name: statusToast.giftName,
                                defaultValue: `Bonus Bag Gift: ${statusToast.giftName}!`,
                              })}
                            </span>
                          </div>
                        ) : null}
                      </>
                    ) : statusToast.kind === 'checkpoint' ? (
                      <div className="text-xs font-black flex items-center justify-center gap-1.5">
                        <Shield className="w-4 h-4 text-emerald-300 shrink-0" />
                        <span>
                          {t('s2.crackGame.checkpointSaved', {
                            order: statusToast.checkpointFloor,
                            defaultValue: `Safety Shield! Stayed on Egg #${statusToast.checkpointFloor}`,
                          })}
                        </span>
                      </div>
                    ) : statusToast.kind === 'step_back' ? (
                      <div className="text-xs font-black">
                        💥{' '}
                        {t('s2.crackGame.wentBackOneStep', {
                          defaultValue: 'Went back 1 step!',
                        })}
                      </div>
                    ) : statusToast.kind === 'fracture' ? (
                      <div className="text-xs font-bold">
                        💥{' '}
                        {statusToast.attemptsLeft === 1
                          ? t('s2.crackGame.oneAttemptLeft', {
                              count: statusToast.attemptsLeft,
                              defaultValue: '1 attempt left',
                            })
                          : t('s2.crackGame.attemptsLeft', {
                              count: statusToast.attemptsLeft,
                              defaultValue: `${statusToast.attemptsLeft} attempts left`,
                            })}
                      </div>
                    ) : (
                      <div className="text-xs font-bold">
                        {t('s2.crackGame.noLuckThisTime', {
                          defaultValue: 'No luck this time',
                        })}
                      </div>
                    )}
                  </div>
                ) : null}

                {/* Inline Insufficient Coins Notice */}
                {insufficientCoins ? (
                  <div
                    data-testid="crack-insufficient-coins"
                    className="rounded-xl border border-rose-400/50 bg-rose-950/65 px-3 py-1.5 text-center text-xs font-bold text-rose-200"
                  >
                    {t('s2.crackGame.notEnoughCoins', {
                      defaultValue: 'Not enough coins!',
                    })}
                  </div>
                ) : null}

                {/* Primary Strike CTA */}
                <button
                  type="button"
                  data-testid="crack-strike-btn"
                  disabled={isBusy || Boolean(victorySummary) || insufficientCoins || !user?.id}
                  onClick={() => void handleStrike()}
                  className={`w-full rounded-2xl px-3 py-2.5 font-black transition active:scale-[0.98] disabled:opacity-55 disabled:cursor-not-allowed flex flex-col items-center justify-center gap-0.5 ${
                    insufficientCoins
                      ? 'bg-slate-800/95 border border-amber-400/45 text-amber-200'
                      : 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 !text-slate-950 shadow-[0_6px_24px_rgba(251,191,36,0.35)] hover:brightness-105'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1.5 text-sm leading-tight">
                    {striking ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : null}
                    <span>
                      {t('s2.crackGame.strikeAction', {
                        order: currentEgg.egg_order,
                        defaultValue: `Strike Egg #${currentEgg.egg_order}`,
                      })}
                    </span>
                    <span dir="ltr">(🪙{currentCost.toLocaleString()})</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-bold opacity-85">
                    <span>
                      {t('s2.crackGame.prizeTarget', {
                        amount: currentWin.toLocaleString(),
                        defaultValue: `Target: 🪙${currentWin.toLocaleString()}`,
                      })}
                    </span>
                    {currentEgg.egg_order === 12 ? (
                      <span className="rounded-full bg-slate-950/20 border border-slate-950/25 px-1.5 py-0.5 text-[9px] font-black">
                        👑{' '}
                        {t('s2.crackGame.royalGiftChance', {
                          defaultValue: '35% Bag Gift Chance',
                        })}
                      </span>
                    ) : null}
                  </div>
                </button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );

  if (inlineStage || standalone) {
    return stageCard;
  }

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
      onClick={onClose}
    >
      {stageCard}
    </div>
  );
}
