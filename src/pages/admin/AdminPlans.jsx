import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Backpack,
  CheckCircle2,
  Coins,
  CreditCard,
  Crown,
  Globe2,
  KeyRound,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/components/ui/use-toast';
import {
  adminGetEconomyGatewaySettings,
  adminListPaymentOrders,
  adminListVipSubscribers,
  adminManageVipSubscription,
  adminSaveEconomyGatewaySettings,
  adminSaveGatewayCountryRules,
  adminSaveStripeGatewaySettings,
  adminSaveVippsGatewaySettings,
  adminUpdateVipPlan,
  adminUpsertCoinPackage,
  fetchCoinPackages,
  fetchVipPlanCatalog,
  lookupRecipientByProfileId,
  testPayPalConnection,
  testStripeConnection,
  testVippsConnection,
} from '@/lib/economyService';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';
import AdminUserFinancialAuditModal from '@/components/admin/AdminUserFinancialAuditModal';
import AdminCrushEconomyPanel from '@/features/crush/AdminCrushEconomyPanel';
import { getVipXpBonusPct } from '@/utils/vip';

const VIP_LABELS = {
  1: 'Spark Week',
  2: 'VIP Silver',
  3: 'VIP Gold',
  4: 'VIP Platinum',
  5: 'VIP Diamond Elite',
};

export default function AdminPlans() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { toast } = useToast();

  const isAr = (locale || '').toLowerCase().startsWith('ar');
  const [activeTab, setActiveTab] = useState('gateway');
  const [loading, setLoading] = useState(true);
  const [savingGateway, setSavingGateway] = useState(false);
  const [testingPayPal, setTestingPayPal] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [savingStripe, setSavingStripe] = useState(false);
  const [testingStripe, setTestingStripe] = useState(false);
  const [stripeTestResult, setStripeTestResult] = useState(null);
  const [savingVipps, setSavingVipps] = useState(false);
  const [testingVipps, setTestingVipps] = useState(false);
  const [vippsTestResult, setVippsTestResult] = useState(null);
  const [savingCountryRules, setSavingCountryRules] = useState(false);

  // Gateway & Economy Settings
  const [gateway, setGateway] = useState({
    gems_to_coins_per_1000: 600,
    min_gems_conversion: 1000,
    coin_gift_fee_percent: 5,
    allow_coin_vip_purchase: true,
    allow_coin_store_purchase: true,
    paypal_enabled: false,
    paypal_mode: 'live',
    paypal_client_id: '',
    paypal_client_secret: '',
    has_paypal_secret: false,
    paypal_sandbox_client_id: '',
    paypal_sandbox_client_secret: '',
    has_paypal_sandbox_secret: false,
    stripe_enabled: false,
    stripe_mode: 'live',
    stripe_currency: 'USD',
    stripe_vipps_nok_enabled: true,
    stripe_nok_per_usd: 10.8,
    stripe_publishable_key: '',
    stripe_secret_key: '',
    stripe_webhook_secret: '',
    has_stripe_secret: false,
    has_stripe_webhook_secret: false,
    stripe_test_publishable_key: '',
    stripe_test_secret_key: '',
    stripe_test_webhook_secret: '',
    has_stripe_test_secret: false,
    has_stripe_test_webhook_secret: false,
    vipps_enabled: false,
    vipps_mode: 'test',
    vipps_currency: 'NOK',
    vipps_nok_per_usd: 10.8,
    vipps_msn: '',
    vipps_client_id: '',
    vipps_client_secret: '',
    vipps_subscription_key: '',
    vipps_webhook_secret: '',
    has_vipps_client_secret: false,
    has_vipps_subscription_key: false,
    has_vipps_webhook_secret: false,
    vipps_test_msn: '',
    vipps_test_client_id: '',
    vipps_test_client_secret: '',
    vipps_test_subscription_key: '',
    vipps_test_webhook_secret: '',
    has_vipps_test_client_secret: false,
    has_vipps_test_subscription_key: false,
    has_vipps_test_webhook_secret: false,
    vipps_allowed_countries_input: 'NO',
    paypal_allowed_countries_input: 'ALL',
    stripe_allowed_countries_input: 'ALL',
    gateway_country_match_mode: 'ip_or_profile',
  });

  // VIP plans & subscribers directory
  const [vipPlans, setVipPlans] = useState([]);
  const [savingPlanKey, setSavingPlanKey] = useState(null);
  const [subscribers, setSubscribers] = useState([]);
  const [subSearch, setSubSearch] = useState('');
  const [grantProfileId, setGrantProfileId] = useState('');
  const [grantTier, setGrantTier] = useState(3);
  const [grantDays, setGrantDays] = useState(30);
  const [grantingVip, setGrantingVip] = useState(false);

  // Retail Coin Packages
  const [coinPacks, setCoinPacks] = useState([]);
  const [savingPackKey, setSavingPackKey] = useState(null);
  const [newPack, setNewPack] = useState({
    pack_key: '',
    name_en: '',
    price_usd: '',
    base_coins: '',
    bonus_coins: '0',
    badge_text: '',
    is_popular: false,
    is_active: true,
    sort_order: 20,
  });

  // Payment Orders Ledger & Detailed User Audit
  const [orders, setOrders] = useState([]);
  const [ordersSearch, setOrdersSearch] = useState('');
  const [ordersProvider, setOrdersProvider] = useState('all');
  const [ordersStatus, setOrdersStatus] = useState('all');
  const [ordersUserFilter, setOrdersUserFilter] = useState(null);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [auditTarget, setAuditTarget] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [gw, plans, packs, subs, ords] = await Promise.all([
        adminGetEconomyGatewaySettings(),
        fetchVipPlanCatalog(true),
        fetchCoinPackages(true),
        adminListVipSubscribers(''),
        adminListPaymentOrders(100),
      ]);

      if (gw) {
        setGateway((prev) => ({
          ...prev,
          gems_to_coins_per_1000: gw.gems_to_coins_per_1000 ?? 600,
          min_gems_conversion: gw.min_gems_conversion ?? 1000,
          coin_gift_fee_percent: gw.coin_gift_fee_percent ?? 5,
          allow_coin_vip_purchase: gw.allow_coin_vip_purchase !== false,
          allow_coin_store_purchase: gw.allow_coin_store_purchase !== false,
          paypal_enabled: Boolean(gw.paypal_enabled),
          paypal_mode: gw.paypal_mode || 'live',
          paypal_client_id: gw.paypal_client_id || '',
          paypal_client_secret: '',
          has_paypal_secret: Boolean(gw.has_paypal_secret),
          paypal_sandbox_client_id: gw.paypal_sandbox_client_id || '',
          paypal_sandbox_client_secret: '',
          has_paypal_sandbox_secret: Boolean(gw.has_paypal_sandbox_secret),
          stripe_enabled: Boolean(gw.stripe_enabled),
          stripe_mode: gw.stripe_mode || 'live',
          stripe_currency: gw.stripe_currency || 'USD',
          stripe_vipps_nok_enabled: gw.stripe_vipps_nok_enabled !== false,
          stripe_nok_per_usd: Number(gw.stripe_nok_per_usd || 10.8),
          stripe_publishable_key: gw.stripe_publishable_key || '',
          stripe_secret_key: '',
          stripe_webhook_secret: '',
          has_stripe_secret: Boolean(gw.has_stripe_secret),
          has_stripe_webhook_secret: Boolean(gw.has_stripe_webhook_secret),
          stripe_test_publishable_key: gw.stripe_test_publishable_key || '',
          stripe_test_secret_key: '',
          stripe_test_webhook_secret: '',
          has_stripe_test_secret: Boolean(gw.has_stripe_test_secret),
          has_stripe_test_webhook_secret: Boolean(gw.has_stripe_test_webhook_secret),
          vipps_enabled: Boolean(gw.vipps_enabled),
          vipps_mode: gw.vipps_mode || 'test',
          vipps_currency: gw.vipps_currency || 'NOK',
          vipps_nok_per_usd: Number(gw.vipps_nok_per_usd || 10.8),
          vipps_msn: gw.vipps_msn || '',
          vipps_client_id: gw.vipps_client_id || '',
          vipps_client_secret: '',
          vipps_subscription_key: '',
          vipps_webhook_secret: '',
          has_vipps_client_secret: Boolean(gw.has_vipps_client_secret),
          has_vipps_subscription_key: Boolean(gw.has_vipps_subscription_key),
          has_vipps_webhook_secret: Boolean(gw.has_vipps_webhook_secret),
          vipps_test_msn: gw.vipps_test_msn || '',
          vipps_test_client_id: gw.vipps_test_client_id || '',
          vipps_test_client_secret: '',
          vipps_test_subscription_key: '',
          vipps_test_webhook_secret: '',
          has_vipps_test_client_secret: Boolean(gw.has_vipps_test_client_secret),
          has_vipps_test_subscription_key: Boolean(gw.has_vipps_test_subscription_key),
          has_vipps_test_webhook_secret: Boolean(gw.has_vipps_test_webhook_secret),
          vipps_allowed_countries_input: Array.isArray(gw.vipps_allowed_countries)
            ? gw.vipps_allowed_countries.join(', ')
            : 'NO',
          paypal_allowed_countries_input: Array.isArray(gw.paypal_allowed_countries)
            ? gw.paypal_allowed_countries.join(', ')
            : 'ALL',
          stripe_allowed_countries_input: Array.isArray(gw.stripe_allowed_countries)
            ? gw.stripe_allowed_countries.join(', ')
            : 'ALL',
          gateway_country_match_mode: gw.gateway_country_match_mode || 'ip_or_profile',
        }));
      }
      setVipPlans(Array.isArray(plans) ? plans : []);
      setCoinPacks(Array.isArray(packs) ? packs : []);
      setSubscribers(Array.isArray(subs) ? subs : []);
      setOrders(Array.isArray(ords) ? ords : []);
    } catch (err) {
      toast({
        title: t('phase7.admin_plans.load_error'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveGateway = async () => {
    setSavingGateway(true);
    setTestResult(null);
    try {
      const saved = await adminSaveEconomyGatewaySettings(gateway);
      setGateway((prev) => ({
        ...prev,
        ...saved,
        paypal_client_secret: '',
        paypal_sandbox_client_secret: '',
        has_paypal_secret: Boolean(saved?.has_paypal_secret),
        has_paypal_sandbox_secret: Boolean(saved?.has_paypal_sandbox_secret),
      }));
      toast({
        title: t('phase7.admin_plans.gateway_saved_title'),
        description: t('phase7.admin_plans.gateway_saved_desc'),
      });
    } catch (err) {
      toast({
        title: t('phase7.admin_plans.save_error'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingGateway(false);
    }
  };

  const handleTestPayPal = async () => {
    setTestingPayPal(true);
    setTestResult(null);
    try {
      const res = await testPayPalConnection();
      setTestResult({ ok: true, mode: res.mode, appId: res.appId });
      toast({
        title: t('phase7.admin_plans.test_success_title'),
        description: `${String(res.mode).toUpperCase()} (${res.appId || 'OAuth2 OK'})`,
      });
    } catch (err) {
      setTestResult({ ok: false, message: err?.message });
      toast({
        title: t('phase7.admin_plans.test_failed_title'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setTestingPayPal(false);
    }
  };

  const handleSaveStripe = async () => {
    setSavingStripe(true);
    setStripeTestResult(null);
    try {
      const saved = await adminSaveStripeGatewaySettings(gateway);
      setGateway((prev) => ({
        ...prev,
        ...saved,
        stripe_secret_key: '',
        stripe_webhook_secret: '',
        stripe_test_secret_key: '',
        stripe_test_webhook_secret: '',
        has_stripe_secret: Boolean(saved?.has_stripe_secret),
        has_stripe_webhook_secret: Boolean(saved?.has_stripe_webhook_secret),
        has_stripe_test_secret: Boolean(saved?.has_stripe_test_secret),
        has_stripe_test_webhook_secret: Boolean(saved?.has_stripe_test_webhook_secret),
      }));
      toast({
        title: isAr ? 'تم حفظ إعدادات Stripe بنجاح' : 'Stripe gateway settings saved',
      });
    } catch (err) {
      toast({
        title: t('phase7.admin_plans.save_error'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingStripe(false);
    }
  };

  const handleTestStripe = async () => {
    setTestingStripe(true);
    setStripeTestResult(null);
    try {
      const res = await testStripeConnection();
      setStripeTestResult({ ok: true, mode: res.mode, currency: res.currency });
      toast({
        title: isAr ? 'تم التحقق من اتصال Stripe بنجاح' : 'Stripe connection verified',
        description: `${String(res.mode).toUpperCase()} · ${res.currency || 'USD'}`,
      });
    } catch (err) {
      setStripeTestResult({ ok: false, message: err?.message });
      toast({
        title: t('phase7.admin_plans.test_failed_title'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setTestingStripe(false);
    }
  };

  const handleSaveVipps = async () => {
    setSavingVipps(true);
    setVippsTestResult(null);
    try {
      const saved = await adminSaveVippsGatewaySettings(gateway);
      setGateway((prev) => ({
        ...prev,
        ...saved,
        vipps_client_secret: '',
        vipps_subscription_key: '',
        vipps_webhook_secret: '',
        vipps_test_client_secret: '',
        vipps_test_subscription_key: '',
        vipps_test_webhook_secret: '',
        has_vipps_client_secret: Boolean(saved?.has_vipps_client_secret),
        has_vipps_subscription_key: Boolean(saved?.has_vipps_subscription_key),
        has_vipps_webhook_secret: Boolean(saved?.has_vipps_webhook_secret),
        has_vipps_test_client_secret: Boolean(saved?.has_vipps_test_client_secret),
        has_vipps_test_subscription_key: Boolean(saved?.has_vipps_test_subscription_key),
        has_vipps_test_webhook_secret: Boolean(saved?.has_vipps_test_webhook_secret),
      }));
      toast({
        title: isAr ? 'تم حفظ إعدادات Vipps Direct بنجاح' : 'Vipps Direct gateway settings saved',
      });
    } catch (err) {
      toast({
        title: t('phase7.admin_plans.save_error'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingVipps(false);
    }
  };

  const handleTestVipps = async () => {
    setTestingVipps(true);
    setVippsTestResult(null);
    try {
      const res = await testVippsConnection();
      setVippsTestResult({ ok: true, mode: res.mode, msn: res.msn, currency: res.currency });
      toast({
        title: isAr ? 'تم التحقق من اتصال Vipps بنجاح' : 'Vipps Direct connection verified',
        description: `${String(res.mode).toUpperCase()} · MSN ${res.msn || 'OK'}`,
      });
    } catch (err) {
      setVippsTestResult({ ok: false, message: err?.message });
      toast({
        title: t('phase7.admin_plans.test_failed_title'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setTestingVipps(false);
    }
  };

  const handleSaveCountryRules = async () => {
    setSavingCountryRules(true);
    try {
      const saved = await adminSaveGatewayCountryRules({
        vipps_allowed_countries: gateway.vipps_allowed_countries_input,
        paypal_allowed_countries: gateway.paypal_allowed_countries_input,
        stripe_allowed_countries: gateway.stripe_allowed_countries_input,
        gateway_country_match_mode: gateway.gateway_country_match_mode,
      });
      setGateway((prev) => ({
        ...prev,
        vipps_allowed_countries_input: Array.isArray(saved?.vipps_allowed_countries)
          ? saved.vipps_allowed_countries.join(', ')
          : prev.vipps_allowed_countries_input,
        paypal_allowed_countries_input: Array.isArray(saved?.paypal_allowed_countries)
          ? saved.paypal_allowed_countries.join(', ')
          : prev.paypal_allowed_countries_input,
        stripe_allowed_countries_input: Array.isArray(saved?.stripe_allowed_countries)
          ? saved.stripe_allowed_countries.join(', ')
          : prev.stripe_allowed_countries_input,
        gateway_country_match_mode:
          saved?.gateway_country_match_mode || prev.gateway_country_match_mode,
      }));
      toast({
        title: isAr ? 'تم حفظ قواعد الدول لبوابات الدفع' : 'Gateway country rules saved',
      });
    } catch (err) {
      toast({
        title: t('phase7.admin_plans.save_error'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingCountryRules(false);
    }
  };

  const handleSearchSubscribers = async () => {
    try {
      const subs = await adminListVipSubscribers(subSearch.trim());
      setSubscribers(Array.isArray(subs) ? subs : []);
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    }
  };

  const handleGrantVipById = async () => {
    if (!grantProfileId.trim()) return;
    setGrantingVip(true);
    try {
      const found = await lookupRecipientByProfileId(grantProfileId.trim());
      if (!found?.found || !found.user_id) {
        throw new Error(t('phase7.gift.user_not_found'));
      }
      await adminManageVipSubscription({
        targetUserId: found.user_id,
        action: 'grant_or_extend',
        tier: Number(grantTier),
        days: Number(grantDays),
      });
      toast({
        title: t('phase7.admin_plans.vip_granted_title'),
        description: `${found.name} (#${found.profile_id}) • ${VIP_LABELS[grantTier]} (${grantDays}d)`,
      });
      setGrantProfileId('');
      await handleSearchSubscribers();
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setGrantingVip(false);
    }
  };

  const handleSubscriberAction = async (sub, action, days = 30) => {
    try {
      await adminManageVipSubscription({
        targetUserId: sub.user_id,
        action,
        tier: Number(sub.vip_number || 3),
        days,
      });
      toast({
        title: action === 'revoke' ? t('phase7.admin_plans.vip_revoked') : t('phase7.admin_plans.vip_extended'),
      });
      await handleSearchSubscribers();
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    }
  };

  const handleSaveVipPlan = async (plan) => {
    setSavingPlanKey(plan.plan_key);
    try {
      await adminUpdateVipPlan(plan);
      toast({ title: t('phase7.admin_plans.plan_updated', { plan: plan.name_en }) });
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setSavingPlanKey(null);
    }
  };

  const handleSaveCoinPack = async (pack) => {
    setSavingPackKey(pack.pack_key);
    try {
      await adminUpsertCoinPackage(pack);
      toast({ title: t('phase7.admin_plans.pack_updated', { pack: pack.name_en }) });
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setSavingPackKey(null);
    }
  };

  const handleCreateCoinPack = async () => {
    if (!newPack.pack_key || !newPack.name_en || !newPack.price_usd || !newPack.base_coins) return;
    setSavingPackKey('__new__');
    try {
      await adminUpsertCoinPackage(newPack);
      setNewPack({
        pack_key: '',
        name_en: '',
        price_usd: '',
        base_coins: '',
        bonus_coins: '0',
        badge_text: '',
        is_popular: false,
        is_active: true,
        sort_order: 20,
      });
      await loadAll();
      toast({ title: t('phase7.admin_plans.pack_created') });
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setSavingPackKey(null);
    }
  };

  const fetchFilteredOrders = useCallback(
    async ({
      search = ordersSearch,
      provider = ordersProvider,
      status = ordersStatus,
      userId = ordersUserFilter?.id || null,
    } = {}) => {
      setOrdersLoading(true);
      try {
        const ords = await adminListPaymentOrders({
          limit: 150,
          search,
          provider,
          status,
          userId,
        });
        setOrders(Array.isArray(ords) ? ords : []);
      } catch (err) {
        toast({ title: 'Error', description: err?.message, variant: 'destructive' });
      } finally {
        setOrdersLoading(false);
      }
    },
    [ordersSearch, ordersProvider, ordersStatus, ordersUserFilter?.id, toast]
  );

  const ordersSummary = useMemo(() => {
    return orders.reduce(
      (acc, ord) => {
        if (ord.status === 'completed') {
          const amt = Number(ord.amount_usd || 0);
          acc.completedUsd += amt;
          acc.completedCount += 1;
          const prov = String(ord.provider || '').toLowerCase();
          if (prov === 'vipps') {
            acc.vippsUsd += amt;
          } else if (prov === 'stripe') {
            acc.stripeUsd += amt;
          } else {
            acc.paypalUsd += amt;
          }
        }
        return acc;
      },
      { completedUsd: 0, vippsUsd: 0, stripeUsd: 0, paypalUsd: 0, completedCount: 0 }
    );
  }, [orders]);

  const TABS = [
    { id: 'gateway', label: t('phase7.admin_plans.tabs.gateway'), Icon: KeyRound },
    { id: 'vip', label: t('phase7.admin_plans.tabs.vip'), Icon: Crown },
    { id: 'packs', label: t('phase7.admin_plans.tabs.packs'), Icon: Coins },
    { id: 'orders', label: t('phase7.admin_plans.tabs.orders'), Icon: Receipt },
  ];

  return (
    <div dir={i18n.dir()} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            {isAr
              ? 'الخطط والاقتصاد وبوابات الدفع (Stripe & PayPal · Vipps)'
              : 'Plans, Economy & Payment Gateways (Stripe & PayPal · Vipps)'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr
              ? 'إدارة باقات VIP وحزم العملات، إعدادات Vipps Direct و PayPal و Stripe، ومراجعة محافظ ومصروفات المستخدمين.'
              : 'Manage VIP tiers, coin packages, Vipps Direct, PayPal & Stripe gateways, and audit user wallets and spending.'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
          <RefreshCw className={`w-4 h-4 me-2 ${loading ? 'animate-spin' : ''}`} />
          {t('phase7.admin_plans.refresh')}
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              activeTab === id
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-slate-700" />
        </div>
      ) : (
        <>
          {/* TAB 1: PAYPAL GATEWAY & ECONOMY RULES */}
          {activeTab === 'gateway' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <CreditCard className="w-5 h-5 text-blue-600" />
                      {t('phase7.admin_plans.paypal_section_title')}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {t('phase7.admin_plans.paypal_section_desc')}
                    </p>
                  </div>
                  <Switch
                    checked={gateway.paypal_enabled}
                    onCheckedChange={(val) =>
                      setGateway((prev) => ({ ...prev, paypal_enabled: val }))
                    }
                  />
                </div>

                <div className="rounded-xl bg-blue-50 border border-blue-100 p-3.5 text-xs text-blue-900 space-y-1">
                  <p className="font-bold">{t('phase7.admin_plans.paypal_help_title')}</p>
                  <p>{t('phase7.admin_plans.paypal_help_steps')}</p>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label>{t('phase7.admin_plans.paypal_mode_label')}</Label>
                    <select
                      value={gateway.paypal_mode}
                      onChange={(e) =>
                        setGateway((prev) => ({ ...prev, paypal_mode: e.target.value }))
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="live">{t('phase7.admin_plans.mode_live')}</option>
                      <option value="sandbox">{t('phase7.admin_plans.mode_sandbox')}</option>
                    </select>
                  </div>

                  {gateway.paypal_mode === 'sandbox' ? (
                    <>
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900">
                        {t('phase7.admin_plans.sandbox_preserve_note')}
                      </div>

                      <div className="space-y-1">
                        <Label>{t('phase7.admin_plans.paypal_sandbox_client_id')}</Label>
                        <Input
                          dir="ltr"
                          value={gateway.paypal_sandbox_client_id}
                          onChange={(e) =>
                            setGateway((prev) => ({
                              ...prev,
                              paypal_sandbox_client_id: e.target.value,
                            }))
                          }
                          placeholder="Sandbox A..."
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label>{t('phase7.admin_plans.paypal_sandbox_client_secret')}</Label>
                          {gateway.has_paypal_sandbox_secret && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                              <ShieldCheck className="w-3 h-3" />
                              {t('phase7.admin_plans.secret_saved')}
                            </span>
                          )}
                        </div>
                        <Input
                          dir="ltr"
                          type="password"
                          value={gateway.paypal_sandbox_client_secret}
                          onChange={(e) =>
                            setGateway((prev) => ({
                              ...prev,
                              paypal_sandbox_client_secret: e.target.value,
                            }))
                          }
                          placeholder={
                            gateway.has_paypal_sandbox_secret
                              ? '•••••••••••••••• (leave blank to keep current sandbox secret)'
                              : 'Sandbox E...'
                          }
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="space-y-1">
                        <Label>{t('phase7.admin_plans.paypal_client_id')}</Label>
                        <Input
                          dir="ltr"
                          value={gateway.paypal_client_id}
                          onChange={(e) =>
                            setGateway((prev) => ({ ...prev, paypal_client_id: e.target.value }))
                          }
                          placeholder="A..."
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label>{t('phase7.admin_plans.paypal_client_secret')}</Label>
                          {gateway.has_paypal_secret && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                              <ShieldCheck className="w-3 h-3" />
                              {t('phase7.admin_plans.secret_saved')}
                            </span>
                          )}
                        </div>
                        <Input
                          dir="ltr"
                          type="password"
                          value={gateway.paypal_client_secret}
                          onChange={(e) =>
                            setGateway((prev) => ({
                              ...prev,
                              paypal_client_secret: e.target.value,
                            }))
                          }
                          placeholder={
                            gateway.has_paypal_secret
                              ? '•••••••••••••••• (leave blank to keep current secret)'
                              : 'E...'
                          }
                        />
                      </div>
                    </>
                  )}
                </div>

                {testResult && (
                  <div
                    className={`rounded-xl border p-3 text-xs flex items-start gap-2 ${
                      testResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      {testResult.ok
                        ? `PayPal ${String(testResult.mode).toUpperCase()} verified (App: ${testResult.appId || 'OK'})`
                        : testResult.message}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    type="button"
                    onClick={handleSaveGateway}
                    disabled={savingGateway}
                    className="btn-gradient text-white"
                  >
                    {savingGateway ? (
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                    ) : (
                      <Save className="w-4 h-4 me-2" />
                    )}
                    {t('phase7.admin_plans.save_settings')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleTestPayPal}
                    disabled={testingPayPal}
                  >
                    {testingPayPal ? (
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 me-2 text-blue-600" />
                    )}
                    {t('phase7.admin_plans.test_connection')}
                  </Button>
                </div>
              </div>

              {/* Stripe Gateway Settings (Cards, Apple Pay, Google Pay & Vipps Norway) */}
              <div
                data-testid="admin-stripe-gateway-card"
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <CreditCard className="w-5 h-5 text-indigo-600" />
                      {isAr ? 'بوابة Stripe (بطاقات · Apple Pay · Vipps النرويج)' : 'Stripe Gateway (Cards · Apple Pay · Vipps NO)'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isAr
                        ? 'فعّل البطاقات العالمية وApple Pay وGoogle Pay وVipps في النرويج فور ربط حساب Stripe.'
                        : 'Enable global cards, Apple Pay, Google Pay, and Norway Vipps checkout.'}
                    </p>
                  </div>
                  <Switch
                    checked={Boolean(gateway.stripe_enabled)}
                    onCheckedChange={(val) =>
                      setGateway((prev) => ({ ...prev, stripe_enabled: val }))
                    }
                  />
                </div>

                <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-[11px] text-indigo-950 space-y-1">
                  <p className="font-bold">
                    {isAr ? 'رابط Webhook المطلوب إضافته في لوحة Stripe:' : 'Stripe Webhook Endpoint URL:'}
                  </p>
                  <code className="block break-all rounded bg-white/80 px-2 py-1 text-[11px] text-indigo-900 border border-indigo-200" dir="ltr">
                    https://wymywyrdahtahkfxxkkt.supabase.co/functions/v1/stripe-checkout
                  </code>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>{isAr ? 'الوضع (Mode)' : 'Stripe Mode'}</Label>
                    <select
                      value={gateway.stripe_mode}
                      onChange={(e) =>
                        setGateway((prev) => ({ ...prev, stripe_mode: e.target.value }))
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="live">{t('phase7.admin_plans.mode_live')}</option>
                      <option value="test">{t('phase7.admin_plans.mode_sandbox')}</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label>{isAr ? 'عملة الحساب (Currency)' : 'Stripe Currency'}</Label>
                    <select
                      value={gateway.stripe_currency}
                      onChange={(e) =>
                        setGateway((prev) => ({ ...prev, stripe_currency: e.target.value }))
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="USD">USD ($)</option>
                      <option value="NOK">NOK (kr)</option>
                      <option value="EUR">EUR (€)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <span className="text-xs font-semibold text-slate-700">
                      {isAr ? 'زر Vipps النرويج (NOK)' : 'Vipps Norway (NOK)'}
                    </span>
                    <Switch
                      checked={Boolean(gateway.stripe_vipps_nok_enabled)}
                      onCheckedChange={(val) =>
                        setGateway((prev) => ({ ...prev, stripe_vipps_nok_enabled: val }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{isAr ? 'سعر الصرف (NOK لكل 1$)' : 'NOK per 1 USD'}</Label>
                    <Input
                      type="number"
                      step="0.05"
                      min="1"
                      max="100"
                      dir="ltr"
                      value={gateway.stripe_nok_per_usd}
                      onChange={(e) =>
                        setGateway((prev) => ({ ...prev, stripe_nok_per_usd: Number(e.target.value || 10.8) }))
                      }
                    />
                  </div>
                </div>

                {gateway.stripe_mode === 'test' ? (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <Label>Test Publishable Key (pk_test_...)</Label>
                      <Input
                        dir="ltr"
                        value={gateway.stripe_test_publishable_key}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, stripe_test_publishable_key: e.target.value }))
                        }
                        placeholder="pk_test_..."
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label>Test Secret Key (sk_test_...)</Label>
                        {gateway.has_stripe_test_secret && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            {t('phase7.admin_plans.secret_saved')}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        type="password"
                        value={gateway.stripe_test_secret_key}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, stripe_test_secret_key: e.target.value }))
                        }
                        placeholder={gateway.has_stripe_test_secret ? '••••••••••••••••' : 'sk_test_...'}
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label>Test Webhook Secret (whsec_...)</Label>
                        {gateway.has_stripe_test_webhook_secret && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            {t('phase7.admin_plans.secret_saved')}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        type="password"
                        value={gateway.stripe_test_webhook_secret}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, stripe_test_webhook_secret: e.target.value }))
                        }
                        placeholder={gateway.has_stripe_test_webhook_secret ? '••••••••••••••••' : 'whsec_...'}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <Label>Live Publishable Key (pk_live_...)</Label>
                      <Input
                        dir="ltr"
                        value={gateway.stripe_publishable_key}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, stripe_publishable_key: e.target.value }))
                        }
                        placeholder="pk_live_..."
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label>Live Secret Key (sk_live_...)</Label>
                        {gateway.has_stripe_secret && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            {t('phase7.admin_plans.secret_saved')}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        type="password"
                        value={gateway.stripe_secret_key}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, stripe_secret_key: e.target.value }))
                        }
                        placeholder={gateway.has_stripe_secret ? '••••••••••••••••' : 'sk_live_...'}
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label>Live Webhook Secret (whsec_...)</Label>
                        {gateway.has_stripe_webhook_secret && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            {t('phase7.admin_plans.secret_saved')}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        type="password"
                        value={gateway.stripe_webhook_secret}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, stripe_webhook_secret: e.target.value }))
                        }
                        placeholder={gateway.has_stripe_webhook_secret ? '••••••••••••••••' : 'whsec_...'}
                      />
                    </div>
                  </div>
                )}

                {stripeTestResult && (
                  <div
                    className={`rounded-xl border p-3 text-xs flex items-start gap-2 ${
                      stripeTestResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {stripeTestResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      {stripeTestResult.ok
                        ? `Stripe ${String(stripeTestResult.mode).toUpperCase()} verified (${stripeTestResult.currency})`
                        : stripeTestResult.message}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    type="button"
                    onClick={handleSaveStripe}
                    disabled={savingStripe}
                    className="btn-gradient text-white"
                  >
                    {savingStripe ? (
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                    ) : (
                      <Save className="w-4 h-4 me-2" />
                    )}
                    {isAr ? 'حفظ إعدادات Stripe' : 'Save Stripe Settings'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleTestStripe}
                    disabled={testingStripe}
                  >
                    {testingStripe ? (
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 me-2 text-indigo-600" />
                    )}
                    {isAr ? 'اختبار الاتصال بـ Stripe' : 'Test Stripe Connection'}
                  </Button>
                </div>
              </div>

              {/* Vipps MobilePay Direct (ePayment API v1) Gateway Settings */}
              <div
                data-testid="admin-vipps-gateway-card"
                className="rounded-2xl border border-orange-200 bg-white p-6 shadow-sm space-y-5"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <CreditCard className="w-5 h-5 text-[#ff5b24]" />
                      {isAr ? 'بوابة Vipps النرويج المباشرة (ePayment API v1)' : 'Vipps MobilePay Direct (ePayment API v1)'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isAr
                        ? 'ربط مباشر مع Vipps Bedrift بالكرونة النرويجية (NOK) دون الحاجة لوسيط بعد فتح الحساب البنكي التجاري.'
                        : 'Direct integration with Vipps Bedrift in NOK using Merchant Serial Number & OAuth keys.'}
                    </p>
                  </div>
                  <Switch
                    checked={Boolean(gateway.vipps_enabled)}
                    onCheckedChange={(val) =>
                      setGateway((prev) => ({ ...prev, vipps_enabled: val }))
                    }
                  />
                </div>

                <div className="rounded-xl bg-orange-50 border border-orange-200 p-3 text-[11px] text-orange-950 space-y-1.5">
                  <p className="font-bold">
                    {isAr ? 'روابط Vipps Webhook و Return المطلوبة في بوابة Vipps:' : 'Vipps Portal Webhook & Return URLs:'}
                  </p>
                  <div>
                    <span className="font-semibold">Webhook URL:</span>
                    <code className="mt-0.5 block break-all rounded bg-white/90 px-2 py-1 text-[11px] text-orange-950 border border-orange-200" dir="ltr">
                      https://wymywyrdahtahkfxxkkt.supabase.co/functions/v1/vipps-checkout
                    </code>
                  </div>
                  <div>
                    <span className="font-semibold">Return URL:</span>
                    <code className="mt-0.5 block break-all rounded bg-white/90 px-2 py-1 text-[11px] text-orange-950 border border-orange-200" dir="ltr">
                      https://getfamo.com/payment/vipps/return
                    </code>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label>{isAr ? 'الوضع (Mode)' : 'Vipps Mode'}</Label>
                    <select
                      value={gateway.vipps_mode}
                      onChange={(e) =>
                        setGateway((prev) => ({ ...prev, vipps_mode: e.target.value }))
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="test">{isAr ? 'تجريبي (apitest.vipps.no)' : 'Test (apitest.vipps.no)'}</option>
                      <option value="live">{isAr ? 'مباشر (api.vipps.no)' : 'Live (api.vipps.no)'}</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label>{isAr ? 'العملة (Currency)' : 'Currency'}</Label>
                    <select
                      value={gateway.vipps_currency}
                      onChange={(e) =>
                        setGateway((prev) => ({ ...prev, vipps_currency: e.target.value }))
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="NOK">NOK (kr)</option>
                      <option value="DKK">DKK</option>
                      <option value="EUR">EUR (€)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">{isAr ? 'سعر الصرف (NOK / 1$)' : 'NOK per 1 USD'}</Label>
                    <Input
                      type="number"
                      step="0.05"
                      min="1"
                      max="100"
                      dir="ltr"
                      value={gateway.vipps_nok_per_usd}
                      onChange={(e) =>
                        setGateway((prev) => ({ ...prev, vipps_nok_per_usd: Number(e.target.value || 10.8) }))
                      }
                    />
                  </div>
                </div>

                {gateway.vipps_mode === 'test' ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label>Test Merchant Serial Number (MSN)</Label>
                        <Input
                          dir="ltr"
                          value={gateway.vipps_test_msn}
                          onChange={(e) =>
                            setGateway((prev) => ({ ...prev, vipps_test_msn: e.target.value }))
                          }
                          placeholder="123456"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Test Client ID</Label>
                        <Input
                          dir="ltr"
                          value={gateway.vipps_test_client_id}
                          onChange={(e) =>
                            setGateway((prev) => ({ ...prev, vipps_test_client_id: e.target.value }))
                          }
                          placeholder="client_id..."
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label>Test Client Secret</Label>
                        {gateway.has_vipps_test_client_secret && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            {t('phase7.admin_plans.secret_saved')}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        type="password"
                        value={gateway.vipps_test_client_secret}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, vipps_test_client_secret: e.target.value }))
                        }
                        placeholder={gateway.has_vipps_test_client_secret ? '••••••••••••••••' : 'client_secret...'}
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label>Test Subscription Key (Ocp-Apim-Subscription-Key)</Label>
                        {gateway.has_vipps_test_subscription_key && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            {t('phase7.admin_plans.secret_saved')}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        type="password"
                        value={gateway.vipps_test_subscription_key}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, vipps_test_subscription_key: e.target.value }))
                        }
                        placeholder={gateway.has_vipps_test_subscription_key ? '••••••••••••••••' : 'subscription_key...'}
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label>Test Webhook Secret ({isAr ? 'اختياري' : 'optional'})</Label>
                        {gateway.has_vipps_test_webhook_secret && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            {t('phase7.admin_plans.secret_saved')}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        type="password"
                        value={gateway.vipps_test_webhook_secret}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, vipps_test_webhook_secret: e.target.value }))
                        }
                        placeholder={gateway.has_vipps_test_webhook_secret ? '••••••••••••••••' : 'webhook_secret...'}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label>Live Merchant Serial Number (MSN)</Label>
                        <Input
                          dir="ltr"
                          value={gateway.vipps_msn}
                          onChange={(e) =>
                            setGateway((prev) => ({ ...prev, vipps_msn: e.target.value }))
                          }
                          placeholder="123456"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Live Client ID</Label>
                        <Input
                          dir="ltr"
                          value={gateway.vipps_client_id}
                          onChange={(e) =>
                            setGateway((prev) => ({ ...prev, vipps_client_id: e.target.value }))
                          }
                          placeholder="client_id..."
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label>Live Client Secret</Label>
                        {gateway.has_vipps_client_secret && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            {t('phase7.admin_plans.secret_saved')}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        type="password"
                        value={gateway.vipps_client_secret}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, vipps_client_secret: e.target.value }))
                        }
                        placeholder={gateway.has_vipps_client_secret ? '••••••••••••••••' : 'client_secret...'}
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label>Live Subscription Key (Ocp-Apim-Subscription-Key)</Label>
                        {gateway.has_vipps_subscription_key && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            {t('phase7.admin_plans.secret_saved')}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        type="password"
                        value={gateway.vipps_subscription_key}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, vipps_subscription_key: e.target.value }))
                        }
                        placeholder={gateway.has_vipps_subscription_key ? '••••••••••••••••' : 'subscription_key...'}
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label>Live Webhook Secret ({isAr ? 'اختياري' : 'optional'})</Label>
                        {gateway.has_vipps_webhook_secret && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            {t('phase7.admin_plans.secret_saved')}
                          </span>
                        )}
                      </div>
                      <Input
                        dir="ltr"
                        type="password"
                        value={gateway.vipps_webhook_secret}
                        onChange={(e) =>
                          setGateway((prev) => ({ ...prev, vipps_webhook_secret: e.target.value }))
                        }
                        placeholder={gateway.has_vipps_webhook_secret ? '••••••••••••••••' : 'webhook_secret...'}
                      />
                    </div>
                  </div>
                )}

                {vippsTestResult && (
                  <div
                    className={`rounded-xl border p-3 text-xs flex items-start gap-2 ${
                      vippsTestResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {vippsTestResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      {vippsTestResult.ok
                        ? `Vipps ${String(vippsTestResult.mode).toUpperCase()} verified (MSN: ${vippsTestResult.msn || 'OK'} · ${vippsTestResult.currency})`
                        : vippsTestResult.message}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    type="button"
                    onClick={handleSaveVipps}
                    disabled={savingVipps}
                    className="bg-[#ff5b24] hover:bg-[#e54d19] text-white font-bold"
                  >
                    {savingVipps ? (
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                    ) : (
                      <Save className="w-4 h-4 me-2" />
                    )}
                    {isAr ? 'حفظ إعدادات Vipps' : 'Save Vipps Settings'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleTestVipps}
                    disabled={testingVipps}
                  >
                    {testingVipps ? (
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 me-2 text-[#ff5b24]" />
                    )}
                    {isAr ? 'اختبار الاتصال بـ Vipps' : 'Test Vipps Connection'}
                  </Button>
                </div>
              </div>

              {/* Per-Gateway Country Targeting Card */}
              <div
                data-testid="admin-gateway-country-rules-card"
                className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Globe2 className="w-5 h-5 text-emerald-600" />
                      {isAr ? 'تحديد الدول المسموح لها بكل بوابة دفع' : 'Per-Gateway Country Targeting'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isAr
                        ? 'حدّد رموز الدول (مثل NO أو EG أو SA أو ALL للجميع) لإظهار كل وسيلة دفع في دولها فقط.'
                        : 'Restrict payment gateways to specific ISO-2 countries (e.g. NO, EG, SA) or ALL.'}
                    </p>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label>{isAr ? 'طريقة مطابقة دولة المستخدم' : 'Country Matching Rule'}</Label>
                  <select
                    value={gateway.gateway_country_match_mode}
                    onChange={(e) =>
                      setGateway((prev) => ({
                        ...prev,
                        gateway_country_match_mode: e.target.value,
                      }))
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="ip_or_profile">
                      {isAr
                        ? 'تطابق الـ IP أو بلد الإقامة في البروفايل (موصى به — يدعم المسافرين)'
                        : 'IP Country OR Profile Residence (Recommended)'}
                    </option>
                    <option value="ip_only">
                      {isAr ? 'الـ IP الجغرافي فقط (صارم)' : 'Geo IP Country Only (Strict)'}
                    </option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label>{isAr ? 'دول بوابة Vipps المباشرة' : 'Vipps Direct Allowed Countries'}</Label>
                    <div className="flex items-center gap-1">
                      {['NO', 'NO, DK, FI', 'ALL'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setGateway((prev) => ({
                              ...prev,
                              vipps_allowed_countries_input: preset,
                            }))
                          }
                          className="rounded-md border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-800 hover:bg-orange-100"
                          dir="ltr"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Input
                    dir="ltr"
                    value={gateway.vipps_allowed_countries_input}
                    onChange={(e) =>
                      setGateway((prev) => ({
                        ...prev,
                        vipps_allowed_countries_input: e.target.value,
                      }))
                    }
                    placeholder="NO"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>{isAr ? 'دول PayPal' : 'PayPal Allowed Countries'}</Label>
                    <Input
                      dir="ltr"
                      value={gateway.paypal_allowed_countries_input}
                      onChange={(e) =>
                        setGateway((prev) => ({
                          ...prev,
                          paypal_allowed_countries_input: e.target.value,
                        }))
                      }
                      placeholder="ALL"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{isAr ? 'دول Stripe' : 'Stripe Allowed Countries'}</Label>
                    <Input
                      dir="ltr"
                      value={gateway.stripe_allowed_countries_input}
                      onChange={(e) =>
                        setGateway((prev) => ({
                          ...prev,
                          stripe_allowed_countries_input: e.target.value,
                        }))
                      }
                      placeholder="ALL"
                    />
                  </div>
                </div>

                <div className="pt-1">
                  <Button
                    type="button"
                    onClick={handleSaveCountryRules}
                    disabled={savingCountryRules}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    {savingCountryRules ? (
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                    ) : (
                      <Save className="w-4 h-4 me-2" />
                    )}
                    {isAr ? 'حفظ قواعد الدول' : 'Save Country Rules'}
                  </Button>
                </div>
              </div>

              {/* Economy Calibration & Anti-Arbitrage Controls */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-amber-500" />
                    {t('phase7.admin_plans.economy_rules_title')}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t('phase7.admin_plans.economy_rules_desc')}
                  </p>
                </div>

                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950">
                  {t('phase7.admin_plans.anti_arbitrage_note')}
                </div>

                <div className="space-y-4">
                  <div className="space-y-1">
                    <Label>{t('phase7.admin_plans.gems_rate_label')}</Label>
                    <Input
                      type="number"
                      min={100}
                      max={750}
                      value={gateway.gems_to_coins_per_1000}
                      onChange={(e) =>
                        setGateway((prev) => ({
                          ...prev,
                          gems_to_coins_per_1000: Number(e.target.value || 600),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <Label>{t('phase7.admin_plans.min_gems_label')}</Label>
                    <Input
                      type="number"
                      min={100}
                      step={100}
                      value={gateway.min_gems_conversion}
                      onChange={(e) =>
                        setGateway((prev) => ({
                          ...prev,
                          min_gems_conversion: Number(e.target.value || 1000),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <Label>{t('phase7.admin_plans.gift_fee_label')}</Label>
                    <Input
                      type="number"
                      min={0}
                      max={20}
                      value={gateway.coin_gift_fee_percent}
                      onChange={(e) =>
                        setGateway((prev) => ({
                          ...prev,
                          coin_gift_fee_percent: Number(e.target.value || 0),
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-slate-700">
                      {t('phase7.admin_plans.allow_coin_vip_label')}
                    </span>
                    <Switch
                      checked={Boolean(gateway.allow_coin_vip_purchase)}
                      onCheckedChange={(val) =>
                        setGateway((prev) => ({ ...prev, allow_coin_vip_purchase: val }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-slate-700">
                      {t('phase7.admin_plans.allow_coin_store_label')}
                    </span>
                    <Switch
                      checked={Boolean(gateway.allow_coin_store_purchase)}
                      onCheckedChange={(val) =>
                        setGateway((prev) => ({ ...prev, allow_coin_store_purchase: val }))
                      }
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={handleSaveGateway}
                  disabled={savingGateway}
                  className="btn-gradient text-white"
                >
                  {savingGateway ? (
                    <Loader2 className="w-4 h-4 animate-spin me-2" />
                  ) : (
                    <Save className="w-4 h-4 me-2" />
                  )}
                  {t('phase7.admin_plans.save_settings')}
                </Button>
              </div>
              <div className="lg:col-span-2">
                <AdminCrushEconomyPanel />
              </div>
            </div>
          )}

          {/* TAB 2: VIP TIERS & SUBSCRIBERS DIRECTORY */}
          {activeTab === 'vip' && (
            <div className="space-y-6">
              {/* Grant / Extend VIP Form */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <h2 className="text-base font-bold text-slate-900">
                  {t('phase7.admin_plans.grant_vip_title')}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div className="sm:col-span-2 space-y-2">
                    <AdminUserLookupField
                      label={t('phase7.user_lookup.label')}
                      valueUser={null}
                      disabled={grantingVip}
                      onSelect={(u) => {
                        if (u?.profile_id) setGrantProfileId(String(u.profile_id));
                      }}
                    />
                    <div>
                      <Label className="text-xs">{t('phase7.admin_plans.profile_id_label')}</Label>
                      <Input
                        value={grantProfileId}
                        onChange={(e) => setGrantProfileId(e.target.value)}
                        placeholder="100025"
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">{t('phase7.admin_plans.vip_tier_label')}</Label>
                    <select
                      value={grantTier}
                      onChange={(e) => setGrantTier(Number(e.target.value))}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value={1}>1 — Spark Week</option>
                      <option value={2}>2 — VIP Silver</option>
                      <option value={3}>3 — VIP Gold</option>
                      <option value={4}>4 — VIP Platinum</option>
                      <option value={5}>5 — VIP Diamond Elite</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <div>
                      <Label className="text-xs">{t('phase7.admin_plans.days_label')}</Label>
                      <Input
                        type="number"
                        min={1}
                        max={3650}
                        value={grantDays}
                        onChange={(e) => setGrantDays(Number(e.target.value || 30))}
                      />
                    </div>
                    <Button onClick={handleGrantVipById} disabled={grantingVip} className="w-full btn-gradient text-white">
                      {grantingVip && <Loader2 className="w-4 h-4 animate-spin me-2" />}
                      {t('phase7.admin_plans.grant_vip_btn')}
                    </Button>
                  </div>
                </div>
              </div>

              {/* VIP Subscribers Directory */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-slate-900">
                    {t('phase7.admin_plans.vip_directory_title')} ({subscribers.length})
                  </h2>
                  <div className="flex gap-2">
                    <Input
                      value={subSearch}
                      onChange={(e) => setSubSearch(e.target.value)}
                      placeholder={t('phase7.admin_plans.search_vip_placeholder')}
                      className="w-56"
                    />
                    <Button variant="outline" size="sm" onClick={handleSearchSubscribers}>
                      <Search className="w-4 h-4" />
                    </Button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-start text-xs text-slate-500">
                        <th className="py-2 px-2 text-start">User</th>
                        <th className="py-2 px-2 text-start">Tier</th>
                        <th className="py-2 px-2 text-start">Expires At</th>
                        <th className="py-2 px-2 text-start">Remaining</th>
                        <th className="py-2 px-2 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {subscribers.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400">
                            {t('phase7.admin_plans.no_vip_subscribers')}
                          </td>
                        </tr>
                      ) : (
                        subscribers.map((sub) => (
                          <tr key={sub.user_id} className="border-b last:border-0">
                            <td className="py-2.5 px-2">
                              <div className="flex items-center gap-2">
                                <Avatar className="h-8 w-8">
                                  <AvatarImage src={sub.avatar_url || ''} />
                                  <AvatarFallback>{(sub.name || 'U').slice(0, 1)}</AvatarFallback>
                                </Avatar>
                                <div>
                                  <div className="font-semibold text-slate-900">{sub.name || 'User'}</div>
                                  <div className="text-xs text-slate-500" dir="ltr">#{sub.profile_id}</div>
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-2 font-semibold">
                              {VIP_LABELS[sub.vip_number] || `Tier ${sub.vip_number}`}
                            </td>
                            <td className="py-2.5 px-2 text-xs text-slate-600" dir="ltr">
                              {sub.vip_until ? new Date(sub.vip_until).toLocaleString(locale) : '—'}
                            </td>
                            <td className="py-2.5 px-2">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${
                                  sub.is_expired
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {sub.is_expired ? 'Expired' : `${sub.remaining_days}d`}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-end space-x-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleSubscriberAction(sub, 'grant_or_extend', 30)}
                              >
                                +30d
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => handleSubscriberAction(sub, 'revoke')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Editable VIP Plans Catalog */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <h2 className="text-base font-bold text-slate-900">
                  {t('phase7.admin_plans.vip_catalog_title')}
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-xs text-slate-500">
                        <th className="py-2 px-2 text-start">Plan</th>
                        <th className="py-2 px-2 text-start">Cycle</th>
                        <th className="py-2 px-2 text-center">XP Bonus</th>
                        <th className="py-2 px-2 text-start">Price USD</th>
                        <th className="py-2 px-2 text-start">Price Coins</th>
                        <th className="py-2 px-2 text-center">Active</th>
                        <th className="py-2 px-2 text-end">Save</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vipPlans.map((plan) => (
                        <tr key={plan.plan_key} className="border-b last:border-0">
                          <td className="py-2 px-2 font-semibold">{plan.name_en}</td>
                          <td className="py-2 px-2 text-xs text-slate-500">{plan.billing_cycle} ({plan.duration_days}d)</td>
                          <td className="py-2 px-2 text-center">
                            <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 tabular-nums">
                              +{Math.min(50, Math.max(0, Number(plan.xp_bonus_pct ?? getVipXpBonusPct(plan.tier_number))))}% XP
                            </span>
                          </td>
                          <td className="py-2 px-2">
                            <Input
                              type="number"
                              step="0.01"
                              className="w-24 h-8"
                              value={plan.price_usd}
                              onChange={(e) =>
                                setVipPlans((prev) =>
                                  prev.map((x) =>
                                    x.plan_key === plan.plan_key
                                      ? { ...x, price_usd: e.target.value }
                                      : x
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="py-2 px-2">
                            <Input
                              type="number"
                              className="w-28 h-8"
                              value={plan.price_coins}
                              onChange={(e) =>
                                setVipPlans((prev) =>
                                  prev.map((x) =>
                                    x.plan_key === plan.plan_key
                                      ? { ...x, price_coins: e.target.value }
                                      : x
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            <Switch
                              checked={Boolean(plan.is_active)}
                              onCheckedChange={(val) =>
                                setVipPlans((prev) =>
                                  prev.map((x) =>
                                    x.plan_key === plan.plan_key ? { ...x, is_active: val } : x
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="py-2 px-2 text-end">
                            <Button
                              size="sm"
                              disabled={savingPlanKey === plan.plan_key}
                              onClick={() => handleSaveVipPlan(plan)}
                            >
                              {savingPlanKey === plan.plan_key ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Save className="w-3.5 h-3.5" />
                              )}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: RETAIL COIN PACKAGES */}
          {activeTab === 'packs' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <h2 className="text-base font-bold text-slate-900">
                  {t('phase7.admin_plans.coin_packs_title')}
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-xs text-slate-500">
                        <th className="py-2 px-2 text-start">Key</th>
                        <th className="py-2 px-2 text-start">Name</th>
                        <th className="py-2 px-2 text-start">USD</th>
                        <th className="py-2 px-2 text-start">Base Coins</th>
                        <th className="py-2 px-2 text-start">Bonus Coins</th>
                        <th className="py-2 px-2 text-center">Popular</th>
                        <th className="py-2 px-2 text-center">Active</th>
                        <th className="py-2 px-2 text-end">Save</th>
                      </tr>
                    </thead>
                    <tbody>
                      {coinPacks.map((pack) => (
                        <tr key={pack.pack_key} className="border-b last:border-0">
                          <td className="py-2 px-2 font-mono text-xs">{pack.pack_key}</td>
                          <td className="py-2 px-2">
                            <Input
                              className="w-36 h-8"
                              value={pack.name_en}
                              onChange={(e) =>
                                setCoinPacks((prev) =>
                                  prev.map((x) =>
                                    x.pack_key === pack.pack_key ? { ...x, name_en: e.target.value } : x
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="py-2 px-2">
                            <Input
                              type="number"
                              step="0.01"
                              className="w-24 h-8"
                              value={pack.price_usd}
                              onChange={(e) =>
                                setCoinPacks((prev) =>
                                  prev.map((x) =>
                                    x.pack_key === pack.pack_key ? { ...x, price_usd: e.target.value } : x
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="py-2 px-2">
                            <Input
                              type="number"
                              className="w-28 h-8"
                              value={pack.base_coins}
                              onChange={(e) =>
                                setCoinPacks((prev) =>
                                  prev.map((x) =>
                                    x.pack_key === pack.pack_key ? { ...x, base_coins: e.target.value } : x
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="py-2 px-2">
                            <Input
                              type="number"
                              className="w-24 h-8"
                              value={pack.bonus_coins}
                              onChange={(e) =>
                                setCoinPacks((prev) =>
                                  prev.map((x) =>
                                    x.pack_key === pack.pack_key ? { ...x, bonus_coins: e.target.value } : x
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            <Switch
                              checked={Boolean(pack.is_popular)}
                              onCheckedChange={(val) =>
                                setCoinPacks((prev) =>
                                  prev.map((x) =>
                                    x.pack_key === pack.pack_key ? { ...x, is_popular: val } : x
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            <Switch
                              checked={Boolean(pack.is_active)}
                              onCheckedChange={(val) =>
                                setCoinPacks((prev) =>
                                  prev.map((x) =>
                                    x.pack_key === pack.pack_key ? { ...x, is_active: val } : x
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="py-2 px-2 text-end">
                            <Button
                              size="sm"
                              disabled={savingPackKey === pack.pack_key}
                              onClick={() => handleSaveCoinPack(pack)}
                            >
                              {savingPackKey === pack.pack_key ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Save className="w-3.5 h-3.5" />
                              )}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Add New Coin Pack */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  {t('phase7.admin_plans.add_pack_title')}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 items-end">
                  <div>
                    <Label className="text-xs">Key</Label>
                    <Input
                      value={newPack.pack_key}
                      onChange={(e) => setNewPack((p) => ({ ...p, pack_key: e.target.value }))}
                      placeholder="pack_250"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Name</Label>
                    <Input
                      value={newPack.name_en}
                      onChange={(e) => setNewPack((p) => ({ ...p, name_en: e.target.value }))}
                      placeholder="Imperial Pack"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">USD</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={newPack.price_usd}
                      onChange={(e) => setNewPack((p) => ({ ...p, price_usd: e.target.value }))}
                      placeholder="250.00"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Base Coins</Label>
                    <Input
                      type="number"
                      value={newPack.base_coins}
                      onChange={(e) => setNewPack((p) => ({ ...p, base_coins: e.target.value }))}
                      placeholder="250000"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Bonus</Label>
                    <Input
                      type="number"
                      value={newPack.bonus_coins}
                      onChange={(e) => setNewPack((p) => ({ ...p, bonus_coins: e.target.value }))}
                      placeholder="50000"
                    />
                  </div>
                  <Button
                    onClick={handleCreateCoinPack}
                    disabled={savingPackKey === '__new__'}
                    className="btn-gradient text-white"
                  >
                    <Plus className="w-4 h-4 me-1" />
                    {t('phase7.admin_plans.add_btn')}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PAYMENT ORDERS LEDGER & USER WALLET AUDIT */}
          {activeTab === 'orders' && (
            <div className="space-y-5">
              {/* Search, User Lookup & Filter Toolbar */}
              <div
                data-testid="admin-orders-search-toolbar"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <Receipt className="w-4 h-4 text-indigo-600" />
                      {t('phase7.admin_plans.orders_title')} ({orders.length})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isAr
                        ? 'ابحث عن أي مستخدم بالاسم أو المعرّف (#ID) أو البريد الإلكتروني لتصفية مدفوعاته وفتح كشف المحفظة والمصروفات المفصل.'
                        : 'Search any user by name, #Profile ID, or email to inspect payments and open a detailed wallet & spending audit.'}
                    </p>
                  </div>

                  {ordersUserFilter?.id && (
                    <Button
                      type="button"
                      data-testid="audit-selected-user-wallet-btn"
                      onClick={() =>
                        setAuditTarget({
                          id: ordersUserFilter.id,
                          name: ordersUserFilter.name,
                          profile_id: ordersUserFilter.profile_id,
                          avatar_url: ordersUserFilter.avatar_url,
                        })
                      }
                      className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs h-10 px-4"
                    >
                      <Wallet className="w-4 h-4 me-1.5 text-amber-300" />
                      {isAr
                        ? `مراجعة محفظة ومصروفات ${ordersUserFilter.name || ''}`
                        : `Audit ${ordersUserFilter.name || 'User'} Wallet & Spending`}
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
                  <div className="lg:col-span-5">
                    <AdminUserLookupField
                      valueUser={ordersUserFilter}
                      showWallet
                      label={
                        isAr
                          ? 'تصفية وفحص مستخدم محدد (للمحفظة والسجل)'
                          : 'Select User (Filter Orders & Open Wallet Audit)'
                      }
                      placeholder={
                        isAr ? 'ابحث باسم المستخدم أو #ID...' : 'Search by name or #Profile ID...'
                      }
                      onSelect={(selected) => {
                        setOrdersUserFilter(selected || null);
                        fetchFilteredOrders({ userId: selected?.id || null });
                      }}
                    />
                  </div>

                  <div className="lg:col-span-3 space-y-1">
                    <Label className="text-xs">
                      {isAr ? 'بحث نصي (اسم / #ID / مرجع الدفع)' : 'Keyword / Capture ID'}
                    </Label>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        value={ordersSearch}
                        onChange={(e) => setOrdersSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            fetchFilteredOrders();
                          }
                        }}
                        placeholder={isAr ? 'اسم، إيميل، pi_...' : 'Name, email, pi_...'}
                        className="ps-8 bg-white"
                      />
                    </div>
                  </div>

                  <div className="lg:col-span-2 space-y-1">
                    <Label className="text-xs">{isAr ? 'بوابة الدفع' : 'Provider'}</Label>
                    <select
                      value={ordersProvider}
                      onChange={(e) => {
                        const nextProvider = e.target.value;
                        setOrdersProvider(nextProvider);
                        fetchFilteredOrders({ provider: nextProvider });
                      }}
                      className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                    >
                      <option value="all">{isAr ? 'الكل (Vipps & PayPal & Stripe)' : 'All Gateways'}</option>
                      <option value="vipps">Vipps</option>
                      <option value="paypal">PayPal</option>
                      <option value="stripe">Stripe</option>
                    </select>
                  </div>

                  <div className="lg:col-span-2 space-y-1">
                    <Label className="text-xs">{isAr ? 'الحالة' : 'Status'}</Label>
                    <select
                      value={ordersStatus}
                      onChange={(e) => {
                        const nextStatus = e.target.value;
                        setOrdersStatus(nextStatus);
                        fetchFilteredOrders({ status: nextStatus });
                      }}
                      className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                    >
                      <option value="all">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
                      <option value="completed">{isAr ? 'مكتملة (completed)' : 'Completed'}</option>
                      <option value="created">{isAr ? 'قيد الإنشاء (created)' : 'Created'}</option>
                      <option value="failed">{isAr ? 'فاشلة (failed)' : 'Failed'}</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-xl bg-slate-100 border border-slate-200 px-3 py-1.5 font-bold text-slate-800" dir="ltr">
                      {isAr ? 'إجمالي المكتمل:' : 'Completed:'} ${ordersSummary.completedUsd.toFixed(2)} ({ordersSummary.completedCount})
                    </span>
                    <span className="rounded-xl bg-orange-50 border border-orange-200 px-3 py-1.5 font-bold text-orange-800" dir="ltr">
                      Vipps: ${ordersSummary.vippsUsd.toFixed(2)}
                    </span>
                    <span className="rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-1.5 font-bold text-indigo-800" dir="ltr">
                      Stripe: ${ordersSummary.stripeUsd.toFixed(2)}
                    </span>
                    <span className="rounded-xl bg-blue-50 border border-blue-200 px-3 py-1.5 font-bold text-blue-800" dir="ltr">
                      PayPal: ${ordersSummary.paypalUsd.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={ordersLoading}
                      onClick={() => fetchFilteredOrders()}
                      className="bg-slate-900 hover:bg-slate-800 text-white"
                    >
                      {ordersLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
                      ) : (
                        <Search className="w-3.5 h-3.5 me-1.5" />
                      )}
                      {isAr ? 'بحث' : 'Search'}
                    </Button>
                    {(ordersSearch || ordersProvider !== 'all' || ordersStatus !== 'all' || ordersUserFilter) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={ordersLoading}
                        onClick={() => {
                          setOrdersSearch('');
                          setOrdersProvider('all');
                          setOrdersStatus('all');
                          setOrdersUserFilter(null);
                          fetchFilteredOrders({
                            search: '',
                            provider: 'all',
                            status: 'all',
                            userId: null,
                          });
                        }}
                      >
                        {isAr ? 'إعادة ضبط' : 'Reset'}
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {/* Orders Table */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-slate-500">
                        <th className="py-2 px-2 text-start">{isAr ? 'التاريخ' : 'Date'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'البوابة' : 'Provider'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'المنتج' : 'Type / Item'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'المشتري' : 'Buyer'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'المستلم' : 'Recipient'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'المبلغ' : 'Amount'}</th>
                        <th className="py-2 px-2 text-start">Payment / Capture ID</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                        <th className="py-2 px-2 text-end">{isAr ? 'مراجعة المحفظة' : 'Wallet Audit'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-slate-400">
                            {t('phase7.admin_plans.no_orders')}
                          </td>
                        </tr>
                      ) : (
                        orders.map((ord) => {
                          const targetAuditUser = {
                            id: ord.buyer_user_id,
                            name: ord.buyer_name,
                            profile_id: ord.buyer_profile_id,
                            avatar_url: ord.buyer_avatar_url,
                            email: ord.buyer_email,
                          };
                          return (
                            <tr key={ord.id} className="border-b last:border-0 hover:bg-slate-50/70">
                              <td className="py-2.5 px-2 text-slate-500 whitespace-nowrap" dir="ltr">
                                {new Date(ord.created_at).toLocaleString(locale)}
                              </td>
                              <td className="py-2.5 px-2">
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                    String(ord.provider || '').toLowerCase() === 'vipps'
                                      ? 'bg-orange-100 text-orange-800'
                                      : String(ord.provider || '').toLowerCase() === 'stripe'
                                        ? 'bg-indigo-100 text-indigo-800'
                                        : 'bg-blue-100 text-blue-800'
                                  }`}
                                >
                                  {ord.provider || 'paypal'}
                                </span>
                              </td>
                              <td className="py-2.5 px-2">
                                <span className="font-bold text-slate-900">{ord.order_kind}</span>
                                <div className="text-slate-500 font-mono">{ord.item_key}</div>
                                {ord.stashed_in_bag && (
                                  <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                                    <Backpack className="w-3 h-3" />
                                    {isAr ? 'حُفظت في الحقيبة' : 'Saved in Bag'}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-2">
                                <button
                                  type="button"
                                  onClick={() => setAuditTarget(targetAuditUser)}
                                  className="text-start hover:underline text-slate-900 font-semibold"
                                >
                                  {ord.buyer_name || 'User'}{' '}
                                  <span dir="ltr" className="text-indigo-700 font-mono">
                                    #{ord.buyer_profile_id}
                                  </span>
                                </button>
                              </td>
                              <td className="py-2.5 px-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAuditTarget({
                                      id: ord.recipient_user_id,
                                      name: ord.recipient_name,
                                      profile_id: ord.recipient_profile_id,
                                      avatar_url: ord.recipient_avatar_url,
                                      email: ord.recipient_email,
                                    })
                                  }
                                  className="text-start hover:underline text-slate-700"
                                >
                                  {ord.recipient_name || 'User'}{' '}
                                  <span dir="ltr" className="text-slate-500 font-mono">
                                    #{ord.recipient_profile_id}
                                  </span>
                                </button>
                              </td>
                              <td className="py-2.5 px-2 font-bold whitespace-nowrap" dir="ltr">
                                ${Number(ord.amount_usd).toFixed(2)} {ord.currency}
                              </td>
                              <td className="py-2.5 px-2 font-mono text-[11px]" dir="ltr">
                                {ord.provider_capture_id || ord.provider_order_id || '—'}
                              </td>
                              <td className="py-2.5 px-2">
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 font-bold ${
                                    ord.status === 'completed'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : ord.status === 'failed'
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {ord.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 text-end">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  data-testid="audit-user-wallet-btn"
                                  onClick={() => setAuditTarget(targetAuditUser)}
                                  className="h-7 px-2.5 text-[11px] font-bold rounded-lg border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                                >
                                  <Wallet className="w-3 h-3 me-1" />
                                  {isAr ? 'مراجعة المحفظة' : 'Audit'}
                                </Button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <AdminUserFinancialAuditModal
        open={Boolean(auditTarget?.id)}
        userId={auditTarget?.id || null}
        initialUserSummary={auditTarget}
        onClose={() => setAuditTarget(null)}
      />
    </div>
  );
}
