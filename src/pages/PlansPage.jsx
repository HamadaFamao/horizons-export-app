import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  Backpack,
  Check,
  Coins,
  CreditCard,
  Crown,
  Gem,
  Globe2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import CoinPacksSection from '@/components/CoinPacksSection';
import RechargeEscrowAgentsPanel from '@/components/recharge/RechargeEscrowAgentsPanel';
import AppHeader from '@/components/AppHeader';
import RecipientGiftPicker from '@/components/economy/RecipientGiftPicker';
import PayPalCheckoutModal from '@/components/economy/PayPalCheckoutModal';
import CurrencyTogglePill from '@/components/economy/CurrencyTogglePill';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { useToast } from '@/components/ui/use-toast';
import {
  fetchEconomyConfig,
  fetchMyVipVouchers,
  fetchVipPlanCatalog,
  preloadPayPalSdk,
  purchaseOrGiftVipWithCoins,
} from '@/lib/economyService';
import { getVipInfo, getVipStyle, getVipXpBonusPct } from '@/utils/vip';

const VALID_TABS = new Set(['subscriptions', 'coins', 'agents']);

const DEFAULT_VIP_ROWS = [
  { plan_key: 'spark-week', tier_number: 1, billing_cycle: 'weekly', price_usd: 2.99, price_coins: 3000, ai_monthly_quota: 2, xp_bonus_pct: 10, duration_days: 7, is_popular: false },
  { plan_key: 'vip-silver-monthly', tier_number: 2, billing_cycle: 'monthly', price_usd: 4.99, price_coins: 5000, ai_monthly_quota: 4, xp_bonus_pct: 15, duration_days: 30, is_popular: false },
  { plan_key: 'vip-silver-yearly', tier_number: 2, billing_cycle: 'yearly', price_usd: 44.99, price_coins: 45000, ai_monthly_quota: 4, xp_bonus_pct: 15, duration_days: 365, is_popular: false },
  { plan_key: 'vip-gold-monthly', tier_number: 3, billing_cycle: 'monthly', price_usd: 9.99, price_coins: 10000, ai_monthly_quota: 10, xp_bonus_pct: 25, duration_days: 30, is_popular: true },
  { plan_key: 'vip-gold-yearly', tier_number: 3, billing_cycle: 'yearly', price_usd: 89.99, price_coins: 90000, ai_monthly_quota: 10, xp_bonus_pct: 25, duration_days: 365, is_popular: true },
  { plan_key: 'vip-platinum-monthly', tier_number: 4, billing_cycle: 'monthly', price_usd: 19.99, price_coins: 20000, ai_monthly_quota: 25, xp_bonus_pct: 35, duration_days: 30, is_popular: false },
  { plan_key: 'vip-platinum-yearly', tier_number: 4, billing_cycle: 'yearly', price_usd: 179.99, price_coins: 180000, ai_monthly_quota: 25, xp_bonus_pct: 35, duration_days: 365, is_popular: false },
  { plan_key: 'vip-diamond-elite-monthly', tier_number: 5, billing_cycle: 'monthly', price_usd: 39.99, price_coins: 40000, ai_monthly_quota: -1, xp_bonus_pct: 50, duration_days: 30, is_popular: false },
  { plan_key: 'vip-diamond-elite-yearly', tier_number: 5, billing_cycle: 'yearly', price_usd: 359.99, price_coins: 360000, ai_monthly_quota: -1, xp_bonus_pct: 50, duration_days: 365, is_popular: false },
];

export default function PlansPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = locale.toLowerCase().startsWith('ar');
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, refreshUserProfile } = useAuth();
  const { balance, gems, fetchWalletData } = useCoins();
  const { toast } = useToast();
  const { isShowingLocal, formatPrice, formatUsd } = useDisplayCurrency();

  const [activeTab, setActiveTab] = useState(() => {
    const param = new URLSearchParams(location.search).get('tab');
    return VALID_TABS.has(param) ? param : 'subscriptions';
  });
  const [billingPeriod, setBillingPeriod] = useState('monthly');
  const [catalogRows, setCatalogRows] = useState(DEFAULT_VIP_ROWS);
  const [allowCoinVip, setAllowCoinVip] = useState(true);
  const [checkoutTarget, setCheckoutTarget] = useState(null);
  const [availableBagVouchers, setAvailableBagVouchers] = useState(0);

  const [isGiftMode, setIsGiftMode] = useState(false);
  const [recipient, setRecipient] = useState(null);
  const [giftMessage, setGiftMessage] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get('tab');
    if (VALID_TABS.has(tabParam)) {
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

  useEffect(() => {
    if (!user?.id) {
      setAvailableBagVouchers(0);
      return;
    }
    let mounted = true;
    const loadBagCount = async () => {
      try {
        const list = await fetchMyVipVouchers();
        if (mounted) {
          setAvailableBagVouchers(
            (Array.isArray(list) ? list : []).filter((v) => v.status === 'available').length
          );
        }
      } catch {
        /* ignore voucher count fallback */
      }
    };
    loadBagCount();
    window.addEventListener('famo-wallet-updated', loadBagCount);
    return () => {
      mounted = false;
      window.removeEventListener('famo-wallet-updated', loadBagCount);
    };
  }, [user?.id]);

  const catalogByKey = useMemo(() => {
    const map = {};
    catalogRows.forEach((row) => {
      map[row.plan_key] = row;
    });
    return map;
  }, [catalogRows]);

  const handleTabChange = (tab) => {
    const nextTab = VALID_TABS.has(tab) ? tab : 'subscriptions';
    setActiveTab(nextTab);
    navigate(`/plans?tab=${nextTab}`, { replace: true });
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

  const tierColumns = useMemo(() => {
    const buildXpMeta = (row) => {
      const xpBonusPct = Math.min(
        50,
        Math.max(0, Number(row?.xp_bonus_pct ?? getVipXpBonusPct(row?.tier_number)))
      );
      return {
        xpBonusPct,
        xpPerk: t('phase7.plans.perks.xp_bonus', {
          percent: xpBonusPct,
          defaultValue: `+${xpBonusPct}% bonus XP across platform activities to level up faster`,
        }),
      };
    };

    const sparkRow = catalogByKey['spark-week'] || DEFAULT_VIP_ROWS[0];
    const silverRow =
      catalogByKey[`vip-silver-${billingPeriod}`] ||
      catalogByKey['vip-silver-monthly'] ||
      DEFAULT_VIP_ROWS[1];
    const goldRow =
      catalogByKey[`vip-gold-${billingPeriod}`] ||
      catalogByKey['vip-gold-monthly'] ||
      DEFAULT_VIP_ROWS[3];
    const platinumRow =
      catalogByKey[`vip-platinum-${billingPeriod}`] ||
      catalogByKey['vip-platinum-monthly'] ||
      DEFAULT_VIP_ROWS[5];
    const diamondRow =
      catalogByKey[`vip-diamond-elite-${billingPeriod}`] ||
      catalogByKey['vip-diamond-elite-monthly'] ||
      DEFAULT_VIP_ROWS[7];

    return [
      {
        id: 'spark-week',
        isSpark: true,
        planKey: 'spark-week',
        row: sparkRow,
        monthlyRow: sparkRow,
        yearlyRow: sparkRow,
        name: t('s4.economy.plans.tiers.sparkWeek.name'),
        description: t('s4.economy.plans.tiers.sparkWeek.cardDescription'),
        badge: t('s4.economy.plans.tryVip7Days'),
        cycleLabel: t('s4.economy.plans.tiers.sparkWeek.duration'),
        ...buildXpMeta(sparkRow),
        aiQuota: t('phase7.plans.perks.ai_2'),
        cosmeticPerk: t('phase7.plans.perks.spark_cosmetic', {
          defaultValue: t('s4.economy.plans.tiers.sparkWeek.f1'),
        }),
        features: [
          t('s4.economy.plans.tiers.sparkWeek.f2'),
          t('s4.economy.plans.tiers.sparkWeek.f3'),
          t('s4.economy.plans.tiers.sparkWeek.f4'),
        ],
      },
      {
        id: 'vip-silver',
        planKey: `vip-silver-${billingPeriod}`,
        row: silverRow,
        monthlyRow: catalogByKey['vip-silver-monthly'] || DEFAULT_VIP_ROWS[1],
        yearlyRow: catalogByKey['vip-silver-yearly'] || DEFAULT_VIP_ROWS[2],
        name: t('s4.economy.plans.tiers.vipSilver.name'),
        description: t('s4.economy.plans.tiers.vipSilver.description'),
        cycleLabel:
          billingPeriod === 'monthly'
            ? t('s4.economy.plans.perMonth')
            : t('s4.economy.plans.perYear'),
        ...buildXpMeta(silverRow),
        aiQuota: t('phase7.plans.perks.ai_4'),
        cosmeticPerk: t('phase7.plans.perks.silver_cosmetic'),
        features: [
          t('s4.economy.plans.tiers.vipSilver.f1'),
          t('s4.economy.plans.tiers.vipSilver.f2'),
          t('s4.economy.plans.tiers.vipSilver.f3'),
          t('s4.economy.plans.tiers.vipSilver.f4'),
        ],
      },
      {
        id: 'vip-gold',
        highlighted: true,
        planKey: `vip-gold-${billingPeriod}`,
        row: goldRow,
        monthlyRow: catalogByKey['vip-gold-monthly'] || DEFAULT_VIP_ROWS[3],
        yearlyRow: catalogByKey['vip-gold-yearly'] || DEFAULT_VIP_ROWS[4],
        name: t('s4.economy.plans.tiers.vipGold.name'),
        description: t('s4.economy.plans.tiers.vipGold.description'),
        badge: t('s4.economy.plans.badges.mostPopular'),
        cycleLabel:
          billingPeriod === 'monthly'
            ? t('s4.economy.plans.perMonth')
            : t('s4.economy.plans.perYear'),
        ...buildXpMeta(goldRow),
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
        row: platinumRow,
        monthlyRow: catalogByKey['vip-platinum-monthly'] || DEFAULT_VIP_ROWS[5],
        yearlyRow: catalogByKey['vip-platinum-yearly'] || DEFAULT_VIP_ROWS[6],
        name: t('s4.economy.plans.tiers.vipPlatinum.name'),
        description: t('s4.economy.plans.tiers.vipPlatinum.description'),
        cycleLabel:
          billingPeriod === 'monthly'
            ? t('s4.economy.plans.perMonth')
            : t('s4.economy.plans.perYear'),
        ...buildXpMeta(platinumRow),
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
        row: diamondRow,
        monthlyRow: catalogByKey['vip-diamond-elite-monthly'] || DEFAULT_VIP_ROWS[7],
        yearlyRow: catalogByKey['vip-diamond-elite-yearly'] || DEFAULT_VIP_ROWS[8],
        name: t('s4.economy.plans.tiers.vipDiamond.name'),
        description: t('s4.economy.plans.tiers.vipDiamond.description'),
        badge: t('phase21.plans.elite_badge', { defaultValue: 'Elite' }),
        cycleLabel:
          billingPeriod === 'monthly'
            ? t('s4.economy.plans.perMonth')
            : t('s4.economy.plans.perYear'),
        ...buildXpMeta(diamondRow),
        aiQuota: t('phase7.plans.perks.ai_unlimited'),
        cosmeticPerk: t('phase7.plans.perks.diamond_vehicle'),
        features: [
          t('s4.economy.plans.tiers.vipDiamond.f1'),
          t('s4.economy.plans.tiers.vipDiamond.f2'),
          t('s4.economy.plans.tiers.vipDiamond.f3'),
        ],
      },
    ];
  }, [catalogByKey, billingPeriod, t]);

  const maxYearlySavingsPct = useMemo(() => {
    let best = 0;
    tierColumns.forEach((tier) => {
      if (tier.isSpark) return;
      const m = Number(tier.monthlyRow?.price_usd || 0) * 12;
      const y = Number(tier.yearlyRow?.price_usd || 0);
      if (m > 0 && y > 0 && m > y) {
        best = Math.max(best, Math.round(((m - y) / m) * 100));
      }
    });
    return best;
  }, [tierColumns]);

  const disabledGift = isGiftMode && !recipient;

  const metaTitle =
    activeTab === 'coins'
      ? t('s4.economy.plans.metaCoinsTitle')
      : activeTab === 'agents'
        ? t('phase21.plans.meta_agents_title', {
            defaultValue: 'Protected Recharge Agents - Famo',
          })
        : t('s4.economy.plans.metaPlansTitle');

  return (
    <>
      <Helmet>
        <title>{metaTitle}</title>
      </Helmet>

      <div
        dir={i18n.dir()}
        className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
      >
        <AppHeader />

        {/* Obsidian + Glass Header */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#070b14] via-[#111936] to-[#1d1038] text-white border-b border-white/10">
          <div className="pointer-events-none absolute -top-24 -end-20 w-72 h-72 rounded-full bg-amber-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -start-20 w-72 h-72 rounded-full bg-indigo-500/15 blur-3xl" />
          <div className="relative max-w-7xl mx-auto px-4 py-6 sm:py-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-400/30 px-3 py-0.5 text-[11px] font-bold text-amber-300">
                    <Crown className="w-3.5 h-3.5" />
                    {t('phase7.checkout.secure_badge')}
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[10px] font-bold text-slate-200">
                    Visa · Mastercard · Apple Pay · G Pay · PayPal
                  </span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                  {t('s4.economy.plans.headerTitle')}
                </h1>
                <p className="text-xs sm:text-sm text-slate-300">
                  {t('phase21.plans.header_subtitle', {
                    defaultValue:
                      'VIP Memberships, instant Coin packs, and 20-minute escrow protected Recharge Agents in one hub.',
                  })}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <CurrencyTogglePill variant="dark" />
                {user && (
                  <>
                  <button
                    type="button"
                    onClick={() => navigate('/wallet')}
                    className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 hover:bg-white/15 transition-colors"
                  >
                    <Coins className="w-4 h-4 text-amber-400" />
                    <span dir="ltr">{balance.toLocaleString(locale)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/wallet?tab=convert')}
                    className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 hover:bg-white/15 transition-colors"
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
                      {vipInfo.label}
                    </span>
                  )}
                  {availableBagVouchers > 0 && (
                    <button
                      type="button"
                      onClick={() => navigate('/inventory')}
                      className="rounded-2xl bg-amber-400/20 border border-amber-400/45 px-3.5 py-2 text-xs font-black text-amber-200 flex items-center gap-1.5 hover:bg-amber-400/30 transition-colors"
                    >
                      <Backpack className="w-3.5 h-3.5 text-amber-300" />
                      <span>
                        {isAr ? `حقيبة VIP (${availableBagVouchers})` : `VIP Bag (${availableBagVouchers})`}
                      </span>
                    </button>
                  )}
                  </>
                )}
              </div>
            </div>

            {/* 3 Crisp Navigation Tabs */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleTabChange('subscriptions')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  activeTab === 'subscriptions'
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-lg'
                    : 'bg-white/10 text-slate-200 hover:bg-white/15 border border-white/10'
                }`}
              >
                <Shield className="w-4 h-4" />
                {t('s4.economy.plans.tabs.subscriptions')}
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('coins')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  activeTab === 'coins'
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-lg'
                    : 'bg-white/10 text-slate-200 hover:bg-white/15 border border-white/10'
                }`}
              >
                <Star className="w-4 h-4" />
                {t('s4.economy.plans.tabs.coins')}
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('agents')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  activeTab === 'agents'
                    ? 'bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 shadow-lg'
                    : 'bg-white/10 text-slate-200 hover:bg-white/15 border border-white/10'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                {t('phase21.plans.tabs.agents', { defaultValue: 'Protected Agents' })}
              </button>
            </div>
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 py-6 sm:py-8 w-full space-y-6">
          {user && activeTab !== 'agents' && (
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

          {/* TAB 1: VIP SUBSCRIPTIONS */}
          {activeTab === 'subscriptions' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              {/* Active VIP Duplicate-Subscription Safety Banner */}
              {!isGiftMode && vipInfo.isVip && (
                <div
                  data-testid="active-vip-protection-banner"
                  className="rounded-3xl border border-amber-300/80 dark:border-amber-600/45 bg-gradient-to-r from-amber-50 via-orange-50/70 to-amber-50 dark:from-amber-950/45 dark:via-slate-900 dark:to-amber-950/35 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
                      <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-300" />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-black text-amber-950 dark:text-amber-200">
                        {isAr
                          ? `أنت مشترك بالفعل في باقة ${vipInfo.label} (${vipInfo.expiresLabel || ''})`
                          : `You already have an active ${vipInfo.label} membership (${vipInfo.expiresLabel || ''})`}
                      </div>
                      <p className="text-xs text-amber-900/90 dark:text-amber-100/85 leading-relaxed">
                        {isAr
                          ? 'لحماية اشتراكك الحالي وعدم استبدال باقتك الأعلى، أي باقة VIP تشتريها الآن سيتم الدفع واستلام عملاتها وحفظ الباقة بأمان داخل حقيبتك لتفعيلها بكامل مدتها وقتما تشاء.'
                          : 'For your protection, buying any additional VIP plan will credit immediate coins and store the new pass safely inside your Bag for anytime activation without touching your active tier.'}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate('/inventory')}
                    className="rounded-xl border-amber-400 bg-white dark:bg-slate-900 text-amber-950 dark:text-amber-200 font-black text-xs h-10 px-4 shrink-0 hover:bg-amber-100/70"
                  >
                    <Backpack className="w-4 h-4 me-1.5 text-amber-600 dark:text-amber-300" />
                    {availableBagVouchers > 0
                      ? isAr
                        ? `افتح الحقيبة (${availableBagVouchers})`
                        : `Open Bag (${availableBagVouchers})`
                      : isAr
                        ? 'افتح الحقيبة'
                        : 'Open Bag'}
                  </Button>
                </div>
              )}

              {/* Board Controls Bar */}
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Zap className="w-5 h-5 text-amber-500 fill-amber-400" />
                    {t('phase7.matrix.vip_board_title')}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 px-3 py-0.5 text-xs font-bold">
                    {t('s4.economy.plans.tiers.free.name')}: $0.00
                  </span>
                </div>

                {/* Monthly / Yearly Toggle */}
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-full border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setBillingPeriod('monthly')}
                    className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
                      billingPeriod === 'monthly'
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t('s4.economy.plans.billing.monthly')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingPeriod('yearly')}
                    className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                      billingPeriod === 'yearly'
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t('s4.economy.plans.billing.yearly')}
                    <span className="text-[10px] bg-emerald-500 text-white font-black px-2 py-0.5 rounded-full">
                      {maxYearlySavingsPct > 0
                        ? t('s4.economy.plans.savePercent', { percent: maxYearlySavingsPct })
                        : t('s4.economy.plans.billing.saveUpTo')}
                    </span>
                  </button>
                </div>
              </div>

              {/* Responsive Obsidian + Glass / Light & Dark Comparison Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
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

                  const isDarkSurface = tier.isDiamond || tier.highlighted;
                  const cardTierNum = Number(tier.row?.tier_number || 0);
                  const activeTierNum = Number(vipInfo.tier || 0);
                  const isSelfWithActiveVip = Boolean(!isGiftMode && vipInfo.isVip && activeTierNum > 0);
                  const isLowerThanActive = isSelfWithActiveVip && cardTierNum < activeTierNum;
                  const isSameAsActive = isSelfWithActiveVip && cardTierNum === activeTierNum;
                  const isHigherThanActive = isSelfWithActiveVip && cardTierNum > activeTierNum;

                  return (
                    <div
                      key={tier.id}
                      className={`rounded-3xl border p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all hover:-translate-y-0.5 ${
                        tier.isDiamond
                          ? 'border-cyan-400/40 bg-gradient-to-b from-[#090d16] via-[#131932] to-[#1e1036] text-white shadow-xl'
                          : tier.highlighted
                            ? 'border-indigo-400/50 bg-gradient-to-b from-[#0d152a] via-[#14203f] to-[#0f172a] text-white shadow-xl'
                            : 'border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md text-slate-900 dark:text-slate-100 shadow-sm hover:shadow-md'
                      }`}
                    >
                      <div className="space-y-4">
                        {/* Tier Header */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <h3 className="text-lg font-black truncate">{tier.name}</h3>
                              {tier.isDiamond && (
                                <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
                              )}
                            </div>
                            <p
                              className={`text-xs leading-relaxed ${
                                isDarkSurface
                                  ? 'text-slate-300'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {tier.description}
                            </p>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <Crown
                              className={`w-5 h-5 ${
                                tier.isDiamond
                                  ? 'text-cyan-400'
                                  : tier.highlighted
                                    ? 'text-amber-400'
                                    : 'text-amber-500'
                              }`}
                            />
                            {tier.badge && (
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                                  tier.highlighted
                                    ? 'bg-amber-400 text-slate-950'
                                    : tier.isDiamond
                                      ? 'bg-cyan-400 text-slate-950'
                                      : 'bg-amber-500 text-white'
                                }`}
                              >
                                {tier.badge}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Price Box */}
                        <div
                          className={`rounded-2xl border p-4 space-y-1.5 ${
                            isDarkSurface
                              ? 'border-white/10 bg-white/[0.06] backdrop-blur-md'
                              : 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2" dir="ltr">
                            <div>
                              <span className="text-2xl sm:text-3xl font-black block leading-tight">
                                {formatPrice(tier.row.price_usd, { includeUsdSuffix: false })}
                              </span>
                              {isShowingLocal && (
                                <span
                                  className={`text-[11px] font-semibold block ${
                                    isDarkSurface
                                      ? 'text-slate-300'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  ({formatUsd(tier.row.price_usd, true)})
                                </span>
                              )}
                            </div>
                            <span
                              className={`text-xs font-semibold ${
                                isDarkSurface
                                  ? 'text-slate-300'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {tier.cycleLabel}
                            </span>
                          </div>

                          {savingsPct > 0 && (
                            <div className="flex items-center justify-end">
                              <span className="bg-emerald-500/20 border border-emerald-400/35 text-emerald-500 dark:text-emerald-300 px-2 py-0.5 rounded-full text-[10px] font-black">
                                {t('s4.economy.plans.savePercent', { percent: savingsPct })}
                              </span>
                            </div>
                          )}
                        </div>

                        {isSelfWithActiveVip && (
                          <div
                            className={`rounded-xl border px-3 py-2 text-[11px] font-bold flex items-center gap-2 ${
                              isLowerThanActive
                                ? 'border-amber-400/40 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                                : isSameAsActive
                                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                                  : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-800 dark:text-cyan-200'
                            } ${isDarkSurface ? '!text-white' : ''}`}
                          >
                            <Backpack className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {isLowerThanActive
                                ? isAr
                                  ? 'لديك باقة أعلى نشطة · ستُحفظ في الحقيبة بكامل مدتها'
                                  : 'Higher tier active · Saved to Bag for later'
                                : isSameAsActive
                                  ? isAr
                                    ? 'باقتك النشطة حالياً · تُحفظ قسيمة إضافية في الحقيبة'
                                    : 'Your active tier · Saved to Bag as a pass'
                                  : isAr
                                    ? 'ترقية متاحة · تُحفظ في الحقيبة للتفعيل وقتما تشاء'
                                    : 'Upgrade pass · Saved to Bag for anytime use'}
                            </span>
                          </div>
                        )}

                        {/* Perks Highlights */}
                        <div className="space-y-2 text-xs">
                          <div
                            className={`rounded-xl px-3 py-2 font-semibold flex items-center gap-2 ${
                              isDarkSurface
                                ? 'bg-white/10 text-cyan-200'
                                : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200'
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5 shrink-0" />
                            <span>{tier.aiQuota}</span>
                          </div>
                          {tier.xpBonusPct > 0 && (
                            <div
                              data-testid="vip-xp-bonus-pill"
                              className={`rounded-xl px-3 py-2 font-bold flex items-center gap-2 ${
                                isDarkSurface
                                  ? 'bg-emerald-400/15 text-emerald-200'
                                  : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                              }`}
                            >
                              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                              <span>{tier.xpPerk}</span>
                            </div>
                          )}
                          <div
                            className={`rounded-xl px-3 py-2 font-semibold flex items-center gap-2 ${
                              isDarkSurface
                                ? 'bg-amber-400/15 text-amber-200'
                                : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200'
                            }`}
                          >
                            <Crown className="w-3.5 h-3.5 shrink-0" />
                            <span>{tier.cosmeticPerk}</span>
                          </div>

                          <ul className="space-y-1.5 pt-1">
                            {tier.features.map((feature, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <Check
                                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                                    isDarkSurface ? 'text-cyan-400' : 'text-emerald-500'
                                  }`}
                                  strokeWidth={2.75}
                                />
                                <span
                                  className={`text-xs leading-snug ${
                                    isDarkSurface
                                      ? 'text-slate-200'
                                      : 'text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {feature}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {/* Dual Payment CTAs */}
                      <div className="space-y-2 pt-2">
                        <Button
                          type="button"
                          disabled={disabledGift}
                          onClick={() => openPlanCheckout(tier.planKey, tier.name, 'electronic')}
                          className={`w-full h-11 rounded-xl font-black text-xs shadow-md transition-all ${
                            tier.isDiamond
                              ? 'bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-500 hover:from-cyan-500 hover:to-indigo-600 text-slate-950'
                              : tier.highlighted
                                ? 'bg-gradient-to-r from-amber-400 via-orange-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950'
                                : 'bg-gradient-to-r from-slate-900 to-indigo-950 dark:from-indigo-600 dark:to-indigo-500 hover:opacity-95 text-white'
                          }`}
                        >
                          {isSelfWithActiveVip ? (
                            <Backpack className="w-3.5 h-3.5 me-1.5 shrink-0" />
                          ) : (
                            <CreditCard className="w-3.5 h-3.5 me-1.5 shrink-0" />
                          )}
                          <span className="truncate">
                            {isSelfWithActiveVip
                              ? isAr
                                ? 'شراء وحفظ في الحقيبة · بطاقة / PayPal'
                                : 'Buy & Save to Bag · Card / PayPal'
                              : isAr
                                ? 'اشترك الآن · بطاقة / Apple Pay / PayPal'
                                : t('phase7.plans.pay_paypal_card')}
                          </span>
                        </Button>

                        {allowCoinVip && (
                          <Button
                            type="button"
                            variant="outline"
                            data-testid="vip-coin-activate-btn"
                            disabled={disabledGift}
                            onClick={() => openPlanCheckout(tier.planKey, tier.name, 'coins')}
                            className={`w-full min-h-10 h-auto py-2 px-3 rounded-xl font-bold text-xs flex flex-wrap items-center justify-center gap-2 ${
                              isDarkSurface
                                ? 'border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white'
                                : 'border-amber-300 dark:border-amber-700 bg-amber-50/80 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 truncate">
                              <Wallet className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {isGiftMode
                                  ? t('phase7.plans.gift_with_coins')
                                  : isSelfWithActiveVip
                                    ? isAr
                                      ? 'شراء بالعملات وحفظ في الحقيبة'
                                      : 'Buy with Coins & Save to Bag'
                                    : t('phase7.plans.activate_with_coins')}
                              </span>
                            </span>
                            <span
                              dir="ltr"
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-black tabular-nums shrink-0 ${
                                isDarkSurface
                                  ? 'bg-amber-400/20 border border-amber-300/35 text-amber-200'
                                  : 'bg-amber-200/70 border border-amber-300 text-amber-950 dark:bg-amber-500/20 dark:border-amber-400/35 dark:text-amber-200'
                              }`}
                            >
                              <Coins className="w-3 h-3 shrink-0" />
                              <span>
                                {Number(tier.row.price_coins).toLocaleString(locale)}{' '}
                                {t('phase7.common.coins')}
                              </span>
                            </span>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Guarantee & Subtle Trust/Agents Cross-Link Row */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/60 rounded-2xl p-4 flex gap-3 items-center">
                  <div className="bg-blue-100 dark:bg-blue-900/60 p-2.5 rounded-xl shrink-0">
                    <Shield className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-blue-950 dark:text-blue-100">
                      {t('s4.economy.plans.guaranteeTitle')}
                    </h3>
                    <p className="text-xs text-blue-800 dark:text-blue-200/80">
                      {t('s4.economy.plans.guaranteeDesc')}
                    </p>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap gap-3 items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="bg-emerald-100 dark:bg-emerald-950/60 p-2.5 rounded-xl shrink-0">
                      <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                        {t('phase21.plans.agents_crosslink_title', {
                          defaultValue: 'Need Coins for VIP or local payment?',
                        })}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t('phase21.plans.agents_crosslink_desc', {
                          defaultValue:
                            'Top up Coins or reserve safely with 20-minute escrow protection.',
                        })}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleTabChange('coins')}
                      className="rounded-xl text-xs font-bold"
                    >
                      <Coins className="w-3.5 h-3.5 me-1 text-amber-500" />
                      {t('s4.economy.plans.tabs.coins')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleTabChange('agents')}
                      className="rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <Globe2 className="w-3.5 h-3.5 me-1" />
                      {t('phase21.plans.tabs.agents', { defaultValue: 'Protected Agents' })}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: COIN PACKAGES & CUSTOM AMOUNT */}
          {activeTab === 'coins' && (
            <CoinPacksSection
              hideGiftPicker={Boolean(user)}
              isGiftMode={isGiftMode}
              onToggleGiftMode={setIsGiftMode}
              recipient={recipient}
              onSelectRecipient={setRecipient}
              giftMessage={giftMessage}
              onGiftMessageChange={setGiftMessage}
              onOpenAgentsTab={() => handleTabChange('agents')}
            />
          )}

          {/* TAB 3: PROTECTED COUNTRY RECHARGE AGENTS (20-MIN ESCROW) */}
          {activeTab === 'agents' && (
            <RechargeEscrowAgentsPanel onBalanceChanged={fetchWalletData} />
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
          activeVipInfo={!isGiftMode && vipInfo.isVip ? vipInfo : null}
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
