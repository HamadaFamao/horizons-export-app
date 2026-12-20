import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Coins, EyeOff, Sparkles } from 'lucide-react';
import {
  buildCoinDropGiftPresentation,
  formatDropCountdown,
  getCoinDropRemainingSeconds,
  getCoinDropTierMeta,
  resolveActiveRainDrop,
} from '@/lib/coinDropService';

const GiftPresentation = lazy(() => import('@/components/gifts/GiftPresentation'));

function seededValue(seed, idx) {
  const x = Math.sin((seed + 1) * 997 + (idx + 1) * 131) * 10000;
  return x - Math.floor(x);
}

const ROTATE_INTERVAL_MS = 4500;

export default function CoinDropOverlay({
  drops = [],
  drop = null,
  surface = 'room',
  userId,
  nowMs = Date.now(),
  claiming = false,
  claimingDropId = null,
  hiddenRainDropIds = null,
  tierConfigs = null,
  onClaim,
  onOpenDetails,
  onDismissRain,
  onDismiss,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');

  const activeDrops = useMemo(() => {
    if (Array.isArray(drops) && drops.length > 0) return drops;
    return drop ? [drop] : [];
  }, [drops, drop]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [poppedIds, setPoppedIds] = useState({});
  const [activeHeroDrop, setActiveHeroDrop] = useState(null);
  const playedHeroIdsRef = useRef(new Set());
  const heroQueueRef = useRef([]);
  const heroTimerRef = useRef(null);

  // Clamp rotation index if list shrinks
  useEffect(() => {
    if (activeDrops.length === 0) {
      setActiveIndex(0);
      return;
    }
    setActiveIndex((prev) => (prev >= activeDrops.length ? 0 : prev));
  }, [activeDrops.length]);

  // Smooth auto-rotation when multiple drops are active simultaneously
  useEffect(() => {
    if (activeDrops.length <= 1) return undefined;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % activeDrops.length);
    }, ROTATE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [activeDrops.length]);

  // Queue each new active drop's launch hero animation once per drop ID
  useEffect(() => {
    if (activeDrops.length === 0) return;
    for (const d of activeDrops) {
      if (d?.id && !playedHeroIdsRef.current.has(d.id)) {
        playedHeroIdsRef.current.add(d.id);
        heroQueueRef.current.push(d);
      }
    }
    if (!activeHeroDrop && heroQueueRef.current.length > 0) {
      setActiveHeroDrop(heroQueueRef.current.shift());
    }
  }, [activeDrops, activeHeroDrop]);

  // Advance built-in SVG hero timer (custom video/Lottie clears via GiftPresentation onComplete)
  useEffect(() => {
    if (!activeHeroDrop) return undefined;
    const hMeta = getCoinDropTierMeta(activeHeroDrop.tier, isAr, tierConfigs);
    if (hMeta.hasCustomAnimation) return undefined;

    if (heroTimerRef.current) clearTimeout(heroTimerRef.current);
    const ms = Math.max(2000, Number(hMeta.animationDurationMs) || 5000);
    heroTimerRef.current = setTimeout(() => {
      setActiveHeroDrop(null);
    }, ms);
    return () => {
      if (heroTimerRef.current) clearTimeout(heroTimerRef.current);
    };
  }, [activeHeroDrop, isAr, tierConfigs]);

  const safeIndex = activeDrops.length > 0 ? activeIndex % activeDrops.length : 0;
  const currentDrop = activeDrops[safeIndex] || null;
  const effectiveClaimingId = claimingDropId || (claiming ? currentDrop?.id : null);

  const rainTargetDrop = useMemo(
    () =>
      resolveActiveRainDrop(
        activeDrops,
        currentDrop?.id || null,
        userId,
        nowMs,
        hiddenRainDropIds
      ),
    [activeDrops, currentDrop?.id, userId, nowMs, hiddenRainDropIds]
  );

  // Reset popped coins when rain target switches to a different drop
  useEffect(() => {
    setPoppedIds({});
  }, [rainTargetDrop?.id]);

  const rainMeta = useMemo(
    () => (rainTargetDrop ? getCoinDropTierMeta(rainTargetDrop.tier, isAr, tierConfigs) : null),
    [rainTargetDrop, isAr, tierConfigs]
  );

  const coins = useMemo(() => {
    if (!rainTargetDrop?.id || !rainMeta) return [];
    const seed = Array.from(String(rainTargetDrop.id)).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    return Array.from({ length: rainMeta.coinCount }, (_, idx) => {
      const left = 6 + Math.round(seededValue(seed, idx * 3) * 84);
      const duration = Number((3.4 + seededValue(seed, idx * 3 + 2) * 2.1).toFixed(2));
      // Negative staggered delay ensures late joiners immediately see coins raining across the full screen
      const negativeDelay = -(seededValue(seed, idx * 3 + 1) * duration).toFixed(2);
      const size = 34 + Math.round(seededValue(seed, idx * 5 + 7) * 16);
      return { id: `${rainTargetDrop.id}-${idx}`, left, negativeDelay, duration, size };
    });
  }, [rainTargetDrop?.id, rainMeta]);

  if (!currentDrop && !activeHeroDrop && !rainTargetDrop) return null;

  const currentMeta = currentDrop
    ? getCoinDropTierMeta(currentDrop.tier, isAr, tierConfigs)
    : null;
  const secondsLeft = currentDrop ? getCoinDropRemainingSeconds(currentDrop, nowMs) : 0;
  const total = Math.max(1, Number(currentDrop?.total_coins || 0));
  const remaining = Math.max(0, Number(currentDrop?.remaining_coins || 0));
  const claimedCoins = Math.max(0, total - remaining);
  const progressPct = Math.min(100, Math.round((claimedCoins / total) * 100));
  const isSender = Boolean(userId && currentDrop?.sender_id === userId);
  const alreadyClaimed = Boolean(
    currentDrop?.my_claim_coins && !currentDrop?.my_claim_is_refund
  );
  const isClaimingCurrent = Boolean(currentDrop && effectiveClaimingId === currentDrop.id);
  const isClaimingRain = Boolean(rainTargetDrop && effectiveClaimingId === rainTargetDrop.id);

  const heroMeta = activeHeroDrop
    ? getCoinDropTierMeta(activeHeroDrop.tier, isAr, tierConfigs)
    : null;
  const heroGiftSpec =
    activeHeroDrop && heroMeta?.hasCustomAnimation
      ? buildCoinDropGiftPresentation(heroMeta, activeHeroDrop)
      : null;

  const handleCoinTap = (coinId) => {
    if (!rainTargetDrop) return;
    if (isClaimingRain) return;
    setPoppedIds((prev) => ({ ...prev, [coinId]: true }));
    void onClaim?.(rainTargetDrop.id);
  };

  const handlePrev = () => {
    if (activeDrops.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + activeDrops.length) % activeDrops.length);
  };

  const handleNext = () => {
    if (activeDrops.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % activeDrops.length);
  };

  const handleHideRain = () => {
    const targetId = rainTargetDrop?.id || currentDrop?.id;
    if (onDismissRain) {
      onDismissRain(targetId);
    } else if (onDismiss) {
      onDismiss(targetId);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="coin-drop-overlay"
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
    >
      <style>{`
        @keyframes coinDropFall {
          0% { transform: translateY(-72px) rotate(0deg) scale(0.92); opacity: 0.95; }
          10% { opacity: 1; }
          90% { opacity: 1; }
          100% { transform: translateY(105vh) rotate(540deg) scale(1); opacity: 0.85; }
        }
        @keyframes coinHeroChest {
          0% { transform: translate(-50%, -40px) scale(0.4); opacity: 0; }
          20% { transform: translate(-50%, 10px) scale(1.08); opacity: 1; }
          80% { transform: translate(-50%, 10px) scale(1); opacity: 1; }
          100% { transform: translate(-50%, -24px) scale(0.85); opacity: 0; }
        }
        @keyframes coinHeroFly {
          0% { transform: translateX(-35vw) translateY(0px) scale(0.85); opacity: 0; }
          12% { opacity: 1; }
          50% { transform: translateX(35vw) translateY(-10px) scale(1.05); opacity: 1; }
          88% { opacity: 1; }
          100% { transform: translateX(110vw) translateY(10px) scale(0.9); opacity: 0; }
        }
        @keyframes coinDropStripIn {
          0% { opacity: 0; transform: translateY(-10px) scale(0.97); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      {/* Single Unified Rotating Top-of-Room/Broadcast Coin Drop Strip */}
      {currentDrop && currentMeta && (
        <div
          data-testid="coin-drop-top-ticker"
          className="pointer-events-auto fixed top-14 sm:top-16 inset-x-2.5 sm:inset-x-3 mx-auto max-w-md z-[72]"
        >
          <div
            key={currentDrop.id}
            style={{ animation: 'coinDropStripIn 320ms cubic-bezier(0.22, 1, 0.36, 1) both' }}
            className={`rounded-2xl border px-3 py-2 text-white shadow-2xl backdrop-blur-md ${currentMeta.surfaceClass}`}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenDetails?.(currentDrop.id)}
                className="flex items-center gap-2 min-w-0 flex-1 text-start"
              >
                <img
                  src={currentMeta.assetUrl}
                  alt={currentMeta.label}
                  className="h-10 w-10 shrink-0 object-contain drop-shadow"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5 text-[11px] font-black text-amber-200">
                    <span className="inline-flex items-center gap-1 truncate">
                      <Sparkles className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {currentDrop.sender_name} · {currentMeta.label}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] rounded-full bg-black/40 px-1.5 py-0.5 text-yellow-200 tabular-nums">
                      {formatDropCountdown(secondsLeft)}
                    </span>
                  </div>

                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/40">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-yellow-300 via-amber-400 to-orange-400 transition-all duration-300"
                      style={{ width: `${Math.max(4, progressPct)}%` }}
                    />
                  </div>

                  <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-amber-100/90 tabular-nums">
                    <span className="truncate">
                      {isSender
                        ? isAr
                          ? `أنت الراسل • متبقي ${remaining.toLocaleString()}`
                          : `You sent • ${remaining.toLocaleString()} left`
                        : alreadyClaimed
                          ? isAr
                            ? `التقطت +${Number(currentDrop.my_claim_coins).toLocaleString()} 🪙 • متبقي ${remaining.toLocaleString()}`
                            : `Caught +${Number(currentDrop.my_claim_coins).toLocaleString()} 🪙 • ${remaining.toLocaleString()} left`
                          : isAr
                            ? `المتبقي: ${remaining.toLocaleString()} / ${total.toLocaleString()} 🪙`
                            : `Left: ${remaining.toLocaleString()} / ${total.toLocaleString()} 🪙`}
                    </span>
                    <span className="shrink-0 font-bold">
                      {currentDrop.claimed_count}/{currentDrop.max_claims}
                    </span>
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                {!isSender && !alreadyClaimed ? (
                  <button
                    type="button"
                    disabled={isClaimingCurrent}
                    onClick={() => void onClaim?.(currentDrop.id)}
                    className="rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-3 py-1.5 text-[11px] font-black text-slate-950 shadow hover:opacity-95 active:scale-95 transition disabled:opacity-60"
                  >
                    {isClaimingCurrent ? '...' : isAr ? 'التقط' : 'Catch'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenDetails?.(currentDrop.id)}
                    className="rounded-full border border-amber-300/60 bg-white/10 px-2.5 py-1 text-[10px] font-bold text-amber-100 hover:bg-white/20"
                  >
                    {alreadyClaimed
                      ? `+${Number(currentDrop.my_claim_coins).toLocaleString()}`
                      : isAr
                        ? 'التفاصيل'
                        : 'Details'}
                  </button>
                )}

                {rainTargetDrop && (
                  <button
                    type="button"
                    onClick={handleHideRain}
                    title={isAr ? 'إخفاء المطر مؤقتاً' : 'Hide falling coins'}
                    aria-label={isAr ? 'إخفاء المطر مؤقتاً' : 'Hide falling coins'}
                    className="rounded-full bg-white/10 hover:bg-white/20 p-1.5 text-amber-100"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Concurrent Multi-Drop Queue Switcher */}
            {activeDrops.length > 1 && (
              <div
                data-testid="coin-drop-ticker-pager"
                className="mt-1.5 pt-1.5 border-t border-white/15 flex items-center justify-between gap-2 text-[10px] text-amber-200"
              >
                <button
                  type="button"
                  onClick={isAr ? handleNext : handlePrev}
                  aria-label={isAr ? 'التوزيع السابق' : 'Previous coin drop'}
                  className="rounded-full bg-white/10 hover:bg-white/20 p-0.5 transition"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-bold tabular-nums">
                    {safeIndex + 1} / {activeDrops.length}
                  </span>
                  <div className="flex items-center gap-1">
                    {activeDrops.map((d, idx) => (
                      <button
                        key={d.id}
                        type="button"
                        aria-label={`${idx + 1}`}
                        onClick={() => setActiveIndex(idx)}
                        className={`h-1.5 rounded-full transition-all ${
                          idx === safeIndex ? 'w-4 bg-amber-300' : 'w-1.5 bg-white/35 hover:bg-white/60'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={isAr ? handlePrev : handleNext}
                  aria-label={isAr ? 'التوزيع التالي' : 'Next coin drop'}
                  className="rounded-full bg-white/10 hover:bg-white/20 p-0.5 transition"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Launch Hero Animation (plays once per active drop ID, supports custom Video/Lottie/Image) */}
      {activeHeroDrop && heroMeta && (
        heroGiftSpec ? (
          <Suspense fallback={null}>
            <GiftPresentation
              key={`coin-drop-hero-${activeHeroDrop.id}`}
              gift={heroGiftSpec}
              surface={surface}
              zIndex={68}
              onComplete={() => setActiveHeroDrop(null)}
            />
          </Suspense>
        ) : activeHeroDrop.tier === 'chest' ? (
          <img
            key={`coin-drop-svg-hero-${activeHeroDrop.id}`}
            src={heroMeta.assetUrl}
            alt=""
            aria-hidden="true"
            className="fixed top-40 left-1/2 h-36 w-44 object-contain drop-shadow-[0_0_28px_rgba(250,204,21,0.75)]"
            style={{
              animation: `coinHeroChest ${Math.max(2000, heroMeta.animationDurationMs) / 1000}s ease-in-out forwards`,
            }}
          />
        ) : (
          <img
            key={`coin-drop-svg-hero-${activeHeroDrop.id}`}
            src={heroMeta.assetUrl}
            alt=""
            aria-hidden="true"
            className="fixed top-36 left-0 h-28 w-44 sm:h-36 sm:w-56 object-contain drop-shadow-[0_0_28px_rgba(250,204,21,0.75)]"
            style={{
              animation: `coinHeroFly ${Math.max(2000, heroMeta.animationDurationMs) / 1000}s linear forwards`,
            }}
          />
        )
      )}

      {/* Continuous Falling Coins for late joiners & viewers until claimed or ended */}
      {rainTargetDrop &&
        rainMeta &&
        coins.map((c) => {
          if (poppedIds[c.id]) return null;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => handleCoinTap(c.id)}
              disabled={isClaimingRain}
              aria-label={isAr ? 'التقط العملات' : 'Catch coins'}
              className="pointer-events-auto fixed top-0 flex items-center justify-center rounded-full focus:outline-none active:scale-150 transition-transform"
              style={{
                left: `${c.left}%`,
                width: `${c.size}px`,
                height: `${c.size}px`,
                animation: `coinDropFall ${c.duration}s linear ${c.negativeDelay}s infinite`,
              }}
            >
              <img
                src={rainMeta.coinIconUrl}
                alt=""
                className="h-full w-full object-contain drop-shadow-[0_0_12px_rgba(250,204,21,0.9)]"
              />
            </button>
          );
        })}

      {/* Quick Catch CTA tied to the active claimable rain drop */}
      {rainTargetDrop && (
        <div className="pointer-events-auto fixed bottom-28 left-1/2 -translate-x-1/2 z-[71]">
          <button
            type="button"
            disabled={isClaimingRain}
            onClick={() => void onClaim?.(rainTargetDrop.id)}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-yellow-200 bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2 text-xs font-black text-slate-950 shadow-[0_0_24px_rgba(245,158,11,0.75)] hover:scale-105 active:scale-95 transition disabled:opacity-60"
          >
            <Coins className="h-4 w-4" />
            <span>
              {isClaimingRain
                ? isAr
                  ? 'جارٍ الالتقاط...'
                  : 'Catching...'
                : isAr
                  ? 'التقط حصتك الآن!'
                  : 'Catch Coins Now!'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
