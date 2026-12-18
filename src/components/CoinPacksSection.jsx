import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeftRight,
  Coins,
  CreditCard,
  DollarSign,
  Globe2,
  Loader2,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import RecipientGiftPicker from '@/components/economy/RecipientGiftPicker';
import PayPalCheckoutModal from '@/components/economy/PayPalCheckoutModal';
import CurrencyTogglePill from '@/components/economy/CurrencyTogglePill';
import { fetchCoinPackages, fetchEconomyConfig } from '@/lib/economyService';
import { useCoins } from '@/contexts/CoinsContext';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';

const FALLBACK_PACKS = [
  { pack_key: 'pack_1', name_en: 'Starter Pack', price_usd: 1.0, base_coins: 1000, bonus_coins: 0, badge_text: null, is_popular: false },
  { pack_key: 'pack_5', name_en: 'Spark Pack', price_usd: 5.0, base_coins: 5000, bonus_coins: 250, badge_text: '+5% Bonus', is_popular: false },
  { pack_key: 'pack_10', name_en: 'Popular Pack', price_usd: 10.0, base_coins: 10000, bonus_coins: 800, badge_text: '+8% Popular', is_popular: true },
  { pack_key: 'pack_25', name_en: 'Creator Pack', price_usd: 25.0, base_coins: 25000, bonus_coins: 2500, badge_text: '+10% Bonus', is_popular: false },
  { pack_key: 'pack_50', name_en: 'Royal Pack', price_usd: 50.0, base_coins: 50000, bonus_coins: 6000, badge_text: '+12% Bonus', is_popular: false },
  { pack_key: 'pack_100', name_en: 'Sovereign Chest', price_usd: 100.0, base_coins: 100000, bonus_coins: 15000, badge_text: 'Best Value', is_popular: false },
];

export default function CoinPacksSection({
  isGiftMode: externalGiftMode,
  onToggleGiftMode: externalToggleGiftMode,
  recipient: externalRecipient,
  onSelectRecipient: externalSelectRecipient,
  giftMessage: externalGiftMessage,
  onGiftMessageChange: externalGiftMessageChange,
  hideGiftPicker = false,
  onOpenAgentsTab = null,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = locale.toLowerCase().startsWith('ar');
  const { refreshBalance } = useCoins();
  const { isShowingLocal, formatPrice, formatLocal, formatUsd } = useDisplayCurrency();

  const [packs, setPacks] = useState(FALLBACK_PACKS);
  const [coinsPerUsd, setCoinsPerUsd] = useState(1000);
  const [loading, setLoading] = useState(true);
  const [internalGiftMode, setInternalGiftMode] = useState(false);
  const [internalRecipient, setInternalRecipient] = useState(null);
  const [internalGiftMessage, setInternalGiftMessage] = useState('');
  const [checkoutPack, setCheckoutPack] = useState(null);

  const [customCoinsInput, setCustomCoinsInput] = useState('5000');
  const [customUsdInput, setCustomUsdInput] = useState('5.00');

  const isGiftMode = externalGiftMode !== undefined ? externalGiftMode : internalGiftMode;
  const setGiftMode = externalToggleGiftMode || setInternalGiftMode;
  const recipient = externalRecipient !== undefined ? externalRecipient : internalRecipient;
  const setRecipient = externalSelectRecipient || setInternalRecipient;
  const giftMessage = externalGiftMessage !== undefined ? externalGiftMessage : internalGiftMessage;
  const setGiftMessage = externalGiftMessageChange || setInternalGiftMessage;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [data, cfg] = await Promise.all([
          fetchCoinPackages(),
          fetchEconomyConfig().catch(() => null),
        ]);
        if (mounted && Array.isArray(data) && data.length > 0) {
          setPacks(data);
        }
        if (mounted && cfg?.coins_per_usd) {
          setCoinsPerUsd(Math.max(100, Number(cfg.coins_per_usd)));
        }
      } catch {
        /* fallback keeps UI crisp */
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleCustomCoinsChange = (raw) => {
    const cleaned = String(raw || '').replace(/[^\d]/g, '').slice(0, 7);
    setCustomCoinsInput(cleaned);
    if (!cleaned) {
      setCustomUsdInput('');
      return;
    }
    const coinsNum = parseInt(cleaned, 10);
    if (!Number.isFinite(coinsNum) || coinsNum <= 0) {
      setCustomUsdInput('');
      return;
    }
    const usdNum = Math.ceil((coinsNum / coinsPerUsd) * 100) / 100;
    setCustomUsdInput(usdNum.toFixed(2));
  };

  const handleCustomUsdChange = (raw) => {
    let cleaned = String(raw || '').replace(/[^0-9.]/g, '');
    const dotIdx = cleaned.indexOf('.');
    if (dotIdx !== -1) {
      cleaned =
        cleaned.slice(0, dotIdx + 1) +
        cleaned.slice(dotIdx + 1).replace(/\./g, '').slice(0, 2);
    }
    setCustomUsdInput(cleaned);
    if (!cleaned || cleaned === '.') {
      setCustomCoinsInput('');
      return;
    }
    const usdNum = parseFloat(cleaned);
    if (!Number.isFinite(usdNum) || usdNum <= 0) {
      setCustomCoinsInput('');
      return;
    }
    setCustomCoinsInput(String(Math.round(usdNum * coinsPerUsd)));
  };

  const parsedCustomUsd = parseFloat(customUsdInput || '0');
  const roundedCustomUsd = Number.isFinite(parsedCustomUsd)
    ? Math.round(parsedCustomUsd * 100) / 100
    : 0;
  const computedCustomCoins = Math.round(roundedCustomUsd * coinsPerUsd);
  const isCustomValid =
    Number.isFinite(roundedCustomUsd) &&
    roundedCustomUsd >= 1.0 &&
    roundedCustomUsd <= 2000.0 &&
    computedCustomCoins >= coinsPerUsd;

  const handleBuyPack = (pack) => {
    if (isGiftMode && !recipient) return;
    setCheckoutPack(pack);
  };

  const handleBuyCustom = () => {
    if (!isCustomValid || (isGiftMode && !recipient)) return;
    setCheckoutPack({
      pack_key: 'custom',
      isCustom: true,
      name_en: t('phase7.custom_pack.title', { defaultValue: 'Custom Amount' }),
      price_usd: roundedCustomUsd,
      base_coins: computedCustomCoins,
      bonus_coins: 0,
    });
  };

  const handleOpenAgents = () => {
    if (typeof onOpenAgentsTab === 'function') {
      onOpenAgentsTab();
    } else {
      navigate('/plans?tab=agents');
    }
  };

  const disabledGift = isGiftMode && !recipient;

  return (
    <div dir={i18n.dir()} className="space-y-5 animate-in fade-in duration-300">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Coins className="w-5 h-5 text-amber-500" />
            {t('s4.economy.coinPacks.title', { defaultValue: 'Coin Packages' })}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {t('phase7.matrix.coins_compare_hint', {
              defaultValue: 'Instant digital top-up or gift to any friend by Profile ID.',
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CurrencyTogglePill variant="light" />
          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 dark:bg-slate-800 border border-slate-700 text-slate-100 px-3 py-1.5 text-[11px] font-bold">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Visa · Mastercard · Apple Pay · G Pay · PayPal</span>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 px-3.5 py-1.5 text-xs font-black">
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span dir="ltr">{coinsPerUsd.toLocaleString(locale)}</span>{' '}
            {t('phase7.common.coins', { defaultValue: 'Coins' })} ={' '}
            <span dir="ltr">{formatPrice(1, { includeUsdSuffix: true })}</span>
          </div>
        </div>
      </div>

      {!hideGiftPicker && (
        <RecipientGiftPicker
          isGiftMode={isGiftMode}
          onToggleGiftMode={(val) => {
            setGiftMode(val);
            if (!val) setRecipient(null);
          }}
          recipient={recipient}
          onSelectRecipient={setRecipient}
          giftMessage={giftMessage}
          onGiftMessageChange={setGiftMessage}
        />
      )}

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Dedicated Custom Amount Converter Card */}
          <div className="rounded-3xl border border-indigo-200/70 dark:border-indigo-500/30 bg-gradient-to-br from-[#090d16] via-[#131b35] to-[#1e1238] text-white p-5 sm:p-6 shadow-xl">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div className="lg:col-span-5 space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-400/20 border border-indigo-400/35 px-3 py-1 text-[11px] font-bold text-indigo-200">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {t('phase7.custom_pack.type_badge', { defaultValue: 'Custom Amount' })}
                </div>
                <h3 className="text-lg sm:text-xl font-black text-white">
                  {t('phase7.custom_pack.title', { defaultValue: 'Flexible Coin Converter' })}
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {t('phase7.custom_pack.limits_hint', {
                    defaultValue: 'Enter any amount from $1.00 to $2,000.00 USD for instant wallet credit.',
                  })}
                </p>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4 space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 flex items-center justify-between">
                    <span>{t('phase7.custom_pack.coins_label', { defaultValue: 'Coins' })}</span>
                    <Coins className="w-3.5 h-3.5 text-amber-400" />
                  </label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={customCoinsInput}
                    onChange={(e) => handleCustomCoinsChange(e.target.value)}
                    placeholder="5000"
                    className="h-10 text-sm font-black bg-white/10 border-white/20 text-white placeholder:text-slate-400 focus-visible:ring-amber-400"
                  />
                </div>

                <div className="hidden sm:flex sm:col-span-1 items-center justify-center h-10 text-indigo-300">
                  <ArrowLeftRight className="w-4 h-4" />
                </div>

                <div className="sm:col-span-3 space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 flex items-center justify-between">
                    <span>{t('phase7.custom_pack.usd_label', { defaultValue: 'USD ($)' })}</span>
                    <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                  </label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={customUsdInput}
                    onChange={(e) => handleCustomUsdChange(e.target.value)}
                    placeholder="5.00"
                    className="h-10 text-sm font-black bg-white/10 border-white/20 text-white placeholder:text-slate-400 focus-visible:ring-amber-400"
                  />
                  {isShowingLocal && isCustomValid && (
                    <div className="text-[11px] font-bold text-amber-300" dir="ltr">
                      ≈ {formatLocal(roundedCustomUsd)}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-4">
                  <Button
                    type="button"
                    disabled={disabledGift || !isCustomValid}
                    onClick={handleBuyCustom}
                    className="w-full h-10 rounded-xl font-black text-xs bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950 shadow-md"
                  >
                    <CreditCard className="w-3.5 h-3.5 me-1.5 shrink-0" />
                    <span className="truncate">
                      {disabledGift
                        ? t('phase7.gift.select_friend_first', { defaultValue: 'Select a friend first' })
                        : !isCustomValid
                          ? t('phase7.custom_pack.invalid_range_btn', { defaultValue: 'Min $1.00' })
                          : isGiftMode
                            ? t('phase7.gift.send_gift_btn', { defaultValue: 'Gift Now' })
                            : t('phase21.coins.buy_gift_now', { defaultValue: 'Buy / Gift Now' })}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Sleek 3-Column Responsive Packs Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {packs.map((pack) => {
              const baseCoins = Number(pack.base_coins || 0);
              const bonusCoins = Number(pack.bonus_coins || 0);
              const totalCoins = baseCoins + bonusCoins;
              const bonusPct =
                baseCoins > 0 && bonusCoins > 0 ? Math.round((bonusCoins / baseCoins) * 100) : 0;

              return (
                <div
                  key={pack.pack_key}
                  className={`rounded-3xl border p-5 flex flex-col justify-between gap-4 transition-all hover:-translate-y-0.5 shadow-sm hover:shadow-lg ${
                    pack.is_popular
                      ? 'border-amber-400/60 bg-gradient-to-b from-[#0b1021] via-[#131b35] to-[#0f172a] text-white shadow-xl'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:border-amber-400/50'
                  }`}
                >
                  {/* Card Header */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-black uppercase tracking-wider truncate ${
                          pack.is_popular
                            ? 'text-amber-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {pack.name_en}
                      </span>

                      {pack.is_popular ? (
                        <span className="inline-flex items-center rounded-full bg-amber-400 text-slate-950 px-2.5 py-0.5 text-[10px] font-black shrink-0">
                          {t('s4.economy.coinPacks.mostPopular', { defaultValue: 'Most Popular' })}
                        </span>
                      ) : bonusPct > 0 ? (
                        <span className="inline-flex items-center rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-black shrink-0">
                          +{bonusPct}%
                        </span>
                      ) : null}
                    </div>

                    {/* Total Coins */}
                    <div className="flex items-baseline gap-2">
                      <Coins
                        className={`w-5 h-5 shrink-0 ${
                          pack.is_popular ? 'text-amber-300' : 'text-amber-500'
                        }`}
                      />
                      <span className="text-2xl sm:text-3xl font-black tracking-tight" dir="ltr">
                        {totalCoins.toLocaleString(locale)}
                      </span>
                      <span
                        className={`text-xs font-bold ${
                          pack.is_popular ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {t('phase7.common.coins', { defaultValue: 'Coins' })}
                      </span>
                    </div>

                    {/* Base + Bonus Breakdown */}
                    <div
                      className={`rounded-2xl border p-3 space-y-1.5 text-xs ${
                        pack.is_popular
                          ? 'border-white/10 bg-white/[0.05]'
                          : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={
                            pack.is_popular ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {t('s4.agency.pricingPackages.baseCoins', { defaultValue: 'Base Coins' })}
                        </span>
                        <span className="font-bold" dir="ltr">
                          {baseCoins.toLocaleString(locale)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={
                            pack.is_popular
                              ? 'text-emerald-300'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {t('phase7.wallet.bonus_label', { defaultValue: 'Bonus Coins' })}
                        </span>
                        <span
                          className={`font-black ${
                            pack.is_popular
                              ? 'text-emerald-300'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                          dir="ltr"
                        >
                          +{bonusCoins.toLocaleString(locale)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Price & Buy/Gift CTA */}
                  <div className="pt-2 flex items-center justify-between gap-3">
                    <div dir="ltr" className="min-w-0">
                      <span className="text-xl sm:text-2xl font-black block leading-tight">
                        {formatPrice(pack.price_usd, { includeUsdSuffix: false })}
                      </span>
                      {isShowingLocal && (
                        <span className="text-[11px] font-semibold opacity-70 block">
                          ({formatUsd(pack.price_usd, true)})
                        </span>
                      )}
                    </div>

                    <Button
                      type="button"
                      disabled={disabledGift}
                      onClick={() => handleBuyPack(pack)}
                      className={`flex-1 h-11 rounded-xl font-black text-xs shadow-md transition-all ${
                        pack.is_popular
                          ? 'bg-gradient-to-r from-amber-400 via-orange-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950'
                          : 'bg-gradient-to-r from-slate-900 to-indigo-950 dark:from-indigo-600 dark:to-indigo-500 hover:opacity-95 text-white'
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5 me-1.5 shrink-0" />
                      <span className="truncate">
                        {disabledGift
                          ? t('phase7.gift.select_friend_first', { defaultValue: 'Select friend' })
                          : isGiftMode
                            ? t('phase7.gift.send_gift_btn', { defaultValue: 'Gift Now' })
                            : isAr
                              ? 'اشحن الآن · بطاقة / PayPal'
                              : t('phase21.coins.buy_gift_now', { defaultValue: 'Buy / Gift Now' })}
                      </span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Prominent Protected Country Recharge Agents Switcher */}
      <div className="rounded-3xl border border-emerald-500/25 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 flex flex-wrap gap-4 items-center justify-between shadow-lg">
        <div className="flex gap-3.5 items-start sm:items-center">
          <div className="bg-emerald-500/20 border border-emerald-400/35 p-2.5 rounded-2xl shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-300" />
          </div>
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              <Lock className="w-3 h-3" />
              {t('phase21.escrow.banner.badge', { defaultValue: 'Famo Trust Shield · 20-Min Hold' })}
            </div>
            <p className="text-sm font-black text-white">
              {t('s4.economy.coinPacks.valueTipTitle', {
                defaultValue: 'Prefer local bank or cash wallet payment?',
              })}
            </p>
            <p className="text-xs text-slate-300">
              {t('phase21.coins.agents_switcher_desc', {
                defaultValue:
                  'Lock Coins in 20-minute escrow with an active Verified Country Recharge Agent before you pay offline.',
              })}
            </p>
          </div>
        </div>

        <Button
          type="button"
          onClick={handleOpenAgents}
          className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black rounded-xl px-4 h-10 shrink-0"
        >
          <Globe2 className="w-4 h-4 me-1.5" />
          {t('phase21.coins.open_agents_tab_btn', {
            defaultValue: 'Open Protected Recharge Agents',
          })}
        </Button>
      </div>

      {checkoutPack && (
        <PayPalCheckoutModal
          open={Boolean(checkoutPack)}
          onOpenChange={(open) => {
            if (!open) setCheckoutPack(null);
          }}
          paymentMode="electronic"
          orderKind="coin_pack"
          itemKey={checkoutPack.pack_key}
          customCoins={checkoutPack.isCustom ? checkoutPack.base_coins : null}
          customUsd={checkoutPack.isCustom ? checkoutPack.price_usd : null}
          title={`${checkoutPack.name_en} (${(
            Number(checkoutPack.base_coins) + Number(checkoutPack.bonus_coins || 0)
          ).toLocaleString(locale)} Coins)`}
          subtitle={t('phase7.paypal.instant_coin_delivery')}
          amountUsd={checkoutPack.price_usd}
          recipient={isGiftMode ? recipient : null}
          giftMessage={isGiftMode ? giftMessage : ''}
          onSuccess={() => {
            refreshBalance?.();
          }}
        />
      )}
    </div>
  );
}
