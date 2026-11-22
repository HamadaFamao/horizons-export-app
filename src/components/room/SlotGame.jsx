import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Minimize2, Package, Sparkles, Trophy, Volume2, VolumeX, X, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import SlotGameIcon from '@/components/games/SlotGameIcon';
import SlotReelGrid from '@/components/games/SlotReelGrid';
import SlotSymbolSvg from '@/components/games/SlotSymbolSvg';
import {
  getSlotMuted,
  playAnticipation,
  playBigWin,
  playGiftWin,
  playJackpot,
  playNoWin,
  playReelStop,
  playSmallWin,
  playSpinStart,
  setSlotMuted,
} from '@/components/games/slotSoundEngine';
import {
  SLOT_BET_OPTIONS,
  createDecorativeSlotGrid,
  detectRowMatchLines,
  normalizeSlotSymbol,
  resolveSlotGiftName,
} from '@/lib/slotPolicy';

const BET_AMOUNTS =
  Array.isArray(SLOT_BET_OPTIONS) && SLOT_BET_OPTIONS.length === 4
    ? SLOT_BET_OPTIONS
    : [100, 500, 1000, 5000];

const BET_STYLES = {
  100: {
    labelKey: 's2.slotGame.bet100',
    defaultLabel: '100',
    active: 'from-slate-500 to-slate-700 border-slate-300/60 text-white',
  },
  500: {
    labelKey: 's2.slotGame.bet500',
    defaultLabel: '500',
    active: 'from-emerald-500 to-emerald-700 border-emerald-300/60 text-white',
  },
  1000: {
    labelKey: 's2.slotGame.bet1k',
    defaultLabel: '1K',
    active: 'from-sky-500 to-blue-700 border-sky-300/60 text-white',
  },
  5000: {
    labelKey: 's2.slotGame.bet5k',
    defaultLabel: '5K',
    active: 'from-amber-400 to-orange-600 border-amber-200/75 text-slate-950',
  },
};

const RESULT_META = {
  jackpot: {
    labelKey: 's2.slotGame.resultJackpot',
    defaultLabel: '🏆 JACKPOT!',
    textClass: 'text-amber-200',
    cardClass: 'from-amber-500/25 via-yellow-500/15 to-rose-500/25 border-amber-300/75',
  },
  gift_win: {
    labelKey: 's2.slotGame.resultGiftWin',
    defaultLabel: '🎁 GIFT WIN!',
    textClass: 'text-pink-200',
    cardClass: 'from-pink-500/25 via-fuchsia-500/15 to-purple-500/25 border-pink-400/70',
  },
  big_win: {
    labelKey: 's2.slotGame.resultBigWin',
    defaultLabel: '🔥 BIG WIN!',
    textClass: 'text-emerald-200',
    cardClass: 'from-emerald-500/25 via-teal-500/15 to-cyan-500/25 border-emerald-400/65',
  },
  small_win: {
    labelKey: 's2.slotGame.resultSmallWin',
    defaultLabel: '✨ WIN!',
    textClass: 'text-sky-200',
    cardClass: 'from-sky-500/20 via-indigo-500/15 to-blue-500/20 border-sky-400/60',
  },
  no_win: {
    labelKey: 's2.slotGame.resultNoWin',
    defaultLabel: 'Try Again',
    textClass: 'text-white/75',
    cardClass: 'from-slate-900/80 to-slate-900/60 border-white/15',
  },
};

const FALLBACK_CATALOG_GIFTS = [
  { code: 'slot_lucky_charm', name_en: 'Lucky Charm', icon_url: null, gems_awarded: 1000, min_bet: 100 },
  { code: 'slot_magic_crown', name_en: 'Magic Crown', icon_url: null, gems_awarded: 5000, min_bet: 500 },
  { code: 'slot_diamond_heart', name_en: 'Diamond Heart', icon_url: null, gems_awarded: 25000, min_bet: 1000 },
  { code: 'slot_legendary_trophy', name_en: 'Legendary Trophy', icon_url: null, gems_awarded: 100000, min_bet: 5000 },
];

const MAX_AUTO_SPINS = 10;

function safeDecorativeGrid() {
  if (typeof createDecorativeSlotGrid === 'function') {
    const g = createDecorativeSlotGrid();
    if (Array.isArray(g) && g.length === 4) return g;
  }
  return [
    ['cherry', 'lemon', 'grape', 'star'],
    ['bell', 'diamond', 'trophy', 'cherry'],
    ['star', 'cherry', 'lemon', 'bell'],
    ['grape', 'bell', 'star', 'diamond'],
  ];
}

function buildGridFromResponse(data) {
  if (Array.isArray(data?.grid) && data.grid.length === 4) {
    return data.grid.map((row) =>
      Array.isArray(row) && row.length === 4
        ? row.map((cell) => normalizeSlotSymbol(cell))
        : ['cherry', 'lemon', 'grape', 'star']
    );
  }
  const base = safeDecorativeGrid();
  const r1 = normalizeSlotSymbol(data?.reel1 || 'cherry');
  const r2 = normalizeSlotSymbol(data?.reel2 || 'lemon');
  const r3 = normalizeSlotSymbol(data?.reel3 || 'grape');
  const isFourMatch =
    data?.result_type === 'jackpot' ||
    data?.result_type === 'gift_win' ||
    data?.result_type === 'big_win';
  const r4 = isFourMatch ? r3 : r3 === 'star' ? 'bell' : 'star';
  base[1] = [r1, r2, r3, r4];
  return base;
}

function GiftAssetThumb({ src, alt, className = 'w-10 h-10', fallbackSymbol = 'diamond' }) {
  const [broken, setBroken] = useState(false);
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
  return <SlotSymbolSvg symbol={fallbackSymbol} className={className} />;
}

export default function SlotGame({
  open,
  onClose,
  roomId = null,
  user,
  userCoins = 0,
  inlineStage = true,
  standalone = false,
  minimized = undefined,
  onMinimizeChange,
  soundMutedExternal = undefined,
  onCoinsUpdated,
  onSlotResult,
  instantReveal = false,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';

  const [bet, setBet] = useState(100);
  const [activeTab, setActiveTab] = useState('play');
  const [phase, setPhase] = useState('idle');
  const [spinId, setSpinId] = useState(0);
  const [grid, setGrid] = useState(() => safeDecorativeGrid());
  const [prevGrid, setPrevGrid] = useState(null);
  const [winningLines, setWinningLines] = useState([]);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [turbo, setTurbo] = useState(false);
  const [autoSpinRemaining, setAutoSpinRemaining] = useState(0);
  const [internalMinimized, setInternalMinimized] = useState(false);
  const [muted, setMuted] = useState(() =>
    soundMutedExternal !== undefined ? Boolean(soundMutedExternal) : getSlotMuted()
  );

  const [displayedCoins, setDisplayedCoins] = useState(() => Number(userCoins || 0));
  const [bagItems, setBagItems] = useState([]);
  const [loadingBag, setLoadingBag] = useState(false);
  const [catalogGifts, setCatalogGifts] = useState(FALLBACK_CATALOG_GIFTS);

  const [totalWon, setTotalWon] = useState(0);
  const [totalSpent, setTotalSpent] = useState(0);
  const [spinsCount, setSpinsCount] = useState(0);

  const mountedRef = useRef(true);
  const openRef = useRef(open);
  const phaseRef = useRef(phase);
  const betRef = useRef(bet);
  const coinsRef = useRef(displayedCoins);
  const gridRef = useRef(grid);
  const autoSpinRef = useRef(0);
  const autoTimerRef = useRef(null);
  const reqIdRef = useRef(0);
  const pendingSettlementRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (autoTimerRef.current) clearTimeout(autoTimerRef.current);
    };
  }, []);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    betRef.current = bet;
  }, [bet]);

  useEffect(() => {
    coinsRef.current = displayedCoins;
  }, [displayedCoins]);

  useEffect(() => {
    gridRef.current = grid;
  }, [grid]);

  useEffect(() => {
    setDisplayedCoins(Number(userCoins || 0));
    coinsRef.current = Number(userCoins || 0);
  }, [userCoins]);

  useEffect(() => {
    if (soundMutedExternal !== undefined) {
      const next = Boolean(soundMutedExternal);
      setMuted(next);
      setSlotMuted(next);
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
    setSlotMuted(next);
  };

  const stopAutoSpin = useCallback(() => {
    autoSpinRef.current = 0;
    setAutoSpinRemaining(0);
    if (autoTimerRef.current) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  const loadBag = useCallback(async () => {
    if (!user?.id) return;
    setLoadingBag(true);
    try {
      const res = await supabase.rpc('get_user_bag', { p_user_id: user.id });
      if (!mountedRef.current) return;
      if (res?.data?.success && Array.isArray(res.data.items)) {
        setBagItems(res.data.items);
      }
    } catch {
      // Non-fatal in restricted or partial mock environments
    } finally {
      if (mountedRef.current) setLoadingBag(false);
    }
  }, [user?.id]);

  const loadCatalog = useCallback(async () => {
    try {
      const res = await supabase.rpc('get_slot_catalog');
      if (!mountedRef.current) return;
      if (res?.data?.success && Array.isArray(res.data.gifts) && res.data.gifts.length > 0) {
        setCatalogGifts(res.data.gifts);
      }
    } catch {
      // Keep fallback gift metadata when RPC is unavailable in partial test mocks
    }
  }, []);

  useEffect(() => {
    if (open && user?.id) {
      void loadBag();
      void loadCatalog();
    }
  }, [open, user?.id, loadBag, loadCatalog]);

  useEffect(() => {
    if (!open) {
      reqIdRef.current += 1;
      pendingSettlementRef.current = null;
      stopAutoSpin();
      setPhase('idle');
      setResult(null);
      setWinningLines([]);
      setErrorMsg('');
      setActiveTab('play');
      setInternalMinimized(false);
    }
  }, [open, stopAutoSpin]);

  const executeSpin = useCallback(
    async (chosenBet) => {
      if (!user?.id) return;
      if (phaseRef.current === 'pending' || phaseRef.current === 'decelerating') return;

      const currentCoins = Number(coinsRef.current || 0);
      if (currentCoins < chosenBet) {
        stopAutoSpin();
        setErrorMsg(
          t('s2.slotGame.notEnoughCoins', {
            defaultValue: 'Not enough coins for this bet.',
          })
        );
        return;
      }

      if (autoTimerRef.current) {
        clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }

      const myReqId = ++reqIdRef.current;
      const startCoins = currentCoins;

      setErrorMsg('');
      setResult(null);
      setWinningLines([]);
      setPrevGrid(gridRef.current);
      setSpinId((s) => s + 1);
      setPhase('pending');
      phaseRef.current = 'pending';
      setDisplayedCoins(Math.max(0, startCoins - chosenBet));
      coinsRef.current = Math.max(0, startCoins - chosenBet);
      playSpinStart();

      try {
        const res = await supabase.rpc('play_slot_spin', {
          p_user_id: user.id,
          p_room_id: roomId || null,
          p_bet_amount: chosenBet,
        });

        if (!mountedRef.current || !openRef.current || reqIdRef.current !== myReqId) return;

        const data = res?.data;
        const rpcErr = res?.error;
        if (rpcErr) throw rpcErr;
        if (!data?.success) {
          throw new Error(
            data?.error ||
              t('s2.slotGame.errorSpinFailed', {
                defaultValue: 'Spin failed. Please try again.',
              })
          );
        }

        const nextGrid = buildGridFromResponse(data);
        const nextLines = Array.isArray(data.winning_lines)
          ? data.winning_lines
          : data.result_type !== 'no_win' && typeof detectRowMatchLines === 'function'
            ? detectRowMatchLines(nextGrid)
            : [];

        pendingSettlementRef.current = {
          reqId: myReqId,
          data,
          bet: chosenBet,
          startCoins,
          nextLines,
        };

        setGrid(nextGrid);
        setWinningLines(nextLines);
        setResult(data);
        setPhase('decelerating');
        phaseRef.current = 'decelerating';
      } catch (err) {
        if (!mountedRef.current || reqIdRef.current !== myReqId) return;
        pendingSettlementRef.current = null;
        stopAutoSpin();
        setDisplayedCoins(startCoins);
        coinsRef.current = startCoins;
        setPhase('idle');
        phaseRef.current = 'idle';
        setErrorMsg(
          err?.message ||
            t('s2.slotGame.errorSpinFailed', {
              defaultValue: 'Spin failed. Please try again.',
            })
        );
      }
    },
    [roomId, stopAutoSpin, t, user?.id]
  );

  const handleColumnStop = useCallback((col, meta) => {
    playReelStop(col);
    if (col === 2 && meta?.anticipation) {
      playAnticipation();
    }
  }, []);

  const handleAllStopped = useCallback(() => {
    if (!mountedRef.current) return;
    const pending = pendingSettlementRef.current;
    pendingSettlementRef.current = null;

    setPhase('settled');
    phaseRef.current = 'settled';

    if (!pending?.data) return;

    const { data, bet: activeBet, startCoins, nextLines } = pending;
    const coinsWon = Number(data.coins_won || 0);
    const finalCoins =
      data.wallet_coins !== undefined && data.wallet_coins !== null
        ? Number(data.wallet_coins)
        : Math.max(0, startCoins - activeBet + coinsWon);

    setDisplayedCoins(finalCoins);
    coinsRef.current = finalCoins;
    setSpinsCount((n) => n + 1);
    setTotalSpent((s) => s + activeBet);
    if (coinsWon > 0) setTotalWon((w) => w + coinsWon);

    if (data.result_type === 'jackpot') playJackpot();
    else if (data.result_type === 'gift_win') playGiftWin();
    else if (data.result_type === 'big_win') playBigWin();
    else if (data.result_type === 'small_win') playSmallWin();
    else playNoWin();

    onCoinsUpdated?.();
    if (data.gift_id) {
      void loadBag();
    }

    const resolvedGiftName =
      data.gift_code || data.gift_name
        ? resolveSlotGiftName(t, data.gift_code, data.gift_name)
        : null;

    if (data.result_type !== 'no_win' && (coinsWon > 0 || Boolean(data.gift_id))) {
      onSlotResult?.({
        spinId: data.spin_id,
        resultType: data.result_type,
        coinsWon,
        betAmount: activeBet,
        giftId: data.gift_id || null,
        giftCode: data.gift_code || null,
        giftName: resolvedGiftName,
        giftIcon: data.gift_icon || null,
        giftGems: Number(data.gift_gems || 0),
        winningLines: nextLines || [],
      });
    }

    if (autoSpinRef.current > 0) {
      const hitHighTier =
        data.result_type === 'gift_win' || data.result_type === 'jackpot';
      const nextRemaining = autoSpinRef.current - 1;
      if (hitHighTier || nextRemaining <= 0 || finalCoins < betRef.current) {
        stopAutoSpin();
      } else {
        autoSpinRef.current = nextRemaining;
        setAutoSpinRemaining(nextRemaining);
        autoTimerRef.current = setTimeout(() => {
          if (mountedRef.current && openRef.current && autoSpinRef.current > 0) {
            void executeSpin(betRef.current);
          }
        }, instantReveal ? 10 : 420);
      }
    }
  }, [executeSpin, instantReveal, loadBag, onCoinsUpdated, onSlotResult, stopAutoSpin, t]);

  const handleAutoSpinToggle = () => {
    if (autoSpinRef.current > 0) {
      stopAutoSpin();
      return;
    }
    if (!user?.id) return;
    if (Number(coinsRef.current || 0) < bet) {
      setErrorMsg(
        t('s2.slotGame.notEnoughCoins', {
          defaultValue: 'Not enough coins for this bet.',
        })
      );
      return;
    }
    autoSpinRef.current = MAX_AUTO_SPINS;
    setAutoSpinRemaining(MAX_AUTO_SPINS);
    if (phase === 'idle' || phase === 'settled') {
      void executeSpin(bet);
    }
  };

  const totalBagItems = useMemo(
    () => bagItems.reduce((sum, item) => sum + Number(item?.quantity || 0), 0),
    [bagItems]
  );

  if (!open) return null;

  const isSpinning = phase === 'pending' || phase === 'decelerating';
  const netCoins = totalWon - totalSpent;
  const resultCfg = result ? RESULT_META[result.result_type] || RESULT_META.no_win : null;
  const resultGiftName = result && (result.gift_code || result.gift_name)
    ? resolveSlotGiftName(t, result.gift_code, result.gift_name)
    : '';

  // Minimized compact Voice Room floating pill
  if (inlineStage && !standalone && effectiveMinimized) {
    return (
      <button
        type="button"
        data-testid="slot-minimized-pill"
        dir={isRtl ? 'rtl' : 'ltr'}
        aria-label={t('s2.slotGame.restore', { defaultValue: 'Restore' })}
        onClick={() => handleSetMinimized(false)}
        className="fixed end-3 top-[220px] sm:top-[234px] z-[75] flex items-center gap-2 rounded-full bg-slate-950/90 border border-amber-400/55 px-3 py-1.5 shadow-xl transition hover:border-amber-300 touch-manipulation max-w-[calc(100vw-1.5rem)]"
      >
        <SlotGameIcon className="w-6 h-6" live={isSpinning} />
        <div className="min-w-0 text-start">
          <div className="text-[11px] font-black text-amber-200 leading-tight truncate">
            {t('s2.slotGame.title', { defaultValue: 'Lucky Slots' })}
          </div>
          <div className="text-[10px] font-bold text-white/80 leading-tight" dir="ltr">
            🪙 {displayedCoins.toLocaleString()}
          </div>
        </div>
      </button>
    );
  }

  const stageShellClass = standalone
    ? 'w-full max-w-[450px] mx-auto rounded-3xl bg-slate-950/85 border border-amber-400/40 shadow-2xl flex flex-col overflow-x-hidden'
    : inlineStage
      ? 'pointer-events-auto fixed inset-x-0 bottom-[4.75rem] sm:bottom-auto sm:top-[84px] mx-auto z-[75] w-[calc(100%-1rem)] max-w-[400px] max-h-[calc(100dvh-10.75rem)] sm:max-h-[calc(100dvh-6.25rem)] rounded-3xl bg-slate-950/[0.72] border border-amber-400/45 shadow-2xl flex flex-col overflow-hidden'
      : 'relative w-full max-w-[450px] mx-auto max-h-[90dvh] rounded-3xl bg-slate-950/90 border border-amber-400/40 shadow-2xl flex flex-col overflow-hidden';

  const stageCard = (
    <div
      data-testid="slot-game-stage"
      dir={isRtl ? 'rtl' : 'ltr'}
      className={stageShellClass}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="shrink-0 px-3 py-2.5 flex items-center justify-between gap-2 border-b border-amber-300/20 bg-slate-950/60">
        <div className="flex items-center gap-2 min-w-0">
          <SlotGameIcon className="w-8 h-8" live={isSpinning} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-black text-sm text-white truncate leading-tight">
                {t('s2.slotGame.title', { defaultValue: 'Lucky Slots' })}
              </span>
              <span
                className="shrink-0 rounded-full bg-amber-400/20 border border-amber-300/40 px-1.5 py-0.5 text-[9px] font-black text-amber-200"
                dir="ltr"
              >
                {t('s2.slotGame.soloBadge', { defaultValue: 'Solo 4×4' })}
              </span>
            </div>
            <div className="text-[10px] font-semibold text-white/70 truncate leading-tight">
              {t('s2.slotGame.subtitle', {
                defaultValue: 'Spin the 4×4 luxury reels & win coins or exclusive Bag gifts!',
              })}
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
            data-testid="slot-mute-btn"
            aria-pressed={muted}
            onClick={toggleMute}
            aria-label={
              muted
                ? t('s2.slotGame.unmuteSound', { defaultValue: 'Unmute audio' })
                : t('s2.slotGame.muteSound', { defaultValue: 'Mute audio' })
            }
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white/85 flex items-center justify-center transition touch-manipulation shrink-0"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {inlineStage && !standalone ? (
            <button
              type="button"
              data-testid="slot-minimize-btn"
              onClick={() => handleSetMinimized(true)}
              aria-label={t('s2.slotGame.minimize', { defaultValue: 'Minimize' })}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white/85 flex items-center justify-center transition touch-manipulation shrink-0"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          ) : null}

          {!standalone && typeof onClose === 'function' ? (
            <button
              type="button"
              data-testid="slot-close-btn"
              onClick={onClose}
              aria-label={t('s2.slotGame.close', { defaultValue: 'Close' })}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500/30 border border-white/15 text-white/85 hover:text-rose-100 flex items-center justify-center transition touch-manipulation shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Compact 3-Tab Switcher */}
      <div className="shrink-0 px-3 pt-2 pb-1.5 border-b border-white/10 bg-slate-950/45">
        <div className="flex items-center gap-1 rounded-xl bg-white/5 p-1 border border-white/10">
          <button
            type="button"
            data-testid="slot-tab-play"
            aria-pressed={activeTab === 'play'}
            onClick={() => setActiveTab('play')}
            className={`flex-1 min-w-0 py-1.5 px-1.5 rounded-lg text-[11px] sm:text-xs font-black transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
              activeTab === 'play'
                ? 'bg-amber-400 !text-slate-950 shadow'
                : 'text-white/75 hover:text-white hover:bg-white/5'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{t('s2.slotGame.tabPlay', { defaultValue: 'Play' })}</span>
          </button>

          <button
            type="button"
            data-testid="slot-tab-paytable"
            aria-pressed={activeTab === 'paytable'}
            onClick={() => setActiveTab('paytable')}
            className={`flex-[1.2] min-w-0 py-1.5 px-1.5 rounded-lg text-[11px] sm:text-xs font-black transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
              activeTab === 'paytable'
                ? 'bg-amber-400 !text-slate-950 shadow'
                : 'text-white/75 hover:text-white hover:bg-white/5'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 shrink-0" />
            <span>
              {t('s2.slotGame.tabPayTable', { defaultValue: 'Pay Table' })}
            </span>
          </button>

          <button
            type="button"
            data-testid="slot-tab-bag"
            aria-pressed={activeTab === 'bag'}
            onClick={() => setActiveTab('bag')}
            className={`relative flex-[1.25] min-w-0 py-1.5 px-1.5 rounded-lg text-[11px] sm:text-xs font-black transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
              activeTab === 'bag'
                ? 'bg-amber-400 !text-slate-950 shadow'
                : 'text-white/75 hover:text-white hover:bg-white/5'
            }`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span>
              {t('s2.slotGame.tabBag', { defaultValue: 'Gift Bag' })}
            </span>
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

      {/* Inline Error Alert (never window.alert) */}
      {errorMsg ? (
        <div
          role="alert"
          data-testid="slot-error-banner"
          className="mx-3 mt-2 rounded-xl border border-rose-400/55 bg-rose-950/90 px-3 py-1.5 text-xs font-semibold text-rose-100 flex items-center justify-between gap-2 shrink-0"
        >
          <span className="min-w-0 break-words">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            aria-label={t('s2.slotGame.close', { defaultValue: 'Close' })}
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
        {activeTab === 'bag' ? (
          <div data-testid="slot-bag-view" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-white font-black text-sm">
                <Package className="w-4 h-4 text-purple-300" />
                <span>{t('s2.slotGame.myGiftBag', { defaultValue: 'My Gift Bag' })}</span>
              </div>
              <span className="text-xs font-bold text-white/60">
                {t('s2.slotGame.bagItemsCount', {
                  count: totalBagItems,
                  defaultValue: `(${totalBagItems} items)`,
                })}
              </span>
            </div>

            {loadingBag ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="w-6 h-6 animate-spin text-amber-300" />
              </div>
            ) : bagItems.length === 0 ? (
              <div className="rounded-2xl bg-white/5 border border-white/10 p-6 text-center space-y-2">
                <div className="flex justify-center">
                  <SlotSymbolSvg symbol="diamond" className="w-12 h-12" />
                </div>
                <div className="text-sm font-bold text-white/75">
                  {t('s2.slotGame.noGiftsYet', { defaultValue: 'No gifts yet' })}
                </div>
                <div className="text-xs text-white/50">
                  {t('s2.slotGame.winGiftsHint', {
                    defaultValue: 'Hit 4 Diamonds or 4 Trophies in a row to win Bag gifts!',
                  })}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {bagItems.map((item) => {
                  const giftCode = item.gift_code || item.code || '';
                  const giftDisplayName = resolveSlotGiftName(t, giftCode, item.gift_name);
                  const qty = Number(item.quantity || 0);
                  return (
                    <div
                      key={item.id || `${giftCode}-${giftDisplayName}`}
                      className="relative rounded-2xl bg-slate-900/75 border border-white/15 p-3 flex flex-col items-center gap-1.5 text-center"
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
                        alt={giftDisplayName}
                        className="w-12 h-12"
                        fallbackSymbol={giftCode === 'slot_legendary_trophy' ? 'trophy' : 'diamond'}
                      />
                      <div className="text-white text-xs font-bold line-clamp-1">
                        {giftDisplayName}
                      </div>
                      <div
                        className="flex items-center gap-1 text-purple-300 text-[11px] font-bold"
                        dir="ltr"
                      >
                        <span>💎</span>
                        <span>
                          {t('s2.slotGame.gemsCount', {
                            count: Number(item.gems_awarded || 0),
                            defaultValue: `${Number(item.gems_awarded || 0)} gems`,
                          })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'paytable' ? (
          <div data-testid="slot-paytable-view" className="space-y-3">
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-xs font-bold text-amber-200 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
              <span>
                {t('s2.slotGame.paylinesRule', {
                  defaultValue: '4 horizontal paylines across the 4×4 reels',
                })}
              </span>
            </div>

            {/* 4 Combo Rows */}
            <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-3 space-y-2">
              {[
                {
                  symbols: ['trophy', 'trophy', 'trophy', 'trophy'],
                  label: t('s2.slotGame.payJackpotLabel', { defaultValue: 'JACKPOT' }),
                  reward: t('s2.slotGame.payJackpotReward', {
                    defaultValue: '10× Bet + Tier Bag Gift',
                  }),
                  color: 'text-amber-300',
                },
                {
                  symbols: ['diamond', 'diamond', 'diamond', 'diamond'],
                  label: t('s2.slotGame.payGiftWinLabel', { defaultValue: 'GIFT WIN' }),
                  reward: t('s2.slotGame.payGiftWinReward', {
                    defaultValue: 'Exclusive Bag Gift',
                  }),
                  color: 'text-pink-300',
                },
                {
                  symbols: ['bell', 'bell', 'bell', 'bell'],
                  label: `${t('s2.slotGame.payBigWinLabel', { defaultValue: 'BIG WIN' })} (${t(
                    's2.slotGame.payFourSameCombo',
                    { defaultValue: '4× Same' }
                  )})`,
                  reward: t('s2.slotGame.payBigWinReward', { defaultValue: '5× Bet' }),
                  color: 'text-emerald-300',
                },
                {
                  symbols: ['cherry', 'cherry', 'cherry', null],
                  label: `${t('s2.slotGame.payWinLabel', { defaultValue: 'WIN' })} (${t(
                    's2.slotGame.payThreeRowCombo',
                    { defaultValue: '3× In Row' }
                  )})`,
                  reward: t('s2.slotGame.payWinReward', { defaultValue: '2× Bet' }),
                  color: 'text-sky-300',
                },
              ].map((row, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-xl bg-white/5 px-2.5 py-2 border border-white/5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex items-center gap-0.5 shrink-0" dir="ltr">
                      {row.symbols.map((sym, sIdx) =>
                        sym ? (
                          <SlotSymbolSvg key={sIdx} symbol={sym} className="w-[18px] h-[18px]" />
                        ) : (
                          <span
                            key={sIdx}
                            className="w-[18px] h-[18px] rounded-md border border-dashed border-white/20 flex items-center justify-center text-[9px] font-black text-white/35"
                          >
                            *
                          </span>
                        )
                      )}
                    </div>
                    <span className={`text-xs font-black whitespace-nowrap ${row.color}`}>
                      {row.label}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-white/85 ms-auto text-end">
                    {row.reward}
                  </span>
                </div>
              ))}
            </div>

            {/* Exclusive Bag Gifts */}
            <div className="space-y-2">
              <div className="text-xs font-black uppercase tracking-wider text-white/65 px-0.5">
                {t('s2.slotGame.exclusiveGiftsTitle', { defaultValue: 'Exclusive Bag Gifts' })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {catalogGifts.map((gift) => {
                  const giftName = resolveSlotGiftName(t, gift.code, gift.name_en || gift.name);
                  const minBet = Number(gift.min_bet || 100);
                  const gems = Number(gift.gems_awarded || 0);
                  return (
                    <div
                      key={gift.code || giftName}
                      className="rounded-2xl bg-slate-900/75 border border-white/10 p-2 flex items-center gap-2 min-w-0"
                    >
                      <GiftAssetThumb
                        src={gift.icon_url}
                        alt={giftName}
                        className="w-9 h-9"
                        fallbackSymbol={
                          gift.code === 'slot_legendary_trophy' ? 'trophy' : 'diamond'
                        }
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-black text-white leading-tight">{giftName}</div>
                        <div className="text-[10px] font-bold text-amber-300/90 leading-snug">
                          {t('s2.slotGame.betTierHint', {
                            amount: minBet.toLocaleString(),
                            defaultValue: `Unlocked from 🪙 ${minBet.toLocaleString()}+`,
                          })}
                        </div>
                        <div className="text-[10px] font-bold text-purple-300" dir="ltr">
                          💎 {gems.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Compact Session Stats */}
            {spinsCount > 0 ? (
              <div className="grid grid-cols-4 gap-1 rounded-xl bg-white/5 border border-white/10 px-2.5 py-1.5 text-[11px]">
                <div className="text-center">
                  <div className="text-white/50 text-[10px]">
                    {t('s2.slotGame.statSpins', { defaultValue: 'Spins' })}
                  </div>
                  <div className="font-black text-white" dir="ltr">
                    {spinsCount}
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-white/50 text-[10px]">
                    {t('s2.slotGame.statSpent', { defaultValue: 'Spent' })}
                  </div>
                  <div className="font-black text-rose-300" dir="ltr">
                    🪙 {totalSpent.toLocaleString()}
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-white/50 text-[10px]">
                    {t('s2.slotGame.statWon', { defaultValue: 'Won' })}
                  </div>
                  <div className="font-black text-emerald-300" dir="ltr">
                    🪙 {totalWon.toLocaleString()}
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-white/50 text-[10px]">
                    {t('s2.slotGame.statNet', { defaultValue: 'Net' })}
                  </div>
                  <div
                    className={`font-black ${
                      netCoins >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                    dir="ltr"
                  >
                    {netCoins >= 0 ? '+' : ''}
                    {netCoins.toLocaleString()}
                  </div>
                </div>
              </div>
            ) : null}

            {/* 4x4 Slot Cabinet Centerpiece */}
            <SlotReelGrid
              grid={grid}
              prevGrid={prevGrid}
              winningLines={winningLines}
              phase={phase}
              spinId={spinId}
              turbo={turbo}
              instantReveal={instantReveal}
              onColumnStop={handleColumnStop}
              onAllStopped={handleAllStopped}
            />

            {/* Settled Result Banner */}
            {phase === 'settled' && result && resultCfg ? (
              <div
                data-testid="slot-result-banner"
                className={`rounded-2xl border bg-gradient-to-r px-3 py-2.5 text-center space-y-1.5 ${resultCfg.cardClass}`}
              >
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className={`text-base font-black ${resultCfg.textClass}`}>
                    {t(resultCfg.labelKey, { defaultValue: resultCfg.defaultLabel })}
                  </span>
                  {Number(result.coins_won || 0) > 0 ? (
                    <span
                      className="rounded-full bg-amber-400/20 border border-amber-300/50 px-2.5 py-0.5 text-xs font-black text-amber-200"
                      dir="ltr"
                    >
                      + 🪙 {Number(result.coins_won).toLocaleString()}
                    </span>
                  ) : null}
                </div>

                {winningLines.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    <span className="text-[11px] font-bold text-amber-200/90">
                      {winningLines.length === 1
                        ? t('s2.slotGame.winningLinesCount', {
                            count: 1,
                            defaultValue: '1 winning line',
                          })
                        : t('s2.slotGame.winningLinesCountPlural', {
                            count: winningLines.length,
                            defaultValue: `${winningLines.length} winning lines`,
                          })}
                    </span>
                    {winningLines.map((line, i) => (
                      <span
                        key={`${line.line_index}-${i}`}
                        className="rounded-full bg-amber-400/20 border border-amber-300/40 px-2 py-0.5 text-[10px] font-black text-amber-100"
                      >
                        {t('s2.slotGame.rowLabel', {
                          row: Number(line.line_index ?? 0) + 1,
                          defaultValue: `Row ${Number(line.line_index ?? 0) + 1}`,
                        })}
                      </span>
                    ))}
                  </div>
                ) : null}

                {result.gift_id || result.gift_code || result.gift_name ? (
                  <div className="flex items-center justify-center gap-2 pt-0.5">
                    <GiftAssetThumb
                      src={result.gift_icon}
                      alt={resultGiftName}
                      className="w-10 h-10"
                      fallbackSymbol={
                        result.result_type === 'jackpot' ? 'trophy' : 'diamond'
                      }
                    />
                    <div className="text-start">
                      <div className="text-xs font-black text-white">
                        {t('s2.slotGame.giftAddedToBag', {
                          giftName: resultGiftName,
                          defaultValue: `${resultGiftName} added to your Bag!`,
                        })}
                      </div>
                      {Number(result.gift_gems || 0) > 0 ? (
                        <div className="text-[11px] font-bold text-purple-200" dir="ltr">
                          💎 {Number(result.gift_gems)}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : result.result_type === 'no_win' ? (
                  <div className="text-xs font-medium text-white/55">
                    {t('s2.slotGame.betterLuckNextTime', {
                      defaultValue: 'Better luck next time!',
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 4 Bet Chips */}
            <div className="grid grid-cols-4 gap-1.5">
              {BET_AMOUNTS.map((amount) => {
                const style = BET_STYLES[amount] || BET_STYLES[100];
                const isSelected = bet === amount;
                return (
                  <button
                    key={amount}
                    type="button"
                    data-testid={`slot-bet-${amount}`}
                    aria-pressed={isSelected}
                    disabled={isSpinning}
                    onClick={() => {
                      setBet(amount);
                      setErrorMsg('');
                    }}
                    className={`py-2 px-1 rounded-xl font-black text-xs transition border touch-manipulation disabled:opacity-55 ${
                      isSelected
                        ? `bg-gradient-to-b ${style.active} shadow-lg`
                        : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/75'
                    }`}
                    dir="ltr"
                  >
                    🪙 {t(style.labelKey, { defaultValue: style.defaultLabel })}
                  </button>
                );
              })}
            </div>

            {/* Action Row: Turbo + SPIN + Auto-Spin */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="slot-turbo-btn"
                aria-pressed={turbo}
                onClick={() => setTurbo((v) => !v)}
                className={`h-11 px-2.5 rounded-2xl border text-[11px] font-black flex items-center justify-center gap-1 transition touch-manipulation shrink-0 ${
                  turbo
                    ? 'bg-cyan-500/25 border-cyan-300/70 text-cyan-200'
                    : 'bg-white/5 hover:bg-white/10 border-white/15 text-white/75'
                }`}
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>{t('s2.slotGame.turboMode', { defaultValue: 'Turbo' })}</span>
              </button>

              <button
                type="button"
                data-testid="slot-spin-btn"
                disabled={isSpinning || !user?.id}
                onClick={() => void executeSpin(bet)}
                className={`flex-1 h-11 px-3 rounded-2xl font-black text-sm transition-transform active:scale-[0.98] disabled:opacity-55 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 touch-manipulation ${
                  displayedCoins < bet
                    ? 'bg-slate-800/95 border border-amber-400/45 text-amber-200'
                    : 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 !text-slate-950 shadow-[0_6px_24px_rgba(251,191,36,0.35)] hover:brightness-105'
                }`}
              >
                {isSpinning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{t('s2.slotGame.spinning', { defaultValue: 'Spinning...' })}</span>
                  </>
                ) : (
                  <span className="truncate">
                    {t('s2.slotGame.spinButton', {
                      amount: bet.toLocaleString(),
                      defaultValue: `SPIN (🪙 ${bet.toLocaleString()})`,
                    })}
                  </span>
                )}
              </button>

              <button
                type="button"
                data-testid="slot-autospin-btn"
                aria-pressed={autoSpinRemaining > 0}
                onClick={handleAutoSpinToggle}
                className={`h-11 px-2.5 rounded-2xl border text-[11px] font-black flex items-center justify-center gap-1 transition touch-manipulation shrink-0 ${
                  autoSpinRemaining > 0
                    ? 'bg-rose-500/25 border-rose-300/70 text-rose-100'
                    : 'bg-white/5 hover:bg-white/10 border-white/15 text-white/75'
                }`}
              >
                <span>
                  {autoSpinRemaining > 0
                    ? `${t('s2.slotGame.stopAutoSpin', { defaultValue: 'Stop Auto' })} (${autoSpinRemaining})`
                    : t('s2.slotGame.autoSpinOff', { defaultValue: 'Auto' })}
                </span>
              </button>
            </div>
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
