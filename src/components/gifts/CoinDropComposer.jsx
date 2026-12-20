import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Coins, Loader2, Sparkles, Users } from 'lucide-react';
import { toast } from '@/components/ui/use-toast';
import {
  COIN_DROP_AMOUNT_PRESETS,
  COIN_DROP_SLOTS_PRESETS,
  MIN_COIN_DROP_AMOUNT,
  createCoinDrop,
  getCoinDropTierMeta,
  resolveCoinDropTier,
} from '@/lib/coinDropService';
import { useCoinDropTierConfigs } from '@/hooks/useCoinDropTierConfigs';

export default function CoinDropComposer({
  surface,
  contextId,
  userCoins = 0,
  onCreated,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const { tierConfigs } = useCoinDropTierConfigs();

  const [amountInput, setAmountInput] = useState(String(MIN_COIN_DROP_AMOUNT));
  const [maxClaims, setMaxClaims] = useState(10);
  const [sending, setSending] = useState(false);

  const amount = Math.max(0, Math.floor(Number(amountInput) || 0));
  const tier = resolveCoinDropTier(amount);
  const meta = getCoinDropTierMeta(tier, isAr, tierConfigs);
  const canAfford = amount >= MIN_COIN_DROP_AMOUNT && userCoins >= amount;

  const handleLaunch = async () => {
    if (sending || !contextId) return;
    if (amount < MIN_COIN_DROP_AMOUNT) {
      toast({
        title: isAr
          ? `الحد الأدنى لتوزيع العملات هو ${MIN_COIN_DROP_AMOUNT.toLocaleString()} عملة`
          : `Minimum coin drop is ${MIN_COIN_DROP_AMOUNT.toLocaleString()} coins`,
        variant: 'destructive',
      });
      return;
    }
    if (userCoins < amount) {
      toast({
        title: isAr ? 'رصيد العملات غير كافٍ' : 'Insufficient coins',
        variant: 'destructive',
      });
      return;
    }

    setSending(true);
    try {
      const res = await createCoinDrop({
        surface,
        contextId,
        totalCoins: amount,
        maxClaims,
      });
      toast({
        title: isAr ? `تم إطلاق ${meta.label}!` : `${meta.label} launched!`,
        description: isAr
          ? `تم طرح ${amount.toLocaleString()} عملة لـ ${maxClaims} مستفيد.`
          : `${amount.toLocaleString()} coins dropped for ${maxClaims} lucky catchers.`,
      });
      onCreated?.(res);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إطلاق توزيع العملات' : 'Could not launch coin drop',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="px-3 pb-4 pt-1 space-y-3 overflow-y-auto flex-1">
      {/* Live 3-Tier Visual Preview */}
      <div
        data-testid="coin-drop-tier-preview"
        className={`rounded-2xl border p-3 flex items-center gap-3 text-white ${meta.surfaceClass}`}
      >
        <img
          src={meta.assetUrl}
          alt={meta.label}
          className="h-16 w-20 shrink-0 object-contain drop-shadow-[0_0_16px_rgba(250,204,21,0.55)]"
        />
        <div className="min-w-0 space-y-0.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-black text-amber-200">
            <Sparkles className="h-3 w-3" />
            {meta.badge}
          </span>
          <p className="text-sm font-black truncate">{meta.label}</p>
          <p className="text-[11px] text-amber-100/80">{meta.subtitle}</p>
        </div>
      </div>

      {/* Amount Presets & Custom Input */}
      <div className="space-y-2">
        <p className="text-[11px] font-bold text-white/75 flex items-center gap-1.5">
          <Coins className="h-3.5 w-3.5 text-amber-400" />
          <span>{isAr ? 'إجمالي العملات الموزعة (الحد الأدنى 1,000)' : 'Total coins to drop (min 1,000)'}</span>
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {COIN_DROP_AMOUNT_PRESETS.map((preset) => {
            const active = amount === preset;
            const tierHint = preset >= 25000 ? '🦅' : preset >= 5000 ? '✈️' : '🎁';
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setAmountInput(String(preset))}
                className={`rounded-xl border px-2 py-2 text-xs font-extrabold transition tabular-nums ${
                  active
                    ? 'border-amber-400 bg-amber-500/30 text-amber-200 shadow-sm'
                    : 'border-white/10 bg-white/5 text-white/80 hover:bg-white/10'
                }`}
              >
                {tierHint} {preset.toLocaleString()}
              </button>
            );
          })}
        </div>
        <input
          type="number"
          min={MIN_COIN_DROP_AMOUNT}
          max={1000000}
          step={100}
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm font-bold text-white placeholder:text-white/40 focus:border-amber-400 focus:outline-none"
          placeholder="1000"
        />
      </div>

      {/* Number of Catchers */}
      <div className="space-y-2">
        <p className="text-[11px] font-bold text-white/75 flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-sky-400" />
          <span>{isAr ? 'عدد المستفيدين (حصة عشوائية لكل شخص)' : 'Max catchers (random coin share each)'}</span>
        </p>
        <div className="flex flex-wrap gap-1.5">
          {COIN_DROP_SLOTS_PRESETS.map((slot) => (
            <button
              key={slot}
              type="button"
              onClick={() => setMaxClaims(slot)}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                maxClaims === slot
                  ? 'border-sky-400 bg-sky-500/30 text-sky-100'
                  : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'
              }`}
            >
              {slot} {isAr ? 'أشخاص' : 'users'}
            </button>
          ))}
        </div>
      </div>

      <p className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[10px] leading-relaxed text-white/70">
        {isAr
          ? '• يحصل الزائرون والمضيف على عملات (Coins) وليس جواهر، حصة واحدة لكل شخص. • لا يمكن للراسل الالتقاط، وأي مبلغ متبقٍ بعد 60 ثانية يُسترد تلقائياً للراسل ويظهر في قائمة المستلمين.'
          : '• Viewers and host receive COINS (not gems), 1 share each. • Sender cannot claim; unclaimed balance refunds automatically after 60s and appears in the recipients list.'}
      </p>

      <button
        type="button"
        data-testid="coin-drop-send-btn"
        disabled={sending || !canAfford}
        onClick={handleLaunch}
        className={`w-full rounded-2xl py-3 text-sm font-black transition flex items-center justify-center gap-2 ${
          sending || !canAfford
            ? 'bg-white/10 text-white/40 cursor-not-allowed'
            : 'bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-500 text-slate-950 shadow-lg hover:opacity-95'
        }`}
      >
        {sending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{isAr ? 'جارٍ الإطلاق...' : 'Launching...'}</span>
          </>
        ) : (
          <span>
            {isAr
              ? `إطلاق ${amount.toLocaleString()} عملة الآن`
              : `Drop ${amount.toLocaleString()} Coins`}
          </span>
        )}
      </button>
    </div>
  );
}
