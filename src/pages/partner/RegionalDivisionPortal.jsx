import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  Coins,
  ExternalLink,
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
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { getOrCreateThread } from '@/lib/messagingUtils';
import {
  getMyRegionalDivisionPortal,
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
  paid:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300',
  reversed:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/80 dark:bg-rose-950/50 dark:text-rose-300',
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

  // Direct Coin transfer / sale state (director only)
  const [targetType, setTargetType] = useState('recharge_agent');
  const [targetProfileId, setTargetProfileId] = useState('');
  const [amountCoins, setAmountCoins] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [confirmTransferOpen, setConfirmTransferOpen] = useState(false);
  const [submittingTransfer, setSubmittingTransfer] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState('');

  const loadPortal = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await getMyRegionalDivisionPortal();
      setPortalData(res || { has_access: false });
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

  const formatUsd = (coins) =>
    (Number(coins || 0) / 1000).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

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
      insufficient_coins: isAr
        ? 'رصيدك الحالي من العملات غير كافٍ لإتمام التحويل.'
        : 'Your current Coin balance is insufficient for this transfer.',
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
    const availableCoins = Number(portalData?.director_wallet_coins ?? 0);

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
        title: isAr ? 'رصيد غير كافٍ' : 'Insufficient balance',
        description: mapTransferError('insufficient_coins'),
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
        title: isAr ? 'تم تحويل العملات بنجاح' : 'Coins transferred successfully',
        description: isAr
          ? `تم تحويل ${formatNumber(res.amount_coins || cleanAmount)} عملة إلى ${res.target_name || ''} (#${res.target_profile_id || cleanProfileId}) بدون رسوم تحويل.`
          : `Transferred ${formatNumber(res.amount_coins || cleanAmount)} Coins to ${res.target_name || ''} (#${res.target_profile_id || cleanProfileId}) with 0% fee.`,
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
    if (clean === 'director') {
      return t('phase21.divisions.roleDirector', { defaultValue: 'Director' });
    }
    if (clean === 'viewer') {
      return t('phase21.divisions.roleViewer', { defaultValue: 'Viewer' });
    }
    return t('phase21.divisions.roleCoordinator', { defaultValue: 'Coordinator' });
  };

  const renderSpecialtyLabel = (tag) => {
    const clean = String(tag || 'general').toLowerCase();
    if (clean === 'live_broadcast') {
      return t('phase21.agencies.specialtyLiveBroadcast', { defaultValue: 'Live Broadcast' });
    }
    if (clean === 'voice_rooms') {
      return t('phase21.agencies.specialtyVoiceRooms', { defaultValue: 'Voice Rooms' });
    }
    if (clean === 'creators_ads') {
      return t('phase21.agencies.specialtyCreatorsAds', { defaultValue: 'Creators & Ads' });
    }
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
    if (clean === 'away_soon') {
      return t('phase21.divisions.availabilityAwaySoon', { defaultValue: 'Away Soon' });
    }
    if (clean === 'offline') {
      return t('phase21.divisions.availabilityOffline', { defaultValue: 'Offline' });
    }
    return t('phase21.divisions.availabilityActiveNow', { defaultValue: 'Active Now' });
  };

  const renderSourceKindLabel = (kind) => {
    const clean = String(kind || '').toLowerCase();
    if (clean === 'recharge_wholesale') {
      return t('phase21.divisions.sourceRechargeWholesale', {
        defaultValue: 'Recharge Wholesale',
      });
    }
    if (clean === 'influencer_sponsorship') {
      return t('phase21.divisions.sourceInfluencerSponsorship', {
        defaultValue: 'Influencer Sponsorship',
      });
    }
    const compLabels = {
      competition_daily: { ar: 'مكافأة بطولة يومية (5%)', en: 'Daily Championship Bonus (5%)' },
      competition_weekly: { ar: 'مكافأة بطولة أسبوعية (10%)', en: 'Weekly Championship Bonus (10%)' },
      competition_monthly: { ar: 'مكافأة بطولة شهرية (12%)', en: 'Monthly Championship Bonus (12%)' },
      competition_yearly_seasonal: { ar: 'مكافأة سنوية/موسمية (15%)', en: 'Yearly / Seasonal Bonus (15%)' },
      competition_pk_live: { ar: 'مكافأة تحدي PK / بث / غرف (8%)', en: 'PK / Live / Room Bonus (8%)' },
      competition_arcade_templates: { ar: 'مكافأة أركيد / قوالب فيديو (8%)', en: 'Arcade / Templates Bonus (8%)' },
    };
    if (compLabels[clean]) {
      const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
      return isAr ? compLabels[clean].ar : compLabels[clean].en;
    }
    return t('phase21.divisions.sourceFamilyAdVolume', {
      defaultValue: 'Family & Ad Volume',
    });
  };

  if (loading) {
    return (
      <div dir={i18n.dir()} className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <AppHeader />
        <main className="mx-auto max-w-6xl px-4 py-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600 dark:text-indigo-400" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t('phase21.divisions.portalLoading', {
              defaultValue: 'Loading Regional Division Portal...',
            })}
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
                  {t('phase21.divisions.accessRequiredTitle', {
                    defaultValue: 'Regional Partner Access Required',
                  })}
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
                  {t('phase21.divisions.returnToProfile', {
                    defaultValue: 'Return to Profile',
                  })}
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
    agencies = [],
    recharge_agents: rechargeAgents = [],
    all_active_recharge_agents: allActiveRechargeAgents = [],
    staff = [],
    earnings = [],
    coin_transfers: coinTransfers = [],
  } = portalData;
  const countries = Array.isArray(division.country_codes) ? division.country_codes : [];
  const director = division.director || null;
  const isDirector = String(portalData.my_role || '').toLowerCase() === 'director';
  const directorWalletCoins = Number(portalData.director_wallet_coins ?? 0);
  const parsedAmountPreview = Math.max(0, Math.trunc(Number(String(amountCoins || '').replace(/[^0-9]/g, '')) || 0));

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

                  {isDirector && (
                    <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200">
                      <Wallet className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>{isAr ? 'رصيدك القابل للتحويل/البيع:' : 'Transferable Balance:'}</span>
                      <span className="font-extrabold" dir="ltr">
                        {formatNumber(directorWalletCoins)} {isAr ? 'عملة' : 'Coins'}
                      </span>
                      <span className="text-amber-600/80 dark:text-amber-300/80 font-mono" dir="ltr">
                        (~${formatUsd(directorWalletCoins)})
                      </span>
                    </div>
                  )}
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
                    {isAr ? 'تحويل / بيع العملات' : 'Transfer / Sell Coins'}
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
          </CardContent>
        </Card>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.kpiAgencies', {
                    defaultValue: 'Assigned Families & Agencies',
                  })}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                  {formatNumber(kpis.agencies_count)}
                </p>
                <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-0.5">
                  {t('phase21.divisions.kpiAgenciesSub', {
                    defaultValue: 'Active partner entities',
                  })}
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
                  {t('phase21.divisions.kpiAgents', {
                    defaultValue: 'Assigned Recharge Agents',
                  })}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                  {formatNumber(kpis.recharge_agents_count)}
                </p>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {t('phase21.divisions.kpiActiveAgentsNow', {
                    defaultValue: '{{count}} active now',
                    count: Number(kpis.active_agents_now || 0),
                  })}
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
                  {t('phase21.divisions.kpiBaseVolume', {
                    defaultValue: 'Qualified Base Volume Coins',
                  })}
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
                  {t('phase21.divisions.kpiCommissionEarned', {
                    defaultValue: 'Division Commission Earned',
                  })}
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

        {/* Tabbed Tables */}
        <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-slate-900 dark:text-slate-100">
              {t('phase21.divisions.workspaceTitle', {
                defaultValue: 'Regional Territory Operations',
              })}
            </CardTitle>
            <CardDescription className="text-xs dark:text-slate-400">
              {t('phase21.divisions.workspaceDesc', {
                defaultValue:
                  'Scoped view of families, agencies, verified recharge agents, and division commission settlements in your territory.',
              })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="flex flex-wrap h-auto gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl mb-4">
                <TabsTrigger value="agencies" className="gap-1.5 text-xs">
                  <Building2 className="w-3.5 h-3.5" />
                  {t('phase21.divisions.tabAgencies', {
                    defaultValue: 'Families & Agencies',
                  })}{' '}
                  ({agencies.length})
                </TabsTrigger>
                <TabsTrigger value="agents" className="gap-1.5 text-xs">
                  <Store className="w-3.5 h-3.5" />
                  {t('phase21.divisions.tabAgents', {
                    defaultValue: 'Recharge Agents',
                  })}{' '}
                  ({rechargeAgents.length})
                </TabsTrigger>
                <TabsTrigger value="earnings" className="gap-1.5 text-xs">
                  <Coins className="w-3.5 h-3.5" />
                  {t('phase21.divisions.tabEarnings', {
                    defaultValue: 'Earnings Ledger',
                  })}{' '}
                  ({earnings.length})
                </TabsTrigger>
                <TabsTrigger value="transfers" className="gap-1.5 text-xs">
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  {isAr ? 'تحويل / بيع العملات' : 'Transfer / Sell Coins'} ({coinTransfers.length})
                </TabsTrigger>
                <TabsTrigger value="team" className="gap-1.5 text-xs">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {isAr ? 'فريق الإدارة' : 'Division Team'} ({staff.length})
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Families & Agencies */}
              <TabsContent value="agencies">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="dark:border-slate-800">
                        <TableHead className="text-start">
                          {t('phase21.divisions.colAgency', { defaultValue: 'Family / Agency' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colTrack', { defaultValue: 'Track' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colSpecialty', { defaultValue: 'Specialty' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colOwner', { defaultValue: 'Owner' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colMembers', { defaultValue: 'Members' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colCountry', { defaultValue: 'Country' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colStatus', { defaultValue: 'Status' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {isAr ? 'تواصل' : 'Contact'}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {agencies.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={8}
                            className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            {t('phase21.divisions.emptyAgencies', {
                              defaultValue: 'No families or agencies assigned to this division yet.',
                            })}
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
                                <div className="flex items-center gap-2">
                                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate-100 px-1 text-[10px] font-black text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    #{idx + 1}
                                  </span>
                                  <div>
                                    {offersHref ? (
                                      <Link
                                        to={offersHref}
                                        className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300 inline-flex items-center gap-1"
                                      >
                                        <span>{ag.name || '—'}</span>
                                        <ExternalLink className="w-3 h-3" />
                                      </Link>
                                    ) : (
                                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                                        {ag.name || '—'}
                                      </div>
                                    )}
                                    {ag.agency_code && (
                                      <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                                        #{ag.agency_code}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell>{renderAgencyTrackBadge(ag)}</TableCell>
                              <TableCell className="text-xs text-slate-700 dark:text-slate-300">
                                <Badge
                                  variant="outline"
                                  className="text-[11px] border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                >
                                  {renderSpecialtyLabel(ag.specialty_tag)}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs">
                                {ag.owner?.profile_id ? (
                                  <Link
                                    to={`/user/${ag.owner.profile_id}`}
                                    className="group inline-block"
                                  >
                                    <div className="font-medium text-slate-900 group-hover:underline dark:text-slate-100">
                                      {ag.owner.name || '—'}
                                    </div>
                                    <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                                      #{ag.owner.profile_id}
                                    </div>
                                  </Link>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                {formatNumber(ag.members_count)}
                              </TableCell>
                              <TableCell className="text-xs font-mono text-slate-600 dark:text-slate-300">
                                {ag.country_code || '—'}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="outline"
                                  className={
                                    ag.is_active
                                      ? 'text-[11px] border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                      : 'text-[11px] border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                                  }
                                >
                                  {ag.is_active
                                    ? t('phase21.divisions.statusActive', { defaultValue: 'Active' })
                                    : t('phase21.divisions.statusInactive', { defaultValue: 'Inactive' })}
                                </Badge>
                              </TableCell>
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
                                    <span>{isAr ? 'مراسلة' : 'Message'}</span>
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

              {/* Tab 2: Recharge Agents (Privacy-safe: NO private wholesale wallet balance shown) */}
              <TabsContent value="agents">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="dark:border-slate-800">
                        <TableHead className="text-start">
                          {t('phase21.divisions.colAgent', { defaultValue: 'Recharge Agent' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colCountry', { defaultValue: 'Country' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colAvailability', {
                            defaultValue: 'Live Availability',
                          })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colVerified', { defaultValue: 'Verification' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colStatus', { defaultValue: 'Status' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {isAr ? 'تواصل' : 'Contact'}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rechargeAgents.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={6}
                            className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            {t('phase21.divisions.emptyAgents', {
                              defaultValue: 'No recharge agents assigned to this division yet.',
                            })}
                          </TableCell>
                        </TableRow>
                      ) : (
                        rechargeAgents.map((ag) => {
                          const availKey = String(ag.availability_status || 'active_now').toLowerCase();
                          return (
                            <TableRow key={ag.id} className="dark:border-slate-800">
                              <TableCell className="text-xs">
                                <Link
                                  to={ag.profile_id ? `/user/${ag.profile_id}` : '#'}
                                  className="flex items-center gap-2.5 group"
                                >
                                  <Avatar className="w-8 h-8 border border-slate-200 dark:border-slate-700 shrink-0">
                                    <AvatarImage src={ag.avatar_url || ''} alt={ag.name || 'Agent'} />
                                    <AvatarFallback className="text-xs">
                                      {(ag.name || 'A').slice(0, 1).toUpperCase()}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 group-hover:underline dark:text-slate-100 flex items-center gap-1">
                                      <span className="truncate">{ag.name || '—'}</span>
                                      <VerifiedCheckBadge verified={Boolean(ag.verified)} size="sm" />
                                    </div>
                                    <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                                      #{ag.profile_id || '—'}
                                    </div>
                                  </div>
                                </Link>
                              </TableCell>
                              <TableCell className="text-xs font-mono text-slate-700 dark:text-slate-300">
                                {ag.country_code || '—'}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="outline"
                                  className={`text-[11px] ${AVAILABILITY_STYLES[availKey] || AVAILABILITY_STYLES.offline}`}
                                >
                                  {renderAvailabilityLabel(availKey)}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs">
                                {ag.verified ? (
                                  <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {t('phase21.divisions.verifiedLabel', {
                                      defaultValue: 'Verified',
                                    })}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">
                                    {t('phase21.divisions.unverifiedLabel', {
                                      defaultValue: 'Standard',
                                    })}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="outline"
                                  className={
                                    ag.is_active
                                      ? 'text-[11px] border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                      : 'text-[11px] border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  }
                                >
                                  {ag.is_active
                                    ? t('phase21.divisions.statusActive', { defaultValue: 'Active' })
                                    : t('phase21.divisions.statusInactive', { defaultValue: 'Inactive' })}
                                </Badge>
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
                                    <span>{isAr ? 'مراسلة' : 'Message'}</span>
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

              {/* Tab 3: Earnings Ledger */}
              <TabsContent value="earnings">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="dark:border-slate-800">
                        <TableHead className="text-start">
                          {t('phase21.divisions.colSource', { defaultValue: 'Source' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colEntity', { defaultValue: 'Entity' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colBaseCoins', { defaultValue: 'Base Coins' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colRate', { defaultValue: 'Rate %' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colCommission', { defaultValue: 'Commission' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colStatus', { defaultValue: 'Status' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colDate', { defaultValue: 'Date' })}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {earnings.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={7}
                            className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            {t('phase21.divisions.emptyEarnings', {
                              defaultValue: 'No commission earnings recorded yet.',
                            })}
                          </TableCell>
                        </TableRow>
                      ) : (
                        earnings.map((row) => (
                          <TableRow key={row.id} className="dark:border-slate-800">
                            <TableCell className="text-xs font-medium text-slate-800 dark:text-slate-200">
                              {renderSourceKindLabel(row.source_kind)}
                            </TableCell>
                            <TableCell className="text-xs text-slate-700 dark:text-slate-300">
                              {row.agency_name || row.agent_name || '—'}
                            </TableCell>
                            <TableCell className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {formatNumber(row.base_coins)}
                            </TableCell>
                            <TableCell className="text-xs font-mono text-slate-700 dark:text-slate-300">
                              {row.rate_pct}%
                            </TableCell>
                            <TableCell className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                              +{formatNumber(row.commission_coins)}
                            </TableCell>
                            <TableCell className="text-xs">
                              <div className="space-y-1">
                                <Badge
                                  variant="outline"
                                  className={`text-[11px] inline-flex items-center gap-1 ${
                                    EARNING_STATUS_STYLES[row.status] || EARNING_STATUS_STYLES.paid
                                  }`}
                                >
                                  {row.status === 'reversed' ? (
                                    <XCircle className="w-3 h-3" />
                                  ) : (
                                    <CheckCircle2 className="w-3 h-3" />
                                  )}
                                  {row.status === 'reversed'
                                    ? t('phase21.divisions.statusReversed', {
                                        defaultValue: 'Reversed',
                                      })
                                    : t('phase21.divisions.statusPaid', { defaultValue: 'Paid' })}
                                </Badge>
                                {row.status === 'reversed' && row.reverse_reason && (
                                  <p className="text-[11px] text-rose-600 dark:text-rose-300 max-w-[180px] truncate">
                                    {row.reverse_reason}
                                  </p>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                              {formatDate(row.created_at)}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>

              {/* Tab 4: Direct Coin Transfer / Sale (0% Fee) */}
              <TabsContent value="transfers" className="space-y-5">
                {isDirector ? (
                  <form
                    onSubmit={handleSubmitTransfer}
                    className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/60 via-white to-white p-4 sm:p-5 space-y-4 dark:border-amber-800/60 dark:from-amber-950/30 dark:via-slate-900 dark:to-slate-900"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-amber-200/70 dark:border-amber-800/50">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <Send className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                            {isAr
                              ? 'تحويل أو بيع العملات مباشرة (بدون رسوم 0%)'
                              : 'Direct Coin Transfer / Sale (0% Fee)'}
                          </h3>
                          <Badge
                            variant="outline"
                            className="text-[11px] border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                          >
                            {isAr ? 'رسوم 0%' : '0% Fee'}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {isAr
                            ? 'حوّل أرباحك من العملات مباشرة لمخزون أي وكيل شحن معتمد أو لمحفظة أي مستخدم.'
                            : 'Transfer your earned Coins directly to any Certified Recharge Agent inventory or directly to any user wallet.'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-start sm:text-end shrink-0 dark:border-amber-800/70 dark:bg-slate-950">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isAr ? 'الرصيد المتاح' : 'Available Balance'}
                        </div>
                        <div className="text-base font-extrabold text-amber-700 dark:text-amber-300" dir="ltr">
                          {formatNumber(directorWalletCoins)} {isAr ? 'عملة' : 'Coins'}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400" dir="ltr">
                          ≈ ${formatUsd(directorWalletCoins)}
                        </div>
                      </div>
                    </div>

                    {/* Recipient Type Selector */}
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
                            ? 'border-indigo-500 bg-indigo-50/80 dark:border-indigo-500 dark:bg-indigo-950/50'
                            : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950'
                        }`}
                      >
                        <div
                          className={`p-2 rounded-lg shrink-0 ${
                            targetType === 'recharge_agent'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <Store className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {isAr ? 'محفظة وكيل شحن معتمد' : 'Recharge Agent Inventory'}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                            {isAr
                              ? 'تُضاف العملات مباشرة لمخزون البيع الخاص بوكيل الشحن'
                              : 'Coins go directly into the agent’s sellable stock'}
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
                            ? 'border-indigo-500 bg-indigo-50/80 dark:border-indigo-500 dark:bg-indigo-950/50'
                            : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950'
                        }`}
                      >
                        <div
                          className={`p-2 rounded-lg shrink-0 ${
                            targetType === 'user'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <User className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {isAr ? 'محفظة مستخدم مباشر' : 'Direct User Wallet'}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                            {isAr
                              ? 'تُضاف العملات فوراً لمحفظة أي مستخدم برقم #ID'
                              : 'Coins credit immediately to any user’s wallet by #ID'}
                          </div>
                        </div>
                      </button>
                    </div>

                    {/* Recipient Selector Inputs */}
                    {targetType === 'recharge_agent' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {isAr ? 'اختر وكيل شحن معتمد' : 'Select Certified Recharge Agent'}
                          </Label>
                          <select
                            value={targetProfileId}
                            onChange={(e) => setTargetProfileId(e.target.value)}
                            className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          >
                            <option value="">
                              {isAr ? '— اختر وكيلاً من القائمة —' : '— Choose an agent —'}
                            </option>
                            {allActiveRechargeAgents.map((ag) => (
                              <option key={ag.id} value={String(ag.profile_id || '')}>
                                {ag.name} (#{ag.profile_id}) {ag.country_code ? `— ${ag.country_code}` : ''}{' '}
                                {ag.in_my_division
                                  ? isAr
                                    ? '★ ضمن إدارتك'
                                    : '★ Your Division'
                                  : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {isAr ? 'أو أدخل رقم معرّف الوكيل (#ID)' : 'Or enter Agent #ID'}
                          </Label>
                          <Input
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            value={targetProfileId}
                            onChange={(e) =>
                              setTargetProfileId(e.target.value.replace(/[^0-9]/g, ''))
                            }
                            placeholder="100042"
                            className="h-10 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {isAr ? 'رقم معرّف المستخدم (#ID)' : 'Recipient User #ID'}
                        </Label>
                        <div className="flex items-center gap-2">
                          <Input
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            value={targetProfileId}
                            onChange={(e) => {
                              setTargetProfileId(e.target.value.replace(/[^0-9]/g, ''));
                              setLookupResult(null);
                              setLookupError('');
                            }}
                            placeholder="100042"
                            className="h-10 text-xs max-w-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleLookupUser}
                            disabled={lookupLoading}
                            className="h-10 gap-1.5 dark:border-slate-700 dark:bg-slate-900"
                          >
                            {lookupLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Search className="w-3.5 h-3.5" />
                            )}
                            {isAr ? 'بحث' : 'Lookup'}
                          </Button>
                        </div>
                        {lookupError && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">{lookupError}</p>
                        )}
                        {lookupResult && (
                          <div className="inline-flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs dark:border-emerald-800/80 dark:bg-emerald-950/40">
                            <Avatar className="w-7 h-7 border border-emerald-300">
                              <AvatarImage src={lookupResult.avatar_url || ''} alt={lookupResult.name || ''} />
                              <AvatarFallback className="text-[10px]">
                                {(lookupResult.name || 'U').slice(0, 1).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                                <span>{lookupResult.name || '—'}</span>
                                <VerifiedCheckBadge verified={Boolean(lookupResult.verified)} size="sm" />
                              </div>
                              <div className="font-mono text-[11px] text-slate-500" dir="ltr">
                                #{lookupResult.profile_id}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Amount & Note */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {isAr ? 'عدد العملات (الحد الأدنى 100)' : 'Coins Amount (min 100)'}
                          </Label>
                          <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300" dir="ltr">
                            ≈ ${formatUsd(parsedAmountPreview)}
                          </span>
                        </div>
                        <Input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={amountCoins}
                          onChange={(e) => setAmountCoins(e.target.value.replace(/[^0-9]/g, ''))}
                          placeholder="1000"
                          className="h-10 text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
                        />
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {[1000, 5000, 10000].map((preset) => (
                            <Button
                              key={preset}
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={directorWalletCoins < preset}
                              onClick={() => setAmountCoins(String(preset))}
                              className="h-7 px-2.5 text-[11px] dark:border-slate-700"
                            >
                              {formatNumber(preset)}
                            </Button>
                          ))}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={directorWalletCoins < 100}
                            onClick={() => setAmountCoins(String(directorWalletCoins))}
                            className="h-7 px-2.5 text-[11px] border-amber-300 text-amber-700 dark:border-amber-700 dark:text-amber-300"
                          >
                            {isAr ? 'الكل' : 'Max'}
                          </Button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {isAr ? 'ملاحظة اختيارية (مرجع البيع)' : 'Optional Note (Sale Reference)'}
                        </Label>
                        <Input
                          type="text"
                          maxLength={200}
                          value={transferNote}
                          onChange={(e) => setTransferNote(e.target.value)}
                          placeholder={
                            isAr ? 'مثال: تسوية مبيعات عملات ديسمبر' : 'e.g., December Coin sale settlement'
                          }
                          className="h-10 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                          {isAr
                            ? 'يصل إشعار فوري للمستلم ويُحفظ السجل للتدقيق. السعر المرجعي: 1,000 عملة = 1 دولار.'
                            : 'Recipient gets an instant notification and the transfer is logged for auditing. Reference: 1,000 Coins = $1.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      <Button
                        type="submit"
                        disabled={submittingTransfer || directorWalletCoins < 100}
                        className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5"
                      >
                        {submittingTransfer ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        {isAr ? 'تأكيد التحويل الآن' : 'Confirm Transfer Now'}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      {isAr
                        ? 'تنفيذ تحويلات العملات مخصص للمدير الإقليمي فقط. يمكنك استعراض سجل التحويلات أدناه.'
                        : 'Executing Coin transfers is restricted to the Regional Division Director. You can view the transfer history below.'}
                    </span>
                  </div>
                )}

                {/* Recent Coin Transfers History */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isAr ? 'سجل تحويلات ومبيعات العملات الأخيرة' : 'Recent Coin Transfers History'}
                  </h4>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="dark:border-slate-800">
                          <TableHead className="text-start">
                            {isAr ? 'النوع' : 'Type'}
                          </TableHead>
                          <TableHead className="text-start">
                            {isAr ? 'المستلم' : 'Recipient'}
                          </TableHead>
                          <TableHead className="text-start">
                            {isAr ? 'المبلغ' : 'Amount'}
                          </TableHead>
                          <TableHead className="text-start">
                            {isAr ? 'ملاحظة' : 'Note'}
                          </TableHead>
                          <TableHead className="text-start">
                            {isAr ? 'التاريخ' : 'Date'}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {coinTransfers.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={5}
                              className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                            >
                              {isAr
                                ? 'لا توجد تحويلات عملات مسجّلة حتى الآن.'
                                : 'No Coin transfers recorded yet.'}
                            </TableCell>
                          </TableRow>
                        ) : (
                          coinTransfers.map((tr) => (
                            <TableRow key={tr.id} className="dark:border-slate-800">
                              <TableCell className="text-xs">
                                {tr.target_type === 'recharge_agent' ? (
                                  <Badge
                                    variant="outline"
                                    className="text-[11px] gap-1 border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                  >
                                    <Store className="w-3 h-3" />
                                    {isAr ? 'وكيل شحن' : 'Recharge Agent'}
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className="text-[11px] gap-1 border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                                  >
                                    <User className="w-3 h-3" />
                                    {isAr ? 'مستخدم' : 'User'}
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell className="text-xs">
                                <Link
                                  to={tr.target_profile_id ? `/user/${tr.target_profile_id}` : '#'}
                                  className="flex items-center gap-2 group"
                                >
                                  <Avatar className="w-7 h-7 border border-slate-200 dark:border-slate-700 shrink-0">
                                    <AvatarImage src={tr.target_avatar_url || ''} alt={tr.target_name || ''} />
                                    <AvatarFallback className="text-[10px]">
                                      {(tr.target_name || '?').slice(0, 1).toUpperCase()}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 group-hover:underline dark:text-slate-100 truncate">
                                      {tr.target_name || '—'}
                                    </div>
                                    <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                                      #{tr.target_profile_id}
                                    </div>
                                  </div>
                                </Link>
                              </TableCell>
                              <TableCell className="text-xs font-bold text-amber-700 dark:text-amber-300" dir="ltr">
                                -{formatNumber(tr.amount_coins)} {isAr ? 'عملة' : 'Coins'}
                              </TableCell>
                              <TableCell className="text-xs text-slate-600 dark:text-slate-400 max-w-[200px] truncate">
                                {tr.note || '—'}
                              </TableCell>
                              <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                                {formatDate(tr.created_at)}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </TabsContent>

              {/* Tab 5: Division Team (Staff Roster) */}
              <TabsContent value="team">
                {staff.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    {isAr
                      ? 'لا يوجد منسّقون أو موظفون مضافون في هذه الإدارة حالياً.'
                      : 'No coordinators or staff members assigned to this division yet.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {staff.map((st) => (
                      <Link
                        key={st.id}
                        to={st.profile_id ? `/user/${st.profile_id}` : '#'}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between gap-2 hover:border-indigo-400 transition dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar className="w-9 h-9 border border-slate-200 dark:border-slate-700 shrink-0">
                            <AvatarImage src={st.avatar_url || ''} alt={st.name || ''} />
                            <AvatarFallback>{(st.name || 'S').slice(0, 1).toUpperCase()}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
                              {st.name || '—'}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400" dir="ltr">
                              #{st.profile_id}
                            </div>
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[10px] shrink-0">
                          {renderRoleLabel(st.role)}
                        </Badge>
                      </Link>
                    ))}
                  </div>
                )}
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
              {isAr ? 'مراجعة وتأكيد تحويل العملات' : 'Confirm Coin Transfer'}
            </DialogTitle>
            <DialogDescription className="text-xs dark:text-slate-400">
              {isAr
                ? 'يرجى مراجعة بيانات المستلم والمبلغ قبل التنفيذ النهائي (العملية فورية ولا يمكن التراجع عنها).'
                : 'Review recipient details and amount before executing this instant 0%-fee transfer.'}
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
            return (
              <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-xs dark:border-amber-800/70 dark:bg-amber-950/30">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isAr ? 'نوع المستلم:' : 'Recipient Type:'}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {targetType === 'recharge_agent'
                      ? isAr ? 'مخزون وكيل شحن معتمد' : 'Recharge Agent Inventory'
                      : isAr ? 'محفظة مستخدم مباشر' : 'Direct User Wallet'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isAr ? 'المستلم:' : 'Recipient:'}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                    {displayRecipientName} (#{cleanId})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isAr ? 'المبلغ:' : 'Amount:'}
                  </span>
                  <span className="font-black text-amber-700 dark:text-amber-300" dir="ltr">
                    {formatNumber(parsedAmountPreview)} Coins (≈ ${formatUsd(parsedAmountPreview)})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isAr ? 'رسوم المنصة:' : 'Platform Fee:'}
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">0%</span>
                </div>
                {transferNote.trim() && (
                  <div className="flex justify-between gap-2 pt-1 border-t border-amber-200/70 dark:border-amber-800/50">
                    <span className="text-slate-500 dark:text-slate-400">
                      {isAr ? 'ملاحظة:' : 'Note:'}
                    </span>
                    <span className="text-slate-800 dark:text-slate-200 truncate max-w-[200px]">
                      {transferNote.trim()}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={submittingTransfer}
              onClick={() => setConfirmTransferOpen(false)}
            >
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
