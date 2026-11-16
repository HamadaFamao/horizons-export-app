import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { Check, Coins, CreditCard, Crown, Loader2, Shield, Sparkles, Star, Zap } from 'lucide-react';
import CoinPacksSection from '@/components/CoinPacksSection';
import AppHeader from '@/components/AppHeader';
import RecipientGiftPicker from '@/components/economy/RecipientGiftPicker';
import PayPalCheckoutModal from '@/components/economy/PayPalCheckoutModal';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { useToast } from '@/components/ui/use-toast';
import { fetchVipPlanCatalog, purchaseOrGiftVipWithCoins } from '@/lib/economyService';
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
  const { balance, fetchWalletData } = useCoins();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState('subscriptions');
  const [billingPeriod, setBillingPeriod] = useState('monthly');
  const [catalogRows, setCatalogRows] = useState(DEFAULT_VIP_ROWS);
  const [processingCoinPlan, setProcessingCoinPlan] = useState(null);
  const [checkoutPlan, setCheckoutPlan] = useState(null);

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
    let mounted = true;
    (async () => {
      try {
        const rows = await fetchVipPlanCatalog();
        if (mounted && Array.isArray(rows) && rows.length > 0) {
          setCatalogRows(rows);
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

  const handleCoinPurchase = async (planKey, planTitle) => {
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

    if (balance < Number(row.price_coins)) {
      setCheckoutPlan({ ...row, title: planTitle });
      return;
    }

    setProcessingCoinPlan(planKey);
    try {
      const res = await purchaseOrGiftVipWithCoins({
        planKey,
        recipientProfileId: isGiftMode ? recipient?.profile_id : null,
        message: isGiftMode ? giftMessage : null,
      });
      await Promise.all([fetchWalletData(), refreshUserProfile(user.id)]);
      toast({
        title: res?.is_gift ? t('phase7.plans.vip_gifted_title') : t('phase7.plans.vip_activated_title'),
        description: res?.is_gift
          ? t('phase7.plans.vip_gifted_desc', { plan: planTitle, name: res.recipient_name })
          : t('phase7.plans.vip_activated_desc', { plan: planTitle }),
      });
    } catch (err) {
      toast({
        title: t('phase7.paypal.error_title'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setProcessingCoinPlan(null);
    }
  };

  const handlePayPalOpen = (planKey, planTitle) => {
    if (!user) {
      navigate('/auth');
      return;
    }
    if (isGiftMode && !recipient?.profile_id) {
      toast({ title: t('phase7.gift.select_friend_first'), variant: 'destructive' });
      return;
    }
    const row = catalogByKey[planKey];
    if (row) {
      setCheckoutPlan({ ...row, title: planTitle });
    }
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
    const isBusy = processingCoinPlan === planKey;
    const disabledGift = isGiftMode && !recipient;

    return (
      <div
        key={tier.baseKey}
        className={`relative rounded-2xl transition-all flex flex-col h-full p-6 sm:p-7 ${
          tier.highlighted
            ? 'ring-2 ring-blue-500 shadow-xl bg-gradient-to-br from-blue-50 to-indigo-50'
            : tier.isDiamond
              ? 'border-2 border-purple-300 bg-gradient-to-br from-purple-50/70 to-fuchsia-50/60 shadow-lg'
              : 'border-2 border-gray-200 bg-white'
        }`}
      >
        {tier.badge && (
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-max">
            <span className="bg-gradient-to-r from-blue-500 to-indigo-600 text-white px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider shadow-sm">
              {tier.badge}
            </span>
          </div>
        )}

        <h3 className="text-xl font-bold text-gray-900 mb-1.5 flex items-center gap-2">
          {tier.name}
          {tier.isDiamond && <Sparkles className="w-5 h-5 text-cyan-500" />}
        </h3>
        <p className="text-gray-600 text-sm mb-5 min-h-[40px]">{tier.description}</p>

        <div className="mb-5">
          <div className="text-3xl font-black text-gray-900" dir="ltr">
            ${Number(row.price_usd).toFixed(2)}
          </div>
          <div className="text-xs font-bold text-amber-700 flex items-center gap-1 mt-1" dir="ltr">
            <Coins className="w-3.5 h-3.5 text-amber-500" />
            {Number(row.price_coins).toLocaleString(locale)} {t('phase7.common.coins')}
          </div>
          <p className="text-gray-500 text-xs mt-1">
            {billingPeriod === 'monthly'
              ? t('s4.economy.plans.perMonth')
              : t('s4.economy.plans.perYear')}
          </p>
          {savingsPct > 0 && (
            <div className="mt-2 inline-block bg-green-100 text-green-800 px-3 py-0.5 rounded-full text-xs font-bold">
              {t('s4.economy.plans.savePercent', { percent: savingsPct })}
            </div>
          )}
        </div>

        <div className="space-y-2 mb-5">
          <Button
            type="button"
            disabled={isBusy || disabledGift}
            onClick={() => handleCoinPurchase(planKey, tier.name)}
            className="w-full bg-amber-500 hover:bg-amber-600 text-white font-bold"
          >
            {isBusy ? <Loader2 className="w-4 h-4 animate-spin me-2" /> : <Coins className="w-4 h-4 me-2" />}
            {isGiftMode
              ? t('phase7.plans.gift_with_coins')
              : t('phase7.plans.activate_with_coins')}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={disabledGift}
            onClick={() => handlePayPalOpen(planKey, tier.name)}
            className="w-full font-bold border-slate-300 bg-white"
          >
            <CreditCard className="w-4 h-4 me-2 text-blue-600" />
            {t('phase7.plans.pay_paypal_card')}
          </Button>
        </div>

        <ul className="space-y-2.5 flex-1">
          {tier.features.map((feature, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <Check className="w-4 h-4 text-green-500 shrink-0 mt-0.5" strokeWidth={3} />
              <span className="text-gray-700 text-xs sm:text-sm leading-snug">{feature}</span>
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

      <div dir={i18n.dir()} className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 flex flex-col">
        <AppHeader />

        <div className="bg-white border-b border-gray-200 sticky top-[60px] z-30">
          <div className="max-w-6xl mx-auto px-4 py-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">
                {t('s4.economy.plans.headerTitle')}
              </h1>
              <p className="text-gray-600 text-sm">{t('s4.economy.plans.headerSubtitle')}</p>
            </div>

            {user && (
              <div className="flex items-center gap-3">
                <div className="rounded-full bg-amber-50 border border-amber-200 px-3.5 py-1.5 text-xs font-bold text-amber-800 flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-500" />
                  <span dir="ltr">{balance.toLocaleString(locale)}</span>
                </div>
                {vipInfo.isVip && (
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${vipStyle.badgeClassName || 'bg-amber-100 text-amber-800'}`}>
                    <Crown className="w-3.5 h-3.5" />
                    {vipInfo.label} • {vipInfo.expiresLabel}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="max-w-6xl mx-auto px-4">
            <div className="flex gap-2 pb-4">
              <button
                onClick={() => handleTabChange('subscriptions')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-lg font-semibold transition-all ${
                  activeTab === 'subscriptions'
                    ? 'bg-blue-600 text-white shadow-md'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <Shield className="w-4 h-4" />
                {t('s4.economy.plans.tabs.subscriptions')}
              </button>
              <button
                onClick={() => handleTabChange('coins')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-lg font-semibold transition-all ${
                  activeTab === 'coins'
                    ? 'bg-yellow-500 text-white shadow-md'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <Star className="w-4 h-4" />
                {t('s4.economy.plans.tabs.coins')}
              </button>
            </div>
          </div>
        </div>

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
              <div className="flex justify-center items-center gap-3 bg-white p-1.5 rounded-full w-fit mx-auto shadow-sm border border-gray-200">
                <button
                  onClick={() => setBillingPeriod('monthly')}
                  className={`px-6 py-2 rounded-full text-sm font-bold transition-all ${
                    billingPeriod === 'monthly'
                      ? 'bg-gray-900 text-white shadow-md'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {t('s4.economy.plans.billing.monthly')}
                </button>
                <button
                  onClick={() => setBillingPeriod('yearly')}
                  className={`px-6 py-2 rounded-full text-sm font-bold transition-all flex items-center gap-2 ${
                    billingPeriod === 'yearly'
                      ? 'bg-gray-900 text-white shadow-md'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {t('s4.economy.plans.billing.yearly')}
                  <span className="text-[10px] bg-green-500 text-white font-bold px-2 py-0.5 rounded-full">
                    {t('s4.economy.plans.billing.saveUpTo')}
                  </span>
                </button>
              </div>

              {/* Spark Week + Silver + Gold + Platinum */}
              <div>
                <h2 className="text-2xl font-bold text-gray-900 mb-6 text-center flex items-center justify-center gap-2">
                  <Zap className="w-6 h-6 text-yellow-500 fill-yellow-500" />
                  {t('s4.economy.plans.limitedTimeOffers')}
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
                  {/* Spark Week Card */}
                  <div className="relative rounded-2xl border-2 border-yellow-400 bg-gradient-to-br from-yellow-50 to-orange-50 p-6 shadow-lg flex flex-col h-full">
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-max">
                      <span className="bg-gradient-to-r from-yellow-400 to-orange-500 text-white px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider shadow-sm">
                        {t('s4.economy.plans.tryVip7Days')}
                      </span>
                    </div>

                    <h3 className="text-xl font-bold text-gray-900 mb-1.5">
                      {t('s4.economy.plans.tiers.sparkWeek.name')}
                    </h3>
                    <p className="text-gray-600 text-sm mb-5 min-h-[40px]">
                      {t('s4.economy.plans.tiers.sparkWeek.cardDescription')}
                    </p>

                    <div className="mb-5">
                      <div className="text-3xl font-black text-yellow-700" dir="ltr">
                        ${Number(sparkRow.price_usd).toFixed(2)}
                      </div>
                      <div className="text-xs font-bold text-amber-800 flex items-center gap-1 mt-1" dir="ltr">
                        <Coins className="w-3.5 h-3.5 text-amber-600" />
                        {Number(sparkRow.price_coins).toLocaleString(locale)} {t('phase7.common.coins')}
                      </div>
                      <p className="text-gray-600 text-xs mt-1">
                        {t('s4.economy.plans.tiers.sparkWeek.duration')}
                      </p>
                    </div>

                    <div className="space-y-2 mb-5">
                      <Button
                        type="button"
                        disabled={processingCoinPlan === 'spark-week' || (isGiftMode && !recipient)}
                        onClick={() => handleCoinPurchase('spark-week', t('s4.economy.plans.tiers.sparkWeek.name'))}
                        className="w-full bg-amber-500 hover:bg-amber-600 text-white font-bold"
                      >
                        {processingCoinPlan === 'spark-week' ? (
                          <Loader2 className="w-4 h-4 animate-spin me-2" />
                        ) : (
                          <Coins className="w-4 h-4 me-2" />
                        )}
                        {isGiftMode ? t('phase7.plans.gift_with_coins') : t('phase7.plans.activate_with_coins')}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isGiftMode && !recipient}
                        onClick={() => handlePayPalOpen('spark-week', t('s4.economy.plans.tiers.sparkWeek.name'))}
                        className="w-full bg-white font-bold"
                      >
                        <CreditCard className="w-4 h-4 me-2 text-blue-600" />
                        {t('phase7.plans.pay_paypal_card')}
                      </Button>
                    </div>

                    <ul className="space-y-2.5 flex-1">
                      {[
                        t('s4.economy.plans.tiers.sparkWeek.f1'),
                        t('s4.economy.plans.tiers.sparkWeek.f2'),
                        t('s4.economy.plans.tiers.sparkWeek.f3'),
                        t('phase7.plans.perks.ai_2'),
                      ].map((feature, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-yellow-600 shrink-0 mt-0.5" strokeWidth={3} />
                          <span className="text-gray-800 text-xs sm:text-sm leading-snug">{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {vipTiers.slice(0, 3).map((tier) => renderTierCard(tier))}
                </div>
              </div>

              {/* Diamond Elite & Free comparison */}
              <div className="border-t border-gray-200 pt-8 grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
                <div className="rounded-2xl border border-gray-200 bg-white p-6 flex flex-col justify-between">
                  <div>
                    <h3 className="text-xl font-bold text-gray-900 mb-1">{freeTier.name}</h3>
                    <p className="text-sm text-gray-600 mb-4">{freeTier.description}</p>
                    <div className="text-3xl font-black text-gray-900 mb-4">$0.00</div>
                    <ul className="space-y-2">
                      {freeTier.features.map((f, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-sm text-gray-700">
                          <Check className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
                          {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-6 text-xs font-semibold text-gray-400">
                    {t('s4.economy.plans.basicPlan')}
                  </div>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-purple-950 text-white p-7 flex flex-col justify-center space-y-3">
                  <div className="inline-flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-wider">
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
                <div className="bg-blue-100 p-2 rounded-full shrink-0">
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

      {checkoutPlan && (
        <PayPalCheckoutModal
          open={Boolean(checkoutPlan)}
          onOpenChange={(open) => {
            if (!open) setCheckoutPlan(null);
          }}
          orderKind="vip_plan"
          itemKey={checkoutPlan.plan_key}
          title={checkoutPlan.title || checkoutPlan.name_en}
          subtitle={`${checkoutPlan.duration_days} days`}
          amountUsd={checkoutPlan.price_usd}
          amountCoins={checkoutPlan.price_coins}
          walletCoinsBalance={balance}
          recipient={isGiftMode ? recipient : null}
          giftMessage={isGiftMode ? giftMessage : ''}
          onPayWithCoins={async () => {
            const res = await purchaseOrGiftVipWithCoins({
              planKey: checkoutPlan.plan_key,
              recipientProfileId: isGiftMode ? recipient?.profile_id : null,
              message: isGiftMode ? giftMessage : null,
            });
            await Promise.all([fetchWalletData(), user?.id ? refreshUserProfile(user.id) : Promise.resolve()]);
            return res;
          }}
          onSuccess={async () => {
            await Promise.all([fetchWalletData(), user?.id ? refreshUserProfile(user.id) : Promise.resolve()]);
          }}
        />
      )}
    </>
  );
}
