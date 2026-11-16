import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeftRight,
  Coins,
  CreditCard,
  DollarSign,
  Globe2,
  Loader2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import RecipientGiftPicker from '@/components/economy/RecipientGiftPicker';
import PayPalCheckoutModal from '@/components/economy/PayPalCheckoutModal';
import { fetchCoinPackages, fetchEconomyConfig } from '@/lib/economyService';
import { useCoins } from '@/contexts/CoinsContext';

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
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { refreshBalance } = useCoins();

  const [packs, setPacks] = useState(FALLBACK_PACKS);
  const [coinsPerUsd, setCoinsPerUsd] = useState(1000);
  const [loading, setLoading] = useState(true);
  const [internalGiftMode, setInternalGiftMode] = useState(false);
  const [internalRecipient, setInternalRecipient] = useState(null);
  const [internalGiftMessage, setInternalGiftMessage] = useState('');
  const [checkoutPack, setCheckoutPack] = useState(null);

  const [customCoinsInput, setCustomCoinsInput] = useState('2000');
  const [customUsdInput, setCustomUsdInput] = useState('2.00');
  const [activeTierKey, setActiveTierKey] = useState('pack_10');
  const colRefs = useRef({});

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
      cleaned = cleaned.slice(0, dotIdx + 1) + cleaned.slice(dotIdx + 1).replace(/\./g, '').slice(0, 2);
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
      name_en: t('phase7.custom_pack.title'),
      price_usd: roundedCustomUsd,
      base_coins: computedCustomCoins,
      bonus_coins: 0,
    });
  };

  const scrollToTier = (key) => {
    setActiveTierKey(key);
    const el = colRefs.current[key];
    if (el?.scrollIntoView) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

  const disabledGift = isGiftMode && !recipient;

  return (
    <div dir={i18n.dir()} className="space-y-4 animate-in fade-in duration-300">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2">
            <Coins className="w-5 h-5 text-amber-500" />
            {t('s4.economy.coinPacks.title')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            {t('phase7.matrix.coins_compare_hint')}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-200 text-amber-900 px-3 py-1 text-xs font-black">
          <Sparkles className="w-3.5 h-3.5 text-amber-600" />
          1,000 {t('phase7.common.coins')} = $1.00 USD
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
        <div className="flex justify-center py-8">
          <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
        </div>
      ) : (
        /* Side-by-Side Comparison Pricing Board Window */
        <div className="rounded-3xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          {/* Quick All-Tiers Side-by-Side Price Strip */}
          <div className="bg-gradient-to-r from-[#090d16] via-[#131b35] to-[#1a1335] text-white px-2 py-2 border-b border-white/10">
            <div className="flex overflow-x-auto lg:grid lg:grid-cols-7 gap-1.5 no-scrollbar">
              {packs.map((pack) => {
                const total = Number(pack.base_coins || 0) + Number(pack.bonus_coins || 0);
                const selected = activeTierKey === pack.pack_key;
                return (
                  <button
                    key={pack.pack_key}
                    type="button"
                    onClick={() => scrollToTier(pack.pack_key)}
                    className={`min-w-[82px] flex-1 rounded-xl px-2 py-1.5 text-center transition border ${
                      selected
                        ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm'
                        : pack.is_popular
                          ? 'bg-amber-400/15 text-amber-200 border-amber-400/35 hover:bg-amber-400/25'
                          : 'bg-white/5 text-slate-200 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    <div className="text-[10px] font-bold truncate">{pack.name_en}</div>
                    <div className="text-xs font-black" dir="ltr">
                      ${Number(pack.price_usd).toFixed(0)} · {total >= 1000 ? `${(total / 1000).toFixed(total % 1000 === 0 ? 0 : 1)}K` : total}
                    </div>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => scrollToTier('custom')}
                className={`min-w-[88px] flex-1 rounded-xl px-2 py-1.5 text-center transition border ${
                  activeTierKey === 'custom'
                    ? 'bg-indigo-400 text-slate-950 border-indigo-300 shadow-sm'
                    : 'bg-indigo-500/20 text-indigo-200 border-indigo-400/35 hover:bg-indigo-500/30'
                }`}
              >
                <div className="text-[10px] font-bold truncate">{t('phase7.custom_pack.short_label')}</div>
                <div className="text-xs font-black" dir="ltr">
                  {isCustomValid ? `$${roundedCustomUsd.toFixed(2)}` : t('phase7.custom_pack.type_badge')}
                </div>
              </button>
            </div>
          </div>

          {/* Side-by-Side Table-Style Comparison Columns */}
          <div className="flex overflow-x-auto snap-x snap-mandatory lg:grid lg:grid-cols-7 divide-x rtl:divide-x-reverse divide-slate-200">
            {packs.map((pack) => {
              const baseCoins = Number(pack.base_coins || 0);
              const bonusCoins = Number(pack.bonus_coins || 0);
              const totalCoins = baseCoins + bonusCoins;
              const bonusPct =
                baseCoins > 0 && bonusCoins > 0 ? Math.round((bonusCoins / baseCoins) * 100) : 0;

              return (
                <div
                  key={pack.pack_key}
                  ref={(el) => {
                    colRefs.current[pack.pack_key] = el;
                  }}
                  onClick={() => setActiveTierKey(pack.pack_key)}
                  className={`min-w-[162px] sm:min-w-[175px] lg:min-w-0 shrink-0 snap-start flex flex-col justify-between transition-colors ${
                    pack.is_popular
                      ? 'bg-gradient-to-b from-[#0b1021] via-[#131b35] to-[#0f172a] text-white'
                      : activeTierKey === pack.pack_key
                        ? 'bg-amber-50/50 text-slate-900'
                        : 'bg-white text-slate-900 hover:bg-slate-50/70'
                  }`}
                >
                  {/* Row 1: Tier Name & Bonus Pill */}
                  <div
                    className={`p-3 border-b min-h-[64px] flex flex-col justify-between ${
                      pack.is_popular ? 'border-white/10' : 'border-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[11px] font-black uppercase tracking-wider truncate ${
                          pack.is_popular ? 'text-amber-300' : 'text-slate-500'
                        }`}
                      >
                        {pack.name_en}
                      </span>
                      {bonusPct > 0 && (
                        <span className="inline-flex items-center rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-500 px-1.5 py-0.5 text-[10px] font-black shrink-0">
                          +{bonusPct}%
                        </span>
                      )}
                    </div>
                    {pack.is_popular ? (
                      <span className="inline-block w-fit rounded-full bg-amber-400 text-slate-950 px-2 py-0.5 text-[10px] font-black">
                        {t('s4.economy.coinPacks.mostPopular')}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400 font-medium">
                        {bonusPct > 0 ? t('phase7.matrix.extra_bonus') : t('phase7.matrix.standard_rate')}
                      </span>
                    )}
                  </div>

                  {/* Row 2: Total Coins */}
                  <div
                    className={`p-3 border-b min-h-[72px] flex flex-col justify-center ${
                      pack.is_popular ? 'border-white/10' : 'border-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Coins className={`w-4 h-4 shrink-0 ${pack.is_popular ? 'text-amber-300' : 'text-amber-500'}`} />
                      <span className="text-lg xl:text-xl font-black tracking-tight" dir="ltr">
                        {totalCoins.toLocaleString(locale)}
                      </span>
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        pack.is_popular ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {t('phase7.common.coins')}
                    </div>
                  </div>

                  {/* Row 3: Base + Bonus Comparison Cells */}
                  <div
                    className={`p-3 border-b space-y-1 text-[11px] min-h-[60px] ${
                      pack.is_popular ? 'border-white/10 bg-white/[0.03]' : 'border-slate-100 bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={pack.is_popular ? 'text-slate-300' : 'text-slate-500'}>
                        {t('s4.agency.pricingPackages.baseCoins')}
                      </span>
                      <span className="font-bold" dir="ltr">
                        {baseCoins.toLocaleString(locale)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className={pack.is_popular ? 'text-emerald-300' : 'text-emerald-600'}>
                        {t('phase7.wallet.bonus_label')}
                      </span>
                      <span
                        className={`font-bold ${pack.is_popular ? 'text-emerald-300' : 'text-emerald-600'}`}
                        dir="ltr"
                      >
                        +{bonusCoins.toLocaleString(locale)}
                      </span>
                    </div>
                  </div>

                  {/* Row 4: Price + Instant Pay CTA */}
                  <div className="p-3 mt-auto space-y-2">
                    <div className="text-center" dir="ltr">
                      <span className="text-xl font-black">${Number(pack.price_usd).toFixed(2)}</span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={disabledGift}
                      onClick={() => handleBuyPack(pack)}
                      className={`w-full h-9 rounded-xl font-black text-xs shadow-sm ${
                        pack.is_popular
                          ? 'bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5 me-1 shrink-0" />
                      <span className="truncate">
                        {disabledGift
                          ? t('phase7.gift.select_friend_first')
                          : isGiftMode
                            ? t('phase7.gift.send_gift_btn')
                            : t('phase7.matrix.buy_now')}
                      </span>
                    </Button>
                  </div>
                </div>
              );
            })}

            {/* Column 7: Bidirectional Interactive Custom Pack Card */}
            <div
              ref={(el) => {
                colRefs.current.custom = el;
              }}
              onClick={() => setActiveTierKey('custom')}
              className="min-w-[230px] sm:min-w-[245px] lg:min-w-0 shrink-0 snap-start flex flex-col justify-between bg-gradient-to-b from-indigo-50/90 via-white to-amber-50/40 text-slate-900"
            >
              {/* Row 1: Custom Header */}
              <div className="p-3 border-b border-indigo-100 min-h-[64px] flex flex-col justify-between">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700 flex items-center gap-1">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    {t('phase7.custom_pack.title')}
                  </span>
                  <span className="rounded-full bg-indigo-600 text-white px-2 py-0.5 text-[10px] font-black">
                    {t('phase7.custom_pack.type_badge')}
                  </span>
                </div>
                <span className="text-[10px] text-indigo-700/80 font-semibold">
                  {t('phase7.custom_pack.subtitle')}
                </span>
              </div>

              {/* Row 2 & 3 Combined: Bidirectional Synced Inputs (Coins <-> USD) */}
              <div className="p-3 border-b border-indigo-100 space-y-2 flex-1 flex flex-col justify-center">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 flex items-center justify-between">
                    <span>{t('phase7.custom_pack.coins_label')}</span>
                    <Coins className="w-3 h-3 text-amber-500" />
                  </label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={customCoinsInput}
                    onChange={(e) => handleCustomCoinsChange(e.target.value)}
                    placeholder="2000"
                    className="h-8 text-xs font-black bg-white border-indigo-200 focus-visible:ring-indigo-500"
                  />
                </div>

                <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-indigo-600">
                  <ArrowLeftRight className="w-3 h-3" />
                  <span dir="ltr">{coinsPerUsd.toLocaleString(locale)} = $1.00</span>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-600 flex items-center justify-between">
                    <span>{t('phase7.custom_pack.usd_label')}</span>
                    <DollarSign className="w-3 h-3 text-emerald-600" />
                  </label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={customUsdInput}
                    onChange={(e) => handleCustomUsdChange(e.target.value)}
                    placeholder="2.00"
                    className="h-8 text-xs font-black bg-white border-indigo-200 focus-visible:ring-indigo-500"
                  />
                </div>

                <div className="text-[10px] text-slate-500 text-center">
                  {t('phase7.custom_pack.limits_hint')}
                </div>
              </div>

              {/* Row 4: Live Computed Price + Pay CTA */}
              <div className="p-3 mt-auto space-y-2">
                <div className="text-center" dir="ltr">
                  <span className="text-xl font-black text-indigo-900">
                    ${isCustomValid ? roundedCustomUsd.toFixed(2) : '0.00'}
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={disabledGift || !isCustomValid}
                  onClick={handleBuyCustom}
                  className="w-full h-9 rounded-xl font-black text-xs bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white shadow-sm"
                >
                  <CreditCard className="w-3.5 h-3.5 me-1 shrink-0" />
                  <span className="truncate">
                    {disabledGift
                      ? t('phase7.gift.select_friend_first')
                      : !isCustomValid
                        ? t('phase7.custom_pack.invalid_range_btn')
                        : isGiftMode
                          ? t('phase7.gift.send_gift_btn')
                          : t('phase7.checkout.pay_usd_btn', { usd: roundedCustomUsd.toFixed(2) })}
                  </span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Country Recharge Agents Strip */}
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-4 max-w-5xl mx-auto flex flex-wrap gap-3 items-center justify-between shadow-md">
        <div className="flex gap-3 items-center">
          <div className="bg-emerald-500/20 border border-emerald-400/30 p-2 rounded-xl shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-300" />
          </div>
          <div>
            <p className="text-xs sm:text-sm font-bold text-white">{t('s4.economy.coinPacks.valueTipTitle')}</p>
            <p className="text-[11px] text-slate-300">{t('phase7.wallet.agents_banner_desc')}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => navigate('/wallet?tab=agents')}
          className="bg-white/10 border-white/25 text-white hover:bg-white/20 hover:text-white"
        >
          <Globe2 className="w-4 h-4 me-1.5 text-amber-300" />
          {t('phase7.wallet.view_country_agents')}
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
