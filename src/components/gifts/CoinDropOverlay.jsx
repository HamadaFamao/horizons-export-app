import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Coins, Sparkles, X } from 'lucide-react';
import {
  COIN_DROP_ASSETS,
  formatDropCountdown,
  getCoinDropRemainingSeconds,
  getCoinDropTierMeta,
} from '@/lib/coinDropService';

function seededValue(seed, idx) {
  const x = Math.sin((seed + 1) * 997 + (idx + 1) * 131) * 10000;
  return x - Math.floor(x);
}

export default function CoinDropOverlay({
  drop,
  userId,
  nowMs = Date.now(),
  claiming = false,
  onClaim,
  onOpenDetails,
  onDismiss,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const [poppedIds, setPoppedIds] = useState({});

  const tier = drop?.tier || 'chest';
  const meta = getCoinDropTierMeta(tier, isAr);
  const secondsLeft = getCoinDropRemainingSeconds(drop, nowMs);
  const isSender = Boolean(userId && drop?.sender_id === userId);
  const alreadyClaimed = Boolean(drop?.my_claim_coins && !drop?.my_claim_is_refund);

  const coins = useMemo(() => {
    if (!drop?.id) return [];
    const seed = Array.from(String(drop.id)).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    return Array.from({ length: meta.coinCount }, (_, idx) => {
      const left = 6 + Math.round(seededValue(seed, idx * 3) * 84);
      const delay = (seededValue(seed, idx * 3 + 1) * 3.8).toFixed(2);
      const duration = (3.4 + seededValue(seed, idx * 3 + 2) * 2.2).toFixed(2);
      const size = 34 + Math.round(seededValue(seed, idx * 5 + 7) * 16);
      return { id: `${drop.id}-${idx}`, left, delay, duration, size };
    });
  }, [drop?.id, meta.coinCount]);

  if (!drop) return null;

  const handleCoinTap = (coinId) => {
    if (isSender || alreadyClaimed || claiming) {
      onOpenDetails?.(drop.id);
      return;
    }
    setPoppedIds((prev) => ({ ...prev, [coinId]: true }));
    void onClaim?.(drop.id);
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="coin-drop-overlay"
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
    >
      <style>{`
        @keyframes coinDropFall {
          0% { transform: translateY(-72px) rotate(0deg) scale(0.9); opacity: 0; }
          10% { opacity: 1; }
          90% { opacity: 1; }
          100% { transform: translateY(105vh) rotate(540deg) scale(1); opacity: 0.15; }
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
      `}</style>

      {/* Top Hero Banner + Dismiss */}
      <div className="pointer-events-auto fixed top-16 inset-x-3 mx-auto max-w-sm rounded-2xl border border-amber-400/80 bg-gradient-to-r from-amber-950/95 via-yellow-900/90 to-orange-950/95 px-3.5 py-2.5 text-white shadow-2xl backdrop-blur-md flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onOpenDetails?.(drop.id)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-start"
        >
          <img
            src={meta.assetUrl}
            alt={meta.label}
            className="h-11 w-11 shrink-0 object-contain drop-shadow"
          />
          <div className="min-w-0">
            <p className="text-xs font-black text-amber-200 flex items-center gap-1 truncate">
              <Sparkles className="h-3 w-3 shrink-0" />
              <span className="truncate">{meta.label}</span>
            </p>
            <p className="text-[11px] font-bold text-white truncate">
              {drop.sender_name} • {Number(drop.total_coins || 0).toLocaleString()} 🪙
            </p>
            <p className="text-[10px] text-amber-200/90">
              {isSender
                ? isAr
                  ? 'أنت الراسل — يسترد المتبقي بعد 60 ث'
                  : 'You sent this — unclaimed refunds at 60s'
                : alreadyClaimed
                  ? isAr
                    ? `التقطت +${Number(drop.my_claim_coins).toLocaleString()} عملة!`
                    : `Caught +${Number(drop.my_claim_coins).toLocaleString()} coins!`
                  : isAr
                    ? `اضغط على العملات! متبقي ${formatDropCountdown(secondsLeft)}`
                    : `Tap falling coins! ${formatDropCountdown(secondsLeft)}`}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onDismiss}
          aria-label={isAr ? 'إغلاق المؤثر' : 'Hide rain effect'}
          className="rounded-full bg-white/10 hover:bg-white/20 p-1.5 text-amber-100 shrink-0"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Tier Hero Animation */}
      {tier === 'chest' ? (
        <img
          src={meta.assetUrl}
          alt=""
          aria-hidden="true"
          className="fixed top-36 left-1/2 h-36 w-44 object-contain drop-shadow-[0_0_28px_rgba(250,204,21,0.75)]"
          style={{ animation: 'coinHeroChest 4.8s ease-in-out forwards' }}
        />
      ) : (
        <img
          src={meta.assetUrl}
          alt=""
          aria-hidden="true"
          className="fixed top-32 left-0 h-28 w-44 sm:h-36 sm:w-56 object-contain drop-shadow-[0_0_28px_rgba(250,204,21,0.75)]"
          style={{
            animation: `coinHeroFly ${tier === 'eagle' ? '6.5s' : '5.5s'} linear forwards`,
          }}
        />
      )}

      {/* Interactive Falling Coins */}
      {!alreadyClaimed &&
        !isSender &&
        coins.map((c) => {
          if (poppedIds[c.id]) return null;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => handleCoinTap(c.id)}
              disabled={claiming}
              aria-label={isAr ? 'التقط العملات' : 'Catch coins'}
              className="pointer-events-auto fixed top-0 flex items-center justify-center rounded-full focus:outline-none active:scale-150 transition-transform"
              style={{
                left: `${c.left}%`,
                width: `${c.size}px`,
                height: `${c.size}px`,
                animation: `coinDropFall ${c.duration}s linear ${c.delay}s infinite`,
              }}
            >
              <img
                src={COIN_DROP_ASSETS.coin}
                alt=""
                className="h-full w-full object-contain drop-shadow-[0_0_12px_rgba(250,204,21,0.9)]"
              />
            </button>
          );
        })}

      {/* Quick Catch CTA if viewer prefers tapping a single button */}
      {!alreadyClaimed && !isSender && (
        <div className="pointer-events-auto fixed bottom-28 left-1/2 -translate-x-1/2">
          <button
            type="button"
            disabled={claiming}
            onClick={() => void onClaim?.(drop.id)}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-yellow-200 bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2 text-xs font-black text-slate-950 shadow-[0_0_24px_rgba(245,158,11,0.75)] hover:scale-105 active:scale-95 transition disabled:opacity-60"
          >
            <Coins className="h-4 w-4" />
            <span>
              {claiming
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
