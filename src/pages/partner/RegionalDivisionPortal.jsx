import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRightLeft,
  Banknote,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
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
  Settings,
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
import { Card, CardContent } from '@/components/ui/card';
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
import { useToast } from '@/components/ui/use-toast';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import DivisionRecruitPartnersTab from '@/components/partner/DivisionRecruitPartnersTab';
import DivisionWithdrawalReviewTab from '@/components/partner/DivisionWithdrawalReviewTab';
import DivisionTeamManagerTab from '@/components/partner/DivisionTeamManagerTab';
import DivisionModerationTab from '@/components/partner/DivisionModerationTab';
import DivisionEventsReviewTab from '@/components/partner/DivisionEventsReviewTab';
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
    'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  away_soon:
    'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
  offline:
    'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const EARNING_STATUS_STYLES = {
  paid: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  reversed: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
};

const CASH_WD_BADGE = {
  pending: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
  approved: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-200',
  paid: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200',
  rejected: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200',
  cancelled: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const SECTION_THEMES = {
  agencies: {
    active: 'bg-indigo-600 text-white border-indigo-600 ring-2 ring-indigo-300 dark:ring-indigo-700 shadow-sm',
    idle: 'bg-indigo-50/70 text-indigo-800 border-indigo-200 hover:bg-indigo-100/70 dark:bg-indigo-950/30 dark:text-indigo-200 dark:border-indigo-900',
    iconIdle: 'text-indigo-600 dark:text-indigo-400',
  },
  agents: {
    active: 'bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-300 dark:ring-emerald-700 shadow-sm',
    idle: 'bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70 dark:bg-emerald-950/30 dark:text-emerald-200 dark:border-emerald-900',
    iconIdle: 'text-emerald-600 dark:text-emerald-400',
  },
  proofs: {
    active: 'bg-teal-600 text-white border-teal-600 ring-2 ring-teal-300 dark:ring-teal-700 shadow-sm',
    idle: 'bg-teal-50/70 text-teal-800 border-teal-200 hover:bg-teal-100/70 dark:bg-teal-950/30 dark:text-teal-200 dark:border-teal-900',
    iconIdle: 'text-teal-600 dark:text-teal-400',
  },
  recruit: {
    active: 'bg-violet-600 text-white border-violet-600 ring-2 ring-violet-300 dark:ring-violet-700 shadow-sm',
    idle: 'bg-violet-50/70 text-violet-800 border-violet-200 hover:bg-violet-100/70 dark:bg-violet-950/30 dark:text-violet-200 dark:border-violet-900',
    iconIdle: 'text-violet-600 dark:text-violet-400',
  },
  earnings: {
    active: 'bg-amber-500 text-slate-950 border-amber-500 ring-2 ring-amber-300 dark:ring-amber-700 shadow-sm',
    idle: 'bg-amber-50/70 text-amber-900 border-amber-200 hover:bg-amber-100/70 dark:bg-amber-950/30 dark:text-amber-200 dark:border-amber-900',
    iconIdle: 'text-amber-600 dark:text-amber-400',
  },
  transfers: {
    active: 'bg-orange-600 text-white border-orange-600 ring-2 ring-orange-300 dark:ring-orange-700 shadow-sm',
    idle: 'bg-orange-50/70 text-orange-900 border-orange-200 hover:bg-orange-100/70 dark:bg-orange-950/30 dark:text-orange-200 dark:border-orange-900',
    iconIdle: 'text-orange-600 dark:text-orange-400',
  },
  moderation: {
    active: 'bg-rose-600 text-white border-rose-600 ring-2 ring-rose-300 dark:ring-rose-700 shadow-sm',
    idle: 'bg-rose-50/70 text-rose-800 border-rose-200 hover:bg-rose-100/70 dark:bg-rose-950/30 dark:text-rose-200 dark:border-rose-900',
    iconIdle: 'text-rose-600 dark:text-rose-400',
  },
  team: {
    active: 'bg-blue-600 text-white border-blue-600 ring-2 ring-blue-300 dark:ring-blue-700 shadow-sm',
    idle: 'bg-blue-50/70 text-blue-800 border-blue-200 hover:bg-blue-100/70 dark:bg-blue-950/30 dark:text-blue-200 dark:border-blue-900',
    iconIdle: 'text-blue-600 dark:text-blue-400',
  },
  events: {
    active: 'bg-fuchsia-600 text-white border-fuchsia-600 ring-2 ring-fuchsia-300 dark:ring-fuchsia-700 shadow-sm',
    idle: 'bg-fuchsia-50/70 text-fuchsia-800 border-fuchsia-200 hover:bg-fuchsia-100/70 dark:bg-fuchsia-950/30 dark:text-fuchsia-200 dark:border-fuchsia-900',
    iconIdle: 'text-fuchsia-600 dark:text-fuchsia-400',
  },
};

export default function RegionalDivisionPortal() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const workspaceRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [portalData, setPortalData] = useState(null);
  const [activeTab, setActiveTab] = useState('agencies');
  const [transfersHistoryTab, setTransfersHistoryTab] = useState('coin_transfers');
  const [messagingUserId, setMessagingUserId] = useState('');
  const [pendingEventsCount, setPendingEventsCount] = useState(0);

  // Dedicated dialogs (NO stacked giant forms!)
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [cashoutModalOpen, setCashoutModalOpen] = useState(false);
  const [settingsPartner, setSettingsPartner] = useState(null); // { kind: 'agency' | 'recharge_agent', item }
  const [recruitLaunchRequest, setRecruitLaunchRequest] = useState(null);

  // Collapsible visual Recharge Agent picker (CLOSED by default!)
  const [agentDropdownOpen, setAgentDropdownOpen] = useState(false);
  const [agentPickerSearch, setAgentPickerSearch] = useState('');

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

  // Monthly cash withdrawal state (director only — Division Earnings Coins ONLY)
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

  const jumpToSection = (sectionKey) => {
    setActiveTab(sectionKey);
    if (workspaceRef.current) {
      workspaceRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const launchDirectUpgrade = (partnerObj) => {
    if (!partnerObj?.item) return;
    const { kind, item } = partnerObj;
    let suggestedType = 'creator_management';
    let profileId = null;
    let candidate = null;

    if (kind === 'agency') {
      const rawType = String(item?.agency_type || '').toLowerCase();
      const isHybrid =
        rawType === 'hybrid' ||
        (Boolean(item?.supports_creator_management) && Boolean(item?.supports_ad_agency));
      suggestedType = isHybrid
        ? 'recharge_agent'
        : rawType === 'ad_agency' || item?.supports_ad_agency
          ? 'creator_management'
          : 'ad_agency';
      profileId = item?.owner?.profile_id || null;
      candidate = item?.owner
        ? {
            id: item.owner.id || null,
            profile_id: item.owner.profile_id,
            name: item.owner.name || item.name,
            avatar_url: item.owner.avatar_url || null,
            verified: Boolean(item.owner.verified),
          }
        : null;
    } else if (kind === 'recharge_agent') {
      suggestedType = 'creator_management';
      profileId = item?.profile_id || null;
      candidate = profileId
        ? {
            id: item.user_id || null,
            profile_id: item.profile_id,
            name: item.name,
            avatar_url: item.avatar_url || null,
            verified: Boolean(item.verified),
          }
        : null;
    }

    if (!profileId) {
      toast({
        variant: 'destructive',
        title: isAr ? 'لا يوجد معرّف مالك (#ID) لهذا الكيان.' : 'Owner #ID is missing for this partner.',
      });
      return;
    }

    setSettingsPartner(null);
    setActiveTab('recruit');
    setRecruitLaunchRequest({
      nonce: Date.now() + Math.random(),
      mode: 'upgrade',
      partnerType: suggestedType,
      prefillProfileId: String(profileId),
      prefillCandidate: candidate,
    });
    if (workspaceRef.current) {
      workspaceRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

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
        setLookupError(isAr ? 'لم يتم العثور على مستخدم بهذا الرقم' : 'No user found with that #ID');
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
        ? 'رصيد محفظة أرباح الإدارة الإقليمية غير كافٍ.'
        : 'Insufficient balance in the Regional Division Earnings Wallet.',
      insufficient_coins: isAr
        ? 'رصيد محفظة الإدارة غير كافٍ.'
        : 'Insufficient Division Coin balance.',
      recharge_agent_not_found: isAr
        ? 'لم يتم العثور على وكيل شحن معتمد ونشط بهذا الرقم.'
        : 'No active certified Recharge Agent found with that #ID.',
      user_not_found: isAr
        ? 'لم يتم العثور على مستخدم بهذا الرقم (#ID).'
        : 'No user found with that #ID.',
      cannot_transfer_to_self: isAr
        ? 'لا يمكن التحويل إلى حسابك الشخصي.'
        : 'Cannot transfer Coins to your own account.',
      amount_below_minimum: isAr
        ? 'الحد الأدنى للتحويل هو 100 عملة.'
        : 'Minimum transfer amount is 100 Coins.',
      invalid_target_profile_id: isAr
        ? 'يرجى إدخال رقم معرّف (#ID) صحيح.'
        : 'Please enter a valid numeric #ID.',
      not_division_director: isAr
        ? 'صلاحية تحويل/بيع العملات مخصصة للمدير الإقليمي فقط.'
        : 'Restricted to the Regional Division Director.',
    };
    return map[code] || (isAr ? 'تعذر إتمام التحويل.' : 'Transfer failed.');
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
      toast({ variant: 'destructive', title: isAr ? 'رقم المستلم مطلوب' : 'Recipient #ID required' });
      return;
    }
    if (!Number.isInteger(cleanAmount) || cleanAmount < 100) {
      toast({ variant: 'destructive', title: isAr ? 'الحد الأدنى 100 عملة' : 'Minimum is 100 Coins' });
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
        title: isAr ? 'تم تحويل العملات بنجاح' : 'Division Coins transferred',
        description: isAr
          ? `تم تحويل ${formatNumber(res.amount_coins || cleanAmount)} عملة إلى ${res.target_name || ''} (#${res.target_profile_id || cleanProfileId}).`
          : `Transferred ${formatNumber(res.amount_coins || cleanAmount)} Coins to ${res.target_name || ''} (#${res.target_profile_id || cleanProfileId}).`,
      });
      setConfirmTransferOpen(false);
      setTransferModalOpen(false);
      setAgentDropdownOpen(false);
      setAmountCoins('');
      setTransferNote('');
      setLookupResult(null);
      setLookupError('');
      setTransfersHistoryTab('coin_transfers');
      setActiveTab('transfers');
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
      toast({ variant: 'destructive', title: isAr ? 'أدخل عدد العملات' : 'Enter Coins amount' });
      return;
    }
    if (wdAccount.trim().length < 4) {
      toast({ variant: 'destructive', title: isAr ? 'أدخل بيانات الاستلام' : 'Enter payout destination' });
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
        title: isAr ? 'تم إرسال طلب السحب النقدي' : 'Cash withdrawal submitted',
        description: isAr
          ? `طلب #${res?.request_id} بقيمة $${Number(res?.payout_usd || 0).toFixed(2)}.`
          : `Request #${res?.request_id} for $${Number(res?.payout_usd || 0).toFixed(2)}.`,
      });
      setCashoutModalOpen(false);
      setWdCoins('');
      setWdAccount('');
      setWdAccountName('');
      setWdNote('');
      setTransfersHistoryTab('cash_withdrawals');
      setActiveTab('transfers');
      await loadPortal(true);
    } catch (err) {
      const map = {
        withdrawal_not_in_window: isAr ? 'الدورة مغلقة (أيام 1–7)' : 'Cycle closed (Days 1–7)',
        already_submitted_this_cycle: isAr ? 'تم إرسال طلب بهذه الدورة بالفعل' : 'Already submitted this cycle',
        insufficient_division_coins: isAr ? 'رصيد محفظة الإدارة غير كافٍ' : 'Insufficient Division Coins',
        below_method_minimum: isAr ? 'أقل من الحد الأدنى للوسيلة' : 'Below method minimum',
      };
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر إرسال الطلب' : 'Withdrawal failed',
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
        month: 'short',
        day: 'numeric',
        year: 'numeric',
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
    if (clean === 'live_broadcast') return isAr ? 'بث مباشر' : 'Live';
    if (clean === 'voice_rooms') return isAr ? 'غرف صوتية' : 'Voice';
    if (clean === 'creators_ads') return isAr ? 'مبدعون وإعلان' : 'Creators & Ads';
    return isAr ? 'عام' : 'General';
  };

  const renderAgencyTrackBadge = (agency) => {
    const rawType = String(agency?.agency_type || '').toLowerCase();
    const isHybrid =
      rawType === 'hybrid' ||
      (Boolean(agency?.supports_creator_management) && Boolean(agency?.supports_ad_agency));
    if (isHybrid) {
      return (
        <Badge variant="outline" className="text-[10px] gap-1 border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700 dark:bg-purple-950/50 dark:text-purple-200">
          <Layers className="w-3 h-3" />
          {isAr ? 'شاملة' : 'Full-Service'}
        </Badge>
      );
    }
    if (rawType === 'ad_agency' || agency?.supports_ad_agency) {
      return (
        <Badge variant="outline" className="text-[10px] gap-1 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
          <Megaphone className="w-3 h-3" />
          {isAr ? 'إعلان' : 'Ad'}
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="text-[10px] gap-1 border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200">
        <Users className="w-3 h-3" />
        {isAr ? 'عائلة' : 'Creator'}
      </Badge>
    );
  };

  const renderAvailabilityLabel = (status) => {
    const clean = String(status || 'active_now').toLowerCase();
    if (clean === 'away_soon') return isAr ? 'متاح قريباً' : 'Away Soon';
    if (clean === 'offline') return isAr ? 'غير متصل' : 'Offline';
    return isAr ? 'نشط الآن' : 'Active Now';
  };

  const renderSourceKindLabel = (kind) => {
    const clean = String(kind || '').toLowerCase();
    if (clean === 'recharge_wholesale') return isAr ? 'شحن بالجملة' : 'Recharge Wholesale';
    if (clean === 'influencer_sponsorship') return isAr ? 'صفقات الرعاية' : 'Sponsorship';
    const compLabels = {
      competition_daily: { ar: 'بطولة يومية (5%)', en: 'Daily Bonus (5%)' },
      competition_weekly: { ar: 'بطولة أسبوعية (10%)', en: 'Weekly Bonus (10%)' },
      competition_monthly: { ar: 'بطولة شهرية (12%)', en: 'Monthly Bonus (12%)' },
      competition_yearly_seasonal: { ar: 'سنوية/موسمية (15%)', en: 'Seasonal Bonus (15%)' },
      competition_pk_live: { ar: 'PK / بث / غرف (8%)', en: 'PK / Live Bonus (8%)' },
      competition_arcade_templates: { ar: 'أركيد / قوالب (8%)', en: 'Arcade Bonus (8%)' },
    };
    if (compLabels[clean]) return isAr ? compLabels[clean].ar : compLabels[clean].en;
    return isAr ? 'حجم الوكالات' : 'Agency Volume';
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
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                {t('phase21.divisions.accessRequiredTitle', { defaultValue: 'Regional Partner Access Required' })}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {t('phase21.divisions.accessRequiredDesc', {
                  defaultValue: 'Your account is not assigned to an active Regional Division.',
                })}
              </p>
              <Button type="button" onClick={() => navigate('/profile')} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5">
                <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                {t('phase21.divisions.returnToProfile', { defaultValue: 'Return to Profile' })}
              </Button>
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

  const director = division.director || null;
  const isDirector = String(portalData.my_role || '').toLowerCase() === 'director';
  const divisionWalletCoins = Number(portalData.division_wallet_coins ?? 0);
  const divisionWalletOnHold = Number(portalData.division_wallet_on_hold ?? 0);
  const personalGems = portalData.director_personal_gems;

  const canViewAnalytics = isDirector || Boolean(myPerms.can_view_analytics);
  const canRecruit = isDirector || Boolean(myPerms.can_recruit_partners);
  const canReviewWithdrawals = isDirector || Boolean(myPerms.can_review_withdrawals);
  const canModerate = isDirector || Boolean(myPerms.can_moderate_temp_ban);
  const canReviewEvents = isDirector || Boolean(myPerms.can_review_events) || Boolean(myPerms.can_moderate_temp_ban);
  const canViewEarnings = isDirector || Boolean(myPerms.can_view_earnings);

  const pendingProofsCount = Number(kpis.pending_proof_reviews_count || 0);
  const pendingEscCount = Number(kpis.pending_moderation_escalations_count || 0);

  const navItems = [
    { key: 'agencies', show: true, icon: Building2, label: isAr ? 'وكالات' : 'Agencies', count: agencies.length },
    { key: 'agents', show: true, icon: Store, label: isAr ? 'وكلاء الشحن' : 'Agents', count: rechargeAgents.length },
    { key: 'events', show: canReviewEvents, icon: CalendarDays, label: isAr ? 'الفعاليات' : 'Events', alert: pendingEventsCount },
    { key: 'proofs', show: canReviewWithdrawals, icon: FileCheck2, label: isAr ? 'الإيصالات' : 'Proofs', alert: pendingProofsCount },
    { key: 'recruit', show: canRecruit, icon: UserPlus, label: isAr ? 'استقطاب' : 'Recruit', count: recruitedOffers.length },
    { key: 'earnings', show: canViewEarnings, icon: Coins, label: isAr ? 'العمولات' : 'Earnings', count: earnings.length },
    { key: 'transfers', show: isDirector || canViewEarnings, icon: ArrowRightLeft, label: isAr ? 'التحويل والسحب' : 'Payouts', count: coinTransfers.length + cashWithdrawals.length },
    { key: 'moderation', show: canModerate, icon: ShieldAlert, label: isAr ? 'الإيقاف' : 'Moderate', alert: pendingEscCount },
    { key: 'team', show: true, icon: ShieldCheck, label: isAr ? 'الفريق' : 'Team', count: `${staff.length}/${maxStaffLimit}` },
  ].filter((it) => it.show);

  return (
    <div dir={i18n.dir()} className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-16">
      <AppHeader />

      <main className="mx-auto max-w-6xl px-3 sm:px-4 py-3 sm:py-5 space-y-3 sm:space-y-4">
        {/* Compact Header + Separated Division Wallet */}
        <Card className="border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="h-1.5 bg-gradient-to-r from-indigo-600 via-violet-600 to-amber-500" />
          <CardContent className="p-3.5 sm:p-5 space-y-3">
            {/* Top row */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="gap-1 text-[10px] border-indigo-300 bg-indigo-50 text-indigo-800 font-bold dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200">
                    <Globe className="w-3 h-3" />
                    {division.region_code || 'MENA'}
                  </Badge>
                  <Badge variant="outline" className="gap-1 text-[10px] border-purple-300 bg-purple-50 text-purple-800 font-semibold dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-200">
                    <ShieldCheck className="w-3 h-3" />
                    {renderRoleLabel(portalData.my_role)}
                  </Badge>
                  <Badge variant="outline" className="gap-1 text-[10px] border-emerald-300 bg-emerald-50 text-emerald-800 font-bold dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                    <Percent className="w-2.5 h-2.5" />
                    {division.family_ad_rate_pct ?? 3}% / {division.recharge_volume_rate_pct ?? 1.5}%
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                    {division.name}
                  </h1>
                  {director && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950">
                      <Avatar className="w-4 h-4">
                        <AvatarImage src={director.avatar_url || ''} alt={director.name || ''} />
                        <AvatarFallback className="text-[8px]">{(director.name || 'D').slice(0, 1).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{director.name}</span>
                      <span className="font-mono text-[10px] text-slate-400" dir="ltr">#{director.profile_id}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/profile')}
                  title={isAr ? 'الملف الشخصي' : 'Profile'}
                  className="h-8 px-2.5 text-xs rounded-xl gap-1 dark:border-slate-700"
                >
                  <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                  <span className="hidden sm:inline">{isAr ? 'حسابي' : 'Profile'}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => loadPortal(true)}
                  disabled={refreshing}
                  title={isAr ? 'تحديث' : 'Refresh'}
                  className="h-8 w-8 p-0 rounded-xl dark:border-slate-700"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                </Button>
              </div>
            </div>

            {/* Compact Separated Division Earnings Wallet Bar */}
            {canViewEarnings && (
              <div className="rounded-xl border border-amber-300/80 bg-gradient-to-r from-amber-50 via-white to-emerald-50/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 dark:border-amber-700/60 dark:from-amber-950/30 dark:via-slate-900 dark:to-emerald-950/20">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-amber-500 text-slate-950 shrink-0 shadow-xs">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      {isAr ? 'محفظة أرباح الإدارة (منفصلة)' : 'Division Earnings Wallet'}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2" dir="ltr">
                      <span className="text-base sm:text-lg font-black text-amber-700 dark:text-amber-300">
                        {formatNumber(divisionWalletCoins)} Coins
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        ≈ ${(divisionWalletCoins / coinsPerUsd).toFixed(2)}
                      </span>
                      {divisionWalletOnHold > 0 && (
                        <span className="text-[10px] text-rose-600 font-semibold">
                          ({formatNumber(divisionWalletOnHold)} on hold)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {isDirector && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setAgentDropdownOpen(false);
                          setTransferModalOpen(true);
                        }}
                        className="h-9 px-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs rounded-xl gap-1.5 shadow-sm flex-1 sm:flex-none"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        {isAr ? 'تحويل / بيع' : 'Transfer'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setCashoutModalOpen(true)}
                        className="h-9 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl gap-1.5 shadow-sm flex-1 sm:flex-none"
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        {isAr ? 'سحب نقدي' : 'Cash Out'}
                      </Button>
                    </>
                  )}
                  {isDirector && personalGems !== null && (
                    <Link
                      to="/wallet"
                      className="inline-flex items-center justify-center gap-1.5 h-9 rounded-xl border border-sky-300 bg-sky-50 px-2.5 text-[11px] font-bold text-sky-900 hover:bg-sky-100 transition dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-200"
                    >
                      <Gem className="w-3.5 h-3.5 text-sky-600" />
                      <span dir="ltr">{formatNumber(personalGems)}</span>
                    </Link>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Compact 2x2 Tappable KPI Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => jumpToSection('agencies')}
            className="rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/70 p-2.5 sm:p-3.5 text-start transition flex items-center justify-between gap-2 dark:border-indigo-900/70 dark:bg-indigo-950/30"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-indigo-800 dark:text-indigo-200 truncate">
                {isAr ? 'وكالات' : 'Agencies'}
              </div>
              <div className="text-xl sm:text-2xl font-black text-indigo-950 dark:text-white leading-tight">
                {formatNumber(kpis.agencies_count)}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => jumpToSection('agents')}
            className="rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 p-2.5 sm:p-3.5 text-start transition flex items-center justify-between gap-2 dark:border-emerald-900/70 dark:bg-emerald-950/30"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200 truncate">
                {isAr ? 'وكلاء الشحن' : 'Agents'}
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl sm:text-2xl font-black text-emerald-950 dark:text-white leading-tight">
                  {formatNumber(kpis.recharge_agents_count)}
                </span>
                {pendingProofsCount > 0 && (
                  <span className="text-[10px] font-bold text-rose-600">+{pendingProofsCount}</span>
                )}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-emerald-600 text-white shrink-0">
              <Store className="w-4 h-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => jumpToSection(canViewEarnings ? 'earnings' : 'agencies')}
            className="rounded-xl border border-sky-200 bg-sky-50/70 hover:bg-sky-100/70 p-2.5 sm:p-3.5 text-start transition flex items-center justify-between gap-2 dark:border-sky-900/70 dark:bg-sky-950/30"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-sky-800 dark:text-sky-200 truncate">
                {isAr ? 'حجم التداول' : 'Volume'}
              </div>
              <div className="text-xl sm:text-2xl font-black text-sky-950 dark:text-white leading-tight truncate">
                {formatNumber(kpis.total_base_volume_coins)}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-sky-600 text-white shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => jumpToSection(canViewEarnings ? 'earnings' : 'agencies')}
            className="rounded-xl border border-amber-300 bg-amber-50/70 hover:bg-amber-100/70 p-2.5 sm:p-3.5 text-start transition flex items-center justify-between gap-2 dark:border-amber-800/70 dark:bg-amber-950/30"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-800 dark:text-amber-200 truncate flex items-center gap-1">
                <span>{isAr ? 'الأرباح' : 'Earnings'}</span>
                {Number(kpis.competition_bonus_coins || 0) > 0 && <Trophy className="w-3 h-3 text-amber-600" />}
              </div>
              <div className="text-xl sm:text-2xl font-black text-amber-900 dark:text-amber-200 leading-tight truncate">
                {formatNumber(kpis.total_earned_coins)}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-amber-500 text-slate-950 shrink-0">
              <Coins className="w-4 h-4" />
            </div>
          </button>
        </div>

        {/* Color-Coded Section Grid + Active Content */}
        <div ref={workspaceRef} className="space-y-3 scroll-mt-16">
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const theme = SECTION_THEMES[item.key] || SECTION_THEMES.agencies;
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`relative rounded-xl border px-2 py-2.5 flex flex-col items-center justify-center gap-1 transition text-center ${
                    isActive ? theme.active : theme.idle
                  }`}
                >
                  {item.alert > 0 && (
                    <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow">
                      {item.alert}
                    </span>
                  )}
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? '' : theme.iconIdle}`} />
                  <span className="text-[11px] font-extrabold leading-tight truncate max-w-full">
                    {item.label}
                  </span>
                  {item.count !== undefined && (
                    <span className={`text-[10px] font-mono leading-none ${isActive ? 'opacity-90' : 'opacity-65'}`}>
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-3 sm:p-4">
              {/* Tab 1: Agencies */}
              {activeTab === 'agencies' && (
                agencies.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-indigo-200 p-8 text-center text-xs text-slate-500">
                    {isAr ? 'لا توجد وكالات مرتبطة بهذه الإدارة حالياً.' : 'No agencies assigned yet.'}
                  </div>
                ) : (
                  <>
                    {/* Mobile Cards */}
                    <div className="space-y-2 md:hidden">
                      {agencies.map((ag, idx) => {
                        const hasOffersPage =
                          Boolean(ag.supports_ad_agency) ||
                          ['ad_agency', 'hybrid'].includes(String(ag.agency_type || '').toLowerCase());
                        const offersHref = hasOffersPage
                          ? `/ad-agency/offers/${encodeURIComponent(ag.agency_code || ag.id)}`
                          : null;
                        return (
                          <div key={ag.id} className="rounded-xl border border-indigo-100 bg-slate-50/50 p-3 space-y-2 dark:border-slate-800 dark:bg-slate-950">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <Avatar className="w-9 h-9 rounded-lg border border-indigo-200 shrink-0">
                                  <AvatarImage src={ag.logo_url || ''} alt={ag.name || ''} className="object-cover" />
                                  <AvatarFallback className="rounded-lg bg-indigo-50 text-indigo-700">
                                    <Building2 className="w-4 h-4" />
                                  </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                  {offersHref ? (
                                    <Link to={offersHref} className="text-xs font-extrabold text-indigo-700 hover:underline inline-flex items-center gap-1">
                                      <span className="truncate">#{idx + 1} {ag.name}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </Link>
                                  ) : (
                                    <div className="text-xs font-extrabold truncate">#{idx + 1} {ag.name}</div>
                                  )}
                                  <div className="text-[10px] font-mono text-slate-400" dir="ltr">
                                    #{ag.agency_code || '—'} • {renderSpecialtyLabel(ag.specialty_tag)}
                                  </div>
                                </div>
                              </div>
                              {renderAgencyTrackBadge(ag)}
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800">
                              <Link to={ag.owner?.profile_id ? `/user/${ag.owner.profile_id}` : '#'} className="flex items-center gap-1.5 min-w-0">
                                <Avatar className="w-6 h-6 border border-slate-200 shrink-0">
                                  <AvatarImage src={ag.owner?.avatar_url || ''} alt={ag.owner?.name || ''} />
                                  <AvatarFallback className="text-[9px]">{(ag.owner?.name || 'O').slice(0, 1).toUpperCase()}</AvatarFallback>
                                </Avatar>
                                <span className="text-[11px] font-semibold truncate">{ag.owner?.name || '—'}</span>
                              </Link>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {ag.owner?.id && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={messagingUserId === ag.owner.id}
                                    onClick={() => void handleMessageUser(ag.owner.id, ag.owner.profile_id)}
                                    className="h-7 px-2.5 text-[11px] border-indigo-200 text-indigo-700 gap-1 shrink-0"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    {isAr ? 'مراسلة' : 'Message'}
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setSettingsPartner({ kind: 'agency', item: ag })}
                                  className="h-7 px-2.5 text-[11px] border-purple-300 text-purple-800 bg-purple-50/70 hover:bg-purple-100 gap-1 shrink-0 dark:border-purple-700 dark:bg-purple-950/40 dark:text-purple-200"
                                >
                                  <Settings className="w-3 h-3" />
                                  {isAr ? 'إعدادات' : 'Settings'}
                                </Button>
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-1.5 text-center pt-1">
                              <div className="rounded-lg bg-white border border-slate-200 py-1 px-1.5 dark:bg-slate-900 dark:border-slate-800">
                                <div className="text-[9px] text-slate-400">{isAr ? 'الأعضاء' : 'Members'}</div>
                                <div className="text-xs font-extrabold">{formatNumber(ag.members_count)}</div>
                              </div>
                              {canViewAnalytics && (
                                <>
                                  <div className="rounded-lg bg-sky-50 border border-sky-200 py-1 px-1.5 dark:bg-sky-950/40 dark:border-sky-900">
                                    <div className="text-[9px] text-sky-700 dark:text-sky-300">{isAr ? 'جواهر الشهر' : 'Month'}</div>
                                    <div className="text-xs font-extrabold text-sky-900 dark:text-sky-100">{formatNumber(ag.current_month_gems)}</div>
                                  </div>
                                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 py-1 px-1.5 dark:bg-emerald-950/40 dark:border-emerald-900">
                                    <div className="text-[9px] text-emerald-700 dark:text-emerald-300">{isAr ? 'العمولة' : 'Comm.'}</div>
                                    <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-200">+{formatNumber(ag.division_commission_coins)}</div>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden md:block rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="dark:border-slate-800">
                            <TableHead className="text-start">{isAr ? 'الوكالة' : 'Agency'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'المسار' : 'Track'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'المالك' : 'Owner'}</TableHead>
                            <TableHead className="text-start">{isAr ? 'الأعضاء' : 'Members'}</TableHead>
                            {canViewAnalytics && (
                              <>
                                <TableHead className="text-start">{isAr ? 'جواهر الشهر' : 'Month Gems'}</TableHead>
                                <TableHead className="text-start">{isAr ? 'الإجمالي' : 'All-Time'}</TableHead>
                                <TableHead className="text-start">{isAr ? 'العمولة' : 'Comm.'}</TableHead>
                              </>
                            )}
                            <TableHead className="text-start">{isAr ? 'إجراءات' : 'Actions'}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {agencies.map((ag, idx) => {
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
                                    <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate-100 px-1 text-[10px] font-black text-slate-600 dark:bg-slate-800 shrink-0">#{idx + 1}</span>
                                    <Avatar className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0">
                                      <AvatarImage src={ag.logo_url || ''} alt={ag.name || ''} className="object-cover" />
                                      <AvatarFallback className="rounded-lg bg-indigo-50 text-indigo-700"><Building2 className="w-4 h-4" /></AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0">
                                      {offersHref ? (
                                        <Link to={offersHref} className="font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1">
                                          <span className="truncate">{ag.name}</span>
                                          <ExternalLink className="w-3 h-3 shrink-0" />
                                        </Link>
                                      ) : (
                                        <div className="font-semibold truncate">{ag.name}</div>
                                      )}
                                      <div className="font-mono text-[11px] text-slate-400" dir="ltr">#{ag.agency_code || '—'} • {renderSpecialtyLabel(ag.specialty_tag)}</div>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell>{renderAgencyTrackBadge(ag)}</TableCell>
                                <TableCell className="text-xs">
                                  {ag.owner?.profile_id ? (
                                    <Link to={`/user/${ag.owner.profile_id}`} className="group inline-flex items-center gap-2">
                                      <Avatar className="w-7 h-7 border border-slate-200 shrink-0">
                                        <AvatarImage src={ag.owner.avatar_url || ''} alt={ag.owner.name || ''} />
                                        <AvatarFallback className="text-[10px]">{(ag.owner.name || 'O').slice(0, 1).toUpperCase()}</AvatarFallback>
                                      </Avatar>
                                      <div className="min-w-0">
                                        <div className="font-medium group-hover:underline truncate">{ag.owner.name}</div>
                                        <div className="font-mono text-[11px] text-slate-400" dir="ltr">#{ag.owner.profile_id}</div>
                                      </div>
                                    </Link>
                                  ) : '—'}
                                </TableCell>
                                <TableCell className="text-xs font-semibold">{formatNumber(ag.members_count)}</TableCell>
                                {canViewAnalytics && (
                                  <>
                                    <TableCell className="text-xs font-bold text-sky-700 dark:text-sky-300" dir="ltr">{formatNumber(ag.current_month_gems)}</TableCell>
                                    <TableCell className="text-xs font-medium" dir="ltr">{formatNumber(ag.all_time_gems)}</TableCell>
                                    <TableCell className="text-xs font-bold text-emerald-700 dark:text-emerald-300" dir="ltr">+{formatNumber(ag.division_commission_coins)}</TableCell>
                                  </>
                                )}
                                <TableCell>
                                  <div className="flex items-center gap-1.5">
                                    {ag.owner?.id && (
                                      <Button type="button" size="sm" variant="outline" disabled={messagingUserId === ag.owner.id} onClick={() => void handleMessageUser(ag.owner.id, ag.owner.profile_id)} className="h-7 px-2.5 text-[11px] gap-1">
                                        <MessageCircle className="w-3 h-3" />
                                        {isAr ? 'مراسلة' : 'Message'}
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setSettingsPartner({ kind: 'agency', item: ag })}
                                      className="h-7 px-2.5 text-[11px] border-purple-300 text-purple-800 bg-purple-50/70 hover:bg-purple-100 gap-1 dark:border-purple-700 dark:bg-purple-950/40 dark:text-purple-200"
                                    >
                                      <Settings className="w-3 h-3" />
                                      {isAr ? 'إعدادات' : 'Settings'}
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )
              )}

              {/* Tab 2: Recharge Agents */}
              {activeTab === 'agents' && (
                rechargeAgents.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-emerald-200 p-8 text-center text-xs text-slate-500">
                    {isAr ? 'لا يوجد وكلاء شحن تابعون لهذه الإدارة حالياً.' : 'No recharge agents assigned yet.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {rechargeAgents.map((ag) => {
                      const availKey = String(ag.availability_status || 'active_now').toLowerCase();
                      return (
                        <div key={ag.id} className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-3 flex items-center justify-between gap-2.5 dark:border-emerald-900/60 dark:bg-slate-950">
                          <Link to={ag.profile_id ? `/user/${ag.profile_id}` : '#'} className="flex items-center gap-2.5 min-w-0 group">
                            <Avatar className="w-10 h-10 border border-emerald-300 shrink-0">
                              <AvatarImage src={ag.avatar_url || ''} alt={ag.name || ''} />
                              <AvatarFallback>{(ag.name || 'A').slice(0, 1).toUpperCase()}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-900 group-hover:underline dark:text-slate-100 flex items-center gap-1">
                                <span className="truncate">{ag.name}</span>
                                <VerifiedCheckBadge verified={Boolean(ag.verified)} size="sm" />
                              </div>
                              <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                                #{ag.profile_id} {ag.country_code ? `• ${ag.country_code}` : ''}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <Badge variant="outline" className={`text-[10px] ${AVAILABILITY_STYLES[availKey] || AVAILABILITY_STYLES.offline}`}>
                                  {renderAvailabilityLabel(availKey)}
                                </Badge>
                                <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300" dir="ltr">
                                  +{formatNumber(ag.division_commission_coins)} Coins
                                </span>
                              </div>
                            </div>
                          </Link>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            {Number(ag.pending_proof_reviews_count || 0) > 0 && (
                              <Badge className="bg-rose-600 text-white text-[10px]">{ag.pending_proof_reviews_count}</Badge>
                            )}
                            <div className="flex items-center gap-1.5">
                              {ag.user_id && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={messagingUserId === ag.user_id}
                                  onClick={() => void handleMessageUser(ag.user_id, ag.profile_id)}
                                  className="h-7 px-2.5 text-[11px] border-emerald-300 text-emerald-700 gap-1"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  {isAr ? 'مراسلة' : 'Msg'}
                                </Button>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setSettingsPartner({ kind: 'recharge_agent', item: ag })}
                                className="h-7 px-2.5 text-[11px] border-purple-300 text-purple-800 bg-purple-50/70 hover:bg-purple-100 gap-1 dark:border-purple-700 dark:bg-purple-950/40 dark:text-purple-200"
                              >
                                <Settings className="w-3 h-3" />
                                {isAr ? 'إعدادات' : 'Settings'}
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {/* Tab 3: Agent Withdrawal Proof Reviews */}
              {activeTab === 'proofs' && canReviewWithdrawals && (
                <DivisionWithdrawalReviewTab rechargeAgents={rechargeAgents} isAr={isAr} onChanged={() => loadPortal(true)} />
              )}

              {/* Tab 4: Partner Recruitment */}
              {activeTab === 'recruit' && canRecruit && (
                <DivisionRecruitPartnersTab
                  offers={recruitedOffers}
                  divisionName={division.name}
                  isAr={isAr}
                  canRecruit={canRecruit}
                  onCreated={() => loadPortal(true)}
                  launchRequest={recruitLaunchRequest}
                  onLaunchRequestHandled={() => setRecruitLaunchRequest(null)}
                />
              )}

              {/* Tab 5: Earnings Ledger */}
              {activeTab === 'earnings' && canViewEarnings && (
                earnings.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-amber-200 p-8 text-center text-xs text-slate-500">
                    {isAr ? 'لا توجد عمولات مسجلة بعد.' : 'No commission earnings recorded yet.'}
                  </div>
                ) : (
                  <>
                    <div className="space-y-2 md:hidden">
                      {earnings.map((row) => (
                        <div key={row.id} className="rounded-xl border border-slate-200 bg-white p-3 flex items-center justify-between gap-2 dark:border-slate-800 dark:bg-slate-950">
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{renderSourceKindLabel(row.source_kind)}</div>
                            <div className="text-[11px] text-slate-500 truncate">{row.agency_name || row.agent_name || '—'} • {formatDate(row.created_at)}</div>
                          </div>
                          <div className="text-end shrink-0" dir="ltr">
                            <div className="text-xs font-black text-emerald-700 dark:text-emerald-300">+{formatNumber(row.commission_coins)}</div>
                            <Badge variant="outline" className={`text-[10px] ${EARNING_STATUS_STYLES[row.status] || EARNING_STATUS_STYLES.paid}`}>
                              {row.status === 'reversed' ? (isAr ? 'مسترجعة' : 'Reversed') : (isAr ? 'مدفوعة' : 'Paid')}
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="hidden md:block rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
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
                          {earnings.map((row) => (
                            <TableRow key={row.id} className="dark:border-slate-800">
                              <TableCell className="text-xs font-medium">{renderSourceKindLabel(row.source_kind)}</TableCell>
                              <TableCell className="text-xs">{row.agency_name || row.agent_name || '—'}</TableCell>
                              <TableCell className="text-xs">{formatNumber(row.base_coins)}</TableCell>
                              <TableCell className="text-xs font-mono">{row.rate_pct}%</TableCell>
                              <TableCell className="text-xs font-bold text-emerald-700 dark:text-emerald-300">+{formatNumber(row.commission_coins)}</TableCell>
                              <TableCell className="text-xs">
                                <Badge variant="outline" className={`text-[11px] inline-flex items-center gap-1 ${EARNING_STATUS_STYLES[row.status] || EARNING_STATUS_STYLES.paid}`}>
                                  {row.status === 'reversed' ? <XCircle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                                  {row.status === 'reversed' ? (isAr ? 'مسترجعة' : 'Reversed') : (isAr ? 'مدفوعة' : 'Paid')}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs text-slate-500">{formatDate(row.created_at)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )
              )}

              {/* Tab 6: Transfers & Cashouts (clean hub: 2 buttons open separate modals + 1 toggled history list!) */}
              {activeTab === 'transfers' && (isDirector || canViewEarnings) && (
                <div className="space-y-3">
                  {isDirector && (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        onClick={() => {
                          setAgentDropdownOpen(false);
                          setTransferModalOpen(true);
                        }}
                        className="h-11 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs rounded-xl gap-1.5 shadow-sm"
                      >
                        <ArrowRightLeft className="w-4 h-4" />
                        {isAr ? 'تحويل / بيع عملات' : 'Transfer Coins'}
                      </Button>
                      <Button
                        type="button"
                        onClick={() => setCashoutModalOpen(true)}
                        className="h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl gap-1.5 shadow-sm"
                      >
                        <Banknote className="w-4 h-4" />
                        {isAr ? 'طلب سحب نقدي' : 'Cash Withdrawal'}
                      </Button>
                    </div>
                  )}

                  {/* Sub-tab toggle: show only ONE history list at a time */}
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                    <button
                      type="button"
                      onClick={() => setTransfersHistoryTab('coin_transfers')}
                      className={`h-8 rounded-lg text-xs font-bold transition ${
                        transfersHistoryTab === 'coin_transfers'
                          ? 'bg-orange-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isAr ? `التحويلات (${coinTransfers.length})` : `Transfers (${coinTransfers.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTransfersHistoryTab('cash_withdrawals')}
                      className={`h-8 rounded-lg text-xs font-bold transition ${
                        transfersHistoryTab === 'cash_withdrawals'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isAr ? `طلبات السحب (${cashWithdrawals.length})` : `Cashouts (${cashWithdrawals.length})`}
                    </button>
                  </div>

                  {transfersHistoryTab === 'coin_transfers' ? (
                    coinTransfers.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-orange-200 p-8 text-center text-xs text-slate-500">
                        {isAr ? 'لا توجد تحويلات عملات مسجّلة حتى الآن.' : 'No Coin transfers recorded yet.'}
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2 md:hidden">
                          {coinTransfers.map((tr) => (
                            <div key={tr.id} className="rounded-xl border border-slate-200 bg-white p-3 flex items-center justify-between gap-2 dark:border-slate-800 dark:bg-slate-950">
                              <div className="flex items-center gap-2 min-w-0">
                                <Avatar className="w-8 h-8 border border-slate-200 shrink-0">
                                  <AvatarImage src={tr.target_avatar_url || ''} alt={tr.target_name || ''} />
                                  <AvatarFallback className="text-[10px]">{(tr.target_name || '?').slice(0, 1).toUpperCase()}</AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold truncate">{tr.target_name}</div>
                                  <div className="text-[10px] text-slate-400 font-mono" dir="ltr">
                                    #{tr.target_profile_id} • {tr.target_type === 'recharge_agent' ? `Wholesale +${tr.applied_bonus_pct || 0}%` : 'Retail'}
                                  </div>
                                </div>
                              </div>
                              <div className="text-end shrink-0" dir="ltr">
                                <div className="text-xs font-black text-amber-700 dark:text-amber-300">-{formatNumber(tr.amount_coins)}</div>
                                <div className="text-[10px] text-slate-500">${Number(tr.estimated_usd || 0).toFixed(2)}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="hidden md:block rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                          <Table>
                            <TableHeader>
                              <TableRow className="dark:border-slate-800">
                                <TableHead className="text-start">{isAr ? 'النوع / التسعير' : 'Type / Pricing'}</TableHead>
                                <TableHead className="text-start">{isAr ? 'المستلم' : 'Recipient'}</TableHead>
                                <TableHead className="text-start">{isAr ? 'العملات' : 'Coins'}</TableHead>
                                <TableHead className="text-start">{isAr ? 'القيمة' : 'Est. USD'}</TableHead>
                                <TableHead className="text-start">{isAr ? 'التاريخ' : 'Date'}</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {coinTransfers.map((tr) => (
                                <TableRow key={tr.id} className="dark:border-slate-800">
                                  <TableCell className="text-xs">
                                    <Badge variant="outline" className="text-[10px]">
                                      {tr.target_type === 'recharge_agent'
                                        ? isAr ? `وكيل جملة (+${tr.applied_bonus_pct || 0}%)` : `Agent Wholesale (+${tr.applied_bonus_pct || 0}%)`
                                        : isAr ? 'مستخدم (تجزئة)' : 'User Retail'}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="text-xs font-medium">
                                    <div className="flex items-center gap-2">
                                      <Avatar className="w-7 h-7 border border-slate-200 shrink-0">
                                        <AvatarImage src={tr.target_avatar_url || ''} alt={tr.target_name || ''} />
                                        <AvatarFallback className="text-[10px]">{(tr.target_name || '?').slice(0, 1).toUpperCase()}</AvatarFallback>
                                      </Avatar>
                                      <div className="min-w-0">
                                        <div className="font-semibold truncate">{tr.target_name}</div>
                                        <div className="font-mono text-[11px] text-slate-400" dir="ltr">#{tr.target_profile_id}</div>
                                      </div>
                                    </div>
                                  </TableCell>
                                  <TableCell className="text-xs font-bold text-amber-700 dark:text-amber-300" dir="ltr">-{formatNumber(tr.amount_coins)}</TableCell>
                                  <TableCell className="text-xs font-mono" dir="ltr">${Number(tr.estimated_usd || 0).toFixed(2)}</TableCell>
                                  <TableCell className="text-xs text-slate-500">{formatDate(tr.created_at)}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </>
                    )
                  ) : cashWithdrawals.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-emerald-200 p-8 text-center text-xs text-slate-500">
                      {isAr ? 'لا توجد طلبات سحب نقدي مسجّلة حتى الآن.' : 'No cash withdrawal requests yet.'}
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2 md:hidden">
                        {cashWithdrawals.map((w) => (
                          <div key={w.id} className="rounded-xl border border-slate-200 bg-white p-3 flex items-center justify-between gap-2 dark:border-slate-800 dark:bg-slate-950">
                            <div className="min-w-0">
                              <div className="text-xs font-bold" dir="ltr">#{w.id} • ${Number(w.payout_usd || 0).toFixed(2)}</div>
                              <div className="text-[11px] text-slate-500">{getPayoutMethodLabel(w.payout_method, isAr)} • {formatDate(w.created_at)}</div>
                            </div>
                            <Badge variant="outline" className={`text-[10px] shrink-0 ${CASH_WD_BADGE[w.status] || ''}`}>
                              {w.status}
                            </Badge>
                          </div>
                        ))}
                      </div>
                      <div className="hidden md:block rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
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
                            {cashWithdrawals.map((w) => (
                              <TableRow key={w.id} className="dark:border-slate-800">
                                <TableCell className="text-xs font-mono">#{w.id}</TableCell>
                                <TableCell className="text-xs" dir="ltr"><strong>{formatNumber(w.coins_requested)} Coins</strong> • ${Number(w.payout_usd || 0).toFixed(2)}</TableCell>
                                <TableCell className="text-xs">{getPayoutMethodLabel(w.payout_method, isAr)}</TableCell>
                                <TableCell><Badge variant="outline" className={`text-[10px] ${CASH_WD_BADGE[w.status] || ''}`}>{w.status}</Badge></TableCell>
                                <TableCell className="text-xs text-slate-500">{formatDate(w.created_at)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Tab: Assigned Creator Events Review */}
              {activeTab === 'events' && canReviewEvents && (
                <DivisionEventsReviewTab
                  isAr={isAr}
                  locale={locale}
                  onPendingCountChange={setPendingEventsCount}
                />
              )}

              {/* Tab 7: Moderation */}
              {activeTab === 'moderation' && canModerate && (
                <DivisionModerationTab actions={moderationActions} isAr={isAr} onChanged={() => loadPortal(true)} />
              )}

              {/* Tab 8: Team */}
              {activeTab === 'team' && (
                <DivisionTeamManagerTab staff={staff} maxLimit={maxStaffLimit} isDirector={isDirector} isAr={isAr} onChanged={() => loadPortal(true)} />
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      {/* Dedicated Modal A: Transfer / Sell Division Coins */}
      <Dialog open={transferModalOpen} onOpenChange={(o) => { if (!submittingTransfer) { setTransferModalOpen(o); if (!o) setAgentDropdownOpen(false); } }}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <ArrowRightLeft className="w-5 h-5 text-amber-500" />
              {isAr ? 'تحويل / بيع عملات الإدارة (0% رسوم)' : 'Transfer / Sell Division Coins (0% Fee)'}
            </DialogTitle>
            <DialogDescription className="text-xs flex flex-wrap items-center justify-between gap-2">
              <span>{isAr ? 'الرصيد المتاح:' : 'Available:'} <strong className="text-amber-700 dark:text-amber-300" dir="ltr">{formatNumber(divisionWalletCoins)} Coins</strong></span>
              <Badge variant="outline" className="text-[10px] border-emerald-300 bg-emerald-50 text-emerald-700">
                {targetType === 'recharge_agent'
                  ? isAr ? `سعر جملة (+${transferValuation.appliedBonusPct}%)` : `Wholesale (+${transferValuation.appliedBonusPct}%)`
                  : isAr ? 'سعر التجزئة' : 'Retail'}
              </Badge>
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitTransfer} className="space-y-3">
            {/* Target type switch */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setTargetType('recharge_agent');
                  setTargetProfileId('');
                  setLookupResult(null);
                  setLookupError('');
                  setAgentDropdownOpen(false);
                }}
                className={`rounded-xl border p-2.5 text-center transition flex flex-col items-center gap-1 ${
                  targetType === 'recharge_agent'
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                }`}
              >
                <Store className="w-4 h-4" />
                <span className="text-xs font-bold">{isAr ? 'وكيل شحن (جملة)' : 'Agent (Wholesale)'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTargetType('user');
                  setTargetProfileId('');
                  setLookupResult(null);
                  setLookupError('');
                  setAgentDropdownOpen(false);
                }}
                className={`rounded-xl border p-2.5 text-center transition flex flex-col items-center gap-1 ${
                  targetType === 'user'
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                }`}
              >
                <User className="w-4 h-4" />
                <span className="text-xs font-bold">{isAr ? 'مستخدم (تجزئة)' : 'User (Retail)'}</span>
              </button>
            </div>

            {targetType === 'recharge_agent' ? (() => {
              const q = agentPickerSearch.trim().toLowerCase();
              const matchesQuery = (ag) =>
                !q || String(ag.name || '').toLowerCase().includes(q) || String(ag.profile_id || '').includes(q);
              const myDivisionAgents = allActiveRechargeAgents.filter((ag) => Boolean(ag.in_my_division) && matchesQuery(ag));
              const otherAgents = allActiveRechargeAgents.filter((ag) => !ag.in_my_division && matchesQuery(ag));
              const selectedCleanId = Number(String(targetProfileId || '').replace(/[^0-9]/g, ''));
              const selectedAgent = selectedCleanId
                ? allActiveRechargeAgents.find((a) => Number(a.profile_id) === selectedCleanId)
                : null;

              const renderAgentRow = (ag) => {
                const isSel = selectedCleanId && Number(ag.profile_id) === selectedCleanId;
                const isOnline = String(ag.availability_status || '').toLowerCase() === 'active_now';
                return (
                  <button
                    key={ag.id}
                    type="button"
                    onClick={() => {
                      setTargetProfileId(String(ag.profile_id || ''));
                      setAgentDropdownOpen(false);
                    }}
                    className={`w-full rounded-lg border p-2 text-start flex items-center justify-between gap-2 transition ${
                      isSel
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60'
                        : ag.in_my_division
                          ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-400 dark:border-emerald-900 dark:bg-emerald-950/20'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="relative shrink-0">
                        <Avatar className="w-8 h-8 border border-slate-200">
                          <AvatarImage src={ag.avatar_url || ''} alt={ag.name || ''} />
                          <AvatarFallback className="text-[10px] font-bold">{(ag.name || 'A').slice(0, 1).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <span className={`absolute bottom-0 end-0 w-2 h-2 rounded-full border border-white ${isOnline ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate flex items-center gap-1">
                          <span>{ag.name}</span>
                          <VerifiedCheckBadge verified={Boolean(ag.verified)} size="sm" />
                        </div>
                        <div className="text-[10px] font-mono text-slate-500" dir="ltr">#{ag.profile_id} {ag.country_code ? `• ${ag.country_code}` : ''}</div>
                      </div>
                    </div>
                    {ag.in_my_division && (
                      <Badge variant="outline" className="text-[10px] border-emerald-300 bg-emerald-50 text-emerald-800 shrink-0">
                        {isAr ? '★ إدارتك' : '★ Division'}
                      </Badge>
                    )}
                  </button>
                );
              };

              return (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">{isAr ? 'وكيل الشحن المستلم' : 'Recipient Recharge Agent'}</Label>
                  {/* Closed-by-default collapsible selector button */}
                  <button
                    type="button"
                    onClick={() => setAgentDropdownOpen((o) => !o)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 flex items-center justify-between gap-2 text-start hover:border-indigo-400 transition dark:border-slate-700 dark:bg-slate-950"
                  >
                    {selectedAgent ? (
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar className="w-8 h-8 border border-indigo-200 shrink-0">
                          <AvatarImage src={selectedAgent.avatar_url || ''} alt={selectedAgent.name || ''} />
                          <AvatarFallback className="text-[10px]">{(selectedAgent.name || 'A').slice(0, 1).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate flex items-center gap-1">
                            <span>{selectedAgent.name}</span>
                            <VerifiedCheckBadge verified={Boolean(selectedAgent.verified)} size="sm" />
                          </div>
                          <div className="text-[10px] font-mono text-slate-500" dir="ltr">
                            #{selectedAgent.profile_id} {selectedAgent.in_my_division ? (isAr ? '• ★ ضمن إدارتك' : '• ★ Your Division') : ''}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-500">
                        {isAr ? 'اضغط لاختيار وكيل شحن معتمد...' : 'Tap to choose a certified Recharge Agent...'}
                      </span>
                    )}
                    <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${agentDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {agentDropdownOpen && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 space-y-2 dark:border-slate-800 dark:bg-slate-950">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
                        <Input
                          value={agentPickerSearch}
                          onChange={(e) => setAgentPickerSearch(e.target.value)}
                          placeholder={isAr ? 'بحث بالاسم أو #ID...' : 'Search name or #ID...'}
                          className="h-8 ps-8 text-xs bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div className="max-h-48 overflow-y-auto space-y-2">
                        <div className="space-y-1">
                          <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 px-1">
                            {isAr ? `وكلاء الشحن التابعون لإدارتك (${myDivisionAgents.length})` : `Your Division Recharge Agents (${myDivisionAgents.length})`}
                          </div>
                          {myDivisionAgents.map(renderAgentRow)}
                        </div>
                        {otherAgents.length > 0 && (
                          <div className="space-y-1 pt-1.5 border-t border-slate-200 dark:border-slate-800">
                            <div className="text-[10px] font-bold text-slate-500 px-1">
                              {isAr ? `باقي وكلاء الشحن (${otherAgents.length})` : `Other Certified Agents (${otherAgents.length})`}
                            </div>
                            {otherAgents.map(renderAgentRow)}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    value={targetProfileId}
                    onChange={(e) => setTargetProfileId(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder={isAr ? 'أو أدخل رقم الوكيل (#ID)' : 'Or enter Agent #ID'}
                    className="h-9 text-xs font-mono dark:bg-slate-950"
                  />
                </div>
              );
            })() : (
              <div className="space-y-2">
                <Label className="text-xs font-semibold">{isAr ? 'رقم معرّف المستخدم (#ID)' : 'Recipient User #ID'}</Label>
                <div className="flex gap-2">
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
                    className="h-10 text-xs dark:bg-slate-950"
                  />
                  <Button type="button" variant="outline" size="sm" onClick={handleLookupUser} disabled={lookupLoading} className="h-10 gap-1 shrink-0">
                    {lookupLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    {isAr ? 'بحث' : 'Lookup'}
                  </Button>
                </div>
                {lookupError && <p className="text-[11px] text-rose-600">{lookupError}</p>}
                {lookupResult && (
                  <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-xs dark:border-emerald-800 dark:bg-emerald-950/40">
                    <Avatar className="w-8 h-8 border border-emerald-300 shrink-0">
                      <AvatarImage src={lookupResult.avatar_url || ''} alt={lookupResult.name || ''} />
                      <AvatarFallback className="text-[10px]">{(lookupResult.name || 'U').slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="font-bold flex items-center gap-1">
                        <span>{lookupResult.name}</span>
                        <VerifiedCheckBadge verified={Boolean(lookupResult.verified)} size="sm" />
                      </div>
                      <div className="font-mono text-[10px] text-slate-500" dir="ltr">#{lookupResult.profile_id}</div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'عدد العملات (الحد الأدنى 100)' : 'Coins Amount (min 100)'}</Label>
              <Input
                dir="ltr"
                inputMode="numeric"
                value={amountCoins}
                onChange={(e) => setAmountCoins(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="100000"
                className="h-10 text-xs font-bold dark:bg-slate-950"
              />
              <div className="flex flex-wrap gap-1.5">
                {[10000, 100000, 500000].map((preset) => (
                  <Button key={preset} type="button" variant="outline" size="sm" disabled={divisionWalletCoins < preset} onClick={() => setAmountCoins(String(preset))} className="h-7 px-2 text-[11px]">
                    {formatNumber(preset)}
                  </Button>
                ))}
                <Button type="button" variant="outline" size="sm" disabled={divisionWalletCoins < 100} onClick={() => setAmountCoins(String(divisionWalletCoins))} className="h-7 px-2 text-[11px] border-amber-300 text-amber-700">
                  {isAr ? 'الكل' : 'Max'}
                </Button>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] flex items-center justify-between dark:border-slate-700 dark:bg-slate-950">
                <span className="text-slate-500">
                  {transferValuation.pricingMode === 'wholesale'
                    ? isAr ? `قيمة الجملة (+${transferValuation.appliedBonusPct}%)` : `Wholesale (+${transferValuation.appliedBonusPct}%)`
                    : isAr ? 'قيمة التجزئة' : 'Retail Value'}
                </span>
                <span className="font-black text-emerald-700 dark:text-emerald-300" dir="ltr">${transferValuation.estimatedUsd.toFixed(2)}</span>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">{isAr ? 'ملاحظة (اختياري)' : 'Note (optional)'}</Label>
              <Input maxLength={200} value={transferNote} onChange={(e) => setTransferNote(e.target.value)} className="h-9 text-xs dark:bg-slate-950" />
            </div>

            <DialogFooter className="gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setTransferModalOpen(false)}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
              <Button type="submit" disabled={submittingTransfer || divisionWalletCoins < 100} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold gap-1.5">
                <Send className="w-4 h-4" />
                {isAr ? 'مراجعة وتأكيد' : 'Review & Confirm'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dedicated Modal B: Monthly Cash Withdrawal Request */}
      <Dialog open={cashoutModalOpen} onOpenChange={(o) => !submittingWd && setCashoutModalOpen(o)}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Banknote className="w-5 h-5 text-emerald-600" />
              {isAr ? 'طلب سحب نقدي شهري' : 'Monthly Cash Withdrawal'}
            </DialogTitle>
            <DialogDescription className="text-xs flex flex-wrap items-center justify-between gap-2">
              <span>{isAr ? 'من عملات أرباح الإدارة فقط' : 'From Division Coins only'}</span>
              <Badge variant="outline" className={withdrawalWindowOpen ? 'border-emerald-300 bg-emerald-50 text-emerald-700 text-[10px]' : 'border-rose-300 bg-rose-50 text-rose-700 text-[10px]'}>
                {withdrawalWindowOpen ? (isAr ? 'مفتوحة الآن' : 'OPEN') : (isAr ? 'مغلقة (1–7)' : 'Closed (1–7)')}
              </Badge>
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRequestCashWithdrawal} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'عدد العملات المطلوب سحبها' : 'Division Coins to Withdraw'}</Label>
              <Input dir="ltr" inputMode="numeric" value={wdCoins} onChange={(e) => setWdCoins(e.target.value.replace(/[^0-9]/g, ''))} placeholder="50000" disabled={!withdrawalWindowOpen} className="h-10 text-xs font-bold dark:bg-slate-950" />
              <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300" dir="ltr">≈ ${wdEstimatedUsd.toFixed(2)} USD ({formatNumber(coinsPerUsd)} Coins = $1)</div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'وسيلة الاستلام' : 'Payout Method'}</Label>
              <select value={wdMethod} onChange={(e) => setWdMethod(e.target.value)} disabled={!withdrawalWindowOpen} className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950">
                {payoutMethods.map((pm) => (
                  <option key={pm.method_code} value={pm.method_code}>{isAr ? pm.title_ar || pm.title_en : pm.title_en} (${pm.min_usd}–${pm.max_usd})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'اسم صاحب الحساب' : 'Account Holder Name'}</Label>
              <Input value={wdAccountName} onChange={(e) => setWdAccountName(e.target.value)} disabled={!withdrawalWindowOpen} className="h-10 text-xs dark:bg-slate-950" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'رقم الحساب / IBAN / PayPal / المحفظة' : 'Account / IBAN / PayPal / Wallet'}</Label>
              <Input dir="ltr" value={wdAccount} onChange={(e) => setWdAccount(e.target.value)} disabled={!withdrawalWindowOpen} required className="h-10 text-xs dark:bg-slate-950" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'ملاحظة (اختياري)' : 'Note (optional)'}</Label>
              <Input value={wdNote} onChange={(e) => setWdNote(e.target.value)} disabled={!withdrawalWindowOpen} className="h-9 text-xs dark:bg-slate-950" />
            </div>
            <DialogFooter className="gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setCashoutModalOpen(false)}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
              <Button type="submit" disabled={!withdrawalWindowOpen || submittingWd || divisionWalletCoins <= 0} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5">
                {submittingWd && <Loader2 className="w-4 h-4 animate-spin" />}
                {isAr ? 'إرسال الطلب' : 'Submit Request'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 2-Step Transfer Confirmation Dialog */}
      <Dialog open={confirmTransferOpen} onOpenChange={(o) => !submittingTransfer && setConfirmTransferOpen(o)}>
        <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="w-5 h-5 text-amber-500" />
              {isAr ? 'مراجعة وتأكيد التحويل' : 'Confirm Division Coin Transfer'}
            </DialogTitle>
            <DialogDescription className="text-xs dark:text-slate-400">
              {isAr ? 'العملية فورية من محفظة أرباح الإدارة (0% رسوم).' : 'Instant 0%-fee transfer from the Division Earnings Wallet.'}
            </DialogDescription>
          </DialogHeader>

          {(() => {
            const cleanId = Number(String(targetProfileId || '').replace(/[^0-9]/g, ''));
            const matchedAgent = targetType === 'recharge_agent'
              ? allActiveRechargeAgents.find((a) => Number(a.profile_id) === cleanId)
              : null;
            const displayRecipientName = matchedAgent?.name || lookupResult?.name || `#${cleanId}`;
            const displayRecipientAvatar = matchedAgent?.avatar_url || lookupResult?.avatar_url || '';
            return (
              <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-xs dark:border-amber-800/70 dark:bg-amber-950/30">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{isAr ? 'التسعير:' : 'Pricing:'}</span>
                  <span className="font-bold">
                    {transferValuation.pricingMode === 'wholesale'
                      ? isAr ? `جملة (+${transferValuation.appliedBonusPct}%)` : `Wholesale (+${transferValuation.appliedBonusPct}%)`
                      : isAr ? 'تجزئة' : 'Retail'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">{isAr ? 'المستلم:' : 'Recipient:'}</span>
                  <span className="inline-flex items-center gap-2 font-bold" dir="ltr">
                    <Avatar className="w-6 h-6 border border-amber-300 shrink-0">
                      <AvatarImage src={displayRecipientAvatar} alt={displayRecipientName} />
                      <AvatarFallback className="text-[10px]">{(displayRecipientName || '?').slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span>{displayRecipientName} (#{cleanId})</span>
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{isAr ? 'العملات:' : 'Coins:'}</span>
                  <span className="font-black text-amber-700 dark:text-amber-300" dir="ltr">{formatNumber(parsedAmountPreview)} Coins</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{isAr ? 'القيمة المقدّرة:' : 'Est. USD:'}</span>
                  <span className="font-black text-emerald-700 dark:text-emerald-300" dir="ltr">${transferValuation.estimatedUsd.toFixed(2)}</span>
                </div>
              </div>
            );
          })()}

          <DialogFooter>
            <Button type="button" variant="ghost" disabled={submittingTransfer} onClick={() => setConfirmTransferOpen(false)}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
            <Button type="button" disabled={submittingTransfer} onClick={() => void executeConfirmedTransfer()} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold gap-1.5">
              {submittingTransfer ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {isAr ? 'تأكيد وإرسال الآن' : 'Confirm & Send Now'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dedicated Modal C: Agency / Recharge Agent Settings & Direct Upgrade Request */}
      <Dialog open={Boolean(settingsPartner)} onOpenChange={(o) => !o && setSettingsPartner(null)}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          {settingsPartner?.item && (() => {
            const { kind, item } = settingsPartner;
            const isAgency = kind === 'agency';
            const ownerUserId = isAgency ? item.owner?.id : item.user_id;
            const ownerProfileId = isAgency ? item.owner?.profile_id : item.profile_id;
            const ownerName = isAgency ? item.owner?.name || '—' : item.name || '—';
            const ownerAvatar = isAgency ? item.owner?.avatar_url || '' : item.avatar_url || '';
            const ownerVerified = Boolean(isAgency ? item.owner?.verified : item.verified);
            const hasOffersPage =
              isAgency &&
              (Boolean(item.supports_ad_agency) ||
                ['ad_agency', 'hybrid'].includes(String(item.agency_type || '').toLowerCase()));
            const offersHref = hasOffersPage
              ? `/ad-agency/offers/${encodeURIComponent(item.agency_code || item.id)}`
              : null;
            const availKey = String(item.availability_status || 'active_now').toLowerCase();

            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-base">
                    <Settings className="w-5 h-5 text-purple-600" />
                    {isAgency
                      ? isAr
                        ? 'إعدادات الوكالة'
                        : 'Agency Settings'
                      : isAr
                        ? 'إعدادات وكيل الشحن'
                        : 'Recharge Agent Settings'}
                  </DialogTitle>
                  <DialogDescription className="text-xs dark:text-slate-400">
                    {isAr
                      ? 'استعراض بيانات الشريك والتواصل أو إرسال طلب ترقية / دمج مباشرة دون البحث عن #ID.'
                      : 'Manage partner details, message the owner, or send an Upgrade / Merge request directly without searching #ID.'}
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 py-1">
                  {/* Partner summary header */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between gap-2.5 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar className={`w-11 h-11 shrink-0 border ${isAgency ? 'rounded-lg border-indigo-200' : 'border-emerald-300'}`}>
                        <AvatarImage src={isAgency ? item.logo_url || '' : ownerAvatar} alt={item.name || ''} className="object-cover" />
                        <AvatarFallback className={isAgency ? 'rounded-lg bg-indigo-50 text-indigo-700' : ''}>
                          {isAgency ? <Building2 className="w-5 h-5" /> : (item.name || 'A').slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate" dir="ltr">
                          {isAgency
                            ? `#${item.agency_code || '—'} • ${renderSpecialtyLabel(item.specialty_tag)}`
                            : `#${item.profile_id || '—'}${item.country_code ? ` • ${item.country_code}` : ''}`}
                        </div>
                      </div>
                    </div>
                    {isAgency ? (
                      renderAgencyTrackBadge(item)
                    ) : (
                      <Badge variant="outline" className={`text-[10px] shrink-0 ${AVAILABILITY_STYLES[availKey] || AVAILABILITY_STYLES.offline}`}>
                        {renderAvailabilityLabel(availKey)}
                      </Badge>
                    )}
                  </div>

                  {/* Owner info */}
                  {isAgency && item.owner && (
                    <div className="rounded-xl border border-slate-200 p-2.5 flex items-center justify-between gap-2 dark:border-slate-800">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar className="w-8 h-8 border border-slate-200 shrink-0">
                          <AvatarImage src={ownerAvatar} alt={ownerName} />
                          <AvatarFallback className="text-[10px]">{(ownerName || 'O').slice(0, 1).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="text-xs font-bold flex items-center gap-1">
                            <span className="truncate">{ownerName}</span>
                            <VerifiedCheckBadge verified={ownerVerified} size="sm" />
                          </div>
                          <div className="text-[10px] font-mono text-slate-500" dir="ltr">
                            #{ownerProfileId || '—'}
                          </div>
                        </div>
                      </div>
                      <Badge variant="outline" className="text-[10px] shrink-0">
                        {isAr ? 'المالك' : 'Owner'}
                      </Badge>
                    </div>
                  )}

                  {/* KPI Chips */}
                  {isAgency ? (
                    <div className={`grid gap-2 text-center ${canViewAnalytics ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-1'}`}>
                      <div className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950">
                        <div className="text-[10px] text-slate-400">{isAr ? 'الأعضاء' : 'Members'}</div>
                        <div className="text-xs font-black">{formatNumber(item.members_count)}</div>
                      </div>
                      {canViewAnalytics && (
                        <>
                          <div className="rounded-lg border border-sky-200 bg-sky-50 p-2 dark:border-sky-900 dark:bg-sky-950/40">
                            <div className="text-[10px] text-sky-700 dark:text-sky-300">{isAr ? 'جواهر الشهر' : 'Month Gems'}</div>
                            <div className="text-xs font-black text-sky-900 dark:text-sky-100">{formatNumber(item.current_month_gems)}</div>
                          </div>
                          <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-2 dark:border-indigo-900 dark:bg-indigo-950/40">
                            <div className="text-[10px] text-indigo-700 dark:text-indigo-300">{isAr ? 'الإجمالي' : 'All-Time'}</div>
                            <div className="text-xs font-black text-indigo-900 dark:text-indigo-100">{formatNumber(item.all_time_gems)}</div>
                          </div>
                          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 dark:border-emerald-900 dark:bg-emerald-950/40">
                            <div className="text-[10px] text-emerald-700 dark:text-emerald-300">{isAr ? 'العمولة' : 'Comm.'}</div>
                            <div className="text-xs font-black text-emerald-800 dark:text-emerald-200" dir="ltr">+{formatNumber(item.division_commission_coins)}</div>
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 text-center">
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 dark:border-emerald-900 dark:bg-emerald-950/40">
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-300">{isAr ? 'العمولة' : 'Commission'}</div>
                        <div className="text-xs font-black text-emerald-800 dark:text-emerald-200" dir="ltr">+{formatNumber(item.division_commission_coins)} Coins</div>
                      </div>
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 dark:border-amber-900 dark:bg-amber-950/40">
                        <div className="text-[10px] text-amber-700 dark:text-amber-300">{isAr ? 'إيصالات معلّقة' : 'Pending Proofs'}</div>
                        <div className="text-xs font-black text-amber-900 dark:text-amber-100">{formatNumber(item.pending_proof_reviews_count || 0)}</div>
                      </div>
                    </div>
                  )}

                  {/* Quick links */}
                  <div className="flex flex-wrap gap-2">
                    {ownerProfileId && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSettingsPartner(null);
                          navigate(`/user/${ownerProfileId}`);
                        }}
                        className="h-8 text-xs gap-1 flex-1"
                      >
                        <User className="w-3.5 h-3.5" />
                        {isAr ? 'الملف الشخصي' : 'View Profile'}
                      </Button>
                    )}
                    {ownerUserId && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={messagingUserId === ownerUserId}
                        onClick={() => {
                          setSettingsPartner(null);
                          void handleMessageUser(ownerUserId, ownerProfileId);
                        }}
                        className="h-8 text-xs gap-1 flex-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        {isAr ? 'مراسلة المالك' : 'Message Owner'}
                      </Button>
                    )}
                    {offersHref && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSettingsPartner(null);
                          navigate(offersHref);
                        }}
                        className="h-8 text-xs gap-1 flex-1 border-indigo-200 text-indigo-700"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {isAr ? 'صفحة العروض' : 'Offers Page'}
                      </Button>
                    )}
                  </div>

                  {/* Direct Upgrade / Merge Action Card */}
                  <div className="rounded-xl border border-purple-300 bg-purple-50/80 p-3 space-y-2.5 dark:border-purple-800 dark:bg-purple-950/35">
                    <div className="flex items-start gap-2">
                      <div className="p-1.5 rounded-lg bg-purple-600 text-white shrink-0">
                        <Layers className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-extrabold text-purple-950 dark:text-purple-100">
                          {isAr ? 'ترقية / دمج الشراكة' : 'Upgrade / Merge Partnership'}
                        </div>
                        <p className="text-[11px] text-purple-800/90 dark:text-purple-200/90 leading-relaxed">
                          {isAr
                            ? 'لا يلزم إعادة رفع الهوية أو السيلفي — يُكمل الشريك فقط بيانات النشاط المضاف ويُعتمد في نفس الكيان.'
                            : 'No ID or selfie re-upload required — the partner only fills in details for the added capability.'}
                        </p>
                      </div>
                    </div>

                    {canRecruit ? (
                      <Button
                        type="button"
                        onClick={() => launchDirectUpgrade(settingsPartner)}
                        disabled={!ownerProfileId}
                        className="w-full h-9 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs gap-1.5 shadow-sm"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {isAr ? 'إرسال طلب ترقية / دمج للوكالة مباشرة' : 'Send Upgrade / Merge Request Directly'}
                      </Button>
                    ) : (
                      <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                        {isAr
                          ? 'تتطلب هذه العملية صلاحية استقطاب الشركاء من المدير الإقليمي.'
                          : 'Partner recruitment permission is required to send upgrade requests.'}
                      </p>
                    )}
                  </div>
                </div>

                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setSettingsPartner(null)}>
                    {isAr ? 'إغلاق' : 'Close'}
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
