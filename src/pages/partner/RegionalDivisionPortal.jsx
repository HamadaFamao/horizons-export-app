import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRightLeft,
  Banknote,
  Building2,
  CheckCircle2,
  Coins,
  ExternalLink,
  FileCheck2,
  Gem,
  Globe,
  Layers,
  Loader2,
  Megaphone,
  MessageCircle,
  Percent,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Store,
  TrendingUp,
  Trophy,
  User,
  UserPlus,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/use-toast';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import DivisionRecruitPartnersTab from '@/components/partner/DivisionRecruitPartnersTab';
import DivisionWithdrawalReviewTab from '@/components/partner/DivisionWithdrawalReviewTab';
import DivisionTeamManagerTab from '@/components/partner/DivisionTeamManagerTab';
import DivisionModerationTab from '@/components/partner/DivisionModerationTab';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { getOrCreateThread } from '@/lib/messagingUtils';
import {
  computeDivisionTransferValuation,
  getPayoutMethodLabel,
} from '@/lib/rechargeAgentCompensation';
import {
  MAX_DIVISION_STAFF,
  getMyRegionalDivisionPortal,
  regionalDirectorRequestCashWithdrawal,
  regionalDirectorTransferCoins,
} from '@/lib/regionalDivisionService';

const AVAILABILITY_STYLES = {
  active_now:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300',
  away_soon:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200',
  offline:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const EARNING_STATUS_STYLES = {
  paid: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300',
  reversed: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/80 dark:bg-rose-950/50 dark:text-rose-300',
};

const CASH_WD_BADGE = {
  pending: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
  approved: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-200',
  paid: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200',
  rejected: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200',
  cancelled: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export default function RegionalDivisionPortal() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [portalData, setPortalData] = useState(null);
  const [activeTab, setActiveTab] = useState('agencies');
  const [messagingUserId, setMessagingUserId] = useState('');

  // Direct Coin transfer / sale state (director only — spent from separated Division Earnings Wallet)
  const [targetType, setTargetType] = useState('recharge_agent');
  const [targetProfileId, setTargetProfileId] = useState('');
  const [amountCoins, setAmountCoins] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [confirmTransferOpen, setConfirmTransferOpen] = useState(false);
  const [submittingTransfer, setSubmittingTransfer] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [agentPickerSearch, setAgentPickerSearch] = useState('');

  // Monthly cash withdrawal state (director only — Division Earnings Coins ONLY, never personal Gems)
  const [wdCoins, setWdCoins] = useState('');
  const [wdMethod, setWdMethod] = useState('bank_transfer');
  const [wdAccount, setWdAccount] = useState('');
  const [wdAccountName, setWdAccountName] = useState('');
  const [wdNote, setWdNote] = useState('');
  const [submittingWd, setSubmittingWd] = useState(false);

  const loadPortal = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await getMyRegionalDivisionPortal();
      setPortalData(res || { has_access: false });
      const enabledMethods = res?.pricing_config?.payout_methods;
      if (Array.isArray(enabledMethods) && enabledMethods.length > 0) {
        setWdMethod((prev) =>
          enabledMethods.some((m) => m.method_code === prev)
            ? prev
            : enabledMethods[0].method_code
        );
      }
    } catch {
      setPortalData({ has_access: false });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadPortal(false);
  }, [loadPortal]);

  const formatNumber = (val) => Number(val || 0).toLocaleString('en-US');

  const pricingConfig = portalData?.pricing_config || {};
  const coinsPerUsd = Number(pricingConfig?.coins_per_usd || 1000);
  const wholesaleTiers = Array.isArray(pricingConfig?.wholesale_tiers)
    ? pricingConfig.wholesale_tiers
    : [];
  const payoutMethods = Array.isArray(pricingConfig?.payout_methods)
    ? pricingConfig.payout_methods
    : [];

  const parsedAmountPreview = Math.max(
    0,
    Math.trunc(Number(String(amountCoins || '').replace(/[^0-9]/g, '')) || 0)
  );

  const transferValuation = useMemo(
    () =>
      computeDivisionTransferValuation(parsedAmountPreview, targetType, {
        coinsPerUsd,
        bulkTiers: wholesaleTiers,
      }),
    [parsedAmountPreview, targetType, coinsPerUsd, wholesaleTiers]
  );

  const parsedWdCoins = Math.max(
    0,
    Math.trunc(Number(String(wdCoins || '').replace(/[^0-9]/g, '')) || 0)
  );
  const wdEstimatedUsd = coinsPerUsd > 0 ? parsedWdCoins / coinsPerUsd : 0;

  const handleLookupUser = async () => {
    const cleanId = Number(String(targetProfileId || '').replace(/[^0-9]/g, ''));
    if (!Number.isInteger(cleanId) || cleanId <= 0) {
      setLookupResult(null);
      setLookupError(isAr ? 'أدخل رقم معرّف مستخدم (#ID) صحيح' : 'Enter a valid numeric #ID');
      return;
    }
    setLookupLoading(true);
    setLookupError('');
    setLookupResult(null);
    try {
      const { data, error } = await supabase
        .from('v_user_profile_public')
        .select('id, profile_id, name, avatar_url, verified')
        .eq('profile_id', cleanId)
        .maybeSingle();
      if (error || !data) {
        setLookupError(
          isAr ? 'لم يتم العثور على مستخدم بهذا الرقم' : 'No user found with that #ID'
        );
      } else {
        setLookupResult(data);
      }
    } catch {
      setLookupError(isAr ? 'تعذر البحث عن المستخدم' : 'Failed to look up user');
    } finally {
      setLookupLoading(false);
    }
  };

  const mapTransferError = (code) => {
    const map = {
      insufficient_division_coins: isAr
        ? 'رصيد محفظة أرباح الإدارة الإقليمية غير كافٍ لإتمام التحويل.'
        : 'Insufficient balance in the Regional Division Earnings Wallet.',
      insufficient_coins: isAr
        ? 'رصيد محفظة الإدارة غير كافٍ لإتمام التحويل.'
        : 'Insufficient Division Coin balance.',
      recharge_agent_not_found: isAr
        ? 'لم يتم العثور على وكيل شحن معتمد ونشط بهذا الرقم.'
        : 'No active certified Recharge Agent was found with that #ID.',
      user_not_found: isAr
        ? 'لم يتم العثور على مستخدم بهذا الرقم (#ID).'
        : 'No user was found with that #ID.',
      cannot_transfer_to_self: isAr
        ? 'لا يمكن التحويل إلى حسابك الشخصي.'
        : 'You cannot transfer Coins to your own account.',
      amount_below_minimum: isAr
        ? 'الحد الأدنى للتحويل هو 100 عملة.'
        : 'Minimum transfer amount is 100 Coins.',
      invalid_target_profile_id: isAr
        ? 'يرجى إدخال رقم معرّف (#ID) صحيح.'
        : 'Please enter a valid numeric #ID.',
      not_division_director: isAr
        ? 'صلاحية تحويل/بيع العملات مخصصة للمدير الإقليمي فقط.'
        : 'Coin transfer/sale is restricted to the active Regional Division Director.',
    };
    return map[code] || (isAr ? 'تعذر إتمام التحويل، حاول مرة أخرى.' : 'Transfer failed. Please try again.');
  };

  const handleMessageUser = async (targetUserId, fallbackProfileId) => {
    if (!user?.id || !targetUserId || targetUserId === user.id) {
      if (fallbackProfileId) navigate(`/user/${fallbackProfileId}`);
      return;
    }
    setMessagingUserId(targetUserId);
    try {
      const threadId = await getOrCreateThread(user.id, targetUserId);
      if (threadId) navigate(`/messages/${threadId}`);
      else if (fallbackProfileId) navigate(`/user/${fallbackProfileId}`);
    } catch {
      if (fallbackProfileId) navigate(`/user/${fallbackProfileId}`);
    } finally {
      setMessagingUserId('');
    }
  };

  const handleSubmitTransfer = (e) => {
    e.preventDefault();
    const cleanProfileId = Number(String(targetProfileId || '').replace(/[^0-9]/g, ''));
    const cleanAmount = Math.trunc(Number(String(amountCoins || '').replace(/[^0-9]/g, '')));
    const availableCoins = Number(portalData?.division_wallet_coins ?? 0);

    if (!Number.isInteger(cleanProfileId) || cleanProfileId <= 0) {
      toast({
        variant: 'destructive',
        title: isAr ? 'رقم المستلم مطلوب' : 'Recipient #ID required',
        description: mapTransferError('invalid_target_profile_id'),
      });
      return;
    }
    if (!Number.isInteger(cleanAmount) || cleanAmount < 100) {
      toast({
        variant: 'destructive',
        title: isAr ? 'مبلغ غير صالح' : 'Invalid amount',
        description: mapTransferError('amount_below_minimum'),
      });
      return;
    }
    if (cleanAmount > availableCoins) {
      toast({
        variant: 'destructive',
        title: isAr ? 'رصيد محفظة الإدارة غير كافٍ' : 'Insufficient division balance',
        description: mapTransferError('insufficient_division_coins'),
      });
      return;
    }
    setConfirmTransferOpen(true);
  };

  const executeConfirmedTransfer = async () => {
    const cleanProfileId = Number(String(targetProfileId || '').replace(/[^0-9]/g, ''));
    const cleanAmount = Math.trunc(Number(String(amountCoins || '').replace(/[^0-9]/g, '')));
    setSubmittingTransfer(true);
    try {
      const res = await regionalDirectorTransferCoins({
        targetType,
        targetProfileId: cleanProfileId,
        amountCoins: cleanAmount,
        note: transferNote,
      });
      toast({
        title: isAr ? 'تم تحويل العملات بنجاح' : 'Division Coins transferred successfully',
        description: isAr
          ? `تم تحويل ${formatNumber(res.amount_coins || cleanAmount)} عملة (${res.pricing_mode === 'wholesale' ? 'سعر جملة' : 'سعر مستخدم'}) إلى ${res.target_name || ''} (#${res.target_profile_id || cleanProfileId}).`
          : `Transferred ${formatNumber(res.amount_coins || cleanAmount)} Coins (${res.pricing_mode}) to ${res.target_name || ''} (#${res.target_profile_id || cleanProfileId}).`,
      });
      setConfirmTransferOpen(false);
      setAmountCoins('');
      setTransferNote('');
      setLookupResult(null);
      setLookupError('');
      await loadPortal(true);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'فشل التحويل' : 'Transfer failed',
        description: mapTransferError(err?.code),
      });
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const handleRequestCashWithdrawal = async (e) => {
    e.preventDefault();
    if (submittingWd) return;
    if (parsedWdCoins <= 0) {
      toast({
        variant: 'destructive',
        title: isAr ? 'أدخل عدد عملات الإدارة المطلوب سحبها' : 'Enter Division Coins to withdraw',
      });
      return;
    }
    if (wdAccount.trim().length < 4) {
      toast({
        variant: 'destructive',
        title: isAr ? 'أدخل بيانات الحساب أو المحفظة لاستلام المبلغ' : 'Enter payout destination details',
      });
      return;
    }
    setSubmittingWd(true);
    try {
      const res = await regionalDirectorRequestCashWithdrawal({
        coinsRequested: parsedWdCoins,
        payoutMethod: wdMethod,
        payoutDetails: {
          account: wdAccount.trim(),
          account_name: wdAccountName.trim() || undefined,
        },
        note: wdNote.trim() || null,
      });
      toast({
        title: isAr ? 'تم إرسال طلب السحب النقدي للإدارة العليا' : 'Cash withdrawal request submitted',
        description: isAr
          ? `طلب #${res?.request_id} بقيمة $${Number(res?.payout_usd || 0).toFixed(2)} من محفظة أرباح الإدارة الإقليمية.`
          : `Request #${res?.request_id} for $${Number(res?.payout_usd || 0).toFixed(2)} from Division Earnings Wallet.`,
      });
      setWdCoins('');
      setWdAccount('');
      setWdAccountName('');
      setWdNote('');
      await loadPortal(true);
    } catch (err) {
      const map = {
        withdrawal_not_in_window: isAr
          ? 'نافذة السحب الشهري مغلقة حالياً (تُفتح من يوم 1 إلى 7 من كل شهر).'
          : 'Monthly withdrawal window is currently closed (open days 1–7).',
        already_submitted_this_cycle: isAr
          ? 'تم إرسال طلب سحب نقدي لهذه الإدارة في الدورة الحالية بالفعل.'
          : 'Your division already submitted a cash withdrawal request this cycle.',
        insufficient_division_coins: isAr
          ? 'رصيد محفظة أرباح الإدارة غير كافٍ.'
          : 'Insufficient balance in the Division Earnings Wallet.',
        below_method_minimum: isAr
          ? 'المبلغ أقل من الحد الأدنى لوسيلة السحب المختارة.'
          : 'Amount is below the minimum for the selected payout method.',
      };
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر إرسال طلب السحب' : 'Withdrawal request failed',
        description: map[err?.code] || err?.message,
      });
    } finally {
      setSubmittingWd(false);
    }
  };

  const formatDate = (val) => {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleDateString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  const renderRoleLabel = (role) => {
    const clean = String(role || 'coordinator').toLowerCase();
    if (clean === 'director') return t('phase21.divisions.roleDirector', { defaultValue: 'Director' });
    if (clean === 'viewer') return t('phase21.divisions.roleViewer', { defaultValue: 'Viewer' });
    return t('phase21.divisions.roleCoordinator', { defaultValue: 'Coordinator' });
  };

  const renderSpecialtyLabel = (tag) => {
    const clean = String(tag || 'general').toLowerCase();
    if (clean === 'live_broadcast') return t('phase21.agencies.specialtyLiveBroadcast', { defaultValue: 'Live Broadcast' });
    if (clean === 'voice_rooms') return t('phase21.agencies.specialtyVoiceRooms', { defaultValue: 'Voice Rooms' });
    if (clean === 'creators_ads') return t('phase21.agencies.specialtyCreatorsAds', { defaultValue: 'Creators & Ads' });
    return t('phase21.agencies.specialtyGeneral', { defaultValue: 'General' });
  };

  const renderAgencyTrackBadge = (agency) => {
    const rawType = String(agency?.agency_type || '').toLowerCase();
    const isHybrid =
      rawType === 'hybrid' ||
      (Boolean(agency?.supports_creator_management) && Boolean(agency?.supports_ad_agency));
    if (isHybrid) {
      return (
        <Badge
          variant="outline"
          className="text-[11px] gap-1 border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700/80 dark:bg-purple-950/50 dark:text-purple-200"
        >
          <Layers className="w-3 h-3" />
          {isAr ? 'وكالة شاملة' : 'Full-Service'}
        </Badge>
      );
    }
    if (rawType === 'ad_agency' || agency?.supports_ad_agency) {
      return (
        <Badge
          variant="outline"
          className="text-[11px] gap-1 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/80 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <Megaphone className="w-3 h-3" />
          {t('phase21.divisions.trackAd', { defaultValue: 'Ad' })}
        </Badge>
      );
    }
    return (
      <Badge
        variant="outline"
        className="text-[11px] gap-1 border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700/80 dark:bg-indigo-950/50 dark:text-indigo-200"
      >
        <Users className="w-3 h-3" />
        {t('phase21.divisions.trackCreator', { defaultValue: 'Creator' })}
      </Badge>
    );
  };

  const renderAvailabilityLabel = (status) => {
    const clean = String(status || 'active_now').toLowerCase();
    if (clean === 'away_soon') return t('phase21.divisions.availabilityAwaySoon', { defaultValue: 'Away Soon' });
    if (clean === 'offline') return t('phase21.divisions.availabilityOffline', { defaultValue: 'Offline' });
    return t('phase21.divisions.availabilityActiveNow', { defaultValue: 'Active Now' });
  };

  const renderSourceKindLabel = (kind) => {
    const clean = String(kind || '').toLowerCase();
    if (clean === 'recharge_wholesale') return t('phase21.divisions.sourceRechargeWholesale', { defaultValue: 'Recharge Wholesale' });
    if (clean === 'influencer_sponsorship') return t('phase21.divisions.sourceInfluencerSponsorship', { defaultValue: 'Influencer Sponsorship' });
    const compLabels = {
      competition_daily: { ar: 'مكافأة بطولة يومية (5%)', en: 'Daily Championship Bonus (5%)' },
      competition_weekly: { ar: 'مكافأة بطولة أسبوعية (10%)', en: 'Weekly Championship Bonus (10%)' },
      competition_monthly: { ar: 'مكافأة بطولة شهرية (12%)', en: 'Monthly Championship Bonus (12%)' },
      competition_yearly_seasonal: { ar: 'مكافأة سنوية/موسمية (15%)', en: 'Yearly / Seasonal Bonus (15%)' },
      competition_pk_live: { ar: 'مكافأة تحدي PK / بث / غرف (8%)', en: 'PK / Live / Room Bonus (8%)' },
      competition_arcade_templates: { ar: 'مكافأة أركيد / قوالب فيديو (8%)', en: 'Arcade / Templates Bonus (8%)' },
    };
    if (compLabels[clean]) return isAr ? compLabels[clean].ar : compLabels[clean].en;
    return t('phase21.divisions.sourceFamilyAdVolume', { defaultValue: 'Family & Ad Volume' });
  };

  if (loading) {
    return (
      <div dir={i18n.dir()} className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <AppHeader />
        <main className="mx-auto max-w-6xl px-4 py-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600 dark:text-indigo-400" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t('phase21.divisions.portalLoading', { defaultValue: 'Loading Regional Division Portal...' })}
          </p>
        </main>
      </div>
    );
  }

  if (!portalData?.has_access || !portalData?.division) {
    return (
      <div dir={i18n.dir()} className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <AppHeader />
        <main className="mx-auto max-w-xl px-4 py-16">
          <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-8 text-center space-y-4">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center dark:bg-amber-950/50 dark:border-amber-800/80 dark:text-amber-300">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  {t('phase21.divisions.accessRequiredTitle', { defaultValue: 'Regional Partner Access Required' })}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {t('phase21.divisions.accessRequiredDesc', {
                    defaultValue:
                      'Your account is not currently assigned as a Director or Coordinator of an active Regional Division.',
                  })}
                </p>
              </div>
              <div className="pt-2 flex justify-center">
                <Button
                  type="button"
                  onClick={() => navigate('/profile')}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                  {t('phase21.divisions.returnToProfile', { defaultValue: 'Return to Profile' })}
                </Button>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const {
    division,
    kpis = {},
    my_permissions: myPerms = {},
    max_staff_limit: maxStaffLimit = MAX_DIVISION_STAFF,
    agencies = [],
    recharge_agents: rechargeAgents = [],
    all_active_recharge_agents: allActiveRechargeAgents = [],
    staff = [],
    earnings = [],
    coin_transfers: coinTransfers = [],
    recruited_offers: recruitedOffers = [],
    cash_withdrawals: cashWithdrawals = [],
    moderation_actions: moderationActions = [],
    withdrawal_window_open: withdrawalWindowOpen = false,
  } = portalData;

  const countries = Array.isArray(division.country_codes) ? division.country_codes : [];
  const director = division.director || null;
  const isDirector = String(portalData.my_role || '').toLowerCase() === 'director';
  const divisionWalletCoins = Number(portalData.division_wallet_coins ?? 0);
  const divisionWalletOnHold = Number(portalData.division_wallet_on_hold ?? 0);
  const personalGems = portalData.director_personal_gems;

  const canViewAnalytics = isDirector || Boolean(myPerms.can_view_analytics);
  const canRecruit = isDirector || Boolean(myPerms.can_recruit_partners);
  const canReviewWithdrawals = isDirector || Boolean(myPerms.can_review_withdrawals);
  const canModerate = isDirector || Boolean(myPerms.can_moderate_temp_ban);
  const canViewEarnings = isDirector || Boolean(myPerms.can_view_earnings);

  const pendingProofsCount = Number(kpis.pending_proof_reviews_count || 0);
  const pendingEscCount = Number(kpis.pending_moderation_escalations_count || 0);

  return (
    <div dir={i18n.dir()} className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-16">
      <AppHeader />

      <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
        {/* Division Header */}
        <Card className="border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="h-1.5 bg-gradient-to-r from-indigo-600 via-violet-600 to-amber-500" />
          <CardContent className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="gap-1 border-indigo-200 bg-indigo-50 text-indigo-800 font-bold dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {division.region_code || 'MENA'}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="gap-1 border-purple-200 bg-purple-50 text-purple-800 font-semibold dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-200"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {renderRoleLabel(portalData.my_role)}
                  </Badge>
                  {countries.map((cc) => (
                    <Badge
                      key={cc}
                      variant="outline"
                      className="text-[11px] font-mono border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {cc}
                    </Badge>
                  ))}
                </div>

                <div>
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                    {division.name}
                  </h1>
                  {division.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                      {division.notes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {director && (
                    <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                      <Avatar className="w-6 h-6 border border-slate-200 dark:border-slate-700">
                        <AvatarImage src={director.avatar_url || ''} alt={director.name || 'Director'} />
                        <AvatarFallback className="text-[10px]">
                          {(director.name || 'D').slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-slate-500 dark:text-slate-400">
                        {t('phase21.divisions.directorLabel', { defaultValue: 'Director' })}:
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {director.name || '—'}
                      </span>
                      <span className="font-mono text-slate-400" dir="ltr">
                        #{director.profile_id || '—'}
                      </span>
                    </div>
                  )}

                  <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-xs text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-200">
                    <Percent className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="font-semibold">
                      {t('phase21.divisions.familyAdRatePill', {
                        defaultValue: 'Family & Ad Volume: {{rate}}%',
                        rate: division.family_ad_rate_pct ?? 3,
                      })}
                    </span>
                    <span className="text-emerald-400">•</span>
                    <span className="font-semibold">
                      {t('phase21.divisions.rechargeWholesaleRatePill', {
                        defaultValue: 'Recharge Wholesale: {{rate}}%',
                        rate: division.recharge_volume_rate_pct ?? 1.5,
                      })}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
                {isDirector && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setActiveTab('transfers')}
                    className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5"
                  >
                    <ArrowRightLeft className="w-4 h-4" />
                    {isAr ? 'تحويل / سحب الأرباح' : 'Transfer / Withdraw'}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/profile')}
                  className="gap-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                  {t('phase21.divisions.backToProfile', { defaultValue: 'Profile' })}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => loadPortal(true)}
                  disabled={refreshing}
                  className="gap-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                  {t('phase21.divisions.refreshBtn', { defaultValue: 'Refresh' })}
                </Button>
              </div>
            </div>

            {/* Separated Division Earnings Wallet Banner */}
            {canViewEarnings && (
              <div className="rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50/90 via-white to-indigo-50/50 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 dark:border-amber-800/70 dark:from-amber-950/30 dark:via-slate-900 dark:to-indigo-950/30">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-200 shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {isAr
                        ? 'محفظة أرباح الإدارة الإقليمية (منفصلة تماماً عن المحفظة الشخصية)'
                        : 'Regional Division Earnings Wallet (Separated from Personal Wallet)'}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-black text-amber-700 dark:text-amber-300" dir="ltr">
                        {formatNumber(divisionWalletCoins)} {isAr ? 'عملة متاحة' : 'Coins Available'}
                      </span>
                      {divisionWalletOnHold > 0 && (
                        <span className="text-slate-600 dark:text-slate-300 font-medium" dir="ltr">
                          • {formatNumber(divisionWalletOnHold)} {isAr ? 'معلّقة لطلب سحب' : 'Coins On Hold'}
                        </span>
                      )}
                      <span className="text-slate-500 font-mono" dir="ltr">
                        (≈ ${(divisionWalletCoins / coinsPerUsd).toFixed(2)})
                      </span>
                    </div>
                  </div>
                </div>

                {isDirector && personalGems !== null && (
                  <Link
                    to="/wallet"
                    className="inline-flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/80 px-3 py-1.5 text-[11px] text-sky-900 hover:bg-sky-100 transition dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200 shrink-0"
                  >
                    <Gem className="w-3.5 h-3.5 text-sky-600" />
                    <span>
                      {isAr ? 'رصيدك الشخصي (جواهر):' : 'Personal Balance (Gems):'}{' '}
                      <strong dir="ltr">{formatNumber(personalGems)}</strong>
                    </span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.kpiAgencies', { defaultValue: 'Assigned Families & Agencies' })}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                  {formatNumber(kpis.agencies_count)}
                </p>
                <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-0.5">
                  {isAr ? `روابط استقطاب: ${formatNumber(kpis.recruited_offers_count)}` : `Recruited links: ${formatNumber(kpis.recruited_offers_count)}`}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.kpiAgents', { defaultValue: 'Assigned Recharge Agents' })}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                  {formatNumber(kpis.recharge_agents_count)}
                </p>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {isAr
                    ? `${Number(kpis.active_agents_now || 0)} نشط • ${pendingProofsCount} إيصال للمراجعة`
                    : `${Number(kpis.active_agents_now || 0)} active • ${pendingProofsCount} proofs pending`}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0">
                <Store className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.kpiBaseVolume', { defaultValue: 'Qualified Base Volume Coins' })}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                  {formatNumber(kpis.total_base_volume_coins)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('phase21.divisions.coinsUnit', { defaultValue: 'Coins' })}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300 shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.kpiCommissionEarned', { defaultValue: 'Division Commission Earned' })}
                </p>
                <p className="text-2xl font-extrabold text-amber-600 dark:text-amber-300 mt-1">
                  {formatNumber(kpis.total_earned_coins)}
                </p>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 space-y-0.5">
                  <div>
                    {isAr ? 'عمولات حجم:' : 'Volume:'}{' '}
                    <strong className="text-emerald-700 dark:text-emerald-300">
                      {formatNumber(kpis.volume_commission_coins)}
                    </strong>
                  </div>
                  <div className="inline-flex items-center gap-1">
                    <Trophy className="w-2.5 h-2.5 text-amber-500" />
                    {isAr ? 'مكافآت بطولات:' : 'Competitions:'}{' '}
                    <strong className="text-amber-700 dark:text-amber-300">
                      {formatNumber(kpis.competition_bonus_coins)}
                    </strong>
                  </div>
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300 shrink-0">
                <Coins className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Main Workspace Tabs */}
        <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-slate-900 dark:text-slate-100">
              {t('phase21.divisions.workspaceTitle', { defaultValue: 'Regional Territory Operations' })}
            </CardTitle>
            <CardDescription className="text-xs dark:text-slate-400">
              {isAr
                ? 'إدارة الوكالات، الاستقطاب، مراجعة إيصالات وكلاء الشحن، فريق المساعدين، التحويلات والسحب النقدي، والإيقاف المؤقت.'
                : 'Manage territory agencies, recruitment, agent withdrawal proof verification, assistants, wholesale transfers & cashouts, and temporary moderation.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="flex flex-wrap h-auto gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl mb-4">
                <TabsTrigger value="agencies" className="gap-1.5 text-xs">
                  <Building2 className="w-3.5 h-3.5" />
                  {isAr ? 'العائلات والوكالات' : 'Agencies'} ({agencies.length})
                </TabsTrigger>
                <TabsTrigger value="agents" className="gap-1.5 text-xs">
                  <Store className="w-3.5 h-3.5" />
                  {isAr ? 'وكلاء الشحن' : 'Recharge Agents'} ({rechargeAgents.length})
                </TabsTrigger>
                {canReviewWithdrawals && (
                  <TabsTrigger value="proofs" className="gap-1.5 text-xs">
                    <FileCheck2 className="w-3.5 h-3.5" />
                    {isAr ? 'مراجعة الإيصالات' : 'Agent Proofs'}
                    {pendingProofsCount > 0 && (
                      <Badge className="bg-rose-600 text-white text-[10px] px-1.5 py-0 ms-0.5">
                        {pendingProofsCount}
                      </Badge>
                    )}
                  </TabsTrigger>
                )}
                {canRecruit && (
                  <TabsTrigger value="recruit" className="gap-1.5 text-xs">
                    <UserPlus className="w-3.5 h-3.5" />
                    {isAr ? 'استقطاب الوكالات' : 'Recruit Partners'} ({recruitedOffers.length})
                  </TabsTrigger>
                )}
                {canViewEarnings && (
                  <TabsTrigger value="earnings" className="gap-1.5 text-xs">
                    <Coins className="w-3.5 h-3.5" />
                    {isAr ? 'سجل العمولات' : 'Earnings'} ({earnings.length})
                  </TabsTrigger>
                )}
                {(isDirector || canViewEarnings) && (
                  <TabsTrigger value="transfers" className="gap-1.5 text-xs">
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    {isAr ? 'تحويل / سحب نقدي' : 'Transfer / Cashout'}
                  </TabsTrigger>
                )}
                {canModerate && (
                  <TabsTrigger value="moderation" className="gap-1.5 text-xs">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {isAr ? 'الحظر المؤقت' : 'Moderation'}
                    {pendingEscCount > 0 && (
                      <Badge className="bg-amber-600 text-white text-[10px] px-1.5 py-0 ms-0.5">
                        {pendingEscCount}
                      </Badge>
                    )}
                  </TabsTrigger>
                )}
                <TabsTrigger value="team" className="gap-1.5 text-xs">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {isAr ? 'الفريق والصلاحيات' : 'Team'} ({staff.length}/{maxStaffLimit})
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Families & Agencies (with Performance & Earnings Metrics) */}
              <TabsContent value="agencies">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="dark:border-slate-800">
                        <TableHead className="text-start">{isAr ? 'العائلة / الوكالة' : 'Family / Agency'}</TableHead>
                        <TableHead className="text-start">{isAr ? 'المسار' : 'Track'}</TableHead>
                        <TableHead className="text-start">{isAr ? 'المالك' : 'Owner'}</TableHead>
                        <TableHead className="text-start">{isAr ? 'الأعضاء' : 'Members'}</TableHead>
                        {canViewAnalytics && (
                          <>
                            <TableHead className="text-start">{isAr ? 'جواهر الشهر' : 'Month Gems'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'إجمالي الجواهر' : 'All-Time Gems'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'عمولة الإدارة' : 'Div. Commission'}</TableHead>
                          </>
                        )}
                        <TableHead className="text-start">{isAr ? 'تواصل' : 'Contact'}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {agencies.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={canViewAnalytics ? 8 : 5} className="py-10 text-center text-xs text-slate-500">
                            {isAr ? 'لا توجد عائلات أو وكالات مرتبطة بهذه الإدارة حالياً.' : 'No families or agencies assigned yet.'}
                          </TableCell>
                        </TableRow>
                      ) : (
                        agencies.map((ag, idx) => {
                          const hasOffersPage =
                            Boolean(ag.supports_ad_agency) ||
                            ['ad_agency', 'hybrid'].includes(String(ag.agency_type || '').toLowerCase());
                          const offersHref = hasOffersPage
                            ? `/ad-agency/offers/${encodeURIComponent(ag.agency_code || ag.id)}`
                            : null;
                          return (
                            <TableRow key={ag.id} className="dark:border-slate-800">
                              <TableCell className="text-xs">
                                <div className="flex items-center gap-2.5">
                                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate-100 px-1 text-[10px] font-black text-slate-600 dark:bg-slate-800 dark:text-slate-300 shrink-0">
                                    #{idx + 1}
                                  </span>
                                  <Avatar className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0">
                                    <AvatarImage src={ag.logo_url || ''} alt={ag.name || 'Agency'} className="object-cover" />
                                    <AvatarFallback className="rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200 text-[10px] font-bold">
                                      <Building2 className="w-4 h-4" />
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    {offersHref ? (
                                      <Link
                                        to={offersHref}
                                        className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300 inline-flex items-center gap-1"
                                      >
                                        <span className="truncate">{ag.name || '—'}</span>
                                        <ExternalLink className="w-3 h-3 shrink-0" />
                                      </Link>
                                    ) : (
                                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{ag.name || '—'}</div>
                                    )}
                                    <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                                      #{ag.agency_code || '—'} • {renderSpecialtyLabel(ag.specialty_tag)}
                                    </div>
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell>{renderAgencyTrackBadge(ag)}</TableCell>
                              <TableCell className="text-xs">
                                {ag.owner?.profile_id ? (
                                  <Link to={`/user/${ag.owner.profile_id}`} className="group inline-flex items-center gap-2">
                                    <Avatar className="w-7 h-7 border border-slate-200 dark:border-slate-700 shrink-0">
                                      <AvatarImage src={ag.owner.avatar_url || ''} alt={ag.owner.name || ''} />
                                      <AvatarFallback className="text-[10px]">
                                        {(ag.owner.name || 'O').slice(0, 1).toUpperCase()}
                                      </AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0">
                                      <div className="font-medium text-slate-900 group-hover:underline dark:text-slate-100 truncate">
                                        {ag.owner.name || '—'}
                                      </div>
                                      <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                                        #{ag.owner.profile_id}
                                      </div>
                                    </div>
                                  </Link>
                                ) : (
                                  '—'
                                )}
                              </TableCell>
                              <TableCell className="text-xs font-semibold">{formatNumber(ag.members_count)}</TableCell>
                              {canViewAnalytics && (
                                <>
                                  <TableCell className="text-xs" dir="ltr">
                                    <div className="font-bold text-sky-700 dark:text-sky-300">
                                      {formatNumber(ag.current_month_gems)}
                                    </div>
                                    {Number(ag.current_month_payout_usd || 0) > 0 && (
                                      <div className="text-[10px] text-slate-400">
                                        ≈ ${Number(ag.current_month_payout_usd).toFixed(2)}
                                      </div>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs font-medium" dir="ltr">
                                    {formatNumber(ag.all_time_gems)}
                                  </TableCell>
                                  <TableCell className="text-xs font-bold text-emerald-700 dark:text-emerald-300" dir="ltr">
                                    +{formatNumber(ag.division_commission_coins)}
                                  </TableCell>
                                </>
                              )}
                              <TableCell>
                                {ag.owner?.id && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={messagingUserId === ag.owner.id}
                                    onClick={() => void handleMessageUser(ag.owner.id, ag.owner.profile_id)}
                                    className="h-7 px-2.5 text-[11px] gap-1"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    {isAr ? 'مراسلة' : 'Message'}
                                  </Button>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>

              {/* Tab 2: Recharge Agents */}
              <TabsContent value="agents">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="dark:border-slate-800">
                        <TableHead className="text-start">{isAr ? 'وكيل الشحن' : 'Recharge Agent'}</TableHead>
                        <TableHead className="text-start">{isAr ? 'الدولة' : 'Country'}</TableHead>
                        <TableHead className="text-start">{isAr ? 'التوافر المباشر' : 'Live Availability'}</TableHead>
                        <TableHead className="text-start">{isAr ? 'إيصالات للمراجعة' : 'Pending Proofs'}</TableHead>
                        <TableHead className="text-start">{isAr ? 'عمولة الإدارة' : 'Div. Commission'}</TableHead>
                        <TableHead className="text-start">{isAr ? 'تواصل' : 'Contact'}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rechargeAgents.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="py-10 text-center text-xs text-slate-500">
                            {isAr ? 'لا يوجد وكلاء شحن تابعون لهذه الإدارة حالياً.' : 'No recharge agents assigned yet.'}
                          </TableCell>
                        </TableRow>
                      ) : (
                        rechargeAgents.map((ag) => {
                          const availKey = String(ag.availability_status || 'active_now').toLowerCase();
                          return (
                            <TableRow key={ag.id} className="dark:border-slate-800">
                              <TableCell className="text-xs">
                                <Link to={ag.profile_id ? `/user/${ag.profile_id}` : '#'} className="flex items-center gap-2.5 group">
                                  <Avatar className="w-8 h-8 border border-slate-200 dark:border-slate-700 shrink-0">
                                    <AvatarImage src={ag.avatar_url || ''} alt={ag.name || 'Agent'} />
                                    <AvatarFallback>{(ag.name || 'A').slice(0, 1).toUpperCase()}</AvatarFallback>
                                  </Avatar>
                                  <div>
                                    <div className="font-semibold text-slate-900 group-hover:underline dark:text-slate-100 flex items-center gap-1">
                                      <span>{ag.name || '—'}</span>
                                      <VerifiedCheckBadge verified={Boolean(ag.verified)} size="sm" />
                                    </div>
                                    <div className="font-mono text-[11px] text-slate-400" dir="ltr">#{ag.profile_id || '—'}</div>
                                  </div>
                                </Link>
                              </TableCell>
                              <TableCell className="text-xs font-mono">{ag.country_code || '—'}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className={`text-[11px] ${AVAILABILITY_STYLES[availKey] || AVAILABILITY_STYLES.offline}`}>
                                  {renderAvailabilityLabel(availKey)}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs">
                                {Number(ag.pending_proof_reviews_count || 0) > 0 ? (
                                  <Badge className="bg-amber-500 text-slate-950 text-[10px]">
                                    {ag.pending_proof_reviews_count}
                                  </Badge>
                                ) : (
                                  <span className="text-slate-400">0</span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs font-bold text-emerald-700 dark:text-emerald-300" dir="ltr">
                                +{formatNumber(ag.division_commission_coins)}
                              </TableCell>
                              <TableCell>
                                {ag.user_id && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={messagingUserId === ag.user_id}
                                    onClick={() => void handleMessageUser(ag.user_id, ag.profile_id)}
                                    className="h-7 px-2.5 text-[11px] gap-1"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    {isAr ? 'مراسلة' : 'Message'}
                                  </Button>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>

              {/* Tab 3: Regional Pre-Review of Recharge Agent Withdrawal Proofs */}
              {canReviewWithdrawals && (
                <TabsContent value="proofs">
                  <DivisionWithdrawalReviewTab rechargeAgents={rechargeAgents} isAr={isAr} onChanged={() => loadPortal(true)} />
                </TabsContent>
              )}

              {/* Tab 4: Partner Recruitment Links */}
              {canRecruit && (
                <TabsContent value="recruit">
                  <DivisionRecruitPartnersTab
                    offers={recruitedOffers}
                    divisionName={division.name}
                    isAr={isAr}
                    canRecruit={canRecruit}
                    onCreated={() => loadPortal(true)}
                  />
                </TabsContent>
              )}

              {/* Tab 5: Earnings Ledger */}
              {canViewEarnings && (
                <TabsContent value="earnings">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="dark:border-slate-800">
                          <TableHead className="text-start">{isAr ? 'المصدر' : 'Source'}</TableHead>
                          <TableHead className="text-start">{isAr ? 'الكيان' : 'Entity'}</TableHead>
                          <TableHead className="text-start">{isAr ? 'الحجم الأساسي' : 'Base Coins'}</TableHead>
                          <TableHead className="text-start">{isAr ? 'النسبة' : 'Rate %'}</TableHead>
                          <TableHead className="text-start">{isAr ? 'العمولة' : 'Commission'}</TableHead>
                          <TableHead className="text-start">{isAr ? 'الحالة' : 'Status'}</TableHead>
                          <TableHead className="text-start">{isAr ? 'التاريخ' : 'Date'}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {earnings.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={7} className="py-10 text-center text-xs text-slate-500">
                              {isAr ? 'لا توجد عمولات مسجلة بعد.' : 'No commission earnings recorded yet.'}
                            </TableCell>
                          </TableRow>
                        ) : (
                          earnings.map((row) => (
                            <TableRow key={row.id} className="dark:border-slate-800">
                              <TableCell className="text-xs font-medium">{renderSourceKindLabel(row.source_kind)}</TableCell>
                              <TableCell className="text-xs">{row.agency_name || row.agent_name || '—'}</TableCell>
                              <TableCell className="text-xs">{formatNumber(row.base_coins)}</TableCell>
                              <TableCell className="text-xs font-mono">{row.rate_pct}%</TableCell>
                              <TableCell className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                +{formatNumber(row.commission_coins)}
                              </TableCell>
                              <TableCell className="text-xs">
                                <Badge variant="outline" className={`text-[11px] inline-flex items-center gap-1 ${EARNING_STATUS_STYLES[row.status] || EARNING_STATUS_STYLES.paid}`}>
                                  {row.status === 'reversed' ? <XCircle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                                  {row.status === 'reversed' ? (isAr ? 'مسترجعة' : 'Reversed') : (isAr ? 'مدفوعة' : 'Paid')}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs text-slate-500">{formatDate(row.created_at)}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>
              )}

              {/* Tab 6: Transfer / Sell (Wholesale vs Retail) + Monthly Cash Withdrawal */}
              {(isDirector || canViewEarnings) && (
                <TabsContent value="transfers" className="space-y-6">
                  {isDirector ? (
                    <>
                      {/* A) Wholesale/Retail Transfer Form */}
                      <form
                        onSubmit={handleSubmitTransfer}
                        className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/60 via-white to-white p-4 sm:p-5 space-y-4 dark:border-amber-800/60 dark:from-amber-950/30 dark:via-slate-900 dark:to-slate-900"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-amber-200/70 dark:border-amber-800/50">
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                                <Send className="w-4 h-4 text-amber-600" />
                                {isAr
                                  ? 'تحويل / بيع عملات أرباح الإدارة (رسوم 0%)'
                                  : 'Transfer / Sell Division Earnings Coins (0% Fee)'}
                              </h3>
                              <Badge variant="outline" className="text-[11px] border-emerald-200 bg-emerald-50 text-emerald-700">
                                {targetType === 'recharge_agent'
                                  ? isAr
                                    ? `تسعير الجملة (+${transferValuation.appliedBonusPct}%)`
                                    : `Wholesale Pricing (+${transferValuation.appliedBonusPct}%)`
                                  : isAr
                                    ? 'تسعير المستخدم النهائي'
                                    : 'Retail User Pricing'}
                              </Badge>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                              {isAr
                                ? 'تُخصم العملات من محفظة أرباح الإدارة الإقليمية فقط (لا تمس رصيدك الشخصي). عند التحويل لوكيل شحن يُطبَّق تسعير الجملة، وللمستخدم تسعير التجزئة.'
                                : 'Deducts strictly from the separated Division Earnings Wallet. Recharge Agent transfers apply official Wholesale tier pricing; User transfers apply Retail pricing.'}
                            </p>
                          </div>
                          <div className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-start sm:text-end shrink-0 dark:border-amber-800/70 dark:bg-slate-950">
                            <div className="text-[11px] text-slate-500">
                              {isAr ? 'رصيد أرباح الإدارة المتاح' : 'Division Coins Available'}
                            </div>
                            <div className="text-base font-extrabold text-amber-700 dark:text-amber-300" dir="ltr">
                              {formatNumber(divisionWalletCoins)} Coins
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setTargetType('recharge_agent');
                              setTargetProfileId('');
                              setLookupResult(null);
                              setLookupError('');
                            }}
                            className={`rounded-xl border p-3.5 text-start transition-colors flex items-start gap-3 ${
                              targetType === 'recharge_agent'
                                ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/50'
                                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
                            }`}
                          >
                            <div className={`p-2 rounded-lg shrink-0 ${targetType === 'recharge_agent' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800'}`}>
                              <Store className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-xs font-bold">{isAr ? 'وكيل شحن معتمد (سعر الجملة)' : 'Recharge Agent (Wholesale)'}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {isAr
                                  ? 'تُضاف لمخزون البيع وفق شرائح الجملة (+5% إلى +25%)'
                                  : 'Credited to sellable stock using official bulk tiers (+5% to +25%)'}
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setTargetType('user');
                              setTargetProfileId('');
                              setLookupResult(null);
                              setLookupError('');
                            }}
                            className={`rounded-xl border p-3.5 text-start transition-colors flex items-start gap-3 ${
                              targetType === 'user'
                                ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/50'
                                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
                            }`}
                          >
                            <div className={`p-2 rounded-lg shrink-0 ${targetType === 'user' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800'}`}>
                              <User className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-xs font-bold">{isAr ? 'محفظة مستخدم (سعر التجزئة)' : 'Direct User (Retail)'}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {isAr
                                  ? `السعر النهائي للمستخدم (${formatNumber(coinsPerUsd)} عملة = $1)`
                                  : `Standard end-user rate (${formatNumber(coinsPerUsd)} Coins = $1)`}
                              </div>
                            </div>
                          </button>
                        </div>

                        {targetType === 'recharge_agent' ? (() => {
                          const q = agentPickerSearch.trim().toLowerCase();
                          const matchesQuery = (ag) =>
                            !q ||
                            String(ag.name || '').toLowerCase().includes(q) ||
                            String(ag.profile_id || '').includes(q);
                          const myDivisionAgents = allActiveRechargeAgents.filter(
                            (ag) => Boolean(ag.in_my_division) && matchesQuery(ag)
                          );
                          const otherAgents = allActiveRechargeAgents.filter(
                            (ag) => !ag.in_my_division && matchesQuery(ag)
                          );
                          const selectedCleanId = Number(String(targetProfileId || '').replace(/[^0-9]/g, ''));
                          const selectedAgent = selectedCleanId
                            ? allActiveRechargeAgents.find((a) => Number(a.profile_id) === selectedCleanId)
                            : null;

                          const renderAgentCard = (ag) => {
                            const isSelected = selectedCleanId && Number(ag.profile_id) === selectedCleanId;
                            const isOnline = String(ag.availability_status || '').toLowerCase() === 'active_now';
                            return (
                              <button
                                key={ag.id}
                                type="button"
                                onClick={() => setTargetProfileId(String(ag.profile_id || ''))}
                                className={`w-full rounded-xl border p-2.5 text-start transition flex items-center justify-between gap-2.5 ${
                                  isSelected
                                    ? 'border-indigo-500 bg-indigo-50/90 ring-1 ring-indigo-400/50 dark:border-indigo-400 dark:bg-indigo-950/60'
                                    : ag.in_my_division
                                      ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-400 dark:border-emerald-900/60 dark:bg-emerald-950/20'
                                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="relative shrink-0">
                                    <Avatar className="w-9 h-9 border border-slate-200 dark:border-slate-700">
                                      <AvatarImage src={ag.avatar_url || ''} alt={ag.name || ''} />
                                      <AvatarFallback className="text-xs font-bold">
                                        {(ag.name || 'A').slice(0, 1).toUpperCase()}
                                      </AvatarFallback>
                                    </Avatar>
                                    <span
                                      className={`absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-900 ${
                                        isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                                      }`}
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                                      <span className="truncate">{ag.name || '—'}</span>
                                      <VerifiedCheckBadge verified={Boolean(ag.verified)} size="sm" />
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 font-mono" dir="ltr">
                                      <span>#{ag.profile_id}</span>
                                      {ag.country_code && <span>• {ag.country_code}</span>}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {ag.in_my_division && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] font-bold border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
                                    >
                                      {isAr ? '★ ضمن إدارتك' : '★ Your Division'}
                                    </Badge>
                                  )}
                                  {isSelected && <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
                                </div>
                              </button>
                            );
                          };

                          return (
                            <div className="space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                  <Label className="text-xs font-semibold">
                                    {isAr ? 'بحث عن وكيل شحن (الاسم أو #ID)' : 'Search Recharge Agent (Name or #ID)'}
                                  </Label>
                                  <div className="relative">
                                    <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                                    <Input
                                      value={agentPickerSearch}
                                      onChange={(e) => setAgentPickerSearch(e.target.value)}
                                      placeholder={isAr ? 'ابحث باسم الوكيل أو الرقم...' : 'Search by agent name or #ID...'}
                                      className="h-10 ps-8 text-xs dark:bg-slate-950"
                                    />
                                  </div>
                                </div>
                                <div className="space-y-1.5">
                                  <Label className="text-xs font-semibold">
                                    {isAr ? 'رقم الوكيل المختار (#ID)' : 'Selected Agent #ID'}
                                  </Label>
                                  <Input
                                    dir="ltr"
                                    inputMode="numeric"
                                    value={targetProfileId}
                                    onChange={(e) => setTargetProfileId(e.target.value.replace(/[^0-9]/g, ''))}
                                    placeholder="200151"
                                    className="h-10 text-xs font-mono dark:bg-slate-950"
                                  />
                                </div>
                              </div>

                              {selectedAgent && (
                                <div className="inline-flex items-center gap-2.5 rounded-xl border border-indigo-300 bg-indigo-50/80 px-3 py-2 text-xs dark:border-indigo-700 dark:bg-indigo-950/50">
                                  <Avatar className="w-8 h-8 border border-indigo-300 shrink-0">
                                    <AvatarImage src={selectedAgent.avatar_url || ''} alt={selectedAgent.name || ''} />
                                    <AvatarFallback>{(selectedAgent.name || 'A').slice(0, 1).toUpperCase()}</AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                                      <span>{selectedAgent.name}</span>
                                      <VerifiedCheckBadge verified={Boolean(selectedAgent.verified)} size="sm" />
                                      {selectedAgent.in_my_division && (
                                        <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold">
                                          {isAr ? '★ ضمن إدارتك' : '★ Your Division'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="font-mono text-[11px] text-slate-500" dir="ltr">
                                      #{selectedAgent.profile_id} {selectedAgent.country_code ? `• ${selectedAgent.country_code}` : ''}
                                    </div>
                                  </div>
                                </div>
                              )}

                              <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 space-y-3 dark:border-slate-800 dark:bg-slate-950/60">
                                <div className="space-y-1.5">
                                  <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 px-1 flex items-center gap-1">
                                    <span>{isAr ? 'وكلاء الشحن التابعون لإدارتك' : 'Your Division Recharge Agents'}</span>
                                    <span className="text-emerald-600/80">({myDivisionAgents.length})</span>
                                  </div>
                                  {myDivisionAgents.length === 0 ? (
                                    <p className="text-[11px] text-slate-400 px-1">
                                      {isAr ? 'لا يوجد وكلاء مطابقون ضمن إدارتك.' : 'No matching agents in your division.'}
                                    </p>
                                  ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                      {myDivisionAgents.map(renderAgentCard)}
                                    </div>
                                  )}
                                </div>

                                {otherAgents.length > 0 && (
                                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 px-1">
                                      {isAr ? 'باقي وكلاء الشحن المعتمدين' : 'Other Certified Recharge Agents'} ({otherAgents.length})
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                      {otherAgents.map(renderAgentCard)}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })() : (
                          <div className="space-y-2">
                            <Label className="text-xs font-semibold">{isAr ? 'رقم معرّف المستخدم (#ID)' : 'Recipient User #ID'}</Label>
                            <div className="flex items-center gap-2">
                              <Input
                                dir="ltr"
                                inputMode="numeric"
                                value={targetProfileId}
                                onChange={(e) => {
                                  setTargetProfileId(e.target.value.replace(/[^0-9]/g, ''));
                                  setLookupResult(null);
                                  setLookupError('');
                                }}
                                placeholder="200152"
                                className="h-10 text-xs max-w-xs dark:bg-slate-950"
                              />
                              <Button type="button" variant="outline" size="sm" onClick={handleLookupUser} disabled={lookupLoading} className="h-10 gap-1.5">
                                {lookupLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                                {isAr ? 'بحث' : 'Lookup'}
                              </Button>
                            </div>
                            {lookupError && <p className="text-[11px] text-rose-600">{lookupError}</p>}
                            {lookupResult && (
                              <div className="inline-flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs dark:border-emerald-800 dark:bg-emerald-950/40">
                                <Avatar className="w-9 h-9 border border-emerald-300 shrink-0">
                                  <AvatarImage src={lookupResult.avatar_url || ''} alt={lookupResult.name || ''} />
                                  <AvatarFallback className="text-xs font-bold">
                                    {(lookupResult.name || 'U').slice(0, 1).toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                                    <span className="truncate">{lookupResult.name}</span>
                                    <VerifiedCheckBadge verified={Boolean(lookupResult.verified)} size="sm" />
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-500" dir="ltr">#{lookupResult.profile_id}</div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">{isAr ? 'عدد عملات الإدارة (الحد الأدنى 100)' : 'Division Coins Amount (min 100)'}</Label>
                            <Input
                              dir="ltr"
                              inputMode="numeric"
                              value={amountCoins}
                              onChange={(e) => setAmountCoins(e.target.value.replace(/[^0-9]/g, ''))}
                              placeholder="100000"
                              className="h-10 text-xs font-bold dark:bg-slate-950"
                            />
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {[10000, 100000, 500000].map((preset) => (
                                <Button
                                  key={preset}
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={divisionWalletCoins < preset}
                                  onClick={() => setAmountCoins(String(preset))}
                                  className="h-7 px-2.5 text-[11px]"
                                >
                                  {formatNumber(preset)}
                                </Button>
                              ))}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={divisionWalletCoins < 100}
                                onClick={() => setAmountCoins(String(divisionWalletCoins))}
                                className="h-7 px-2.5 text-[11px] border-amber-300 text-amber-700"
                              >
                                {isAr ? 'الكل' : 'Max'}
                              </Button>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">{isAr ? 'ملاحظة البيع / المرجع' : 'Sale Note / Reference'}</Label>
                            <Input
                              maxLength={200}
                              value={transferNote}
                              onChange={(e) => setTransferNote(e.target.value)}
                              placeholder={isAr ? 'مثال: دفعة جملة شهر ديسمبر' : 'e.g., December wholesale settlement'}
                              className="h-10 text-xs dark:bg-slate-950"
                            />
                            <div className="rounded-lg border border-slate-200 bg-white/80 p-2.5 text-[11px] space-y-1 dark:border-slate-700 dark:bg-slate-950">
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-500">
                                  {transferValuation.pricingMode === 'wholesale'
                                    ? isAr
                                      ? `القيمة بسعر الجملة (+${transferValuation.appliedBonusPct}% بونص):`
                                      : `Wholesale Value (+${transferValuation.appliedBonusPct}% tier):`
                                    : isAr
                                      ? 'القيمة بسعر المستخدم النهائي:'
                                      : 'Retail User Value:'}
                                </span>
                                <span className="font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                                  ${transferValuation.estimatedUsd.toFixed(2)}
                                </span>
                              </div>
                              {transferValuation.pricingMode === 'wholesale' && (
                                <div className="flex justify-between gap-2 text-slate-400">
                                  <span>{isAr ? 'المعادل بسعر التجزئة للمستخدم:' : 'Retail equivalent:'}</span>
                                  <span className="line-through font-mono" dir="ltr">${transferValuation.retailUsd.toFixed(2)}</span>
                                </div>
                              )}
                              <div className="text-slate-500 font-mono" dir="ltr">
                                Rate: {formatNumber(transferValuation.effectiveCoinsPerUsd)} Coins / $1 USD
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <Button type="submit" disabled={submittingTransfer || divisionWalletCoins < 100} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5">
                            {submittingTransfer ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                            {isAr ? 'مراجعة وتأكيد التحويل' : 'Review & Confirm Transfer'}
                          </Button>
                        </div>
                      </form>

                      {/* B) Monthly Cash Withdrawal Request from HQ (Division Coins ONLY vs Personal Gems) */}
                      <form
                        onSubmit={handleRequestCashWithdrawal}
                        className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/60 via-white to-white p-4 sm:p-5 space-y-4 dark:border-emerald-900/60 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-emerald-200/70 dark:border-emerald-900/40">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                              <Banknote className="w-4 h-4 text-emerald-600" />
                              {isAr
                                ? 'طلب سحب نقدي شهري من الإدارة العليا (عملات الإدارة فقط)'
                                : 'Monthly Cash Withdrawal Request (Division Coins Only)'}
                            </h3>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                              {isAr
                                ? 'هذا الطلب خاص بعملات أرباح الإدارة الإقليمية فقط. لسحب أرباحك الشخصية كمستخدم (الجواهر)، استخدم صفحة المحفظة الشخصية.'
                                : 'Withdraws strictly from Regional Division Earnings (Coins). For personal creator Gems, use your personal Wallet page.'}
                            </p>
                          </div>
                          <Badge
                            variant="outline"
                            className={
                              withdrawalWindowOpen
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                : 'border-rose-300 bg-rose-50 text-rose-700'
                            }
                          >
                            {withdrawalWindowOpen
                              ? isAr
                                ? 'دورة السحب مفتوحة الآن'
                                : 'Withdrawal Cycle OPEN'
                              : isAr
                                ? 'دورة السحب مغلقة (أيام 1–7)'
                                : 'Cycle Closed (Days 1–7)'}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                              {isAr ? 'عدد العملات المطلوب سحبها' : 'Division Coins to Withdraw'}
                            </Label>
                            <Input
                              dir="ltr"
                              inputMode="numeric"
                              value={wdCoins}
                              onChange={(e) => setWdCoins(e.target.value.replace(/[^0-9]/g, ''))}
                              placeholder="50000"
                              disabled={!withdrawalWindowOpen}
                              className="h-10 text-xs font-bold dark:bg-slate-950"
                            />
                            <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300" dir="ltr">
                              ≈ ${wdEstimatedUsd.toFixed(2)} USD ({formatNumber(coinsPerUsd)} Coins = $1)
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                              {isAr ? 'وسيلة الاستلام' : 'Payout Method'}
                            </Label>
                            <select
                              value={wdMethod}
                              onChange={(e) => setWdMethod(e.target.value)}
                              disabled={!withdrawalWindowOpen}
                              className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                            >
                              {payoutMethods.map((pm) => (
                                <option key={pm.method_code} value={pm.method_code}>
                                  {isAr ? pm.title_ar || pm.title_en : pm.title_en} (${pm.min_usd}–${pm.max_usd})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                              {isAr ? 'اسم المستفيد / صاحب الحساب' : 'Account Holder Name'}
                            </Label>
                            <Input
                              value={wdAccountName}
                              onChange={(e) => setWdAccountName(e.target.value)}
                              disabled={!withdrawalWindowOpen}
                              placeholder={isAr ? 'الاسم الكامل' : 'Full name'}
                              className="h-10 text-xs dark:bg-slate-950"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">
                              {isAr ? 'رقم الحساب / IBAN / PayPal / المحفظة' : 'Account / IBAN / PayPal / Wallet Address'}
                            </Label>
                            <Input
                              dir="ltr"
                              value={wdAccount}
                              onChange={(e) => setWdAccount(e.target.value)}
                              disabled={!withdrawalWindowOpen}
                              required
                              placeholder="email@paypal.com / IBAN / USDT TRC20..."
                              className="h-10 text-xs dark:bg-slate-950"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">{isAr ? 'ملاحظة اختيارية' : 'Note (optional)'}</Label>
                            <Input
                              value={wdNote}
                              onChange={(e) => setWdNote(e.target.value)}
                              disabled={!withdrawalWindowOpen}
                              className="h-10 text-xs dark:bg-slate-950"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <Button
                            type="submit"
                            disabled={!withdrawalWindowOpen || submittingWd || divisionWalletCoins <= 0}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                          >
                            {submittingWd && <Loader2 className="w-4 h-4 animate-spin" />}
                            {isAr ? 'إرسال طلب السحب النقدي' : 'Submit Cash Withdrawal'}
                          </Button>
                        </div>
                      </form>
                    </>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        {isAr
                          ? 'تحويل العملات وطلب السحب النقدي حصري للمدير الإقليمي فقط.'
                          : 'Coin transfers and cash withdrawals are restricted to the Regional Division Director.'}
                      </span>
                    </div>
                  )}

                  {/* Cash Withdrawal History */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isAr ? 'سجل طلبات السحب النقدي للإدارة' : 'Division Cash Withdrawal History'}
                    </h4>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="dark:border-slate-800">
                            <TableHead className="text-start">#</TableHead>
                            <TableHead className="text-start">{isAr ? 'العملات / المبلغ' : 'Coins / USD'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'الوسيلة' : 'Method'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'الحالة' : 'Status'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'التاريخ' : 'Date'}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {cashWithdrawals.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={5} className="py-8 text-center text-xs text-slate-500">
                                {isAr ? 'لا توجد طلبات سحب نقدي مسجّلة حتى الآن.' : 'No cash withdrawal requests yet.'}
                              </TableCell>
                            </TableRow>
                          ) : (
                            cashWithdrawals.map((w) => (
                              <TableRow key={w.id} className="dark:border-slate-800">
                                <TableCell className="text-xs font-mono">#{w.id}</TableCell>
                                <TableCell className="text-xs" dir="ltr">
                                  <strong>{formatNumber(w.coins_requested)} Coins</strong> • ${Number(w.payout_usd || 0).toFixed(2)}
                                </TableCell>
                                <TableCell className="text-xs">{getPayoutMethodLabel(w.payout_method, isAr)}</TableCell>
                                <TableCell>
                                  <Badge variant="outline" className={`text-[10px] ${CASH_WD_BADGE[w.status] || ''}`}>
                                    {w.status}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-xs text-slate-500">{formatDate(w.created_at)}</TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </div>

                  {/* Coin Transfer History */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isAr ? 'سجل تحويلات ومبيعات العملات الأخيرة' : 'Recent Coin Transfers History'}
                    </h4>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="dark:border-slate-800">
                            <TableHead className="text-start">{isAr ? 'النوع / التسعير' : 'Type / Pricing'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'المستلم' : 'Recipient'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'العملات' : 'Coins'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'القيمة المقدّرة' : 'Est. USD'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'التاريخ' : 'Date'}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {coinTransfers.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={5} className="py-8 text-center text-xs text-slate-500">
                                {isAr ? 'لا توجد تحويلات عملات مسجّلة حتى الآن.' : 'No Coin transfers recorded yet.'}
                              </TableCell>
                            </TableRow>
                          ) : (
                            coinTransfers.map((tr) => (
                              <TableRow key={tr.id} className="dark:border-slate-800">
                                <TableCell className="text-xs">
                                  <Badge variant="outline" className="text-[10px]">
                                    {tr.target_type === 'recharge_agent'
                                      ? isAr
                                        ? `وكيل جملة (+${tr.applied_bonus_pct || 0}%)`
                                        : `Agent Wholesale (+${tr.applied_bonus_pct || 0}%)`
                                      : isAr
                                        ? 'مستخدم (تجزئة)'
                                        : 'User Retail'}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-xs font-medium">
                                  <div className="flex items-center gap-2">
                                    <Avatar className="w-7 h-7 border border-slate-200 dark:border-slate-700 shrink-0">
                                      <AvatarImage src={tr.target_avatar_url || ''} alt={tr.target_name || ''} />
                                      <AvatarFallback className="text-[10px]">
                                        {(tr.target_name || '?').slice(0, 1).toUpperCase()}
                                      </AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0">
                                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{tr.target_name}</div>
                                      <div className="font-mono text-[11px] text-slate-400" dir="ltr">#{tr.target_profile_id}</div>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell className="text-xs font-bold text-amber-700 dark:text-amber-300" dir="ltr">
                                  -{formatNumber(tr.amount_coins)}
                                </TableCell>
                                <TableCell className="text-xs font-mono" dir="ltr">
                                  ${Number(tr.estimated_usd || 0).toFixed(2)}
                                </TableCell>
                                <TableCell className="text-xs text-slate-500">{formatDate(tr.created_at)}</TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                </TabsContent>
              )}

              {/* Tab 7: Temporary Moderation (5-60 min) */}
              {canModerate && (
                <TabsContent value="moderation">
                  <DivisionModerationTab
                    actions={moderationActions}
                    isAr={isAr}
                    onChanged={() => loadPortal(true)}
                  />
                </TabsContent>
              )}

              {/* Tab 8: Self-Managed Division Team (max 12 assistants) */}
              <TabsContent value="team">
                <DivisionTeamManagerTab
                  staff={staff}
                  maxLimit={maxStaffLimit}
                  isDirector={isDirector}
                  isAr={isAr}
                  onChanged={() => loadPortal(true)}
                />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </main>

      {/* 2-Step Transfer Confirmation Dialog */}
      <Dialog open={confirmTransferOpen} onOpenChange={(o) => !submittingTransfer && setConfirmTransferOpen(o)}>
        <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="w-5 h-5 text-amber-500" />
              {isAr ? 'مراجعة وتأكيد تحويل عملات الإدارة' : 'Confirm Division Coin Transfer'}
            </DialogTitle>
            <DialogDescription className="text-xs dark:text-slate-400">
              {isAr
                ? 'تُخصم العملات من محفظة أرباح الإدارة الإقليمية فقط ولا يمكن التراجع بعد التنفيذ.'
                : 'Coins are deducted from the Regional Division Earnings Wallet (0% fee, instant).'}
            </DialogDescription>
          </DialogHeader>

          {(() => {
            const cleanId = Number(String(targetProfileId || '').replace(/[^0-9]/g, ''));
            const matchedAgent =
              targetType === 'recharge_agent'
                ? allActiveRechargeAgents.find((a) => Number(a.profile_id) === cleanId)
                : null;
            const displayRecipientName =
              matchedAgent?.name || lookupResult?.name || `#${cleanId}`;
            const displayRecipientAvatar =
              matchedAgent?.avatar_url || lookupResult?.avatar_url || '';
            return (
              <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-xs dark:border-amber-800/70 dark:bg-amber-950/30">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{isAr ? 'نوع التسعير:' : 'Pricing Mode:'}</span>
                  <span className="font-bold">
                    {transferValuation.pricingMode === 'wholesale'
                      ? isAr
                        ? `سعر الجملة (+${transferValuation.appliedBonusPct}%)`
                        : `Wholesale (+${transferValuation.appliedBonusPct}%)`
                      : isAr
                        ? 'سعر المستخدم (تجزئة)'
                        : 'Retail User Rate'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">{isAr ? 'المستلم:' : 'Recipient:'}</span>
                  <span className="inline-flex items-center gap-2 font-bold" dir="ltr">
                    <Avatar className="w-6 h-6 border border-amber-300 shrink-0">
                      <AvatarImage src={displayRecipientAvatar} alt={displayRecipientName} />
                      <AvatarFallback className="text-[10px]">
                        {(displayRecipientName || '?').slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span>{displayRecipientName} (#{cleanId})</span>
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{isAr ? 'عدد العملات:' : 'Coins:'}</span>
                  <span className="font-black text-amber-700 dark:text-amber-300" dir="ltr">
                    {formatNumber(parsedAmountPreview)} Coins
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{isAr ? 'القيمة المقدّرة:' : 'Estimated USD:'}</span>
                  <span className="font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                    ${transferValuation.estimatedUsd.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{isAr ? 'رسوم المنصة:' : 'Platform Fee:'}</span>
                  <span className="font-bold text-emerald-700">0%</span>
                </div>
              </div>
            );
          })()}

          <DialogFooter>
            <Button type="button" variant="ghost" disabled={submittingTransfer} onClick={() => setConfirmTransferOpen(false)}>
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button
              type="button"
              disabled={submittingTransfer}
              onClick={() => void executeConfirmedTransfer()}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold gap-1.5"
            >
              {submittingTransfer ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {isAr ? 'تأكيد وإرسال الآن' : 'Confirm & Send Now'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
