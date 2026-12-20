import React from 'react';
import { useTranslation } from 'react-i18next';
import { Coins, Crown, RotateCcw, Users } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  formatDropCountdown,
  getCoinDropRemainingSeconds,
  getCoinDropTierMeta,
} from '@/lib/coinDropService';

export function CoinDropStickyBar({
  drops = [],
  userId,
  nowMs = Date.now(),
  claimingDropId = null,
  onClaim,
  onOpenDetails,
  className = '',
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');

  if (!Array.isArray(drops) || drops.length === 0) return null;
  const active = drops[0];
  const meta = getCoinDropTierMeta(active.tier, isAr);
  const secondsLeft = getCoinDropRemainingSeconds(active, nowMs);
  const total = Math.max(1, Number(active.total_coins || 0));
  const remaining = Math.max(0, Number(active.remaining_coins || 0));
  const claimedCoins = Math.max(0, total - remaining);
  const progressPct = Math.min(100, Math.round((claimedCoins / total) * 100));
  const isSender = Boolean(userId && active.sender_id === userId);
  const alreadyClaimed = Boolean(active.my_claim_coins && !active.my_claim_is_refund);

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="coin-drop-sticky-bar"
      className={`mx-2 my-1.5 rounded-2xl border px-3 py-2 text-white shadow-lg backdrop-blur-md ${meta.surfaceClass} ${className}`}
    >
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onOpenDetails?.(active.id)}
          className="flex items-center gap-2 min-w-0 flex-1 text-start"
        >
          <img
            src={meta.assetUrl}
            alt={meta.label}
            className="h-9 w-9 shrink-0 object-contain drop-shadow"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-amber-200">
              <span className="truncate">
                {active.sender_name} · {meta.label}
              </span>
              <span className="shrink-0 font-mono text-[10px] rounded-full bg-black/35 px-1.5 py-0.5 text-yellow-200">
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
              <span>
                {isAr
                  ? `المتبقي: ${remaining.toLocaleString()} / ${total.toLocaleString()} 🪙`
                  : `Left: ${remaining.toLocaleString()} / ${total.toLocaleString()} 🪙`}
              </span>
              <span>
                {active.claimed_count}/{active.max_claims}
              </span>
            </div>
          </div>
        </button>

        {!isSender && !alreadyClaimed ? (
          <button
            type="button"
            disabled={claimingDropId === active.id}
            onClick={() => void onClaim?.(active.id)}
            className="shrink-0 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-3 py-1.5 text-[11px] font-black text-slate-950 shadow hover:opacity-95 active:scale-95 transition disabled:opacity-60"
          >
            {claimingDropId === active.id
              ? '...'
              : isAr
                ? 'التقط'
                : 'Catch'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenDetails?.(active.id)}
            className="shrink-0 rounded-full border border-amber-300/60 bg-white/10 px-2.5 py-1 text-[10px] font-bold text-amber-100 hover:bg-white/20"
          >
            {alreadyClaimed
              ? `+${Number(active.my_claim_coins).toLocaleString()} 🪙`
              : isAr
                ? 'التفاصيل'
                : 'Details'}
          </button>
        )}
      </div>
    </div>
  );
}

export function CoinDropHistoryCard({ drop, onOpenDetails, tierConfigs = null }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  if (!drop) return null;

  const meta = getCoinDropTierMeta(drop.tier, isAr, tierConfigs);
  const total = Number(drop.total_coins || 0);
  const refunded = Number(drop.refunded_coins || 0);
  const distributed = Math.max(0, total - refunded);

  return (
    <button
      type="button"
      data-testid="coin-drop-history-card"
      onClick={() => onOpenDetails?.(drop.id)}
      className="w-full text-start rounded-2xl border border-amber-400/40 bg-amber-950/55 hover:bg-amber-950/75 px-3 py-2 text-amber-50 transition flex items-center gap-2.5 my-1"
    >
      <img
        src={meta.assetUrl}
        alt={meta.label}
        className="h-8 w-8 shrink-0 object-contain opacity-95"
      />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold text-amber-200 truncate">
          {isAr
            ? `اكتمل توزيع ${drop.sender_name} (${total.toLocaleString()} 🪙)`
            : `${drop.sender_name}'s coin drop ended (${total.toLocaleString()} 🪙)`}
        </p>
        <p className="text-[10px] text-amber-100/80 flex flex-wrap items-center gap-x-2">
          <span>
            {isAr
              ? `تم توزيع ${distributed.toLocaleString()} على ${drop.claimed_count}`
              : `Distributed ${distributed.toLocaleString()} to ${drop.claimed_count}`}
          </span>
          {refunded > 0 && (
            <span className="text-yellow-300 font-semibold">
              {isAr ? `• استرداد ${refunded.toLocaleString()}` : `• Refunded ${refunded.toLocaleString()}`}
            </span>
          )}
        </p>
      </div>
      <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-amber-200">
        {isAr ? 'القائمة' : 'View'}
      </span>
    </button>
  );
}

export function CoinDropDetailsModal({ drop, open, onOpenChange, tierConfigs = null }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');

  if (!drop) return null;
  const meta = getCoinDropTierMeta(drop.tier, isAr, tierConfigs);
  const claims = Array.isArray(drop.claims) ? drop.claims : [];
  const winnerClaims = claims.filter((c) => !c.is_refund);
  const maxWinnerAmount = winnerClaims.reduce(
    (max, c) => Math.max(max, Number(c.coins_received || 0)),
    0
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={isAr ? 'rtl' : 'ltr'}
        data-testid="coin-drop-details-modal"
        className="w-[92vw] max-w-md max-h-[85dvh] overflow-y-auto rounded-3xl border border-amber-300/60 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-5"
      >
        <DialogHeader className="rtl:ps-8 ltr:pe-8 space-y-1">
          <DialogTitle className="flex items-center gap-2 text-base font-black">
            <img src={meta.assetUrl} alt={meta.label} className="h-9 w-9 object-contain" />
            <span>{meta.label}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? `أرسله ${drop.sender_name} • الإجمالي ${Number(drop.total_coins || 0).toLocaleString()} عملة`
              : `Sent by ${drop.sender_name} • Total ${Number(drop.total_coins || 0).toLocaleString()} coins`}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2 text-center my-2">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-2 dark:border-amber-800/50 dark:bg-amber-950/35">
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              {isAr ? 'الإجمالي' : 'Total'}
            </p>
            <p className="text-sm font-black text-amber-700 dark:text-amber-300 tabular-nums">
              {Number(drop.total_coins || 0).toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800">
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              {isAr ? 'المتبقي' : 'Remaining'}
            </p>
            <p className="text-sm font-black text-slate-800 dark:text-white tabular-nums">
              {Number(drop.remaining_coins || 0).toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2 dark:border-emerald-800/50 dark:bg-emerald-950/35">
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              {isAr ? 'الحصص' : 'Claims'}
            </p>
            <p className="text-sm font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
              {drop.claimed_count}/{drop.max_claims}
            </p>
          </div>
        </div>

        <div className="space-y-2 mt-2">
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-amber-500" />
            <span>
              {isAr
                ? `قائمة المستلمين (${claims.length})`
                : `Recipients (${claims.length})`}
            </span>
          </p>

          {claims.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? 'لم يلتقط أحد العملات بعد — كن أول من يلتقط!'
                : 'No coins caught yet — be the first!'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
              {claims.map((c) => {
                const isLuckiest =
                  !c.is_refund &&
                  maxWinnerAmount > 0 &&
                  Number(c.coins_received) === maxWinnerAmount;
                return (
                  <div
                    key={c.id}
                    data-testid={c.is_refund ? 'coin-drop-refund-row' : 'coin-drop-winner-row'}
                    className={`flex items-center justify-between gap-2.5 p-2.5 ${
                      c.is_refund
                        ? 'bg-amber-50/90 dark:bg-amber-950/35'
                        : 'bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={c.user_avatar_url || '/default-avatar.svg'}
                        alt=""
                        className="h-8 w-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        onError={(e) => {
                          e.currentTarget.src = '/default-avatar.svg';
                        }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{c.user_name}</span>
                          {isLuckiest && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-black text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                              <Crown className="h-2.5 w-2.5" />
                              {isAr ? 'الأكثر حظاً' : 'Luckiest'}
                            </span>
                          )}
                          {c.is_refund && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-100 px-1.5 py-0.5 text-[9px] font-black text-orange-800 dark:bg-orange-900/60 dark:text-orange-200">
                              <RotateCcw className="h-2.5 w-2.5" />
                              {isAr ? 'استرداد المتبقي للراسل' : 'Refunded to sender'}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-xs font-black text-amber-800 dark:text-amber-200 tabular-nums">
                      <Coins className="h-3 w-3" />
                      +{Number(c.coins_received || 0).toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
