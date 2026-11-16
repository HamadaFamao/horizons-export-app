import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  Check,
  Coins,
  CreditCard,
  Crown,
  Gem,
  Shield,
  Sparkles,
  Star,
  Wallet,
  Zap,
} from 'lucide-react';
import CoinPacksSection from '@/components/CoinPacksSection';
import AppHeader from '@/components/AppHeader';
import RecipientGiftPicker from '@/components/economy/RecipientGiftPicker';
import PayPalCheckoutModal from '@/components/economy/PayPalCheckoutModal';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { useToast } from '@/components/ui/use-toast';
import {
  fetchEconomyConfig,
  fetchVipPlanCatalog,
  preloadPayPalSdk,
  purchaseOrGiftVipWithCoins,
} from '@/lib/economyService';
import { getVipInfo, getVipStyle } from '@/utils/vip';

const DEFAULT_VIP_ROWS = [
  { plan_key: 'spark-week', tier_number: 1, billing_cycle: 'weekly', price_usd: 2.99, price_coins: 3000, ai_monthly_quota: 2, duration_days: 7, is_popular: false },
  { plan_key: 'vip-silver-monthly', tier_number: 2, billing_cycle: 'monthly', price_usd: 4.99, price_coins: 5000, ai_monthly_quota: 4, duration_days: 30, is_popular: false },
  { plan_key: 'vip-silver-yearly', tier_number: 2, billing_cycle: 'yearly', price_usd: 44.99, price_coins: 45000, ai_monthly_quota: 4, duration_days: 365, is_popular: false },
  { plan_key: 'vip-gold-monthly', tier_number: 3, billing_cycle: 'monthly', price_usd: 9.99, price_coins: 10000, ai_monthly_quota: 10, duration_days: 30, is_popular: true },
  { plan_key: 'vip-gold-yearly', tier_number: 3, billing_cycle: 'yearly', price_usd: 89.99, price_coins: 90000, ai_monthly_quota: 10, duration_days: 365, is_popular: true },
  { plan_key: 'vip-platinum-monthly', tier_number: 4, billing_cycle: 'monthly', price_usd: 19.99, price_coins: 20000, ai_monthly_quota: 25, duration_days: 30, is_popular: false },
  { plan_key: 'vip-platinum-yearly', tier_number: 4, billing_cycle: 'yearly', price_usd: 179.99, price_coins: 180000, ai_monthly_quota: 25, duration_days: 365, is_popular: false },
  { plan_key: 'vip-diamond-elite-monthly', tier_number: 5, billing_cycle: 'monthly', price_usd: 39.99, price_coins: 40000, ai_monthly_quota: -1, duration_days: 30, is_popular: false },
  { plan_key: 'vip-diamond-elite-yearly', tier_number: 5, billing_cycle: 'yearly', price_usd: 359.99, price_coins: 360000, ai_monthly_quota: -1, duration_days: 365, is_popular: false },
];

export default function PlansPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, refreshUserProfile } = useAuth();
  const { balance, gems, fetchWalletData } = useCoins();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState('subscriptions');
  const [billingPeriod, setBillingPeriod] = useState('monthly');
  const [catalogRows, setCatalogRows] = useState(DEFAULT_VIP_ROWS);
  const [allowCoinVip, setAllowCoinVip] = useState(true);
  const [checkoutTarget, setCheckoutTarget] = useState(null);
  const [selectedTierKey, setSelectedTierKey] = useState('vip-gold');
  const tierColRefs = useRef({});

  const [isGiftMode, setIsGiftMode] = useState(false);
  const [recipient, setRecipient] = useState(null);
  const [giftMessage, setGiftMessage] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'coins' || tabParam === 'subscriptions') {
      setActiveTab(tabParam);
    }
  }, [location.search]);

  useEffect(() => {
    preloadPayPalSdk();
    let mounted = true;
    (async () => {
      try {
        const [rows, cfg] = await Promise.all([
          fetchVipPlanCatalog(),
          fetchEconomyConfig(),
        ]);
        if (mounted && Array.isArray(rows) && rows.length > 0) {
          setCatalogRows(rows);
        }
        if (mounted && cfg) {
          setAllowCoinVip(cfg.allow_coin_vip_purchase !== false);
        }
      } catch {
        /* fallback keeps UI responsive */
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const catalogByKey = useMemo(() => {
    const map = {};
    catalogRows.forEach((row) => {
      map[row.plan_key] = row;
    });
    return map;
  }, [catalogRows]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    navigate(`/plans?tab=${tab}`, { replace: true });
  };

  const vipInfo = getVipInfo(profile);
  const vipStyle = getVipStyle(vipInfo.tier);

  const openPlanCheckout = (planKey, planTitle, paymentMode) => {
    if (!user) {
      navigate('/auth');
      return;
    }
    if (isGiftMode && !recipient?.profile_id) {
      toast({ title: t('phase7.gift.select_friend_first'), variant: 'destructive' });
      return;
    }
    const row = catalogByKey[planKey];
    if (!row) return;
    setCheckoutTarget({ row, title: planTitle, paymentMode });
  };

  const tierColumns = useMemo(
    () => [
      {
        id: 'spark-week',
        isSpark: true,
        planKey: 'spark-week',
        row: catalogByKey['spark-week'] || DEFAULT_VIP_ROWS[0],
        monthlyRow: catalogByKey['spark-week'] || DEFAULT_VIP_ROWS[0],
        name: t('s4.economy.plans.tiers.sparkWeek.name'),
        description: t('s4.economy.plans.tiers.sparkWeek.cardDescription'),
        badge: t('s4.economy.plans.tryVip7Days'),
        cycleLabel: t('s4.economy.plans.tiers.sparkWeek.duration'),
        aiQuota: t('phase7.plans.perks.ai_2'),
        cosmeticPerk: t('s4.economy.plans.tiers.sparkWeek.f1'),
        features: [
          t('s4.economy.plans.tiers.sparkWeek.f2'),
          t('s4.economy.plans.tiers.sparkWeek.f3'),
        ],
      },
      {
        id: 'vip-silver',
        planKey: `vip-silver-${billingPeriod}`,
        row:
          catalogByKey[`vip-silver-${billingPeriod}`] ||
          catalogByKey['vip-silver-monthly'] ||
          DEFAULT_VIP_ROWS[1],
        monthlyRow: catalogByKey['vip-silver-monthly'] || DEFAULT_VIP_ROWS[1],
        name: t('s4.economy.plans.tiers.vipSilver.name'),
        description: t('s4.economy.plans.tiers.vipSilver.description'),
        cycleLabel:
          billingPeriod === 'monthly'
            ? t('s4.economy.plans.perMonth')
            : t('s4.economy.plans.perYear'),
        aiQuota: t('phase7.plans.perks.ai_4'),
        cosmeticPerk: t('phase7.plans.perks.silver_cosmetic'),
        features: [
          t('s4.economy.plans.tiers.vipSilver.f1'),
          t('s4.economy.plans.tiers.vipSilver.f2'),
          t('s4.economy.plans.tiers.vipSilver.f3'),
        ],
      },
      {
        id: 'vip-gold',
        highlighted: true,
        planKey: `vip-gold-${billingPeriod}`,
        row:
          catalogByKey[`vip-gold-${billingPeriod}`] ||
          catalogByKey['vip-gold-monthly'] ||
          DEFAULT_VIP_ROWS[3],
        monthlyRow: catalogByKey['vip-gold-monthly'] || DEFAULT_VIP_ROWS[3],
        name: t('s4.economy.plans.tiers.vipGold.name'),
        description: t('s4.economy.plans.tiers.vipGold.description'),
        badge: t('s4.economy.plans.badges.mostPopular'),
        cycleLabel:
          billingPeriod === 'monthly'
            ? t('s4.economy.plans.perMonth')
            : t('s4.economy.plans.perYear'),
        aiQuota: t('phase7.plans.perks.ai_10'),
        cosmeticPerk: t('phase7.plans.perks.gold_cosmetic'),
        features: [
          t('s4.economy.plans.tiers.vipGold.f1'),
          t('s4.economy.plans.tiers.vipGold.f2'),
          t('s4.economy.plans.tiers.vipGold.f3'),
          t('phase7.plans.perks.vip_gifts_access'),
        ],
      },
      {
        id: 'vip-platinum',
        planKey: `vip-platinum-${billingPeriod}`,
        row:
          catalogByKey[`vip-platinum-${billingPeriod}`] ||
          catalogByKey['vip-platinum-monthly'] ||
          DEFAULT_VIP_ROWS[5],
        monthlyRow: catalogByKey['vip-platinum-monthly'] || DEFAULT_VIP_ROWS[5],
        name: t('s4.economy.plans.tiers.vipPlatinum.name'),
        description: t('s4.economy.plans.tiers.vipPlatinum.description'),
        cycleLabel:
          billingPeriod === 'monthly'
            ? t('s4.economy.plans.perMonth')
            : t('s4.economy.plans.perYear'),
        aiQuota: t('phase7.plans.perks.ai_25'),
        cosmeticPerk: t('phase7.plans.perks.platinum_cosmetic'),
        features: [
          t('s4.economy.plans.tiers.vipPlatinum.f1'),
          t('s4.economy.plans.tiers.vipPlatinum.f2'),
          t('s4.economy.plans.tiers.vipPlatinum.f3'),
        ],
      },
      {
        id: 'vip-diamond-elite',
        isDiamond: true,
        planKey: `vip-diamond-elite-${billingPeriod}`,
        row:
          catalogByKey[`vip-diamond-elite-${billingPeriod}`] ||
          catalogByKey['vip-diamond-elite-monthly'] ||
          DEFAULT_VIP_ROWS[7],
        monthlyRow: catalogByKey['vip-diamond-elite-monthly'] || DEFAULT_VIP_ROWS[7],
        name: t('s4.economy.plans.tiers.vipDiamond.name'),
        description: t('s4.economy.plans.tiers.vipDiamond.description'),
        badge: 'Elite',
        cycleLabel:
          billingPeriod === 'monthly'
            ? t('s4.economy.plans.perMonth')
            : t('s4.economy.plans.perYear'),
        aiQuota: t('phase7.plans.perks.ai_unlimited'),
        cosmeticPerk: t('phase7.plans.perks.diamond_vehicle'),
        features: [
          t('s4.economy.plans.tiers.vipDiamond.f1'),
          t('s4.economy.plans.tiers.vipDiamond.f2'),
          t('s4.economy.plans.tiers.vipDiamond.f3'),
        ],
      },
    ],
    [catalogByKey, billingPeriod, t]
  );

  const scrollToTier = (tierId) => {
    setSelectedTierKey(tierId);
    const el = tierColRefs.current[tierId];
    if (el?.scrollIntoView) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

  const disabledGift = isGiftMode && !recipient;

  return (
    <>
      <Helmet>
        <title>
          {activeTab === 'coins'
            ? t('s4.economy.plans.metaCoinsTitle')
            : t('s4.economy.plans.metaPlansTitle')}
        </title>
      </Helmet>

      <div dir={i18n.dir()} className="min-h-screen bg-slate-50 flex flex-col">
        <AppHeader />

        {/* Compact Obsidian Header */}
        <section className="bg-gradient-to-br from-[#090d16] via-[#11182c] to-[#1d1136] text-white border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 py-5 sm:py-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-400/30 px-3 py-0.5 text-[11px] font-bold text-amber-300 mb-1.5">
                  <Crown className="w-3.5 h-3.5" />
                  {t('phase7.checkout.secure_badge')}
                </div>
                <h1 className="text-xl sm:text-3xl font-black tracking-tight">
                  {t('s4.economy.plans.headerTitle')}
                </h1>
              </div>

              {user && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/wallet')}
                    className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 hover:bg-white/15 transition-colors"
                  >
                    <Coins className="w-4 h-4 text-amber-400" />
                    <span dir="ltr">{balance.toLocaleString(locale)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/wallet?tab=convert')}
                    className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 hover:bg-white/15 transition-colors"
                  >
                    <Gem className="w-4 h-4 text-cyan-400" />
                    <span dir="ltr">{gems.toLocaleString(locale)}</span>
                  </button>
                  {vipInfo.isVip && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-black ${
                        vipStyle.badgeClassName || 'bg-amber-400 text-slate-950'
                      }`}
                    >
                      <Crown className="w-3.5 h-3.5" />
                      {vipInfo.label}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleTabChange('subscriptions')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  activeTab === 'subscriptions'
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-lg'
                    : 'bg-white/10 text-slate-200 hover:bg-white/15'
                }`}
              >
                <Shield className="w-4 h-4" />
                {t('s4.economy.plans.tabs.subscriptions')}
              </button>
              <button
                onClick={() => handleTabChange('coins')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  activeTab === 'coins'
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-lg'
                    : 'bg-white/10 text-slate-200 hover:bg-white/15'
                }`}
              >
                <Star className="w-4 h-4" />
                {t('s4.economy.plans.tabs.coins')}
              </button>
            </div>
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-5 sm:py-7 w-full space-y-5">
          {user && (
            <RecipientGiftPicker
              compact
              isGiftMode={isGiftMode}
              onToggleGiftMode={(val) => {
                setIsGiftMode(val);
                if (!val) setRecipient(null);
              }}
              recipient={recipient}
              onSelectRecipient={setRecipient}
              giftMessage={giftMessage}
              onGiftMessageChange={setGiftMessage}
            />
          )}

          {activeTab === 'subscriptions' && (
            <div className="space-y-5 animate-in fade-in duration-300">
              {/* Unified Side-by-Side VIP Comparison Board Window */}
              <div className="rounded-3xl border border-slate-200 bg-white shadow-xl overflow-hidden">
                {/* Board Controls Header */}
                <div className="p-3 sm:p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-amber-500 fill-amber-400" />
                      {t('phase7.matrix.vip_board_title')}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-slate-200/80 text-slate-700 px-2.5 py-0.5 text-[11px] font-bold">
                      {t('s4.economy.plans.tiers.free.name')}: $0.00
                    </span>
                  </div>

                  {/* Monthly / Yearly Toggle */}
                  <div className="flex items-center gap-1 bg-white p-1 rounded-full border border-slate-200 shadow-sm">
                    <button
                      type="button"
                      onClick={() => setBillingPeriod('monthly')}
                      className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
                        billingPeriod === 'monthly'
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t('s4.economy.plans.billing.monthly')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingPeriod('yearly')}
                      className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                        billingPeriod === 'yearly'
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t('s4.economy.plans.billing.yearly')}
                      <span className="text-[10px] bg-emerald-500 text-white font-black px-1.5 py-0.5 rounded-full">
                        {t('s4.economy.plans.billing.saveUpTo')}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Instant 5-Tier Price Strip (Always Side-by-Side Across Screen) */}
                <div className="grid grid-cols-5 gap-1 bg-slate-900 text-white p-2 border-b border-white/10">
                  {tierColumns.map((tier) => {
                    const active = selectedTierKey === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => scrollToTier(tier.id)}
                        className={`rounded-xl px-1.5 py-1.5 text-center transition border ${
                          active
                            ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm'
                            : tier.highlighted
                              ? 'bg-blue-500/20 text-blue-100 border-blue-400/40'
                              : tier.isDiamond
                                ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35'
                                : 'bg-white/5 text-slate-200 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <div className="text-[10px] font-bold truncate">{tier.name}</div>
                        <div className="text-xs font-black" dir="ltr">
                          ${Number(tier.row.price_usd).toFixed(2)}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Side-by-Side Table-Like Comparison Matrix */}
                <div className="flex overflow-x-auto snap-x snap-mandatory lg:grid lg:grid-cols-5 divide-x rtl:divide-x-reverse divide-slate-200">
                  {tierColumns.map((tier) => {
                    const savingsPct =
                      !tier.isSpark &&
                      billingPeriod === 'yearly' &&
                      tier.monthlyRow &&
                      Number(tier.monthlyRow.price_usd) > 0
                        ? Math.round(
                            ((Number(tier.monthlyRow.price_usd) * 12 - Number(tier.row.price_usd)) /
                              (Number(tier.monthlyRow.price_usd) * 12)) *
                              100
                          )
                        : 0;

                    return (
                      <div
                        key={tier.id}
                        ref={(el) => {
                          tierColRefs.current[tier.id] = el;
                        }}
                        onClick={() => setSelectedTierKey(tier.id)}
                        className={`min-w-[205px] sm:min-w-[220px] lg:min-w-0 shrink-0 snap-start flex flex-col justify-between transition-colors ${
                          tier.isDiamond
                            ? 'bg-gradient-to-b from-[#090d16] via-[#131932] to-[#1e1036] text-white'
                            : tier.highlighted
                              ? 'bg-gradient-to-b from-blue-50/70 via-white to-indigo-50/40 text-slate-900'
                              : tier.isSpark
                                ? 'bg-gradient-to-b from-amber-50/80 via-white to-orange-50/30 text-slate-900'
                                : 'bg-white text-slate-900'
                        }`}
                      >
                        {/* Row 1: Tier Header */}
                        <div
                          className={`p-3.5 border-b min-h-[82px] flex flex-col justify-between ${
                            tier.isDiamond ? 'border-white/10' : 'border-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <h3 className="text-sm sm:text-base font-black flex items-center gap-1.5 truncate">
                              {tier.name}
                              {tier.isDiamond && <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                            </h3>
                            <Crown
                              className={`w-4 h-4 shrink-0 ${
                                tier.isDiamond
                                  ? 'text-cyan-400'
                                  : tier.highlighted
                                    ? 'text-blue-600'
                                    : 'text-amber-500'
                              }`}
                            />
                          </div>
                          {tier.badge ? (
                            <span
                              className={`inline-block w-fit rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                tier.highlighted
                                  ? 'bg-blue-600 text-white'
                                  : tier.isDiamond
                                    ? 'bg-cyan-400 text-slate-950'
                                    : 'bg-amber-500 text-white'
                              }`}
                            >
                              {tier.badge}
                            </span>
                          ) : (
                            <p
                              className={`text-[11px] line-clamp-2 ${
                                tier.isDiamond ? 'text-slate-300' : 'text-slate-500'
                              }`}
                            >
                              {tier.description}
                            </p>
                          )}
                        </div>

                        {/* Row 2: Aligned Price & Coin Equivalent Cell */}
                        <div
                          className={`p-3.5 border-b min-h-[86px] flex flex-col justify-center ${
                            tier.isDiamond
                              ? 'border-white/10 bg-white/[0.04]'
                              : 'border-slate-100 bg-slate-50/70'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-1" dir="ltr">
                            <span className="text-2xl font-black">
                              ${Number(tier.row.price_usd).toFixed(2)}
                            </span>
                            <span
                              className={`text-[11px] font-semibold ${
                                tier.isDiamond ? 'text-slate-300' : 'text-slate-500'
                              }`}
                            >
                              {tier.cycleLabel}
                            </span>
                          </div>
                          {allowCoinVip && (
                            <div
                              className={`text-[11px] font-bold flex items-center gap-1 mt-1 ${
                                tier.isDiamond ? 'text-amber-300' : 'text-amber-700'
                              }`}
                              dir="ltr"
                            >
                              <Coins className="w-3 h-3" />
                              {Number(tier.row.price_coins).toLocaleString(locale)} {t('phase7.common.coins')}
                            </div>
                          )}
                          {savingsPct > 0 && (
                            <span className="mt-1 inline-block w-fit bg-emerald-500/15 border border-emerald-400/30 text-emerald-500 px-2 py-0.5 rounded-full text-[10px] font-black">
                              {t('s4.economy.plans.savePercent', { percent: savingsPct })}
                            </span>
                          )}
                        </div>

                        {/* Row 3: Instant Checkout CTA Cell (Directly under price) */}
                        <div
                          className={`p-3 border-b space-y-1.5 min-h-[90px] flex flex-col justify-center ${
                            tier.isDiamond ? 'border-white/10' : 'border-slate-100'
                          }`}
                        >
                          <Button
                            type="button"
                            size="sm"
                            disabled={disabledGift}
                            onClick={() => openPlanCheckout(tier.planKey, tier.name, 'electronic')}
                            className={`w-full h-9 rounded-xl font-bold text-xs shadow-sm ${
                              tier.isDiamond
                                ? 'bg-gradient-to-r from-cyan-400 to-indigo-500 hover:from-cyan-500 hover:to-indigo-600 text-slate-950'
                                : tier.highlighted
                                  ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                  : 'bg-slate-900 hover:bg-slate-800 text-white'
                            }`}
                          >
                            <CreditCard className="w-3.5 h-3.5 me-1.5 shrink-0" />
                            <span className="truncate">{t('phase7.plans.pay_paypal_card')}</span>
                          </Button>

                          {allowCoinVip && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={disabledGift}
                              onClick={() => openPlanCheckout(tier.planKey, tier.name, 'coins')}
                              className={`w-full h-8 rounded-xl font-bold text-[11px] ${
                                tier.isDiamond
                                  ? 'border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white'
                                  : 'border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100'
                              }`}
                            >
                              <Wallet className="w-3 h-3 me-1 shrink-0" />
                              <span className="truncate">
                                {isGiftMode
                                  ? t('phase7.plans.gift_with_coins')
                                  : t('phase7.plans.activate_with_coins')}
                              </span>
                            </Button>
                          )}
                        </div>

                        {/* Row 4: Aligned Perks Comparison Rows */}
                        <div className="p-3.5 space-y-2 flex-1 text-xs">
                          <div
                            className={`rounded-lg px-2 py-1.5 font-semibold text-[11px] flex items-center gap-1.5 ${
                              tier.isDiamond
                                ? 'bg-white/10 text-cyan-200'
                                : 'bg-indigo-50 text-indigo-800'
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{tier.aiQuota}</span>
                          </div>
                          <div
                            className={`rounded-lg px-2 py-1.5 font-semibold text-[11px] flex items-center gap-1.5 ${
                              tier.isDiamond
                                ? 'bg-amber-400/15 text-amber-200'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            <Crown className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{tier.cosmeticPerk}</span>
                          </div>
                          <ul className="space-y-1.5 pt-1">
                            {tier.features.map((feature, idx) => (
                              <li key={idx} className="flex items-start gap-1.5">
                                <Check
                                  className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                    tier.isDiamond ? 'text-cyan-400' : 'text-emerald-500'
                                  }`}
                                  strokeWidth={3}
                                />
                                <span
                                  className={`text-[11px] leading-snug ${
                                    tier.isDiamond ? 'text-slate-200' : 'text-slate-700'
                                  }`}
                                >
                                  {feature}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Compact Security Guarantee Bar */}
              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex gap-3 items-center">
                <div className="bg-blue-100 p-2 rounded-full shrink-0">
                  <Shield className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-blue-900">{t('s4.economy.plans.guaranteeTitle')}</h3>
                  <p className="text-xs text-blue-800">{t('s4.economy.plans.guaranteeDesc')}</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'coins' && (
            <CoinPacksSection
              hideGiftPicker={Boolean(user)}
              isGiftMode={isGiftMode}
              onToggleGiftMode={setIsGiftMode}
              recipient={recipient}
              onSelectRecipient={setRecipient}
              giftMessage={giftMessage}
              onGiftMessageChange={setGiftMessage}
            />
          )}
        </div>
      </div>

      {checkoutTarget && (
        <PayPalCheckoutModal
          open={Boolean(checkoutTarget)}
          onOpenChange={(open) => {
            if (!open) setCheckoutTarget(null);
          }}
          paymentMode={checkoutTarget.paymentMode}
          orderKind="vip_plan"
          itemKey={checkoutTarget.row.plan_key}
          title={checkoutTarget.title}
          subtitle={`${checkoutTarget.row.duration_days} days`}
          amountUsd={checkoutTarget.row.price_usd}
          amountCoins={checkoutTarget.row.price_coins}
          walletCoinsBalance={balance}
          recipient={isGiftMode ? recipient : null}
          giftMessage={isGiftMode ? giftMessage : ''}
          onPayWithCoins={async () => {
            const res = await purchaseOrGiftVipWithCoins({
              planKey: checkoutTarget.row.plan_key,
              recipientProfileId: isGiftMode ? recipient?.profile_id : null,
              message: isGiftMode ? giftMessage : null,
              expectedCoins: checkoutTarget.row.price_coins,
            });
            await Promise.all([
              fetchWalletData(),
              user?.id ? refreshUserProfile(user.id) : Promise.resolve(),
            ]);
            return res;
          }}
          onSuccess={async () => {
            await Promise.all([
              fetchWalletData(),
              user?.id ? refreshUserProfile(user.id) : Promise.resolve(),
            ]);
          }}
        />
      )}
    </>
  );
}
