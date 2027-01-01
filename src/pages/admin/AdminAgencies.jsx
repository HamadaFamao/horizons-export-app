import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  Coins,
  Edit3,
  FileText,
  Gem,
  GitMerge,
  Globe,
  Landmark,
  Layers,
  Loader2,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Store,
  TrendingUp,
  Unlock,
  Users,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import CycleCountdown from '@/components/CycleCountdown';
import CountrySelect from '@/components/CountrySelect';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';
import AdminDualTrackPanel from '@/components/admin/AdminDualTrackPanel';
import AdminRegionalDivisionsPanel from '@/components/admin/AdminRegionalDivisionsPanel';
import AdminPartnerOffersPanel from '@/components/admin/AdminPartnerOffersPanel';
import AdminSecurityDepositsPanel from '@/components/admin/AdminSecurityDepositsPanel';
import PartnerOfferReviewDialog from '@/components/admin/PartnerOfferReviewDialog';
import { PartnerTypeBadge } from '@/components/partner/PartnerPolicyDocument';
import {
  PARTNER_OFFER_TYPES,
  adminListPartnerOffers,
  adminMergeAgencies,
  isArabicLocale,
} from '@/lib/agencyPoliciesRegistry';
import { useWithdrawalCycleStatus } from '@/hooks/useWithdrawalCycleStatus';
import {
  AGENCY_TRACKS,
  adminUpdateAgencyTrack,
  hasAdAgencyTrack,
  hasCreatorTrack,
  normalizeAgencyTrack,
} from '@/lib/dualTrackAgency';
import {
  adminListFamilyCreationRequests,
  adminListRechargeAgents,
  adminReviewFamilyCreationRequest,
  adminUpdateRechargeAgent,
} from '@/lib/phase6Service';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const PAGE_SIZE = 20;
const VALID_TABS = ['agencies', 'requests', 'recharge_agents', 'dual_track', 'divisions', 'offers', 'deposits'];
const SPECIALTY_TAGS = ['general', 'live_broadcast', 'voice_rooms', 'creators_ads'];
const AGENT_AVAILABILITY_STYLE = {
  active_now:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300',
  away_soon:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200',
  offline:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};
const DEFAULT_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">
      <rect width="64" height="64" rx="14" fill="#e5e7eb"/>
      <text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-size="24">👤</text>
    </svg>
  `);

const STATUS_BADGE = {
  pending:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/80',
  approved:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/80',
  rejected:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800/80',
};

export default function AdminAgencies() {
  const { t, i18n } = useTranslation();
  const isAr = isArabicLocale(i18n.resolvedLanguage || i18n.language);
  const { toast } = useToast();
  const { user } = useAuth();
  const { staffRole } = useAdminPermissions();
  const { cycleStatus: globalCycle, refresh: refreshGlobalCycle } = useWithdrawalCycleStatus();
  const [togglingGlobalCycle, setTogglingGlobalCycle] = useState(false);
  const isManager =
    staffRole === 'manager' || staffRole === 'super_admin' || Boolean(user?.isadmin);

  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    paramTab && VALID_TABS.includes(paramTab) ? paramTab : 'agencies'
  );

  // Tab 1: Agencies state
  const [agencies, setAgencies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState('All');
  const [trackFilter, setTrackFilter] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');

  const [managingAgency, setManagingAgency] = useState(null);
  const [members, setMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [openCycles, setOpenCycles] = useState({});
  const [dualTrackRefreshKey, setDualTrackRefreshKey] = useState(0);

  // Create Agency
  const [showCreateAgency, setShowCreateAgency] = useState(false);
  const [newAgencyOwnerProfileId, setNewAgencyOwnerProfileId] = useState('');
  const [newAgencyType, setNewAgencyType] = useState(AGENCY_TRACKS.CREATOR_MANAGEMENT);
  const [newAgencySpecialty, setNewAgencySpecialty] = useState('general');
  const [newAgencyCustomAdRate, setNewAgencyCustomAdRate] = useState('');
  const [creatingAgency, setCreatingAgency] = useState(false);

  // Merge Agencies Modal
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [mergeMode, setMergeMode] = useState('merge'); // 'merge' | 'hybrid'
  const [allActiveAgencies, setAllActiveAgencies] = useState([]);
  const [loadingAllActive, setLoadingAllActive] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeUpgradeHybrid, setMergeUpgradeHybrid] = useState(true);
  const [mergeKeepSourceOwner, setMergeKeepSourceOwner] = useState(true);
  const [mergeReason, setMergeReason] = useState('');
  const [merging, setMerging] = useState(false);
  const [hybridUpgradeId, setHybridUpgradeId] = useState('');

  // Partner Offers tab badges & triggers
  const [offersRefreshKey, setOffersRefreshKey] = useState(0);
  const [offerLaunchRequest, setOfferLaunchRequest] = useState(null);
  const [submittedOffersCount, setSubmittedOffersCount] = useState(0);
  const [submittedPartnerOffers, setSubmittedPartnerOffers] = useState([]);
  const [awaitingDepositOffers, setAwaitingDepositOffers] = useState([]);
  const [pendingDepositProofsCount, setPendingDepositProofsCount] = useState(0);
  const [depositsRefreshKey, setDepositsRefreshKey] = useState(0);
  const [reviewingPartnerOffer, setReviewingPartnerOffer] = useState(null);

  // Manage Agency Track & Override
  const [editTrackType, setEditTrackType] = useState(AGENCY_TRACKS.CREATOR_MANAGEMENT);
  const [editSpecialtyTag, setEditSpecialtyTag] = useState('general');
  const [editReferralEnabled, setEditReferralEnabled] = useState(true);
  const [editCustomReferralRate, setEditCustomReferralRate] = useState('');
  const [editCustomAdRate, setEditCustomAdRate] = useState('');
  const [savingTrackOverride, setSavingTrackOverride] = useState(false);

  // Create Recharge Agent
  const [showCreateAgent, setShowCreateAgent] = useState(false);
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentProfileId, setNewAgentProfileId] = useState('');
  const [newAgentCountry, setNewAgentCountry] = useState('SA');
  const [newAgentContact, setNewAgentContact] = useState('');
  const [creatingAgent, setCreatingAgent] = useState(false);

  // Open Cycle for Selected
  const [selectedAgencyOwners, setSelectedAgencyOwners] = useState(new Set());
  const [openingCycleForAll, setOpeningCycleForAll] = useState(false);
  const [batchCycleDeadline, setBatchCycleDeadline] = useState('');

  const [newAgencyName, setNewAgencyName] = useState('');
  const [newOwnerProfileId, setNewOwnerProfileId] = useState('');
  const [banReason, setBanReason] = useState('');

  // Tab 2: Family Creation Requests
  const [familyRequests, setFamilyRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [requestNotesById, setRequestNotesById] = useState({});
  const [reviewingReqKey, setReviewingReqKey] = useState('');

  // Tab 3: Recharge Agencies
  const [rechargeAgents, setRechargeAgents] = useState([]);
  const [loadingAgents, setLoadingAgents] = useState(false);
  const [agentSearch, setAgentSearch] = useState('');
  const [editAgent, setEditAgent] = useState(null);
  const [editAgentForm, setEditAgentForm] = useState({
    name: '',
    country_code: 'SA',
    contact_info: '',
    is_active: true,
  });
  const [savingAgent, setSavingAgent] = useState(false);

  const [coinAgent, setCoinAgent] = useState(null);
  const [coinMode, setCoinMode] = useState('add'); // 'add' | 'deduct'
  const [coinAmount, setCoinAmount] = useState('');
  const [coinReason, setCoinReason] = useState('');
  const [submittingCoins, setSubmittingCoins] = useState(false);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(totalCount / PAGE_SIZE)), [totalCount]);

  useEffect(() => {
    const pTab = searchParams.get('tab');
    if (pTab && VALID_TABS.includes(pTab)) {
      setActiveTab(pTab);
    }
  }, [searchParams]);

  const handleTabChange = useCallback(
    (nextTab) => {
      setActiveTab(nextTab);
      const next = new URLSearchParams(searchParams);
      next.set('tab', nextTab);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const launchPartnerOfferModal = useCallback(
    ({ mode = 'new', partnerType, prefillUser = null } = {}) => {
      const normalizedMode = mode === 'upgrade' ? 'upgrade' : 'new';
      setManagingAgency(null);
      setEditAgent(null);
      handleTabChange('offers');
      setOfferLaunchRequest({
        nonce: Date.now() + Math.random(),
        mode: normalizedMode,
        partnerType:
          partnerType ||
          (normalizedMode === 'upgrade'
            ? PARTNER_OFFER_TYPES.AD_AGENCY
            : PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT),
        prefillUser: prefillUser || null,
      });
    },
    [handleTabChange]
  );

  const fetchAgencies = async (currentPage = page) => {
    setLoading(true);
    try {
      let query = supabase
        .from('v_agencies_with_members_count')
        .select('*', { count: 'exact' });

      if (statusFilter === 'Active') {
        query = query.eq('is_active', true);
      }
      if (statusFilter === 'Banned') {
        query = query.eq('is_active', false);
      }
      if (
        trackFilter === AGENCY_TRACKS.CREATOR_MANAGEMENT ||
        trackFilter === AGENCY_TRACKS.AD_AGENCY ||
        trackFilter === AGENCY_TRACKS.HYBRID
      ) {
        query = query.eq('agency_type', trackFilter);
      }
      if (searchTerm.trim()) {
        query = query.ilike('name', `%${searchTerm.trim()}%`);
      }

      const { data, error, count } = await query
        .order('created_at', { ascending: false })
        .range(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE - 1);

      if (error) throw error;

      const ownerIds = [...new Set((data || []).map((a) => a.owner_user_id).filter(Boolean))];
      let ownersMap = {};

      if (ownerIds.length > 0) {
        const { data: owners, error: ownersErr } = await supabase
          .from('v_user_profile_public')
          .select('id, name, profile_id, avatar_url, verified')
          .in('id', ownerIds);
        if (ownersErr) throw ownersErr;
        (owners || []).forEach((o) => {
          ownersMap[o.id] = o;
        });
      }

      const rows = (data || []).map((a) => ({
        ...a,
        owner: ownersMap[a.owner_user_id] || null,
      }));

      setAgencies(rows);
      setTotalCount(count || 0);
    } catch (e) {
      toast({ title: 'Error', description: e.message || 'Failed to fetch agencies.', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const fetchOpenCycles = async () => {
    try {
      const { data, error } = await supabase
        .from('agency_withdrawal_cycles')
        .select('agency_user_id, id, cycle_month, locked_gems, deadline, status')
        .eq('status', 'open');

      if (error) throw error;

      const map = {};
      (data || []).forEach((c) => {
        map[c.agency_user_id] = c;
      });
      setOpenCycles(map);
    } catch (e) {
      console.error('fetchOpenCycles error:', e);
    }
  };

  const fetchFamilyRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const rows = await adminListFamilyCreationRequests();
      setFamilyRequests(rows);
    } catch (e) {
      toast({
        title: t('phase6.admin.family_req_load_failed', { defaultValue: 'Failed to load family creation requests' }),
        description: e?.message,
        variant: 'destructive',
      });
    } finally {
      setLoadingRequests(false);
    }
  }, [t, toast]);

  const fetchRechargeAgents = useCallback(async () => {
    setLoadingAgents(true);
    try {
      const rows = await adminListRechargeAgents();
      setRechargeAgents(rows);
    } catch (e) {
      toast({
        title: t('phase6.admin.recharge_load_failed', { defaultValue: 'Failed to load recharge agents' }),
        description: e?.message,
        variant: 'destructive',
      });
    } finally {
      setLoadingAgents(false);
    }
  }, [t, toast]);

  useEffect(() => {
    setPage(0);
    fetchAgencies(0);
    fetchOpenCycles();
  }, [statusFilter, trackFilter, searchTerm]);

  const fetchSubmittedPartnerOffers = useCallback(async () => {
    try {
      const [submittedRows, awaitingRows, proofCountRes] = await Promise.all([
        adminListPartnerOffers({ status: 'submitted', partnerType: 'all' }),
        adminListPartnerOffers({ status: 'awaiting_deposit', partnerType: 'all' }),
        supabase
          .from('partner_security_deposits')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'proof_submitted'),
      ]);
      setSubmittedPartnerOffers(submittedRows);
      setSubmittedOffersCount(submittedRows.length);
      setAwaitingDepositOffers(awaitingRows);
      setPendingDepositProofsCount(proofCountRes?.count || 0);
    } catch (e) {
      console.error('fetchSubmittedPartnerOffers error:', e);
    }
  }, []);

  useEffect(() => {
    fetchFamilyRequests();
    fetchRechargeAgents();
    fetchSubmittedPartnerOffers();
  }, [fetchFamilyRequests, fetchRechargeAgents, fetchSubmittedPartnerOffers]);

  useEffect(() => {
    if (page === 0) return;
    fetchAgencies(page);
  }, [page]);

  const handleToggleGlobalCycle = async () => {
    const nextOpen = !globalCycle?.global_is_open;
    const msg = nextOpen
      ? isAr
        ? 'فتح دورة السحب الشهرية لجميع المستخدمين (الأيام 1–7)؟'
        : 'Open the monthly withdrawal cycle for all users (days 1–7)?'
      : isAr
        ? 'إغلاق دورة السحب الشهرية وإيقاف زر السحب للمستخدمين؟'
        : 'Close the monthly withdrawal cycle and lock user withdraw buttons?';
    if (!window.confirm(msg)) return;
    setTogglingGlobalCycle(true);
    try {
      const { data, error } = await supabase.rpc('admin_toggle_global_withdrawal_cycle', {
        p_is_open: nextOpen,
        p_note: null,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error || 'Failed to update cycle');
      toast({
        title: nextOpen
          ? isAr
            ? 'تم فتح دورة السحب الشهرية'
            : 'Monthly withdrawal cycle OPENED'
          : isAr
            ? 'تم إغلاق دورة السحب الشهرية'
            : 'Monthly withdrawal cycle CLOSED',
      });
      await refreshGlobalCycle();
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setTogglingGlobalCycle(false);
    }
  };

  const handleCreateAgency = async () => {
    if (!newAgencyName.trim() || !newAgencyOwnerProfileId.trim()) {
      toast({ title: 'Validation', description: 'Name and owner profile ID required.', variant: 'destructive' });
      return;
    }
    const rawAd = newAgencyCustomAdRate.trim();
    const parsedAd = rawAd === '' ? null : Number(rawAd);
    if (parsedAd !== null && (!Number.isFinite(parsedAd) || parsedAd < 0 || parsedAd > 15)) {
      toast({
        title: isAr ? 'نسبة عمولة الإعلانات يجب أن تكون بين 0% و15%' : 'Custom ad commission must be between 0% and 15%.',
        variant: 'destructive',
      });
      return;
    }
    setCreatingAgency(true);
    try {
      const targetTrack = newAgencyType || AGENCY_TRACKS.CREATOR_MANAGEMENT;
      const { data, error } = await supabase.rpc('admin_create_agency_by_profile_id', {
        p_name: newAgencyName.trim(),
        p_owner_profile_id: Number(newAgencyOwnerProfileId.trim()),
        p_agency_type: targetTrack,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);

      if (data?.agency_id && (newAgencySpecialty !== 'general' || parsedAd !== null)) {
        await adminUpdateAgencyTrack({
          agencyId: data.agency_id,
          agencyType: targetTrack,
          referralEnabled: true,
          customReferralRatePct: null,
          customAdCommissionPct: parsedAd,
          specialtyTag: newAgencySpecialty || 'general',
        });
      }

      toast({
        title:
          targetTrack === AGENCY_TRACKS.AD_AGENCY
            ? isAr
              ? 'تم إنشاء وكالة الإعلانات بنجاح'
              : 'Advertising agency created'
            : t('phase6.admin.agency_created', { defaultValue: 'Agency created' }),
        className: 'bg-green-50 border-green-200 text-green-800 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-200',
      });
      setShowCreateAgency(false);
      setNewAgencyName('');
      setNewAgencyOwnerProfileId('');
      setNewAgencyType(AGENCY_TRACKS.CREATOR_MANAGEMENT);
      setNewAgencySpecialty('general');
      setNewAgencyCustomAdRate('');
      fetchAgencies(0);
    } catch (e) {
      const code = String(e?.message || e?.code || '');
      const isDuplicate =
        code.includes('agency_name_already_exists') ||
        code.includes('23505') ||
        code.includes('ux_agencies_unique_active_name');
      toast({
        title: isDuplicate
          ? isAr
            ? 'اسم الوكالة مستخدم بالفعل'
            : 'Agency name already exists'
          : 'Error',
        description: isDuplicate
          ? isAr
            ? 'لا يمكن إنشاء وكالتين نشطتين بنفس الاسم. يرجى اختيار اسم آخر.'
            : 'Two active agencies cannot share the same name. Please pick a unique name.'
          : e.message,
        variant: 'destructive',
      });
    } finally {
      setCreatingAgency(false);
    }
  };

  const loadAllActiveAgenciesForMerge = useCallback(async () => {
    setLoadingAllActive(true);
    try {
      const { data, error } = await supabase
        .from('v_agencies_with_members_count')
        .select('id, name, agency_code, agency_type, members_count, owner_user_id, is_active')
        .eq('is_active', true)
        .order('name', { ascending: true });
      if (error) throw error;
      setAllActiveAgencies(Array.isArray(data) ? data : []);
    } catch (e) {
      toast({ title: 'Error', description: e?.message || 'Failed to load active agencies', variant: 'destructive' });
    } finally {
      setLoadingAllActive(false);
    }
  }, [toast]);

  const openMergeModal = ({ sourceId = '', targetId = '', mode = 'merge' } = {}) => {
    setMergeMode(mode);
    setMergeSourceId(sourceId);
    setMergeTargetId(targetId);
    setHybridUpgradeId(sourceId || '');
    setMergeUpgradeHybrid(true);
    setMergeKeepSourceOwner(true);
    setMergeReason('');
    setShowMergeModal(true);
    loadAllActiveAgenciesForMerge();
  };

  const handleMergeAgencies = async () => {
    if (!mergeSourceId || !mergeTargetId) {
      toast({
        title: isAr ? 'يرجى اختيار الوكالة المصدر والوكالة المستهدفة' : 'Select both source and target agencies.',
        variant: 'destructive',
      });
      return;
    }
    if (mergeSourceId === mergeTargetId) {
      toast({
        title: isAr ? 'لا يمكن دمج الوكالة مع نفسها' : 'Cannot merge an agency into itself.',
        variant: 'destructive',
      });
      return;
    }
    const src = allActiveAgencies.find((a) => a.id === mergeSourceId);
    const tgt = allActiveAgencies.find((a) => a.id === mergeTargetId);
    const confirmMsg = isAr
      ? `تأكيد دمج "${src?.name || ''}" داخل "${tgt?.name || ''}"؟ سيتم نقل الأعضاء والتفويضات والإحالات وأرشفة الوكالة المصدر.`
      : `Confirm merging "${src?.name || ''}" into "${tgt?.name || ''}"? Members, delegations & referrals will be transferred and source archived.`;
    if (!window.confirm(confirmMsg)) return;

    setMerging(true);
    try {
      const res = await adminMergeAgencies({
        sourceAgencyId: mergeSourceId,
        targetAgencyId: mergeTargetId,
        upgradeToHybrid: mergeUpgradeHybrid,
        includeSourceOwnerAsMember: mergeKeepSourceOwner,
        reason: mergeReason,
      });
      const stats = res?.stats || {};
      toast({
        title: isAr ? 'تم دمج الوكالتين بنجاح!' : 'Agencies merged successfully!',
        description: isAr
          ? `تم نقل ${stats.members_transferred || 0} عضو · ${stats.delegations_transferred || 0} تفويض · ${stats.referrals_transferred || 0} إحالة`
          : `Transferred ${stats.members_transferred || 0} members · ${stats.delegations_transferred || 0} delegations · ${stats.referrals_transferred || 0} referrals`,
      });
      setShowMergeModal(false);
      setManagingAgency(null);
      setDualTrackRefreshKey((k) => k + 1);
      fetchAgencies(0);
    } catch (e) {
      toast({ title: isAr ? 'فشل دمج الوكالتين' : 'Agency merge failed', description: e?.message, variant: 'destructive' });
    } finally {
      setMerging(false);
    }
  };

  const handleQuickUpgradeToHybrid = async (agencyId) => {
    if (!agencyId || merging) return;
    setMerging(true);
    try {
      await adminUpdateAgencyTrack({
        agencyId,
        agencyType: AGENCY_TRACKS.HYBRID,
        referralEnabled: true,
        customReferralRatePct: null,
        customAdCommissionPct: null,
        specialtyTag: 'creators_ads',
      });
      toast({
        title: isAr ? 'تمت الترقية والدمج إلى وكالة شاملة (مبدعين + إعلانات)' : 'Agency upgraded to Full-Service (Creator + Ad)!',
      });
      setShowMergeModal(false);
      if (managingAgency?.id === agencyId) {
        setEditTrackType(AGENCY_TRACKS.HYBRID);
        setEditSpecialtyTag('creators_ads');
        setManagingAgency((prev) =>
          prev
            ? {
                ...prev,
                agency_type: AGENCY_TRACKS.HYBRID,
                supports_creator_management: true,
                supports_ad_agency: true,
                specialty_tag: 'creators_ads',
              }
            : prev
        );
      }
      setDualTrackRefreshKey((k) => k + 1);
      fetchAgencies(page);
    } catch (e) {
      toast({ title: 'Error', description: e?.message, variant: 'destructive' });
    } finally {
      setMerging(false);
    }
  };

  const handleCreateRechargeAgent = async () => {
    if (!newAgentName.trim() || !newAgentProfileId.trim()) {
      toast({ title: 'Validation', description: 'Name and profile ID required.', variant: 'destructive' });
      return;
    }
    setCreatingAgent(true);
    try {
      const { data, error } = await supabase.rpc('admin_create_recharge_agent', {
        p_name: newAgentName.trim(),
        p_owner_profile_id: Number(newAgentProfileId.trim()),
        p_country_code: newAgentCountry.trim() || null,
        p_contact_info: newAgentContact.trim() || null,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      toast({
        title: t('phase6.admin.recharge_agent_created', { defaultValue: 'Recharge agent created' }),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      setShowCreateAgent(false);
      setNewAgentName('');
      setNewAgentProfileId('');
      setNewAgentCountry('SA');
      setNewAgentContact('');
      await fetchRechargeAgents();
    } catch (e) {
      const code = String(e?.message || e?.code || '');
      const isDuplicate =
        code.includes('agency_name_already_exists') ||
        code.includes('23505') ||
        code.includes('ux_agencies_unique_active_name');
      toast({
        title: isDuplicate
          ? isAr
            ? 'اسم الوكالة مستخدم بالفعل'
            : 'Agency name already exists'
          : 'Error',
        description: isDuplicate
          ? isAr
            ? 'لا يمكن إنشاء وكالتين نشطتين بنفس الاسم. يرجى اختيار اسم آخر.'
            : 'Two active agencies cannot share the same name. Please pick a unique name.'
          : e.message,
        variant: 'destructive',
      });
    } finally {
      setCreatingAgent(false);
    }
  };

  const handleReviewFamilyRequest = async (req, decision) => {
    const note = requestNotesById[req.id] || '';
    if (decision === 'rejected' && !note.trim()) {
      toast({
        title: t('phase6.admin.reject_reason_required', { defaultValue: 'Rejection reason is required' }),
        variant: 'destructive',
      });
      return;
    }
    setReviewingReqKey(`${req.id}-${decision}`);
    try {
      await adminReviewFamilyCreationRequest(req.id, decision, note.trim() || null);
      toast({
        title:
          decision === 'approved'
            ? t('phase6.admin.family_approved_toast', { defaultValue: 'Family created and requester assigned as Leader' })
            : t('phase6.admin.family_rejected_toast', { defaultValue: 'Family request rejected and 100% Coins refunded' }),
      });
      await fetchFamilyRequests();
      if (decision === 'approved') {
        fetchAgencies(0);
      }
    } catch (e) {
      toast({ title: 'Error', description: e?.message, variant: 'destructive' });
    } finally {
      setReviewingReqKey('');
    }
  };

  const openEditAgentDialog = (ag) => {
    setEditAgent(ag);
    setEditAgentForm({
      name: ag.name || '',
      country_code: ag.country_code || 'SA',
      contact_info: ag.contact_info || '',
      is_active: ag.is_active !== false,
    });
  };

  const handleSaveAgentEdit = async (e) => {
    e.preventDefault();
    if (!editAgent || editAgentForm.name.trim().length < 2) {
      toast({ title: 'Validation', description: 'Agent name required (min 2 chars).', variant: 'destructive' });
      return;
    }
    setSavingAgent(true);
    try {
      await adminUpdateRechargeAgent(editAgent.id, {
        name: editAgentForm.name.trim(),
        countryCode: editAgentForm.country_code || null,
        contactInfo: editAgentForm.contact_info.trim() || null,
        isActive: Boolean(editAgentForm.is_active),
      });
      toast({ title: t('phase6.admin.recharge_agent_updated', { defaultValue: 'Recharge agent updated' }) });
      setEditAgent(null);
      await fetchRechargeAgents();
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setSavingAgent(false);
    }
  };

  const handleAdjustAgentCoins = async (e) => {
    e.preventDefault();
    const amountNum = Number(coinAmount);
    if (!coinAgent || !Number.isFinite(amountNum) || amountNum <= 0) {
      toast({
        title: t('phase6.admin.valid_amount_required', { defaultValue: 'Enter a valid positive Coin amount' }),
        variant: 'destructive',
      });
      return;
    }
    setSubmittingCoins(true);
    try {
      const rpcName =
        coinMode === 'add' ? 'admin_add_coins_to_recharge_agent' : 'admin_deduct_coins_from_recharge_agent';
      const { data, error } = await supabase.rpc(rpcName, {
        p_profile_id: Number(coinAgent.profile_id),
        p_amount: Math.floor(amountNum),
        p_reason: coinReason.trim() || (coinMode === 'add' ? 'Admin top-up' : 'Admin deduction'),
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error || 'Operation failed');
      toast({
        title:
          coinMode === 'add'
            ? t('phase6.admin.agent_coins_added', { defaultValue: 'Coins topped up to recharge agent' })
            : t('phase6.admin.agent_coins_deducted', { defaultValue: 'Coins deducted from recharge agent' }),
      });
      setCoinAgent(null);
      setCoinAmount('');
      setCoinReason('');
      await fetchRechargeAgents();
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setSubmittingCoins(false);
    }
  };

  const toggleAgencySelection = (ownerUserId) => {
    setSelectedAgencyOwners((prev) => {
      const next = new Set(prev);
      if (next.has(ownerUserId)) next.delete(ownerUserId);
      else next.add(ownerUserId);
      return next;
    });
  };

  const handleOpenCycleForSelected = async () => {
    if (selectedAgencyOwners.size === 0) {
      toast({ title: 'No agencies selected', variant: 'destructive' });
      return;
    }
    if (!window.confirm(`Open withdrawal cycle for ${selectedAgencyOwners.size} agency/agencies?`)) return;

    setOpeningCycleForAll(true);
    let success = 0;
    let failed = 0;
    const now = new Date();
    const cycleMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    for (const ownerUserId of selectedAgencyOwners) {
      try {
        const { data, error } = await supabase.rpc('open_agency_cycle_for', {
          p_agency_user_id: ownerUserId,
          p_cycle_month: cycleMonth,
          p_note: null,
          p_deadline: batchCycleDeadline ? new Date(batchCycleDeadline).toISOString() : null,
        });
        if (error || data?.success === false) failed++;
        else success++;
      } catch {
        failed++;
      }
    }
    toast({
      title: `Done: ${success} opened, ${failed} failed`,
      className: success > 0 ? 'bg-green-50 border-green-200 text-green-800' : undefined,
      variant: failed > 0 && success === 0 ? 'destructive' : undefined,
    });
    setSelectedAgencyOwners(new Set());
    fetchAgencies(0);
    fetchOpenCycles();
    setOpeningCycleForAll(false);
  };

  const fetchMembers = async (agencyId) => {
    setLoadingMembers(true);
    try {
      const { data, error } = await supabase.rpc('admin_get_agency_members', {
        p_agency_id: agencyId,
      });

      if (error) throw error;

      setMembers(data || []);
    } catch (e) {
      toast({ title: 'Error', description: e.message || 'Failed to fetch members.', variant: 'destructive' });
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(0);
    fetchAgencies(0);
  };

  const handleOpenManage = async (agency) => {
    setManagingAgency(agency);
    setNewAgencyName(agency?.name || '');
    setNewOwnerProfileId('');
    setBanReason('');
    setEditTrackType(normalizeAgencyTrack(agency?.agency_type));
    setEditSpecialtyTag(
      SPECIALTY_TAGS.includes(agency?.specialty_tag) ? agency.specialty_tag : 'general'
    );
    setEditReferralEnabled(agency?.referral_enabled !== false);
    setEditCustomReferralRate(
      agency?.custom_referral_rate_pct != null ? String(agency.custom_referral_rate_pct) : ''
    );
    setEditCustomAdRate(
      agency?.custom_ad_commission_pct != null ? String(agency.custom_ad_commission_pct) : ''
    );
    await fetchMembers(agency.id);
  };

  const handleSaveTrackOverride = async () => {
    if (!managingAgency || savingTrackOverride) return;
    const rawRef = editCustomReferralRate.trim();
    const rawAd = editCustomAdRate.trim();
    const parsedRef = rawRef === '' ? null : Number(rawRef);
    const parsedAd = rawAd === '' ? null : Number(rawAd);

    if (parsedRef !== null && (!Number.isFinite(parsedRef) || parsedRef < 0 || parsedRef > 15)) {
      toast({
        title: t('s4.dualTrack.admin.validationOverrideRate', {
          defaultValue: 'Custom referral rate must be between 0% and 15%.',
        }),
        variant: 'destructive',
      });
      return;
    }
    if (parsedAd !== null && (!Number.isFinite(parsedAd) || parsedAd < 0 || parsedAd > 15)) {
      toast({
        title: t('s4.dualTrack.admin.validationOverrideAdRate', {
          defaultValue: 'Custom ad commission rate must be between 0% and 15%.',
        }),
        variant: 'destructive',
      });
      return;
    }

    setSavingTrackOverride(true);
    try {
      const res = await adminUpdateAgencyTrack({
        agencyId: managingAgency.id,
        agencyType: editTrackType,
        referralEnabled: Boolean(editReferralEnabled),
        customReferralRatePct: parsedRef,
        customAdCommissionPct: parsedAd,
        specialtyTag: editSpecialtyTag || 'general',
      });
      toast({
        title: t('s4.dualTrack.admin.trackSaved', {
          defaultValue: 'Agency track and commission settings updated',
        }),
      });
      setManagingAgency((prev) =>
        prev
          ? {
              ...prev,
              agency_type: res?.agency_type || editTrackType,
              supports_creator_management:
                res?.supports_creator_management ?? hasCreatorTrack(editTrackType),
              supports_ad_agency: res?.supports_ad_agency ?? hasAdAgencyTrack(editTrackType),
              specialty_tag: editSpecialtyTag || 'general',
              referral_enabled: res?.referral_enabled ?? Boolean(editReferralEnabled),
              custom_referral_rate_pct: res?.custom_referral_rate_pct ?? parsedRef,
              custom_ad_commission_pct: res?.custom_ad_commission_pct ?? parsedAd,
            }
          : prev
      );
      setDualTrackRefreshKey((k) => k + 1);
      fetchAgencies(page);
    } catch (e) {
      toast({ title: 'Error', description: e?.message || 'Failed to update agency track', variant: 'destructive' });
    } finally {
      setSavingTrackOverride(false);
    }
  };

  const handleSaveName = async () => {
    if (!managingAgency || updating) return;
    if (!newAgencyName.trim()) {
      toast({ title: 'Validation', description: 'Agency name is required.', variant: 'destructive' });
      return;
    }

    setUpdating(true);
    try {
      const { error } = await supabase
        .from('agencies')
        .update({ name: newAgencyName.trim() })
        .eq('id', managingAgency.id);

      if (error) throw error;

      toast({ title: 'Name updated' });
      setManagingAgency((prev) => (prev ? { ...prev, name: newAgencyName.trim() } : prev));
      fetchAgencies(page);
    } catch (e) {
      const code = String(e?.message || e?.code || '');
      const isDuplicate =
        code.includes('agency_name_already_exists') ||
        code.includes('23505') ||
        code.includes('ux_agencies_unique_active_name');
      toast({
        title: isDuplicate
          ? isAr
            ? 'اسم الوكالة مستخدم بالفعل'
            : 'Agency name already exists'
          : 'Error',
        description: isDuplicate
          ? isAr
            ? 'لا يمكن إنشاء وكالتين نشطتين بنفس الاسم. يرجى اختيار اسم آخر.'
            : 'Two active agencies cannot share the same name. Please pick a unique name.'
          : e.message,
        variant: 'destructive',
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleChangeOwner = async () => {
    if (!managingAgency || updating || !isManager) return;
    if (!newOwnerProfileId.trim()) {
      toast({ title: 'Validation', description: 'Enter new owner profile ID.', variant: 'destructive' });
      return;
    }

    const ownerProfileNum = Number(newOwnerProfileId.trim());
    if (!Number.isFinite(ownerProfileNum) || ownerProfileNum <= 0) {
      toast({ title: 'Validation', description: 'Enter a valid numeric owner profile ID.', variant: 'destructive' });
      return;
    }

    setUpdating(true);
    try {
      const { data, error } = await supabase.rpc('admin_transfer_family_leader', {
        p_family_id: managingAgency.id,
        p_new_leader_profile_id: ownerProfileNum,
        p_expected_owner_id: managingAgency.owner_user_id,
      });
      if (error) throw error;
      if (!data?.owner_user_id || !data?.owner) throw new Error('Family transfer could not be verified.');
      toast({ title: 'Family Leader changed' });
      setManagingAgency((prev) => (prev ? { ...prev, owner_user_id: data.owner_user_id, owner: data.owner } : prev));
      setNewOwnerProfileId('');
      await fetchMembers(managingAgency.id);
      fetchAgencies(page);
    } catch (e) {
      const code = String(e?.message || e?.code || '');
      const isDuplicate =
        code.includes('agency_name_already_exists') ||
        code.includes('23505') ||
        code.includes('ux_agencies_unique_active_name');
      toast({
        title: isDuplicate
          ? isAr
            ? 'اسم الوكالة مستخدم بالفعل'
            : 'Agency name already exists'
          : 'Error',
        description: isDuplicate
          ? isAr
            ? 'لا يمكن إنشاء وكالتين نشطتين بنفس الاسم. يرجى اختيار اسم آخر.'
            : 'Two active agencies cannot share the same name. Please pick a unique name.'
          : e.message,
        variant: 'destructive',
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleBanAgency = async () => {
    if (!managingAgency || updating) return;
    if (!window.confirm(`Ban agency "${managingAgency.name}"?`)) return;
    if (!banReason.trim()) {
      toast({ title: 'Validation', description: 'Please provide ban reason.', variant: 'destructive' });
      return;
    }

    setUpdating(true);
    try {
      const authResult = await supabase.auth.getUser();
      const adminId = authResult?.data?.user?.id || null;

      const { error } = await supabase
        .from('agencies')
        .update({
          is_active: false,
          banned_at: new Date().toISOString(),
          banned_by: adminId,
          ban_reason: banReason.trim(),
        })
        .eq('id', managingAgency.id);

      if (error) throw error;

      toast({ title: 'Agency banned' });
      setManagingAgency((prev) => (prev ? { ...prev, is_active: false } : prev));
      fetchAgencies(page);
    } catch (e) {
      const code = String(e?.message || e?.code || '');
      const isDuplicate =
        code.includes('agency_name_already_exists') ||
        code.includes('23505') ||
        code.includes('ux_agencies_unique_active_name');
      toast({
        title: isDuplicate
          ? isAr
            ? 'اسم الوكالة مستخدم بالفعل'
            : 'Agency name already exists'
          : 'Error',
        description: isDuplicate
          ? isAr
            ? 'لا يمكن إنشاء وكالتين نشطتين بنفس الاسم. يرجى اختيار اسم آخر.'
            : 'Two active agencies cannot share the same name. Please pick a unique name.'
          : e.message,
        variant: 'destructive',
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleUnbanAgency = async () => {
    if (!managingAgency || updating) return;

    setUpdating(true);
    try {
      const { error } = await supabase
        .from('agencies')
        .update({
          is_active: true,
          banned_at: null,
          banned_by: null,
          ban_reason: null,
        })
        .eq('id', managingAgency.id);

      if (error) throw error;

      toast({ title: 'Agency unbanned' });
      setManagingAgency((prev) => (prev ? { ...prev, is_active: true } : prev));
      fetchAgencies(page);
    } catch (e) {
      const code = String(e?.message || e?.code || '');
      const isDuplicate =
        code.includes('agency_name_already_exists') ||
        code.includes('23505') ||
        code.includes('ux_agencies_unique_active_name');
      toast({
        title: isDuplicate
          ? isAr
            ? 'اسم الوكالة مستخدم بالفعل'
            : 'Agency name already exists'
          : 'Error',
        description: isDuplicate
          ? isAr
            ? 'لا يمكن إنشاء وكالتين نشطتين بنفس الاسم. يرجى اختيار اسم آخر.'
            : 'Two active agencies cannot share the same name. Please pick a unique name.'
          : e.message,
        variant: 'destructive',
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleRemoveMember = async (memberUserId) => {
    if (!managingAgency || !memberUserId || updating) return;
    if (!window.confirm('Remove this member from agency?')) return;

    setUpdating(true);
    try {
      const { error } = await supabase
        .from('agency_memberships')
        .update({ left_at: new Date().toISOString() })
        .eq('agency_id', managingAgency.id)
        .eq('user_id', memberUserId)
        .is('left_at', null);

      if (error) throw error;

      toast({ title: 'Member removed' });
      await fetchMembers(managingAgency.id);
      fetchAgencies(page);
    } catch (e) {
      const code = String(e?.message || e?.code || '');
      const isDuplicate =
        code.includes('agency_name_already_exists') ||
        code.includes('23505') ||
        code.includes('ux_agencies_unique_active_name');
      toast({
        title: isDuplicate
          ? isAr
            ? 'اسم الوكالة مستخدم بالفعل'
            : 'Agency name already exists'
          : 'Error',
        description: isDuplicate
          ? isAr
            ? 'لا يمكن إنشاء وكالتين نشطتين بنفس الاسم. يرجى اختيار اسم آخر.'
            : 'Two active agencies cannot share the same name. Please pick a unique name.'
          : e.message,
        variant: 'destructive',
      });
    } finally {
      setUpdating(false);
    }
  };

  const pendingFamilyReqCount = useMemo(
    () => familyRequests.filter((r) => r.status === 'pending').length,
    [familyRequests]
  );

  const filteredRechargeAgents = useMemo(() => {
    const q = agentSearch.trim().toLowerCase();
    if (!q) return rechargeAgents;
    return rechargeAgents.filter(
      (ag) =>
        String(ag.name || '').toLowerCase().includes(q) ||
        String(ag.owner_name || '').toLowerCase().includes(q) ||
        String(ag.profile_id || '').toLowerCase().includes(q) ||
        String(ag.country_code || '').toLowerCase().includes(q) ||
        String(ag.contact_info || '').toLowerCase().includes(q) ||
        String(ag.division_name || '').toLowerCase().includes(q) ||
        String(ag.availability_status || '').toLowerCase().includes(q)
    );
  }, [rechargeAgents, agentSearch]);

  const refreshActiveTab = () => {
    if (activeTab === 'requests') {
      fetchFamilyRequests();
      fetchSubmittedPartnerOffers();
    } else if (activeTab === 'recharge_agents') fetchRechargeAgents();
    else if (activeTab === 'dual_track') setDualTrackRefreshKey((k) => k + 1);
    else if (activeTab === 'divisions') {
      fetchAgencies(page);
      fetchRechargeAgents();
    } else if (activeTab === 'offers') {
      setOffersRefreshKey((k) => k + 1);
      fetchSubmittedPartnerOffers();
    } else if (activeTab === 'deposits') {
      setDepositsRefreshKey((k) => k + 1);
      fetchSubmittedPartnerOffers();
    } else {
      fetchAgencies(page);
      fetchOpenCycles();
    }
  };

  const renderTrackBadge = (agencyType, options = {}) => {
    const normalized = normalizeAgencyTrack(agencyType);
    if (normalized === AGENCY_TRACKS.HYBRID) {
      return (
        <Badge
          variant="outline"
          className="text-[11px] gap-1 border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700/80 dark:bg-purple-950/50 dark:text-purple-200"
        >
          <Layers className="w-3 h-3" />
          {options.fullService
            ? t('phase21.agencies.trackHybridFullService', {
                defaultValue: 'Hybrid Full-Service',
              })
            : t('phase21.agencies.trackHybrid', { defaultValue: 'Hybrid' })}
        </Badge>
      );
    }
    const isAdAgency = normalized === AGENCY_TRACKS.AD_AGENCY;
    if (isAdAgency) {
      return (
        <Badge
          variant="outline"
          className="text-[11px] gap-1 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/80 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <Megaphone className="w-3 h-3" />
          {t('s4.dualTrack.trackAdAgency', { defaultValue: 'Ad Agency' })}
        </Badge>
      );
    }
    return (
      <Badge
        variant="outline"
        className="text-[11px] gap-1 border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700/80 dark:bg-indigo-950/50 dark:text-indigo-200"
      >
        <Users className="w-3 h-3" />
        {t('s4.dualTrack.trackCreatorManagement', { defaultValue: 'Creator Management' })}
      </Badge>
    );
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

  const renderAgentAvailabilityBadge = (status) => {
    const clean = String(status || 'active_now').toLowerCase();
    const label =
      clean === 'away_soon'
        ? t('phase21.divisions.availabilityAwaySoon', { defaultValue: 'Away Soon' })
        : clean === 'offline'
          ? t('phase21.divisions.availabilityOffline', { defaultValue: 'Offline' })
          : t('phase21.divisions.availabilityActiveNow', { defaultValue: 'Active Now' });
    return (
      <Badge
        variant="outline"
        className={`text-[10px] gap-1 ${
          AGENT_AVAILABILITY_STYLE[clean] || AGENT_AVAILABILITY_STYLE.offline
        }`}
      >
        <Clock className="w-2.5 h-2.5" />
        {label}
      </Badge>
    );
  };

  return (
    <div dir={i18n.dir()} className="p-4 md:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            {t('phase6.admin.agencies_hub_title', { defaultValue: 'Agencies & Families Management' })}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('phase6.admin.agencies_hub_subtitle', {
              defaultValue: 'Manage Famo families, review family creation requests, and administer official recharge agencies.',
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={globalCycle?.global_is_open ? 'destructive' : 'outline'}
            disabled={togglingGlobalCycle}
            onClick={handleToggleGlobalCycle}
            className={
              globalCycle?.global_is_open
                ? ''
                : 'border-emerald-300 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-950/50'
            }
          >
            {togglingGlobalCycle ? (
              <Loader2 className="h-4 w-4 me-1 animate-spin" />
            ) : (
              <Clock className="h-4 w-4 me-1" />
            )}
            {globalCycle?.global_is_open
              ? isAr
                ? 'إغلاق دورة السحب (مفتوحة)'
                : 'Close Withdrawal Cycle (OPEN)'
              : isAr
                ? 'فتح دورة السحب (أيام 1–7)'
                : 'Open Withdrawal Cycle (Days 1–7)'}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setNewAgencyName('');
              setNewAgencyOwnerProfileId('');
              setNewAgencyType(AGENCY_TRACKS.AD_AGENCY);
              setNewAgencySpecialty('creators_ads');
              setNewAgencyCustomAdRate('');
              setShowCreateAgency(true);
            }}
            className="bg-amber-600 hover:bg-amber-700 text-white"
          >
            <Megaphone className="h-4 w-4 me-1" />
            {isAr ? 'إنشاء وكالة إعلان' : 'Create Ad Agency'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => openMergeModal({ mode: 'merge' })}
            className="border-purple-300 text-purple-800 hover:bg-purple-50 dark:border-purple-800 dark:text-purple-200 dark:hover:bg-purple-950/50"
          >
            <GitMerge className="h-4 w-4 me-1" />
            {isAr ? 'دمج الوكالات' : 'Merge Agencies'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              launchPartnerOfferModal({
                mode: 'new',
                partnerType: PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT,
              })
            }
            className="border-emerald-300 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-950/50"
          >
            <Send className="h-4 w-4 me-1" />
            {isAr ? 'إرسال نموذج إنشاء وكالة' : 'Send Creation Offer Form'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              launchPartnerOfferModal({
                mode: 'upgrade',
                partnerType: PARTNER_OFFER_TYPES.AD_AGENCY,
              })
            }
            className="border-purple-300 text-purple-800 hover:bg-purple-50 dark:border-purple-800 dark:text-purple-200 dark:hover:bg-purple-950/50"
          >
            <Layers className="h-4 w-4 me-1" />
            {isAr ? 'طلب ترقية / دمج' : 'Send Upgrade / Merge Form'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowCreateAgent(true)}
            className="text-purple-700 border-purple-200 hover:bg-purple-50 dark:text-purple-300 dark:border-purple-800 dark:hover:bg-purple-950/50"
          >
            <Plus className="h-4 w-4 me-1" />
            {t('phase6.admin.add_recharge_agent', { defaultValue: 'Add Recharge Agent' })}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setNewAgencyName('');
              setNewAgencyOwnerProfileId('');
              setNewAgencyType(AGENCY_TRACKS.CREATOR_MANAGEMENT);
              setNewAgencySpecialty('general');
              setNewAgencyCustomAdRate('');
              setShowCreateAgency(true);
            }}
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Plus className="h-4 w-4 me-1" />
            {t('phase6.admin.create_agency', { defaultValue: 'Create Agency' })}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={refreshActiveTab}
            className="dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4 me-1" />
            {t('phase6.admin.refresh', { defaultValue: 'Refresh' })}
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="flex flex-wrap h-auto gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
          <TabsTrigger value="agencies" className="gap-1.5">
            <Users className="w-4 h-4" />
            {t('phase6.admin.tab_agencies', { defaultValue: 'Families / Agencies' })} ({totalCount})
          </TabsTrigger>
          <TabsTrigger value="requests" className="gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            {t('phase6.admin.tab_family_requests', { defaultValue: 'Family Creation Requests' })}
            {pendingFamilyReqCount + submittedOffersCount > 0 ? (
              <span className="ms-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white leading-none">
                {pendingFamilyReqCount + submittedOffersCount}
              </span>
            ) : (
              <span>(0)</span>
            )}
          </TabsTrigger>
          <TabsTrigger value="recharge_agents" className="gap-1.5">
            <Store className="w-4 h-4" />
            {t('phase6.admin.tab_recharge_agents', { defaultValue: 'Recharge Agencies' })} ({rechargeAgents.length})
          </TabsTrigger>
          <TabsTrigger value="dual_track" className="gap-1.5">
            <TrendingUp className="w-4 h-4" />
            {t('s4.dualTrack.admin.tabDualTrack', { defaultValue: 'Growth, Commissions & Delegations' })}
          </TabsTrigger>
          <TabsTrigger value="divisions" className="gap-1.5">
            <Globe className="w-4 h-4" />
            {t('phase21.divisions.tabDivisions', { defaultValue: 'Regional Divisions' })}
          </TabsTrigger>
          <TabsTrigger value="offers" className="gap-1.5">
            <FileText className="w-4 h-4" />
            {isAr ? 'العروض ونماذج التوثيق' : 'Partner Offers & Forms'}
          </TabsTrigger>
          <TabsTrigger value="deposits" className="gap-1.5">
            <Landmark className="w-4 h-4" />
            {isAr ? 'التأمينات المالية' : 'Security Deposits'}
            {pendingDepositProofsCount > 0 && (
              <span className="ms-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white leading-none animate-pulse">
                {pendingDepositProofsCount}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: FAMILIES / AGENCIES */}
        <TabsContent value="agencies" className="space-y-4 mt-4">
          <div className="flex flex-col lg:flex-row gap-3">
            <form onSubmit={handleSearch} className="flex gap-2 flex-1">
              <Input
                placeholder={t('phase6.admin.search_agency_placeholder', { defaultValue: 'Search by agency name...' })}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
              />
              <Button type="submit" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-900">
                {[
                  { id: 'All', label: t('s4.dualTrack.admin.filterAllTracks', { defaultValue: 'All Tracks' }) },
                  {
                    id: AGENCY_TRACKS.CREATOR_MANAGEMENT,
                    label: t('s4.dualTrack.trackCreatorManagement', { defaultValue: 'Creator Management' }),
                  },
                  {
                    id: AGENCY_TRACKS.AD_AGENCY,
                    label: t('s4.dualTrack.trackAdvertisingAgency', { defaultValue: 'Advertising Agency' }),
                  },
                  {
                    id: AGENCY_TRACKS.HYBRID,
                    label: t('phase21.agencies.trackHybrid', { defaultValue: 'Hybrid' }),
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTrackFilter(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      trackFilter === opt.id
                        ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[160px] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                  <SelectItem value="All">{t('phase6.admin.filter_all', { defaultValue: 'All' })}</SelectItem>
                  <SelectItem value="Active">{t('phase6.admin.filter_active', { defaultValue: 'Active' })}</SelectItem>
                  <SelectItem value="Banned">{t('phase6.admin.filter_banned', { defaultValue: 'Banned' })}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {selectedAgencyOwners.size > 0 && (
            <div className="flex flex-wrap items-center gap-3 p-3 bg-indigo-50 border border-indigo-200 rounded-xl dark:bg-indigo-950/40 dark:border-indigo-800">
              <span className="text-sm font-semibold text-indigo-800 dark:text-indigo-200">
                {selectedAgencyOwners.size} {t('phase6.admin.selected', { defaultValue: 'selected' })}
              </span>
              <Input
                type="datetime-local"
                className="h-8 text-xs w-48 dark:bg-slate-900 dark:border-slate-700"
                value={batchCycleDeadline}
                onChange={(e) => setBatchCycleDeadline(e.target.value)}
                placeholder="Deadline (optional)"
              />
              <Button
                size="sm"
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                disabled={openingCycleForAll}
                onClick={handleOpenCycleForSelected}
              >
                {openingCycleForAll ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Opening...
                  </>
                ) : (
                  <>
                    <Unlock className="w-4 h-4" />
                    <span>Open Cycle for {selectedAgencyOwners.size}</span>
                  </>
                )}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelectedAgencyOwners(new Set())}>
                {t('phase6.admin.clear', { defaultValue: 'Clear' })}
              </Button>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-md overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="dark:border-slate-800">
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      className="accent-indigo-600"
                      checked={selectedAgencyOwners.size === agencies.length && agencies.length > 0}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedAgencyOwners(new Set(agencies.map((a) => a.owner_user_id).filter(Boolean)));
                        } else {
                          setSelectedAgencyOwners(new Set());
                        }
                      }}
                    />
                  </TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_name', { defaultValue: 'Name' })}</TableHead>
                  <TableHead className="text-start">{t('s4.dualTrack.admin.colTrack', { defaultValue: 'Track & Policy' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_owner', { defaultValue: 'Owner' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_members', { defaultValue: 'Members' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_status', { defaultValue: 'Status' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_created', { defaultValue: 'Created' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_cycle', { defaultValue: 'Cycle' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_actions', { defaultValue: 'Actions' })}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-8">
                      <Loader2 className="mx-auto animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : agencies.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center p-4 text-slate-500 dark:text-slate-400">
                      {t('phase6.admin.no_agencies', { defaultValue: 'No agencies found.' })}
                    </TableCell>
                  </TableRow>
                ) : (
                  agencies.map((agency) => {
                    const hasCustomRef = agency.custom_referral_rate_pct != null;
                    const hasCustomAd = agency.custom_ad_commission_pct != null;
                    return (
                      <TableRow
                        key={agency.id}
                        className={`dark:border-slate-800 ${!agency.is_active ? 'bg-red-50 dark:bg-rose-950/30' : ''}`}
                      >
                        <TableCell>
                          <input
                            type="checkbox"
                            className="accent-indigo-600 cursor-pointer"
                            checked={selectedAgencyOwners.has(agency.owner_user_id)}
                            onChange={() => toggleAgencySelection(agency.owner_user_id)}
                            disabled={!agency.owner_user_id}
                          />
                        </TableCell>
                        <TableCell className="font-medium text-slate-900 dark:text-slate-100">
                          <div>{agency.name || '—'}</div>
                          {agency.agency_code && (
                            <div className="text-[11px] font-mono text-slate-400" dir="ltr">
                              {agency.agency_code}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-1">
                              {renderTrackBadge(agency.agency_type)}
                              <Badge
                                variant="outline"
                                className="text-[10px] px-1.5 py-0 border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              >
                                {hasCreatorTrack(agency) && hasAdAgencyTrack(agency)
                                  ? t('phase21.agencies.capCreatorAd', { defaultValue: 'Creator + Ad' })
                                  : hasAdAgencyTrack(agency)
                                    ? t('phase21.agencies.capAd', { defaultValue: 'Ad' })
                                    : t('phase21.agencies.capCreator', { defaultValue: 'Creator' })}
                              </Badge>
                              {agency.specialty_tag && agency.specialty_tag !== 'general' && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] px-1.5 py-0 border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                                >
                                  {renderSpecialtyLabel(agency.specialty_tag)}
                                </Badge>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              {agency.referral_enabled === false ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  <Ban className="w-2.5 h-2.5" />
                                  {t('s4.dualTrack.admin.referralsDisabledBadge', {
                                    defaultValue: 'Referrals Off',
                                  })}
                                </span>
                              ) : (
                                <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-medium">
                                  {t('s4.dualTrack.admin.referralsActiveBadge', {
                                    defaultValue: 'Referrals On',
                                  })}
                                </span>
                              )}
                              {(hasCustomRef || hasCustomAd) && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] px-1.5 py-0 border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-200"
                                >
                                  {hasCustomRef ? `Ref ${agency.custom_referral_rate_pct}%` : ''}
                                  {hasCustomRef && hasCustomAd ? ' · ' : ''}
                                  {hasCustomAd ? `Ad ${agency.custom_ad_commission_pct}%` : ''}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {agency.owner?.name || 'Unknown'}
                            </p>
                            <p className="text-xs text-slate-400" dir="ltr">
                              #{agency.owner?.profile_id || '—'}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                          {agency.members_count ?? 0}
                        </TableCell>
                        <TableCell>
                          {agency.is_active ? (
                            <span className="text-xs font-bold text-green-600 bg-green-50 dark:bg-emerald-950/50 dark:text-emerald-300 px-2 py-1 rounded-full">
                              {t('phase6.admin.active', { defaultValue: 'Active' })}
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-red-600 bg-red-50 dark:bg-rose-950/50 dark:text-rose-300 px-2 py-1 rounded-full">
                              {t('phase6.admin.banned', { defaultValue: 'Banned' })}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                          {agency.created_at ? new Date(agency.created_at).toLocaleDateString() : '—'}
                        </TableCell>
                        <TableCell>
                          {openCycles[agency.owner_user_id] ? (
                            <div className="flex flex-col gap-1">
                              <span className="text-xs text-emerald-600 dark:text-emerald-300 font-semibold inline-flex items-center gap-1">
                                <Unlock className="w-3 h-3" />
                                <span>Open ({openCycles[agency.owner_user_id].locked_gems?.toLocaleString()}</span>
                                <Gem className="w-3 h-3" />
                                <span>)</span>
                              </span>
                              {openCycles[agency.owner_user_id].deadline ? (
                                <CycleCountdown deadline={openCycles[agency.owner_user_id].deadline} />
                              ) : (
                                <span className="text-xs text-gray-400">No deadline</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenManage(agency)}
                            className="dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {t('phase6.admin.manage', { defaultValue: 'Manage' })}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex items-center justify-between px-2">
            <span className="text-sm text-slate-500 dark:text-slate-400">
              Showing {totalCount === 0 ? 0 : Math.min(page * PAGE_SIZE + 1, totalCount)}-
              {Math.min((page + 1) * PAGE_SIZE, totalCount)} of {totalCount} agencies
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                Prev
              </Button>
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Page {page + 1} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={(page + 1) * PAGE_SIZE >= totalCount || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: FAMILY CREATION REQUESTS + SUBMITTED PARTNER ESTABLISHMENT APPLICATIONS */}
        <TabsContent value="requests" className="space-y-4 mt-4">
          {submittedPartnerOffers.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  {isAr
                    ? 'طلبات تأسيس الشركاء والإدارات الإقليمية (بانتظار الاعتماد)'
                    : 'Partner & Regional Division Establishment Applications (Pending HQ)'}
                  <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    {submittedPartnerOffers.length}
                  </span>
                </h2>
              </div>
              <div className="space-y-2.5">
                {submittedPartnerOffers.map((offer) => {
                  const docsCount = Array.isArray(offer.document_paths) ? offer.document_paths.length : 0;
                  const applicantName =
                    offer.recipient_profile?.name ||
                    offer.recipient_name ||
                    offer.applicant_data?.full_name ||
                    '—';
                  const applicantPid =
                    offer.applicant_data?.applicant_profile_id ||
                    offer.recipient_profile?.profile_id ||
                    offer.recipient_profile_id ||
                    '—';
                  return (
                    <div
                      key={offer.id}
                      className="bg-amber-50/70 dark:bg-amber-950/25 rounded-xl border border-amber-300 dark:border-amber-800/80 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <img
                          src={offer.recipient_profile?.avatar_url || DEFAULT_AVATAR}
                          alt={applicantName}
                          className="w-11 h-11 rounded-full object-cover border border-amber-300 dark:border-amber-700 shrink-0"
                          onError={(e) => {
                            e.currentTarget.src = DEFAULT_AVATAR;
                          }}
                        />
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {offer.applicant_data?.entity_name || '—'}
                            </span>
                            <PartnerTypeBadge partnerType={offer.partner_type} locale={i18n.language} short />
                            {offer.offer_mode === 'upgrade' && (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700 dark:bg-purple-950/60 dark:text-purple-200 gap-1"
                              >
                                <Layers className="w-3 h-3" />
                                {isAr ? 'ترقية / دمج' : 'Upgrade / Merge'}
                              </Badge>
                            )}
                            {offer.offer_mode === 'upgrade' && (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
                              >
                                {isAr ? 'بدون إعادة توثيق' : 'No KYC re-upload'}
                              </Badge>
                            )}
                            {offer.source_division?.name && (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200"
                              >
                                {isAr ? 'مرشّح من:' : 'Recruited by:'} {offer.source_division.name}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2 flex-wrap">
                            <span>
                              {applicantName} (<span dir="ltr">#{applicantPid}</span>)
                            </span>
                            <span>• {isAr ? 'المستندات' : 'Docs'}: {docsCount}</span>
                            {offer.submitted_at && (
                              <span>• {new Date(offer.submitted_at).toLocaleDateString()}</span>
                            )}
                          </p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 shrink-0"
                        onClick={() => setReviewingPartnerOffer(offer)}
                      >
                        <ShieldCheck className="w-4 h-4" />
                        {isAr ? 'مراجعة واعتماد' : 'Review & Approve'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {awaitingDepositOffers.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-sm font-bold text-violet-900 dark:text-violet-200 flex items-center gap-2">
                <Landmark className="w-4 h-4 text-violet-600" />
                {isAr
                  ? 'موافقات مبدئية بانتظار سداد التأمين المالي'
                  : 'Preliminarily Approved — Awaiting Security Deposit'}
                <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  {awaitingDepositOffers.length}
                </span>
              </h2>
              <div className="space-y-2">
                {awaitingDepositOffers.map((offer) => {
                  const dep = offer.security_deposit;
                  return (
                    <div
                      key={offer.id}
                      className="bg-violet-50/70 dark:bg-violet-950/25 rounded-xl border border-violet-300 dark:border-violet-800/80 p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {offer.applicant_data?.entity_name || offer.recipient_name || '—'}
                          </span>
                          <PartnerTypeBadge partnerType={offer.partner_type} locale={i18n.language} short />
                          <Badge variant="outline" className="text-[10px] border-violet-400 bg-white dark:bg-slate-900">
                            {dep?.status === 'proof_submitted'
                              ? isAr
                                ? 'تم رفع إيصال بنكي'
                                : 'Bank Receipt Uploaded'
                              : isAr
                                ? 'بانتظار السداد'
                                : 'Awaiting Payment'}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300" dir="ltr">
                          ${Number(dep?.net_deposit_usd || 0).toFixed(2)} USD · {dep?.reference_code || '—'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setReviewingPartnerOffer(offer)}
                        className="border-violet-400 text-violet-900 hover:bg-violet-100 dark:text-violet-200 gap-1.5"
                      >
                        <Landmark className="w-3.5 h-3.5" />
                        {isAr ? 'إدارة / إعفاء التأمين' : 'Manage / Waive Deposit'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {loadingRequests ? (
            <div className="py-16 flex justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
            </div>
          ) : familyRequests.length === 0 && submittedPartnerOffers.length === 0 && awaitingDepositOffers.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {t('phase6.admin.family_req_empty', { defaultValue: 'No family creation requests yet.' })}
            </div>
          ) : (
            <div className="space-y-3">
              {familyRequests.map((req) => (
                <div
                  key={req.id}
                  className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <img
                        src={req.requester?.avatar_url || DEFAULT_AVATAR}
                        alt={req.requester?.name || 'Requester'}
                        className="w-11 h-11 rounded-full object-cover border dark:border-slate-700 shrink-0"
                        onError={(e) => {
                          e.currentTarget.src = DEFAULT_AVATAR;
                        }}
                      />
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 dark:text-slate-100">{req.proposed_name}</span>
                          {renderTrackBadge(req.agency_type, { fullService: true })}
                          <Badge variant="outline" className={STATUS_BADGE[req.status] || ''}>
                            {req.status}
                          </Badge>
                          <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                            {t('phase6.admin.escrow_label', { defaultValue: 'Escrow' })}: {Number(req.fee_coins || 0).toLocaleString()} Coins ({req.escrow_status})
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                          <span>
                            {t('phase6.admin.requester', { defaultValue: 'Requester' })}: {req.requester?.name || '—'} (#{req.requester?.profile_id || '—'})
                          </span>
                          <VerifiedCheckBadge verified={req.requester?.verified} size="sm" />
                          <span>• {t('phase6.admin.country', { defaultValue: 'Country' })}: {req.country_code || '—'}</span>
                        </p>
                        {req.description && <p className="text-xs text-slate-700 dark:text-slate-300">{req.description}</p>}
                        {req.admin_note && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 rounded px-2.5 py-1 inline-block">
                            {t('phase6.admin.reviewer_note', { defaultValue: 'Note' })}: {req.admin_note}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {req.status === 'pending' && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t dark:border-slate-800">
                      <Input
                        placeholder={t('phase6.admin.family_note_placeholder', { defaultValue: 'Admin note or rejection reason (required on reject)...' })}
                        value={requestNotesById[req.id] || ''}
                        onChange={(e) => setRequestNotesById((p) => ({ ...p, [req.id]: e.target.value }))}
                        className="flex-1 dark:bg-slate-950 dark:border-slate-700"
                      />
                      <Button
                        size="sm"
                        disabled={Boolean(reviewingReqKey)}
                        onClick={() => handleReviewFamilyRequest(req, 'approved')}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {t('phase6.admin.approve_create_family', { defaultValue: 'Approve & Create Family' })}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={Boolean(reviewingReqKey)}
                        onClick={() => handleReviewFamilyRequest(req, 'rejected')}
                        className="gap-1.5"
                      >
                        <XCircle className="w-4 h-4" />
                        {t('phase6.admin.reject_refund', { defaultValue: 'Reject & 100% Refund' })}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: RECHARGE AGENCIES */}
        <TabsContent value="recharge_agents" className="space-y-4 mt-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <Input
                value={agentSearch}
                onChange={(e) => setAgentSearch(e.target.value)}
                placeholder={t('phase6.admin.search_recharge_placeholder', {
                  defaultValue: 'Search recharge agent, owner name, #ID, or country...',
                })}
                className="ps-9 dark:bg-slate-900 dark:border-slate-700"
              />
            </div>

            <Button
              size="sm"
              onClick={() => setShowCreateAgent(true)}
              className="bg-purple-600 hover:bg-purple-700 text-white"
            >
              <Plus className="w-4 h-4 me-1" />
              {t('phase6.admin.add_recharge_agent', { defaultValue: 'Add Recharge Agent' })}
            </Button>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-md overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="dark:border-slate-800">
                  <TableHead className="text-start">{t('phase6.admin.col_agent', { defaultValue: 'Agent' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_owner', { defaultValue: 'Owner' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_country', { defaultValue: 'Country' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_contact', { defaultValue: 'Contact Info' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_coins', { defaultValue: 'Available / Held' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_splits', { defaultValue: 'Pending Splits' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_status', { defaultValue: 'Status & Availability' })}</TableHead>
                  <TableHead className="text-start">{t('phase6.admin.col_actions', { defaultValue: 'Actions' })}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loadingAgents ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8">
                      <Loader2 className="mx-auto animate-spin text-purple-600" />
                    </TableCell>
                  </TableRow>
                ) : filteredRechargeAgents.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center p-6 text-slate-500 dark:text-slate-400">
                      {t('phase6.admin.no_recharge_agents', { defaultValue: 'No recharge agents found.' })}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRechargeAgents.map((ag) => (
                    <TableRow key={ag.id} className={`dark:border-slate-800 ${!ag.is_active ? 'bg-slate-50 dark:bg-slate-950/60 opacity-80' : ''}`}>
                      <TableCell className="font-semibold text-slate-900 dark:text-slate-100">
                        <div>{ag.name}</div>
                        {ag.division_name && (
                          <div className="mt-1">
                            <Badge
                              variant="outline"
                              className="text-[10px] gap-1 border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                            >
                              <Globe className="w-2.5 h-2.5" />
                              {ag.division_name}
                            </Badge>
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <img
                            src={ag.avatar_url || DEFAULT_AVATAR}
                            alt={ag.owner_name || ag.name}
                            className="w-8 h-8 rounded-full object-cover border dark:border-slate-700 shrink-0"
                            onError={(e) => {
                              e.currentTarget.src = DEFAULT_AVATAR;
                            }}
                          />
                          <div className="text-xs">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{ag.owner_name || '—'}</div>
                            <div className="text-slate-400" dir="ltr">#{ag.profile_id || '—'}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-700 dark:text-slate-300">{ag.country_code || '—'}</TableCell>
                      <TableCell className="text-xs text-slate-600 dark:text-slate-400 max-w-[180px] truncate">{ag.contact_info || '—'}</TableCell>
                      <TableCell>
                        <div className="text-sm font-bold text-amber-700 dark:text-amber-300">
                          {Number(ag.available_coins || 0).toLocaleString()}
                        </div>
                        <div className="text-[11px] text-sky-700 dark:text-sky-300 font-medium">
                          {t('phase21.agencies.escrowHeldCoins', {
                            defaultValue: 'Escrow Held: {{coins}}',
                            coins: Number(ag.active_escrow_held_coins || 0).toLocaleString(),
                          })}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-slate-700 dark:text-slate-300">{ag.pending_splits_count ?? 0}</TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1 items-start">
                          <Badge
                            variant="outline"
                            className={
                              ag.is_active
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                            }
                          >
                            {ag.is_active
                              ? t('phase6.admin.active', { defaultValue: 'Active' })
                              : t('phase6.admin.inactive', { defaultValue: 'Inactive' })}
                          </Badge>
                          {renderAgentAvailabilityBadge(ag.availability_status)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <Button variant="outline" size="sm" onClick={() => openEditAgentDialog(ag)}>
                            <Edit3 className="w-3.5 h-3.5 me-1" />
                            {t('phase6.admin.edit', { defaultValue: 'Edit' })}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="border-amber-200 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/50"
                            onClick={() => {
                              setCoinAgent(ag);
                              setCoinMode('add');
                              setCoinAmount('');
                              setCoinReason('');
                            }}
                          >
                            <Coins className="w-3.5 h-3.5 me-1" />
                            Coins +/-
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* TAB 4: DUAL-TRACK GROWTH, COMMISSIONS & DELEGATIONS */}
        <TabsContent value="dual_track" className="mt-4">
          <AdminDualTrackPanel
            refreshSignal={dualTrackRefreshKey}
            onConfigSaved={() => fetchAgencies(page)}
          />
        </TabsContent>

        {/* TAB 5: REGIONAL DIVISIONS */}
        <TabsContent value="divisions" className="mt-4">
          <AdminRegionalDivisionsPanel
            agencies={agencies}
            rechargeAgents={rechargeAgents}
            onChanged={() => {
              fetchAgencies(page);
              fetchRechargeAgents();
            }}
          />
        </TabsContent>

        {/* TAB 6: PARTNER POLICIES, OFFERS & APPLICATIONS */}
        <TabsContent value="offers" className="mt-4">
          <AdminPartnerOffersPanel
            refreshSignal={offersRefreshKey}
            launchRequest={offerLaunchRequest}
            onLaunchRequestHandled={() => setOfferLaunchRequest(null)}
            onEntityProvisioned={() => {
              fetchAgencies(0);
              fetchRechargeAgents();
              fetchSubmittedPartnerOffers();
              setDepositsRefreshKey((k) => k + 1);
              setDualTrackRefreshKey((k) => k + 1);
              window.dispatchEvent(new CustomEvent('famo-admin-agencies-badge-refresh'));
            }}
          />
        </TabsContent>

        {/* TAB 7: REFUNDABLE PARTNER SECURITY DEPOSITS LEDGER */}
        <TabsContent value="deposits" className="mt-4">
          <AdminSecurityDepositsPanel
            refreshSignal={depositsRefreshKey}
            onCountChange={(pendingProofs) => setPendingDepositProofsCount(pendingProofs)}
            onEntityProvisioned={() => {
              fetchAgencies(0);
              fetchRechargeAgents();
              fetchSubmittedPartnerOffers();
              setOffersRefreshKey((k) => k + 1);
              setDualTrackRefreshKey((k) => k + 1);
              window.dispatchEvent(new CustomEvent('famo-admin-agencies-badge-refresh'));
            }}
          />
        </TabsContent>
      </Tabs>

      <PartnerOfferReviewDialog
        offer={reviewingPartnerOffer}
        open={Boolean(reviewingPartnerOffer)}
        onClose={() => setReviewingPartnerOffer(null)}
        onReviewed={async ({ decision, result }) => {
          await fetchSubmittedPartnerOffers();
          setOffersRefreshKey((k) => k + 1);
          setDepositsRefreshKey((k) => k + 1);
          window.dispatchEvent(new CustomEvent('famo-admin-agencies-badge-refresh'));
          if (decision === 'approved' && !result?.awaiting_deposit) {
            fetchAgencies(0);
            fetchRechargeAgents();
            setDualTrackRefreshKey((k) => k + 1);
          }
        }}
      />

      {/* Create Agency Dialog */}
      <Dialog open={showCreateAgency} onOpenChange={setShowCreateAgency}>
        <DialogContent className="max-w-lg dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>{t('phase6.admin.create_agency_modal', { defaultValue: 'Create New Agency' })}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>{t('s4.dualTrack.admin.agencyTrackLabel', { defaultValue: 'Agency Track' })}</Label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={creatingAgency}
                  onClick={() => setNewAgencyType(AGENCY_TRACKS.CREATOR_MANAGEMENT)}
                  className={`rounded-xl border p-3 text-start transition ${
                    newAgencyType === AGENCY_TRACKS.CREATOR_MANAGEMENT
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-900 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    {t('s4.dualTrack.trackCreatorManagement', { defaultValue: 'Creator Management' })}
                  </div>
                  <p className="text-[11px] opacity-80 mt-1">
                    {t('s4.dualTrack.admin.trackCreatorShort', {
                      defaultValue: 'Hosts, families & referrals',
                    })}
                  </p>
                </button>
                <button
                  type="button"
                  disabled={creatingAgency}
                  onClick={() => setNewAgencyType(AGENCY_TRACKS.AD_AGENCY)}
                  className={`rounded-xl border p-3 text-start transition ${
                    newAgencyType === AGENCY_TRACKS.AD_AGENCY
                      ? 'border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Megaphone className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    {t('s4.dualTrack.trackAdvertisingAgency', { defaultValue: 'Advertising Agency' })}
                  </div>
                  <p className="text-[11px] opacity-80 mt-1">
                    {t('s4.dualTrack.admin.trackAdShort', {
                      defaultValue: 'Client delegations & ad cards',
                    })}
                  </p>
                </button>
                <button
                  type="button"
                  disabled={creatingAgency}
                  onClick={() => setNewAgencyType(AGENCY_TRACKS.HYBRID)}
                  className={`rounded-xl border p-3 text-start transition ${
                    newAgencyType === AGENCY_TRACKS.HYBRID
                      ? 'border-purple-500 bg-purple-50 text-purple-900 dark:border-purple-500 dark:bg-purple-950/60 dark:text-purple-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Layers className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                    {t('phase21.agencies.trackHybrid', { defaultValue: 'Hybrid (Creator + Ad)' })}
                  </div>
                  <p className="text-[11px] opacity-80 mt-1">
                    {t('phase21.agencies.trackHybridShort', {
                      defaultValue: 'Creators, ads & sponsorships',
                    })}
                  </p>
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t('phase6.admin.agency_name', { defaultValue: 'Agency Name' })}</Label>
              <Input
                value={newAgencyName}
                onChange={(e) => setNewAgencyName(e.target.value)}
                placeholder="Agency name..."
                disabled={creatingAgency}
                className="dark:bg-slate-950 dark:border-slate-700"
              />
            </div>
            <AdminUserLookupField
              label={t('phase6.admin.owner_profile_id', { defaultValue: 'Owner Name or Profile #ID' })}
              valueUser={null}
              disabled={creatingAgency}
              onSelect={(u) => {
                if (u?.profile_id) setNewAgencyOwnerProfileId(String(u.profile_id));
              }}
            />
            <div className="space-y-2">
              <Label>{t('phase6.admin.owner_profile_id', { defaultValue: 'Owner Profile ID' })}</Label>
              <Input
                type="number"
                value={newAgencyOwnerProfileId}
                onChange={(e) => setNewAgencyOwnerProfileId(e.target.value)}
                placeholder="e.g. 200163"
                disabled={creatingAgency}
                className="dark:bg-slate-950 dark:border-slate-700"
              />
            </div>
            {(newAgencyType === AGENCY_TRACKS.AD_AGENCY || newAgencyType === AGENCY_TRACKS.HYBRID) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    {t('phase21.agencies.specialtyTagLabel', { defaultValue: 'Agency Specialty' })}
                  </Label>
                  <Select value={newAgencySpecialty} onValueChange={setNewAgencySpecialty} disabled={creatingAgency}>
                    <SelectTrigger className="dark:bg-slate-950 dark:border-slate-700">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                      <SelectItem value="creators_ads">{renderSpecialtyLabel('creators_ads')}</SelectItem>
                      <SelectItem value="general">{renderSpecialtyLabel('general')}</SelectItem>
                      <SelectItem value="live_broadcast">{renderSpecialtyLabel('live_broadcast')}</SelectItem>
                      <SelectItem value="voice_rooms">{renderSpecialtyLabel('voice_rooms')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    {isAr ? 'عمولة إعلانات مخصصة % (اختياري)' : 'Custom Ad Commission % (optional)'}
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    max={15}
                    step="0.5"
                    value={newAgencyCustomAdRate}
                    onChange={(e) => setNewAgencyCustomAdRate(e.target.value)}
                    placeholder={isAr ? 'الافتراضي للمنصة' : 'Platform default'}
                    disabled={creatingAgency}
                    className="dark:bg-slate-950 dark:border-slate-700"
                  />
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowCreateAgency(false)} disabled={creatingAgency}>
              {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button onClick={handleCreateAgency} disabled={creatingAgency} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              {creatingAgency ? <Loader2 className="w-4 h-4 animate-spin" /> : t('phase6.admin.create_agency', { defaultValue: 'Create Agency' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Recharge Agent Dialog */}
      <Dialog open={showCreateAgent} onOpenChange={setShowCreateAgent}>
        <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>{t('phase6.admin.add_recharge_agent', { defaultValue: 'Add Recharge Agent' })}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <AdminUserLookupField
              label={t('phase7.user_lookup.label', { defaultValue: 'Find User (Name or #ID)' })}
              valueUser={null}
              disabled={creatingAgent}
              onSelect={(u) => {
                if (u?.profile_id) {
                  setNewAgentProfileId(String(u.profile_id));
                  if (!newAgentName.trim() && u.name) setNewAgentName(u.name);
                }
              }}
            />
            <div className="space-y-2">
              <Label>{t('phase6.admin.agent_name', { defaultValue: 'Agent Name' })}</Label>
              <Input
                value={newAgentName}
                onChange={(e) => setNewAgentName(e.target.value)}
                placeholder="Agent name..."
                disabled={creatingAgent}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('phase6.admin.profile_id', { defaultValue: 'Profile ID' })}</Label>
              <Input
                type="number"
                value={newAgentProfileId}
                onChange={(e) => setNewAgentProfileId(e.target.value)}
                placeholder="e.g. 200150"
                disabled={creatingAgent}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <CountrySelect
                  label={t('phase6.admin.country', { defaultValue: 'Country' })}
                  value={newAgentCountry}
                  onChange={(c) => setNewAgentCountry(c || 'SA')}
                  disabled={creatingAgent}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t('phase6.admin.contact_info', { defaultValue: 'Contact Info' })}</Label>
                <Input
                  value={newAgentContact}
                  onChange={(e) => setNewAgentContact(e.target.value)}
                  placeholder="WhatsApp / Phone..."
                  disabled={creatingAgent}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowCreateAgent(false)} disabled={creatingAgent}>
              {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button onClick={handleCreateRechargeAgent} disabled={creatingAgent} className="bg-purple-600 hover:bg-purple-700 text-white">
              {creatingAgent ? <Loader2 className="w-4 h-4 animate-spin" /> : t('phase6.admin.add_agent_btn', { defaultValue: 'Add Agent' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Recharge Agent Dialog */}
      <Dialog open={Boolean(editAgent)} onOpenChange={(o) => !o && setEditAgent(null)}>
        <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>{t('phase6.admin.edit_recharge_agent', { defaultValue: 'Edit Recharge Agent' })}</DialogTitle>
            <DialogDescription className="dark:text-slate-400">
              {editAgent?.owner_name || editAgent?.name} (#{editAgent?.profile_id || '—'})
            </DialogDescription>
          </DialogHeader>
          {editAgent && editAgent.is_active !== false && editAgent.profile_id && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-purple-200 bg-purple-50/70 dark:border-purple-800/80 dark:bg-purple-950/30 p-2.5">
              <div className="text-[11px] font-medium text-purple-900 dark:text-purple-200">
                {isAr
                  ? 'إرسال عرض إضافة عائلة أو وكالة إعلان لهذا الوكيل مباشرة بدون البحث عن #ID.'
                  : 'Send a merge/upgrade offer directly to this agent without looking up #ID.'}
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  launchPartnerOfferModal({
                    mode: 'upgrade',
                    partnerType: PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT,
                    prefillUser: {
                      id: editAgent.user_id || editAgent.owner_user_id || null,
                      profile_id: editAgent.profile_id,
                      name: editAgent.owner_name || editAgent.name || 'Agent',
                      avatar_url: editAgent.avatar_url || null,
                      verified: false,
                    },
                  })
                }
                className="h-7 text-xs bg-purple-600 hover:bg-purple-700 text-white gap-1 shrink-0"
              >
                <Layers className="w-3 h-3" />
                {isAr
                  ? 'إرسال طلب ترقية / دمج (إضافة عائلة / وكالة إعلان)'
                  : 'Send Upgrade / Merge Request (Add Family / Ad Agency)'}
              </Button>
            </div>
          )}
          <form onSubmit={handleSaveAgentEdit} className="space-y-4 py-1 text-xs">
            <div className="space-y-1">
              <Label>{t('phase6.admin.agent_name', { defaultValue: 'Agent Name' })}</Label>
              <Input
                value={editAgentForm.name}
                onChange={(e) => setEditAgentForm((p) => ({ ...p, name: e.target.value }))}
                required
              />
            </div>
            <div>
              <CountrySelect
                label={t('phase6.admin.country', { defaultValue: 'Country' })}
                value={editAgentForm.country_code}
                onChange={(c) => setEditAgentForm((p) => ({ ...p, country_code: c || 'SA' }))}
              />
            </div>
            <div className="space-y-1">
              <Label>{t('phase6.admin.contact_info', { defaultValue: 'Contact Info' })}</Label>
              <Input
                value={editAgentForm.contact_info}
                onChange={(e) => setEditAgentForm((p) => ({ ...p, contact_info: e.target.value }))}
              />
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={editAgentForm.is_active}
                onChange={(e) => setEditAgentForm((p) => ({ ...p, is_active: e.target.checked }))}
              />
              {t('phase6.admin.agent_active_toggle', { defaultValue: 'Active (Visible for Recharge & Withdrawals)' })}
            </label>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setEditAgent(null)} disabled={savingAgent}>
                {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
              </Button>
              <Button type="submit" disabled={savingAgent}>
                {savingAgent ? <Loader2 className="w-4 h-4 me-1 animate-spin" /> : null}
                {t('phase6.admin.save_changes', { defaultValue: 'Save Changes' })}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Adjust Recharge Agent Coins Dialog */}
      <Dialog open={Boolean(coinAgent)} onOpenChange={(o) => !o && setCoinAgent(null)}>
        <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>{t('phase6.admin.adjust_agent_coins', { defaultValue: 'Top-Up or Deduct Agent Coins' })}</DialogTitle>
            <DialogDescription className="dark:text-slate-400">
              {coinAgent?.name} (#{coinAgent?.profile_id || '—'}) • Current Balance:{' '}
              {Number(coinAgent?.available_coins || 0).toLocaleString()} Coins
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAdjustAgentCoins} className="space-y-4 py-1 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={coinMode === 'add' ? 'default' : 'outline'}
                onClick={() => setCoinMode('add')}
                className={coinMode === 'add' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}
              >
                + {t('phase6.admin.top_up_coins', { defaultValue: 'Top Up Coins' })}
              </Button>
              <Button
                type="button"
                variant={coinMode === 'deduct' ? 'destructive' : 'outline'}
                onClick={() => setCoinMode('deduct')}
              >
                - {t('phase6.admin.deduct_coins', { defaultValue: 'Deduct Coins' })}
              </Button>
            </div>
            <div className="space-y-1">
              <Label>{t('phase6.admin.coin_amount', { defaultValue: 'Coin Amount' })}</Label>
              <Input
                type="number"
                min={1}
                value={coinAmount}
                onChange={(e) => setCoinAmount(e.target.value)}
                placeholder="e.g. 50000"
                required
              />
            </div>
            <div className="space-y-1">
              <Label>{t('phase6.admin.reason_note', { defaultValue: 'Reason / Audit Note' })}</Label>
              <Input
                value={coinReason}
                onChange={(e) => setCoinReason(e.target.value)}
                placeholder={coinMode === 'add' ? 'Agent package purchase...' : 'Manual balance adjustment...'}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCoinAgent(null)} disabled={submittingCoins}>
                {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
              </Button>
              <Button type="submit" disabled={submittingCoins}>
                {submittingCoins ? <Loader2 className="w-4 h-4 me-1 animate-spin" /> : null}
                {coinMode === 'add'
                  ? t('phase6.admin.confirm_top_up', { defaultValue: 'Confirm Top-Up' })
                  : t('phase6.admin.confirm_deduct', { defaultValue: 'Confirm Deduction' })}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manage Agency Dialog */}
      <Dialog open={!!managingAgency} onOpenChange={(open) => !open && setManagingAgency(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>{t('phase6.admin.manage_agency_modal', { defaultValue: 'Manage Agency' })}</DialogTitle>
          </DialogHeader>

          {managingAgency && (
            <div className="space-y-6 py-1">
              <div className="rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-sm text-slate-700 dark:text-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold">Agency:</span> {managingAgency.name}
                  {renderTrackBadge(managingAgency.agency_type)}
                </div>
                {managingAgency.is_active && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {normalizeAgencyTrack(managingAgency.agency_type) !== AGENCY_TRACKS.HYBRID && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={merging || updating}
                        onClick={() => handleQuickUpgradeToHybrid(managingAgency.id)}
                        className="h-7 text-xs border-purple-300 text-purple-800 hover:bg-purple-50 dark:border-purple-800 dark:text-purple-200 gap-1"
                      >
                        <Layers className="w-3 h-3" />
                        {isAr ? 'ترقية لوكالة شاملة' : 'Upgrade to Full-Service'}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openMergeModal({ sourceId: managingAgency.id, mode: 'merge' })}
                      className="h-7 text-xs border-indigo-300 text-indigo-800 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-200 gap-1"
                    >
                      <GitMerge className="w-3 h-3" />
                      {isAr ? 'دمج مع وكالة أخرى' : 'Merge with Agency'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        merging ||
                        updating ||
                        (!managingAgency.owner?.profile_id && !managingAgency.owner_user_id)
                      }
                      onClick={() => {
                        const track = normalizeAgencyTrack(managingAgency.agency_type);
                        const suggestedType =
                          track === AGENCY_TRACKS.CREATOR_MANAGEMENT
                            ? PARTNER_OFFER_TYPES.AD_AGENCY
                            : track === AGENCY_TRACKS.AD_AGENCY
                              ? PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT
                              : PARTNER_OFFER_TYPES.RECHARGE_AGENT;
                        launchPartnerOfferModal({
                          mode: 'upgrade',
                          partnerType: suggestedType,
                          prefillUser: {
                            id: managingAgency.owner_user_id || managingAgency.owner?.id || null,
                            profile_id: managingAgency.owner?.profile_id || null,
                            name: managingAgency.owner?.name || managingAgency.name || 'Partner',
                            avatar_url: managingAgency.owner?.avatar_url || null,
                            verified: Boolean(managingAgency.owner?.verified),
                          },
                        });
                      }}
                      className="h-7 text-xs bg-purple-600 hover:bg-purple-700 text-white gap-1"
                    >
                      <Send className="w-3 h-3" />
                      {isAr ? 'إرسال طلب ترقية / دمج للشريك' : 'Send Upgrade / Merge Request'}
                    </Button>
                  </div>
                )}
              </div>

              <div className="space-y-3 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                <h3 className="font-semibold">1. Change Name</h3>
                <div className="flex gap-2">
                  <Input
                    value={newAgencyName}
                    onChange={(e) => setNewAgencyName(e.target.value)}
                    placeholder="Agency name"
                    disabled={updating}
                    className="dark:bg-slate-950 dark:border-slate-700"
                  />
                  <Button onClick={handleSaveName} disabled={updating || !newAgencyName.trim()}>
                    {updating ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
                  </Button>
                </div>
              </div>

              {/* 2. Track & Commission Override */}
              <div className="space-y-4 border border-indigo-200/80 bg-indigo-50/30 dark:border-indigo-900/70 dark:bg-indigo-950/20 rounded-lg p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
                    <Sliders className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    {t('s4.dualTrack.admin.trackOverrideTitle', {
                      defaultValue: '2. Track & Commission Override',
                    })}
                  </h3>
                  <Badge variant="outline" className="text-[10px] dark:border-slate-700 dark:text-slate-300">
                    <Building2 className="w-3 h-3 me-1" />
                    {managingAgency.agency_code || '—'}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      {t('s4.dualTrack.admin.agencyTrackLabel', { defaultValue: 'Agency Track' })}
                    </Label>
                    <Select value={editTrackType} onValueChange={setEditTrackType} disabled={savingTrackOverride}>
                      <SelectTrigger className="bg-white dark:bg-slate-950 dark:border-slate-700">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                        <SelectItem value={AGENCY_TRACKS.CREATOR_MANAGEMENT}>
                          {t('s4.dualTrack.trackCreatorManagement', { defaultValue: 'Creator Management' })}
                        </SelectItem>
                        <SelectItem value={AGENCY_TRACKS.AD_AGENCY}>
                          {t('s4.dualTrack.trackAdvertisingAgency', { defaultValue: 'Advertising Agency' })}
                        </SelectItem>
                        <SelectItem value={AGENCY_TRACKS.HYBRID}>
                          {t('phase21.agencies.trackHybrid', { defaultValue: 'Hybrid (Creator + Ad)' })}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      {t('phase21.agencies.specialtyTagLabel', { defaultValue: 'Agency Specialty' })}
                    </Label>
                    <Select value={editSpecialtyTag} onValueChange={setEditSpecialtyTag} disabled={savingTrackOverride}>
                      <SelectTrigger className="bg-white dark:bg-slate-950 dark:border-slate-700">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                        <SelectItem value="general">
                          {t('phase21.agencies.specialtyGeneral', { defaultValue: 'General' })}
                        </SelectItem>
                        <SelectItem value="live_broadcast">
                          {t('phase21.agencies.specialtyLiveBroadcast', { defaultValue: 'Live Broadcast' })}
                        </SelectItem>
                        <SelectItem value="voice_rooms">
                          {t('phase21.agencies.specialtyVoiceRooms', { defaultValue: 'Voice Rooms' })}
                        </SelectItem>
                        <SelectItem value="creators_ads">
                          {t('phase21.agencies.specialtyCreatorsAds', { defaultValue: 'Creators & Ads' })}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                    <div className="space-y-0.5">
                      <Label className="text-xs font-semibold">
                        {t('s4.dualTrack.admin.referralEnabledToggle', {
                          defaultValue: 'Referral Attribution Enabled',
                        })}
                      </Label>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t('s4.dualTrack.admin.referralEnabledHint', {
                          defaultValue: 'Allow this agency to earn referral commissions.',
                        })}
                      </p>
                    </div>
                    <Switch
                      checked={editReferralEnabled}
                      onCheckedChange={setEditReferralEnabled}
                      disabled={savingTrackOverride}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      {t('s4.dualTrack.admin.customReferralRateLabel', {
                        defaultValue: 'Custom Referral Rate % (0–15, blank = default)',
                      })}
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      max={15}
                      step="0.5"
                      value={editCustomReferralRate}
                      onChange={(e) => setEditCustomReferralRate(e.target.value)}
                      placeholder={t('s4.dualTrack.admin.platformDefaultPlaceholder', {
                        defaultValue: 'Platform default',
                      })}
                      disabled={savingTrackOverride}
                      className="bg-white dark:bg-slate-950 dark:border-slate-700"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      {t('s4.dualTrack.admin.customAdRateLabel', {
                        defaultValue: 'Custom Ad Commission % (0–15, blank = default)',
                      })}
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      max={15}
                      step="0.5"
                      value={editCustomAdRate}
                      onChange={(e) => setEditCustomAdRate(e.target.value)}
                      placeholder={t('s4.dualTrack.admin.platformDefaultPlaceholder', {
                        defaultValue: 'Platform default',
                      })}
                      disabled={savingTrackOverride}
                      className="bg-white dark:bg-slate-950 dark:border-slate-700"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveTrackOverride}
                    disabled={savingTrackOverride || updating}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                  >
                    {savingTrackOverride ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    {t('s4.dualTrack.admin.saveTrackOverrideBtn', {
                      defaultValue: 'Save Track & Rates',
                    })}
                  </Button>
                </div>
              </div>

              <div className="space-y-3 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                <h3 className="font-semibold">3. Change Owner</h3>
                <div className="text-sm text-slate-500 dark:text-slate-400">
                  Current owner: {managingAgency.owner?.name || 'Unknown'} (#{managingAgency.owner?.profile_id || '—'})
                </div>
                <AdminUserLookupField
                  label={t('phase7.user_lookup.label', { defaultValue: 'Search New Owner (Name or #ID)' })}
                  valueUser={null}
                  disabled={updating}
                  onSelect={(u) => {
                    if (u?.profile_id) setNewOwnerProfileId(String(u.profile_id));
                  }}
                />
                <div className="flex gap-2">
                  <Input
                    value={newOwnerProfileId}
                    onChange={(e) => setNewOwnerProfileId(e.target.value)}
                    placeholder="Enter new owner profile #ID"
                    disabled={updating}
                    className="dark:bg-slate-950 dark:border-slate-700"
                  />
                  <Button onClick={handleChangeOwner} disabled={updating || !newOwnerProfileId.trim() || !isManager}>
                    Change Owner
                  </Button>
                </div>
                {!isManager && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">Only manager can change agency owner.</p>
                )}
              </div>

              <div className="space-y-3 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                <h3 className="font-semibold">4. Ban / Unban Agency</h3>
                {managingAgency.is_active ? (
                  <>
                    <Label>Ban Reason</Label>
                    <Textarea
                      value={banReason}
                      onChange={(e) => setBanReason(e.target.value)}
                      placeholder="Why are you banning this agency?"
                      disabled={updating}
                      maxLength={500}
                      className="dark:bg-slate-950 dark:border-slate-700"
                    />
                    <Button
                      variant="outline"
                      className="text-red-600 border-red-200 hover:bg-red-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/50"
                      onClick={handleBanAgency}
                      disabled={updating || !banReason.trim() || !isManager}
                    >
                      Ban Agency
                    </Button>
                    {!isManager && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">Only manager can ban agencies.</p>
                    )}
                  </>
                ) : (
                  <Button onClick={handleUnbanAgency} disabled={updating || !isManager}>
                    Unban Agency
                  </Button>
                )}
              </div>

              <div className="space-y-3 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                <h3 className="font-semibold">5. Members</h3>

                {loadingMembers ? (
                  <div className="py-6 text-center">
                    <Loader2 className="mx-auto animate-spin" />
                  </div>
                ) : members.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">No active members found.</p>
                ) : (
                  <div className="space-y-2">
                    {members.map((m) => (
                      <div key={m.user_id} className="flex items-center gap-3 border border-slate-200 dark:border-slate-800 dark:bg-slate-950/60 rounded-lg p-3">
                        <img
                          src={m.avatar_url || DEFAULT_AVATAR}
                          alt={m.name || 'member'}
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = DEFAULT_AVATAR;
                          }}
                          className="w-10 h-10 rounded-full object-cover bg-slate-100 dark:bg-slate-800"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm text-slate-900 dark:text-slate-100 truncate">{m.name || 'Unknown'}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400" dir="ltr">#{m.profile_id || '—'}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Joined: {m.joined_at ? new Date(m.joined_at).toLocaleDateString() : '—'}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Withdrawal: {m.withdrawal_method || '—'}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-red-600 border-red-200 hover:bg-red-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/50"
                          onClick={() => handleRemoveMember(m.user_id)}
                          disabled={updating || m.role === 'owner'}
                          title={m.role === 'owner' ? 'Owner cannot be removed' : 'Remove from agency'}
                        >
                          Remove from agency
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setManagingAgency(null)} disabled={updating}>
              {t('phase6.admin.close', { defaultValue: 'Close' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Merge Agencies / Upgrade to Hybrid Dialog */}
      <Dialog open={showMergeModal} onOpenChange={(o) => !merging && setShowMergeModal(o)}>
        <DialogContent className="max-w-xl dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GitMerge className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              {isAr ? 'دمج الوكالات والترقية لوكالة شاملة' : 'Merge Agencies / Combine Tracks'}
            </DialogTitle>
            <DialogDescription className="dark:text-slate-400">
              {isAr
                ? 'ادمج وكالتين في كيان واحد مع نقل الأعضاء والتفويضات والإحالات تلقائياً، أو قم بترقية وكالة واحدة لتصبح شاملة (مبدعين + إعلانات).'
                : 'Transactionally merge two agencies (transferring members, delegations, promo cards & referrals) or upgrade a single agency to Full-Service.'}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              size="sm"
              variant={mergeMode === 'merge' ? 'default' : 'outline'}
              onClick={() => setMergeMode('merge')}
              className={mergeMode === 'merge' ? 'bg-purple-600 hover:bg-purple-700 text-white' : ''}
            >
              <GitMerge className="w-3.5 h-3.5 me-1" />
              {isAr ? 'دمج وكالتين' : 'Merge Two Agencies'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mergeMode === 'hybrid' ? 'default' : 'outline'}
              onClick={() => setMergeMode('hybrid')}
              className={mergeMode === 'hybrid' ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''}
            >
              <Layers className="w-3.5 h-3.5 me-1" />
              {isAr ? 'ترقية وكالة لشاملة' : 'Upgrade to Full-Service'}
            </Button>
          </div>

          {loadingAllActive ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-purple-600" />
            </div>
          ) : mergeMode === 'merge' ? (
            <div className="space-y-4 py-1">
              <div className="space-y-1.5">
                <Label>{isAr ? 'الوكالة المصدر (سيتم نقل بياناتها وأرشفتها)' : 'Source Agency (will be merged & archived)'}</Label>
                <Select value={mergeSourceId} onValueChange={setMergeSourceId} disabled={merging}>
                  <SelectTrigger className="dark:bg-slate-950 dark:border-slate-700">
                    <SelectValue placeholder={isAr ? 'اختر الوكالة المصدر...' : 'Select source agency...'} />
                  </SelectTrigger>
                  <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                    {allActiveAgencies.map((a) => (
                      <SelectItem key={a.id} value={a.id} disabled={a.id === mergeTargetId}>
                        {a.name} ({a.agency_type}) · {a.members_count ?? 0} members
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>{isAr ? 'الوكالة المستهدفة (الكيان الباقي والمستقبِل)' : 'Target Agency (surviving agency)'}</Label>
                <Select value={mergeTargetId} onValueChange={setMergeTargetId} disabled={merging}>
                  <SelectTrigger className="dark:bg-slate-950 dark:border-slate-700">
                    <SelectValue placeholder={isAr ? 'اختر الوكالة المستهدفة...' : 'Select target agency...'} />
                  </SelectTrigger>
                  <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                    {allActiveAgencies.map((a) => (
                      <SelectItem key={a.id} value={a.id} disabled={a.id === mergeSourceId}>
                        {a.name} ({a.agency_type}) · {a.members_count ?? 0} members
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                  <span>{isAr ? 'ترقية الوكالة المستهدفة إلى "شاملة" عند اختلاف المسارين' : 'Upgrade target to Full-Service if tracks differ'}</span>
                  <Switch checked={mergeUpgradeHybrid} onCheckedChange={setMergeUpgradeHybrid} disabled={merging} />
                </label>
                <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                  <span>{isAr ? 'نقل مالك الوكالة المصدر كعضو في الوكالة المستهدفة' : 'Keep source owner as member of target agency'}</span>
                  <Switch checked={mergeKeepSourceOwner} onCheckedChange={setMergeKeepSourceOwner} disabled={merging} />
                </label>
              </div>

              <div className="space-y-1.5">
                <Label>{isAr ? 'سبب / ملاحظة الدمج (تُسجَّل في سجل التدقيق)' : 'Merge Reason / Audit Note'}</Label>
                <Textarea
                  rows={2}
                  value={mergeReason}
                  onChange={(e) => setMergeReason(e.target.value)}
                  disabled={merging}
                  placeholder={isAr ? 'مثال: دمج وكالة إعلانات مع وكالة مبدعين بناءً على طلب الشريك...' : 'Optional audit note...'}
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setShowMergeModal(false)} disabled={merging}>
                  {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
                </Button>
                <Button
                  type="button"
                  onClick={handleMergeAgencies}
                  disabled={merging || !mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId}
                  className="bg-purple-600 hover:bg-purple-700 text-white gap-1.5"
                >
                  {merging ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitMerge className="w-4 h-4" />}
                  {isAr ? 'تأكيد دمج الوكالتين' : 'Confirm Merge'}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4 py-1">
              <div className="space-y-1.5">
                <Label>{isAr ? 'اختر الوكالة المراد ترقيتها لشاملة (مبدعين + إعلانات)' : 'Select Agency to Upgrade to Full-Service'}</Label>
                <Select value={hybridUpgradeId} onValueChange={setHybridUpgradeId} disabled={merging}>
                  <SelectTrigger className="dark:bg-slate-950 dark:border-slate-700">
                    <SelectValue placeholder={isAr ? 'اختر وكالة...' : 'Select agency...'} />
                  </SelectTrigger>
                  <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                    {allActiveAgencies
                      .filter((a) => normalizeAgencyTrack(a.agency_type) !== AGENCY_TRACKS.HYBRID)
                      .map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name} ({a.agency_type})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isAr
                  ? 'سيتم تفعيل مسار إدارة المبدعين ومسار وكالة الإعلانات والصفقات الرعائية معاً داخل نفس الوكالة.'
                  : 'Enables Creator Management, Advertising Delegations/Promo Cards, and Sponsorship tracks on the same agency.'}
              </p>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setShowMergeModal(false)} disabled={merging}>
                  {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
                </Button>
                <Button
                  type="button"
                  onClick={() => handleQuickUpgradeToHybrid(hybridUpgradeId)}
                  disabled={merging || !hybridUpgradeId}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                >
                  {merging ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                  {isAr ? 'ترقية وتفعيل المسارين' : 'Upgrade to Full-Service'}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
