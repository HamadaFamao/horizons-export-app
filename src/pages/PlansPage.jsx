import React, { useEffect, useMemo, useState } from 'react';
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
  const [checkoutTarget, setCheckoutTarget] = useState(null); // { row, title, paymentMode }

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

  const freeTier = {
    id: 'free',
    name: t('s4.economy.plans.tiers.free.name'),
    description: t('s4.economy.plans.tiers.free.description'),
    features: [
      t('s4.economy.plans.tiers.free.f1'),
      t('s4.economy.plans.tiers.free.f2'),
      t('s4.economy.plans.tiers.free.f3'),
    ],
  };

  const sparkRow = catalogByKey['spark-week'] || DEFAULT_VIP_ROWS[0];

  const vipTiers = [
    {
      baseKey: 'vip-silver',
      tierNumber: 2,
      name: t('s4.economy.plans.tiers.vipSilver.name'),
      description: t('s4.economy.plans.tiers.vipSilver.description'),
      features: [
        t('s4.economy.plans.tiers.vipSilver.f1'),
        t('s4.economy.plans.tiers.vipSilver.f2'),
        t('s4.economy.plans.tiers.vipSilver.f3'),
        t('phase7.plans.perks.ai_4'),
        t('phase7.plans.perks.silver_cosmetic'),
      ],
      highlighted: false,
    },
    {
      baseKey: 'vip-gold',
      tierNumber: 3,
      name: t('s4.economy.plans.tiers.vipGold.name'),
      description: t('s4.economy.plans.tiers.vipGold.description'),
      features: [
        t('s4.economy.plans.tiers.vipGold.f1'),
        t('s4.economy.plans.tiers.vipGold.f2'),
        t('s4.economy.plans.tiers.vipGold.f3'),
        t('phase7.plans.perks.ai_10'),
        t('phase7.plans.perks.gold_cosmetic'),
        t('phase7.plans.perks.vip_gifts_access'),
      ],
      highlighted: true,
      badge: t('s4.economy.plans.badges.mostPopular'),
    },
    {
      baseKey: 'vip-platinum',
      tierNumber: 4,
      name: t('s4.economy.plans.tiers.vipPlatinum.name'),
      description: t('s4.economy.plans.tiers.vipPlatinum.description'),
      features: [
        t('s4.economy.plans.tiers.vipPlatinum.f1'),
        t('s4.economy.plans.tiers.vipPlatinum.f2'),
        t('s4.economy.plans.tiers.vipPlatinum.f3'),
        t('phase7.plans.perks.ai_25'),
        t('phase7.plans.perks.platinum_cosmetic'),
      ],
      highlighted: false,
    },
    {
      baseKey: 'vip-diamond-elite',
      tierNumber: 5,
      name: t('s4.economy.plans.tiers.vipDiamond.name'),
      description: t('s4.economy.plans.tiers.vipDiamond.description'),
      features: [
        t('s4.economy.plans.tiers.vipDiamond.f1'),
        t('s4.economy.plans.tiers.vipDiamond.f2'),
        t('s4.economy.plans.tiers.vipDiamond.f3'),
        t('phase7.plans.perks.ai_unlimited'),
        t('phase7.plans.perks.diamond_vehicle'),
      ],
      highlighted: false,
      isDiamond: true,
    },
  ];

  const renderTierCard = (tier) => {
    const planKey = `${tier.baseKey}-${billingPeriod}`;
    const monthlyRow = catalogByKey[`${tier.baseKey}-monthly`];
    const row = catalogByKey[planKey] || monthlyRow;
    if (!row) return null;

    const savingsPct =
      billingPeriod === 'yearly' && monthlyRow && Number(monthlyRow.price_usd) > 0
        ? Math.round(
            ((Number(monthlyRow.price_usd) * 12 - Number(row.price_usd)) /
              (Number(monthlyRow.price_usd) * 12)) *
              100
          )
        : 0;
    const disabledGift = isGiftMode && !recipient;

    return (
      <div
        key={tier.baseKey}
        className={`relative rounded-3xl transition-all flex flex-col h-full p-6 sm:p-7 ${
          tier.isDiamond
            ? 'bg-gradient-to-br from-[#090d16] via-[#131932] to-[#23103a] text-white border-2 border-cyan-400/50 shadow-2xl'
            : tier.highlighted
              ? 'ring-2 ring-blue-500 shadow-2xl bg-gradient-to-br from-white via-blue-50/70 to-indigo-50 text-slate-900'
              : 'border border-slate-200 bg-white text-slate-900 shadow-sm hover:shadow-md'
        }`}
      >
        {tier.badge && (
          <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 w-max">
            <span className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-4 py-1 rounded-full text-xs font-black uppercase tracking-wider shadow-md">
              {tier.badge}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 mb-1.5">
          <h3 className="text-xl font-black flex items-center gap-2">
            {tier.name}
            {tier.isDiamond && <Sparkles className="w-5 h-5 text-cyan-400" />}
          </h3>
          <Crown
            className={`w-5 h-5 ${
              tier.isDiamond
                ? 'text-cyan-400'
                : tier.highlighted
                  ? 'text-blue-600'
                  : 'text-amber-500'
            }`}
          />
        </div>

        <p
          className={`text-xs sm:text-sm mb-5 min-h-[38px] ${
            tier.isDiamond ? 'text-slate-300' : 'text-slate-600'
          }`}
        >
          {tier.description}
        </p>

        <div
          className={`rounded-2xl p-4 mb-5 ${
            tier.isDiamond
              ? 'bg-white/5 border border-white/10'
              : 'bg-slate-50 border border-slate-100'
          }`}
        >
          <div className="flex items-baseline justify-between gap-2" dir="ltr">
            <span className="text-3xl font-black">${Number(row.price_usd).toFixed(2)}</span>
            <span
              className={`text-xs font-semibold ${
                tier.isDiamond ? 'text-slate-300' : 'text-slate-500'
              }`}
            >
              {billingPeriod === 'monthly'
                ? t('s4.economy.plans.perMonth')
                : t('s4.economy.plans.perYear')}
            </span>
          </div>
          {allowCoinVip && (
            <div
              className={`text-xs font-bold flex items-center gap-1.5 mt-1.5 ${
                tier.isDiamond ? 'text-amber-300' : 'text-amber-700'
              }`}
              dir="ltr"
            >
              <Coins className="w-3.5 h-3.5" />
              {Number(row.price_coins).toLocaleString(locale)} {t('phase7.common.coins')}
            </div>
          )}
          {savingsPct > 0 && (
            <div className="mt-2 inline-block bg-emerald-500/15 border border-emerald-400/30 text-emerald-500 px-2.5 py-0.5 rounded-full text-[11px] font-black">
              {t('s4.economy.plans.savePercent', { percent: savingsPct })}
            </div>
          )}
        </div>

        {/* Strictly Separated Electronic vs Wallet Coins Checkout */}
        <div className="space-y-2 mb-6">
          <Button
            type="button"
            disabled={disabledGift}
            onClick={() => openPlanCheckout(planKey, tier.name, 'electronic')}
            className={`w-full h-11 rounded-xl font-bold shadow-sm ${
              tier.isDiamond
                ? 'bg-gradient-to-r from-cyan-400 to-indigo-500 hover:from-cyan-500 hover:to-indigo-600 text-slate-950'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            <CreditCard className="w-4 h-4 me-2" />
            {t('phase7.plans.pay_paypal_card')}
          </Button>

          {allowCoinVip && (
            <Button
              type="button"
              variant="outline"
              disabled={disabledGift}
              onClick={() => openPlanCheckout(planKey, tier.name, 'coins')}
              className={`w-full h-10 rounded-xl font-bold text-xs ${
                tier.isDiamond
                  ? 'border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white'
                  : 'border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 me-1.5" />
              {isGiftMode
                ? t('phase7.plans.gift_with_coins')
                : t('phase7.plans.activate_with_coins')}
            </Button>
          )}
        </div>

        <ul className="space-y-2.5 flex-1">
          {tier.features.map((feature, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <Check
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  tier.isDiamond ? 'text-cyan-400' : 'text-emerald-500'
                }`}
                strokeWidth={3}
              />
              <span
                className={`text-xs sm:text-sm leading-snug ${
                  tier.isDiamond ? 'text-slate-200' : 'text-slate-700'
                }`}
              >
                {feature}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  };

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

        {/* Royal Obsidian Top Hero */}
        <section className="bg-gradient-to-br from-[#090d16] via-[#11182c] to-[#1d1136] text-white border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 py-8 sm:py-10 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-400/30 px-3 py-1 text-xs font-bold text-amber-300 mb-2">
                  <Crown className="w-3.5 h-3.5" />
                  {t('phase7.checkout.secure_badge')}
                </div>
                <h1 className="text-2xl sm:text-4xl font-black tracking-tight">
                  {t('s4.economy.plans.headerTitle')}
                </h1>
                <p className="text-slate-300 text-sm mt-1">
                  {t('s4.economy.plans.headerSubtitle')}
                </p>
              </div>

              {user && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigate('/wallet')}
                    className="rounded-2xl bg-white/10 border border-white/15 px-4 py-2 text-xs font-bold flex items-center gap-2 hover:bg-white/15 transition-colors"
                  >
                    <Coins className="w-4 h-4 text-amber-400" />
                    <span dir="ltr">{balance.toLocaleString(locale)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/wallet?tab=convert')}
                    className="rounded-2xl bg-white/10 border border-white/15 px-4 py-2 text-xs font-bold flex items-center gap-2 hover:bg-white/15 transition-colors"
                  >
                    <Gem className="w-4 h-4 text-cyan-400" />
                    <span dir="ltr">{gems.toLocaleString(locale)}</span>
                  </button>
                  {vipInfo.isVip && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-black ${
                        vipStyle.badgeClassName || 'bg-amber-400 text-slate-950'
                      }`}
                    >
                      <Crown className="w-3.5 h-3.5" />
                      {vipInfo.label} • {vipInfo.expiresLabel}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleTabChange('subscriptions')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-bold transition-all ${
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
                className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-bold transition-all ${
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

        <div className="max-w-7xl mx-auto px-4 py-10 w-full space-y-10">
          {user && (
            <div className="max-w-2xl mx-auto">
              <RecipientGiftPicker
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
            </div>
          )}

          {activeTab === 'subscriptions' && (
            <div className="space-y-10 animate-in fade-in duration-500">
              <div className="flex justify-center items-center gap-2 bg-white p-1.5 rounded-full w-fit mx-auto shadow-sm border border-slate-200">
                <button
                  onClick={() => setBillingPeriod('monthly')}
                  className={`px-6 py-2 rounded-full text-sm font-bold transition-all ${
                    billingPeriod === 'monthly'
                      ? 'bg-slate-900 text-white shadow-md'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {t('s4.economy.plans.billing.monthly')}
                </button>
                <button
                  onClick={() => setBillingPeriod('yearly')}
                  className={`px-6 py-2 rounded-full text-sm font-bold transition-all flex items-center gap-2 ${
                    billingPeriod === 'yearly'
                      ? 'bg-slate-900 text-white shadow-md'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {t('s4.economy.plans.billing.yearly')}
                  <span className="text-[10px] bg-emerald-500 text-white font-black px-2 py-0.5 rounded-full">
                    {t('s4.economy.plans.billing.saveUpTo')}
                  </span>
                </button>
              </div>

              {/* Spark Week Spotlight + Silver + Gold + Platinum */}
              <div>
                <h2 className="text-2xl font-black text-slate-900 mb-6 text-center flex items-center justify-center gap-2">
                  <Zap className="w-6 h-6 text-amber-500 fill-amber-400" />
                  {t('s4.economy.plans.limitedTimeOffers')}
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
                  <div className="relative rounded-3xl border-2 border-amber-400 bg-gradient-to-br from-amber-50 via-yellow-50 to-orange-50 p-6 sm:p-7 shadow-lg flex flex-col h-full">
                    <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 w-max">
                      <span className="bg-gradient-to-r from-amber-500 to-orange-500 text-white px-4 py-1 rounded-full text-xs font-black uppercase tracking-wider shadow-sm">
                        {t('s4.economy.plans.tryVip7Days')}
                      </span>
                    </div>

                    <h3 className="text-xl font-black text-slate-900 mb-1.5">
                      {t('s4.economy.plans.tiers.sparkWeek.name')}
                    </h3>
                    <p className="text-slate-600 text-xs sm:text-sm mb-5 min-h-[38px]">
                      {t('s4.economy.plans.tiers.sparkWeek.cardDescription')}
                    </p>

                    <div className="rounded-2xl bg-white/80 border border-amber-200 p-4 mb-5">
                      <div className="flex items-baseline justify-between" dir="ltr">
                        <span className="text-3xl font-black text-amber-700">
                          ${Number(sparkRow.price_usd).toFixed(2)}
                        </span>
                        <span className="text-xs text-slate-500 font-semibold">
                          {t('s4.economy.plans.tiers.sparkWeek.duration')}
                        </span>
                      </div>
                      {allowCoinVip && (
                        <div
                          className="text-xs font-bold text-amber-800 flex items-center gap-1.5 mt-1.5"
                          dir="ltr"
                        >
                          <Coins className="w-3.5 h-3.5 text-amber-600" />
                          {Number(sparkRow.price_coins).toLocaleString(locale)} {t('phase7.common.coins')}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 mb-6">
                      <Button
                        type="button"
                        disabled={isGiftMode && !recipient}
                        onClick={() =>
                          openPlanCheckout(
                            'spark-week',
                            t('s4.economy.plans.tiers.sparkWeek.name'),
                            'electronic'
                          )
                        }
                        className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
                      >
                        <CreditCard className="w-4 h-4 me-2" />
                        {t('phase7.plans.pay_paypal_card')}
                      </Button>

                      {allowCoinVip && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isGiftMode && !recipient}
                          onClick={() =>
                            openPlanCheckout(
                              'spark-week',
                              t('s4.economy.plans.tiers.sparkWeek.name'),
                              'coins'
                            )
                          }
                          className="w-full h-10 rounded-xl border-amber-300 bg-white text-amber-900 hover:bg-amber-100 font-bold text-xs"
                        >
                          <Wallet className="w-3.5 h-3.5 me-1.5" />
                          {isGiftMode
                            ? t('phase7.plans.gift_with_coins')
                            : t('phase7.plans.activate_with_coins')}
                        </Button>
                      )}
                    </div>

                    <ul className="space-y-2.5 flex-1">
                      {[
                        t('s4.economy.plans.tiers.sparkWeek.f1'),
                        t('s4.economy.plans.tiers.sparkWeek.f2'),
                        t('s4.economy.plans.tiers.sparkWeek.f3'),
                        t('phase7.plans.perks.ai_2'),
                      ].map((feature, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={3} />
                          <span className="text-slate-800 text-xs sm:text-sm leading-snug">
                            {feature}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {vipTiers.slice(0, 3).map((tier) => renderTierCard(tier))}
                </div>
              </div>

              {/* Diamond Elite + Free Tier comparison */}
              <div className="border-t border-slate-200 pt-8 grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
                <div className="rounded-3xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
                  <div>
                    <h3 className="text-xl font-black text-slate-900 mb-1">{freeTier.name}</h3>
                    <p className="text-sm text-slate-600 mb-4">{freeTier.description}</p>
                    <div className="text-3xl font-black text-slate-900 mb-4">$0.00</div>
                    <ul className="space-y-2">
                      {freeTier.features.map((f, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-sm text-slate-700">
                          <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-6 text-xs font-bold text-slate-400">
                    {t('s4.economy.plans.basicPlan')}
                  </div>
                </div>

                <div className="rounded-3xl bg-gradient-to-br from-[#090d16] via-indigo-950 to-purple-950 text-white p-7 flex flex-col justify-center space-y-3 shadow-xl">
                  <div className="inline-flex items-center gap-2 text-amber-300 text-xs font-black uppercase tracking-wider">
                    <Crown className="w-4 h-4" />
                    VIP Diamond Elite
                  </div>
                  <h3 className="text-2xl font-black">{t('s4.economy.plans.ultimateExclusivityTitle')}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {t('s4.economy.plans.ultimateExclusivityDesc')}
                  </p>
                </div>

                <div>{renderTierCard(vipTiers[3])}</div>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-6 flex gap-4 items-start">
                <div className="bg-blue-100 p-2.5 rounded-full shrink-0">
                  <Shield className="w-6 h-6 text-blue-600" />
                </div>
                <div>
                  <h3 className="font-bold text-blue-900 mb-1">{t('s4.economy.plans.guaranteeTitle')}</h3>
                  <p className="text-sm text-blue-800 leading-relaxed">{t('s4.economy.plans.guaranteeDesc')}</p>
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
