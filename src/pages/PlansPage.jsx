import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import CoinPacksSection from '@/components/CoinPacksSection';
import AppHeader from '@/components/AppHeader';
import { useAuth } from '@/contexts/AuthContext';
import { Check, Shield, Star, Crown, Zap, Sparkles, Loader2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

export default function PlansPage() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState('subscriptions');
  const [billingPeriod, setBillingPeriod] = useState('monthly');
  const processingPlanId = null;

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get('tab');

    if (tabParam === 'coins' || tabParam === 'subscriptions') {
      setActiveTab(tabParam);
    }
  }, [location.search]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    navigate(`/plans?tab=${tab}`, { replace: true });
  };

  const handlePurchase = () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    toast({
      title: t('s4.economy.plans.unavailableToastTitle'),
      description: t('s4.economy.plans.unavailableToastDesc'),
    });
  };

  const plans = [
    {
      id: 'free',
      name: t('s4.economy.plans.tiers.free.name'),
      description: t('s4.economy.plans.tiers.free.description'),
      monthlyPrice: 0,
      yearlyPrice: 0,
      type: 'free',
      features: [
        t('s4.economy.plans.tiers.free.f1'),
        t('s4.economy.plans.tiers.free.f2'),
        t('s4.economy.plans.tiers.free.f3'),
      ],
      highlighted: false,
      badge: null,
      badgeKind: null,
      isCurrent: !user?.plan || user?.plan === 'free',
    },
  ];

  const sparkWeek = {
    id: 'spark-week',
    name: t('s4.economy.plans.tiers.sparkWeek.name'),
    description: t('s4.economy.plans.tiers.sparkWeek.description'),
    cardDescription: t('s4.economy.plans.tiers.sparkWeek.cardDescription'),
    price: 3.99,
    duration: t('s4.economy.plans.tiers.sparkWeek.duration'),
    type: 'weekly',
    features: [
      t('s4.economy.plans.tiers.sparkWeek.f1'),
      t('s4.economy.plans.tiers.sparkWeek.f2'),
      t('s4.economy.plans.tiers.sparkWeek.f3'),
      t('s4.economy.plans.tiers.sparkWeek.f4'),
    ],
    highlighted: false,
    badge: t('s4.economy.plans.tiers.sparkWeek.badge'),
  };

  const vipPlans = [
    {
      id: 'vip-silver',
      name: t('s4.economy.plans.tiers.vipSilver.name'),
      description: t('s4.economy.plans.tiers.vipSilver.description'),
      monthlyPrice: 9.99,
      yearlyPrice: 89.99,
      type: 'vip',
      features: [
        t('s4.economy.plans.tiers.vipSilver.f1'),
        t('s4.economy.plans.tiers.vipSilver.f2'),
        t('s4.economy.plans.tiers.vipSilver.f3'),
        t('s4.economy.plans.tiers.vipSilver.f4'),
        t('s4.economy.plans.tiers.vipSilver.f5'),
      ],
      highlighted: false,
      badge: null,
      badgeKind: null,
    },
    {
      id: 'vip-gold',
      name: t('s4.economy.plans.tiers.vipGold.name'),
      description: t('s4.economy.plans.tiers.vipGold.description'),
      monthlyPrice: 19.99,
      yearlyPrice: 149.99,
      type: 'vip',
      features: [
        t('s4.economy.plans.tiers.vipGold.f1'),
        t('s4.economy.plans.tiers.vipGold.f2'),
        t('s4.economy.plans.tiers.vipGold.f3'),
        t('s4.economy.plans.tiers.vipGold.f4'),
        t('s4.economy.plans.tiers.vipGold.f5'),
        t('s4.economy.plans.tiers.vipGold.f6'),
      ],
      highlighted: true,
      badge: t('s4.economy.plans.badges.mostPopular'),
      badgeKind: 'popular',
    },
    {
      id: 'vip-platinum',
      name: t('s4.economy.plans.tiers.vipPlatinum.name'),
      description: t('s4.economy.plans.tiers.vipPlatinum.description'),
      monthlyPrice: 29.99,
      yearlyPrice: 219.99,
      type: 'vip',
      features: [
        t('s4.economy.plans.tiers.vipPlatinum.f1'),
        t('s4.economy.plans.tiers.vipPlatinum.f2'),
        t('s4.economy.plans.tiers.vipPlatinum.f3'),
        t('s4.economy.plans.tiers.vipPlatinum.f4'),
        t('s4.economy.plans.tiers.vipPlatinum.f5'),
        t('s4.economy.plans.tiers.vipPlatinum.f6'),
      ],
      highlighted: false,
      badge: null,
      badgeKind: null,
    },
    {
      id: 'vip-diamond-elite',
      name: t('s4.economy.plans.tiers.vipDiamond.name'),
      description: t('s4.economy.plans.tiers.vipDiamond.description'),
      monthlyPrice: 49.99,
      yearlyPrice: 359.99,
      type: 'vip',
      features: [
        t('s4.economy.plans.tiers.vipDiamond.f1'),
        t('s4.economy.plans.tiers.vipDiamond.f2'),
        t('s4.economy.plans.tiers.vipDiamond.f3'),
        t('s4.economy.plans.tiers.vipDiamond.f4'),
        t('s4.economy.plans.tiers.vipDiamond.f5'),
        t('s4.economy.plans.tiers.vipDiamond.f6'),
      ],
      highlighted: false,
      badge: null,
      badgeKind: null,
    },
  ];

  const calculateYearlySavings = (monthlyPrice, yearlyPrice) => {
    if (monthlyPrice === 0 || yearlyPrice === 0) return 0;
    const monthlyTotal = monthlyPrice * 12;
    const savings = (((monthlyTotal - yearlyPrice) / monthlyTotal) * 100).toFixed(0);
    return parseInt(savings, 10);
  };

  const renderPlanCard = (plan, isVip = false) => {
    const currentPrice = billingPeriod === 'monthly' ? plan.monthlyPrice : plan.yearlyPrice;
    const yearlySavings =
      billingPeriod === 'yearly'
        ? calculateYearlySavings(plan.monthlyPrice, plan.yearlyPrice)
        : 0;
    const isProcessing = processingPlanId === plan.id;

    return (
      <div
        key={plan.id}
        className={`relative rounded-2xl transition-all flex flex-col h-full ${
          plan.highlighted
            ? 'ring-2 ring-blue-500 shadow-xl scale-100 md:scale-105 z-10'
            : 'border-2 border-gray-200 hover:border-gray-300'
        } ${plan.highlighted ? 'bg-gradient-to-br from-blue-50 to-indigo-50' : 'bg-white'} p-6 sm:p-8`}
      >
        {plan.badge && (
          <div className="absolute -top-3 left-1/2 transform -translate-x-1/2 w-max">
            <span
              className={`px-4 py-1 rounded-full text-xs font-bold text-white uppercase tracking-wider shadow-sm ${
                plan.badgeKind === 'popular'
                  ? 'bg-gradient-to-r from-blue-500 to-blue-600'
                  : 'bg-gradient-to-r from-yellow-400 to-yellow-500'
              }`}
            >
              {plan.badge}
            </span>
          </div>
        )}

        <h3 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2 flex items-center gap-2">
          {plan.name}
          {plan.id.includes('diamond') && <Sparkles className="w-5 h-5 text-cyan-500" />}
        </h3>
        <p className="text-gray-600 text-sm mb-6 min-h-[40px]">{plan.description}</p>

        <div className="mb-6">
          <div className="text-3xl sm:text-4xl font-bold text-gray-900">
            ${currentPrice.toFixed(2)}
          </div>
          <p className="text-gray-600 text-sm mt-1 font-medium">
            {isVip
              ? billingPeriod === 'monthly'
                ? t('s4.economy.plans.perMonth')
                : t('s4.economy.plans.perYear')
              : plan.duration || t('s4.economy.plans.forever')}
          </p>
          {yearlySavings > 0 && (
            <div className="mt-2 inline-block bg-green-100 text-green-800 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide">
              {t('s4.economy.plans.savePercent', { percent: yearlySavings })}
            </div>
          )}
        </div>

        <button
          onClick={() => handlePurchase(plan.id, plan.name)}
          disabled={plan.id === 'free' || isProcessing}
          className={`w-full py-3 rounded-xl font-bold transition-all mb-6 shadow-sm flex items-center justify-center gap-2 ${
            plan.id === 'free'
              ? 'bg-gray-100 text-gray-400 cursor-default'
              : plan.highlighted
                ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-200'
                : 'bg-gray-900 hover:bg-gray-800 text-white'
          }`}
        >
          {isProcessing && <Loader2 className="w-4 h-4 animate-spin" />}
          {plan.id === 'free'
            ? t('s4.economy.plans.basicPlan')
            : isProcessing
              ? t('s4.economy.plans.processing')
              : t('s4.economy.plans.upgrade')}
        </button>

        <ul className="space-y-3 flex-1">
          {plan.features.map((feature, idx) => (
            <li key={idx} className="flex items-start gap-3">
              <Check className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" strokeWidth={3} />
              <span className="text-gray-700 text-sm leading-tight">{feature}</span>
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

      <div
        dir={i18n.dir()}
        className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 flex flex-col"
      >
        <AppHeader />

        <div className="bg-white border-b border-gray-200 sticky top-[60px] z-30">
          <div className="max-w-6xl mx-auto px-4 py-6">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">
              {t('s4.economy.plans.headerTitle')}
            </h1>
            <p className="text-gray-600">{t('s4.economy.plans.headerSubtitle')}</p>
          </div>

          <div className="max-w-6xl mx-auto px-4">
            <div className="flex gap-2 pb-4">
              <button
                onClick={() => handleTabChange('subscriptions')}
                className={`flex items-center gap-2 px-6 py-2.5 rounded-lg font-semibold transition-all ${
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
                className={`flex items-center gap-2 px-6 py-2.5 rounded-lg font-semibold transition-all ${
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

        <div className="max-w-7xl mx-auto px-4 py-12 w-full">
          {activeTab === 'subscriptions' && (
            <div className="space-y-12 animate-in fade-in duration-500">
              <div className="flex justify-center items-center gap-4 bg-white p-2 rounded-full w-fit mx-auto shadow-sm border border-gray-200">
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

              <div className="grid grid-cols-1 gap-6 max-w-3xl mx-auto">
                {plans.map((plan) => renderPlanCard(plan, false))}
              </div>

              <div className="mt-12">
                <h2 className="text-2xl font-bold text-gray-900 mb-8 text-center flex items-center justify-center gap-2">
                  <Zap className="w-6 h-6 text-yellow-500 fill-yellow-500" />
                  {t('s4.economy.plans.limitedTimeOffers')}
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-start">
                  <div className="relative rounded-2xl border-2 border-yellow-400 bg-gradient-to-br from-yellow-50 to-orange-50 p-6 sm:p-8 shadow-lg flex flex-col h-full">
                    <div className="absolute -top-3 left-1/2 transform -translate-x-1/2 w-max">
                      <span className="bg-gradient-to-r from-yellow-400 to-orange-500 text-white px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider shadow-sm">
                        {t('s4.economy.plans.tryVip7Days')}
                      </span>
                    </div>

                    <h3 className="text-2xl font-bold text-gray-900 mb-2">{sparkWeek.name}</h3>
                    <p className="text-gray-600 text-sm mb-6 min-h-[40px]">
                      {sparkWeek.cardDescription}
                    </p>

                    <div className="mb-6">
                      <div className="text-4xl font-bold text-yellow-600">
                        ${sparkWeek.price.toFixed(2)}
                      </div>
                      <p className="text-gray-600 text-sm mt-1 font-medium">
                        {t('s4.economy.plans.forDuration', { duration: sparkWeek.duration })}
                      </p>
                    </div>

                    <button
                      onClick={() => handlePurchase(sparkWeek.id, sparkWeek.name)}
                      disabled={processingPlanId === sparkWeek.id}
                      className="w-full bg-gradient-to-r from-yellow-400 to-orange-500 hover:from-yellow-500 hover:to-orange-600 text-white font-bold py-3 rounded-xl transition-all mb-6 shadow-md shadow-orange-200 flex items-center justify-center gap-2"
                    >
                      {processingPlanId === sparkWeek.id && (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      )}
                      {processingPlanId === sparkWeek.id
                        ? t('s4.economy.plans.processing')
                        : t('s4.economy.plans.tryNow')}
                    </button>

                    <ul className="space-y-3 flex-1">
                      {sparkWeek.features.map((feature, idx) => (
                        <li key={idx} className="flex items-start gap-3">
                          <Check
                            className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5"
                            strokeWidth={3}
                          />
                          <span className="text-gray-800 text-sm leading-tight">{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {vipPlans.slice(0, 3).map((plan) => (
                    <div key={plan.id} className="h-full">
                      {renderPlanCard(plan, true)}
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-8 border-t border-gray-200 pt-8">
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                  <div className="lg:col-span-3 flex items-center justify-center lg:justify-end pe-8">
                    <div className="text-center lg:text-end max-w-lg">
                      <h3 className="text-2xl font-bold text-gray-900 mb-2 flex items-center justify-center lg:justify-end gap-2">
                        <Crown className="w-6 h-6 text-purple-600 fill-purple-100" />
                        {t('s4.economy.plans.ultimateExclusivityTitle')}
                      </h3>
                      <p className="text-gray-600">
                        {t('s4.economy.plans.ultimateExclusivityDesc')}
                      </p>
                    </div>
                  </div>
                  <div className="lg:col-span-1">{renderPlanCard(vipPlans[3], true)}</div>
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-6 mt-12 flex gap-4 items-start">
                <div className="bg-blue-100 p-2 rounded-full shrink-0">
                  <Shield className="w-6 h-6 text-blue-600" />
                </div>
                <div>
                  <h3 className="font-bold text-blue-900 mb-1">
                    {t('s4.economy.plans.guaranteeTitle')}
                  </h3>
                  <p className="text-sm text-blue-800 leading-relaxed">
                    {t('s4.economy.plans.guaranteeDesc')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'coins' && <CoinPacksSection />}
        </div>
      </div>
    </>
  );
}
