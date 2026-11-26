import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  DollarSign,
  ExternalLink,
  Eye,
  Loader2,
  Megaphone,
  PauseCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/use-toast';
import {
  AD_FORMATS,
  GEO_SCOPES,
  adminGetPhase6Overview,
  adminReviewAdCampaign,
  adminReviewKycRequest,
  adminSearchUsersForVerification,
  adminSeedPhase6DemoShowcase,
  adminSetCreatorMonetizationOverride,
  adminSetVerificationBadge,
  adminUpdatePhase6Config,
  getKycSignedUrl,
} from '@/lib/phase6Service';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';

const STATUS_BADGE = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  paused: 'bg-slate-100 text-slate-700 border-slate-200',
  completed: 'bg-blue-50 text-blue-700 border-blue-200',
};

const GRANT_DURATIONS = [
  { months: 1, labelEn: '1 Month', labelAr: 'شهر واحد' },
  { months: 12, labelEn: '1 Year', labelAr: 'سنة واحدة' },
  { months: 24, labelEn: '2 Years', labelAr: 'سنتان' },
  { months: 36, labelEn: '3 Years', labelAr: '3 سنوات' },
  { months: 0, labelEn: 'Permanent', labelAr: 'دائم' },
];

export default function AdminPhase6Hub() {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialParamTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    initialParamTab && ['kyc', 'ads', 'pricing'].includes(initialParamTab) ? initialParamTab : 'kyc'
  );

  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState({
    config: {},
    verified_users: [],
    kyc_requests: [],
    business_pages: [],
    ad_campaigns: [],
    monetization_overrides: [],
  });
  const [busyKey, setBusyKey] = useState('');

  // KYC moderation notes & signed URLs
  const [notesById, setNotesById] = useState({});
  const [signedUrlsByKycId, setSignedUrlsByKycId] = useState({});

  // Manual Verification Badge Management (users + business pages)
  const [badgeUserQuery, setBadgeUserQuery] = useState('');
  const [badgeUserResults, setBadgeUserResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [badgePageFilter, setBadgePageFilter] = useState('');
  const [badgeNote, setBadgeNote] = useState('');
  const [badgeDurationMonths, setBadgeDurationMonths] = useState(12);
  const [dirFilterTab, setDirFilterTab] = useState('all');
  const [dirSearchQuery, setDirSearchQuery] = useState('');

  // AdSense + Pricing editable state
  const [adsenseDraft, setAdsenseDraft] = useState({
    enabled: false,
    publisher_id: 'ca-pub-3507071828588353',
    feed_slot_id: '',
    banner_slot_id: '',
    feed_interval: 9,
  });
  const [feesDraft, setFeesDraft] = useState({
    personal_coins: 2000,
    business_page_coins: 5000,
    family_creation_coins: 5000,
  });
  const [kycPlansDraft, setKycPlansDraft] = useState({
    personal_monthly_coins: 500,
    business_monthly_coins: 1500,
    d1y: 25,
    d2y: 35,
    d3y: 45,
  });
  const [adRatesDraft, setAdRatesDraft] = useState({
    promoted_post: 1500,
    promoted_room_live: 2500,
    banner: 3000,
    carousel_shelf: 4000,
  });

  // Creator monetization override form
  const [selectedOverrideUser, setSelectedOverrideUser] = useState(null);
  const [overrideNote, setOverrideNote] = useState('');
  const [forceTier1, setForceTier1] = useState(true);
  const [forceTier2, setForceTier2] = useState(false);
  const [forceTier3, setForceTier3] = useState(false);

  const syncDraftsFromConfig = useCallback((cfg) => {
    if (!cfg || typeof cfg !== 'object') return;
    if (cfg.adsense) {
      setAdsenseDraft({
        enabled: Boolean(cfg.adsense.enabled),
        publisher_id: cfg.adsense.publisher_id || 'ca-pub-3507071828588353',
        feed_slot_id: cfg.adsense.feed_slot_id || '',
        banner_slot_id: cfg.adsense.banner_slot_id || '',
        feed_interval: Number(cfg.adsense.feed_interval || 9),
      });
    }
    if (cfg.kyc_fees) {
      setFeesDraft({
        personal_coins: Number(cfg.kyc_fees.personal_coins ?? 2000),
        business_page_coins: Number(cfg.kyc_fees.business_page_coins ?? 5000),
        family_creation_coins: Number(cfg.kyc_fees.family_creation_coins ?? 5000),
      });
    }
    if (cfg.kyc_plans) {
      const d = cfg.kyc_plans.discounts_pct || {};
      setKycPlansDraft({
        personal_monthly_coins: Number(cfg.kyc_plans.personal_monthly_coins ?? 500),
        business_monthly_coins: Number(cfg.kyc_plans.business_monthly_coins ?? 1500),
        d1y: Number(d['1y'] ?? 25),
        d2y: Number(d['2y'] ?? 35),
        d3y: Number(d['3y'] ?? 45),
      });
    }
    if (cfg.ad_pricing?.daily_rates_coins) {
      setAdRatesDraft({
        promoted_post: Number(cfg.ad_pricing.daily_rates_coins.promoted_post ?? 1500),
        promoted_room_live: Number(cfg.ad_pricing.daily_rates_coins.promoted_room_live ?? 2500),
        banner: Number(cfg.ad_pricing.daily_rates_coins.banner ?? 3000),
        carousel_shelf: Number(cfg.ad_pricing.daily_rates_coins.carousel_shelf ?? 4000),
      });
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminGetPhase6Overview();
      setOverview({
        config: data?.config || {},
        verified_users: Array.isArray(data?.verified_users) ? data.verified_users : [],
        kyc_requests: Array.isArray(data?.kyc_requests) ? data.kyc_requests : [],
        business_pages: Array.isArray(data?.business_pages) ? data.business_pages : [],
        ad_campaigns: Array.isArray(data?.ad_campaigns) ? data.ad_campaigns : [],
        monetization_overrides: Array.isArray(data?.monetization_overrides) ? data.monetization_overrides : [],
      });
      syncDraftsFromConfig(data?.config);
    } catch (err) {
      toast({
        title: t('phase6.admin.hub_load_failed', { defaultValue: 'Failed to load Ads & Verification data' }),
        description: err?.message || 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [syncDraftsFromConfig, t, toast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab && ['kyc', 'ads', 'pricing'].includes(paramTab)) {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const handleSearchBadgeUsers = async (e) => {
    if (e) e.preventDefault();
    const q = badgeUserQuery.trim();
    if (!q) {
      setBadgeUserResults([]);
      return;
    }
    setSearchingUsers(true);
    try {
      const rows = await adminSearchUsersForVerification(q);
      setBadgeUserResults(rows);
    } catch (err) {
      toast({
        title: t('phase6.admin.user_search_failed', { defaultValue: 'User search failed' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSearchingUsers(false);
    }
  };

  const handleToggleBadge = async (targetType, targetId, nextVerified) => {
    setBusyKey(`badge-${targetType}-${targetId}`);
    try {
      const res = await adminSetVerificationBadge(
        targetType,
        targetId,
        nextVerified,
        badgeNote.trim() || null,
        badgeDurationMonths
      );
      toast({
        title: nextVerified
          ? t('phase6.admin.badge_granted', { defaultValue: 'Official verification badge granted' })
          : t('phase6.admin.badge_revoked', { defaultValue: 'Verification badge revoked' }),
      });
      if (targetType === 'user') {
        setBadgeUserResults((prev) =>
          prev.map((u) =>
            u.id === targetId
              ? {
                  ...u,
                  verified: nextVerified,
                  verified_until: nextVerified ? res?.verified_until || null : null,
                  verified_granted_at: res?.verified_granted_at || null,
                  verified_duration_months: res?.verified_duration_months ?? null,
                }
              : u
          )
        );
      }
      await loadOverview();
    } catch (err) {
      toast({
        title: t('phase6.admin.badge_update_failed', { defaultValue: 'Failed to update verification badge' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const filteredBadgePages = useMemo(() => {
    const q = badgePageFilter.trim().toLowerCase();
    if (!q) return overview.business_pages.slice(0, 12);
    return overview.business_pages
      .filter(
        (bp) =>
          String(bp.name || '').toLowerCase().includes(q) ||
          String(bp.slug || '').toLowerCase().includes(q) ||
          String(bp.owner?.profile_id || '').toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [overview.business_pages, badgePageFilter]);

  const verifiedDirectoryEntries = useMemo(() => {
    const users = (overview.verified_users || []).map((u) => ({
      key: `user-${u.id}`,
      id: u.id,
      targetType: 'user',
      name: u.name || 'User',
      subtitle: `#${u.profile_id || '—'}`,
      searchBlob: `${u.name || ''} ${u.profile_id || ''}`.toLowerCase(),
      href: u.profile_id ? `/user/${u.profile_id}` : null,
      avatar: u.avatar_url || null,
      isActive: Boolean(u.verified),
      grantedAt: u.verified_granted_at || null,
      durationMonths: u.verified_duration_months ?? (u.is_permanent ? 0 : 12),
      verifiedUntil: u.verified_until || null,
      isPermanent: Boolean(u.is_permanent),
      daysRemaining: u.days_remaining,
      validityStatus: u.validity_status || (u.is_permanent ? 'permanent' : u.verified ? 'active' : 'expired'),
      category: null,
    }));
    const pages = (overview.business_pages || [])
      .filter((bp) => bp.raw_is_verified || bp.is_verified || bp.verified_until)
      .map((bp) => ({
        key: `bp-${bp.id}`,
        id: bp.id,
        targetType: 'business_page',
        name: bp.name || 'Business Page',
        subtitle: `@${bp.slug || bp.id}${bp.owner?.profile_id ? ` • #${bp.owner.profile_id}` : ''}`,
        searchBlob: `${bp.name || ''} ${bp.slug || ''} ${bp.owner?.name || ''} ${bp.owner?.profile_id || ''}`.toLowerCase(),
        href: `/business/${bp.slug || bp.id}`,
        avatar: bp.logo_url || null,
        isActive: Boolean(bp.is_verified),
        grantedAt: bp.verified_granted_at || bp.updated_at || bp.created_at || null,
        durationMonths: bp.verified_duration_months ?? (bp.is_permanent ? 0 : 12),
        verifiedUntil: bp.verified_until || null,
        isPermanent: Boolean(bp.is_permanent),
        daysRemaining: bp.days_remaining,
        validityStatus: bp.validity_status || (bp.is_permanent ? 'permanent' : bp.is_verified ? 'active' : 'expired'),
        category: bp.category || null,
      }));
    return [...pages, ...users].sort((a, b) => {
      const aTimed = a.verifiedUntil ? 1 : 0;
      const bTimed = b.verifiedUntil ? 1 : 0;
      if (aTimed !== bTimed) return bTimed - aTimed;
      return new Date(b.grantedAt || 0).getTime() - new Date(a.grantedAt || 0).getTime();
    });
  }, [overview.verified_users, overview.business_pages]);

  const filteredDirectoryEntries = useMemo(() => {
    const q = dirSearchQuery.trim().toLowerCase();
    return verifiedDirectoryEntries.filter((item) => {
      if (dirFilterTab === 'users' && item.targetType !== 'user') return false;
      if (dirFilterTab === 'pages' && item.targetType !== 'business_page') return false;
      if (
        dirFilterTab === 'expiring' &&
        item.validityStatus !== 'expiring_soon' &&
        item.validityStatus !== 'expired'
      ) {
        return false;
      }
      if (q && !item.searchBlob.includes(q)) return false;
      return true;
    });
  }, [verifiedDirectoryEntries, dirFilterTab, dirSearchQuery]);

  const handleLoadKycProofs = async (req) => {
    setBusyKey(`kyc-view-${req.id}`);
    try {
      const [frontUrl, backUrl, selfieUrl] = await Promise.all([
        getKycSignedUrl(req.document_front_path),
        req.document_back_path ? getKycSignedUrl(req.document_back_path) : Promise.resolve(null),
        getKycSignedUrl(req.live_selfie_with_id_path),
      ]);
      setSignedUrlsByKycId((prev) => ({
        ...prev,
        [req.id]: { frontUrl, backUrl, selfieUrl },
      }));
    } catch (err) {
      toast({
        title: t('phase6.admin.kyc_signed_url_failed', { defaultValue: 'Failed to open private KYC documents' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleReviewKyc = async (req, decision) => {
    const note = notesById[req.id] || '';
    if (decision === 'rejected' && !note.trim()) {
      toast({
        title: t('phase6.admin.reject_reason_required', { defaultValue: 'Rejection reason is required' }),
        variant: 'destructive',
      });
      return;
    }
    setBusyKey(`kyc-${req.id}-${decision}`);
    try {
      await adminReviewKycRequest(req.id, decision, note.trim() || null);
      toast({
        title:
          decision === 'approved'
            ? t('phase6.admin.kyc_approved_toast', { defaultValue: 'KYC approved and official badge activated' })
            : t('phase6.admin.kyc_rejected_toast', { defaultValue: 'KYC rejected and 100% Coins refunded to user' }),
      });
      await loadOverview();
    } catch (err) {
      toast({
        title: t('phase6.admin.kyc_review_failed', { defaultValue: 'Failed to review KYC request' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleReviewAd = async (camp, decision) => {
    const note = notesById[camp.id] || '';
    if (decision === 'rejected' && !note.trim()) {
      toast({
        title: t('phase6.admin.ad_reject_reason_required', { defaultValue: 'Ad rejection reason is required' }),
        variant: 'destructive',
      });
      return;
    }
    setBusyKey(`ad-${camp.id}-${decision}`);
    try {
      await adminReviewAdCampaign(camp.id, decision, note.trim() || null);
      toast({
        title:
          decision === 'active'
            ? t('phase6.admin.ad_activated_toast', { defaultValue: 'Campaign approved and activated' })
            : decision === 'paused'
            ? t('phase6.admin.ad_paused_toast', { defaultValue: 'Campaign paused' })
            : t('phase6.admin.ad_rejected_toast', { defaultValue: 'Campaign rejected and 100% Coins refunded' }),
      });
      await loadOverview();
    } catch (err) {
      toast({
        title: t('phase6.admin.ad_review_failed', { defaultValue: 'Failed to review campaign' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveAdsense = async (e) => {
    e.preventDefault();
    setBusyKey('save-adsense');
    try {
      await adminUpdatePhase6Config({
        adsense: {
          enabled: Boolean(adsenseDraft.enabled),
          publisher_id: String(adsenseDraft.publisher_id || 'ca-pub-3507071828588353').trim(),
          feed_slot_id: String(adsenseDraft.feed_slot_id || '').trim(),
          banner_slot_id: String(adsenseDraft.banner_slot_id || '').trim(),
          feed_interval: Math.max(4, Number(adsenseDraft.feed_interval || 9)),
        },
      });
      toast({ title: t('phase6.admin.adsense_saved', { defaultValue: 'Google AdSense settings saved' }) });
      await loadOverview();
    } catch (err) {
      toast({
        title: t('phase6.admin.adsense_save_failed', { defaultValue: 'Failed to save AdSense settings' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const planPreviewQuote = (monthly, months, discount) =>
    Math.max(0, Math.round((monthly * months * (100 - Math.max(0, Math.min(90, discount)))) / 100));

  const handleSavePricing = async (e) => {
    e.preventDefault();
    setBusyKey('save-pricing');
    try {
      await adminUpdatePhase6Config({
        kyc_fees: {
          personal_coins: Number(feesDraft.personal_coins || 2000),
          business_page_coins: Number(feesDraft.business_page_coins || 5000),
          family_creation_coins: Number(feesDraft.family_creation_coins || 5000),
        },
        kyc_plans: {
          personal_monthly_coins: Math.max(0, Number(kycPlansDraft.personal_monthly_coins || 500)),
          business_monthly_coins: Math.max(0, Number(kycPlansDraft.business_monthly_coins || 1500)),
          discounts_pct: {
            '1m': 0,
            '1y': Math.max(0, Math.min(90, Number(kycPlansDraft.d1y ?? 25))),
            '2y': Math.max(0, Math.min(90, Number(kycPlansDraft.d2y ?? 35))),
            '3y': Math.max(0, Math.min(90, Number(kycPlansDraft.d3y ?? 45))),
          },
        },
        ad_pricing: {
          ...(overview.config?.ad_pricing || {}),
          daily_rates_coins: {
            promoted_post: Number(adRatesDraft.promoted_post || 1500),
            promoted_room_live: Number(adRatesDraft.promoted_room_live || 2500),
            banner: Number(adRatesDraft.banner || 3000),
            carousel_shelf: Number(adRatesDraft.carousel_shelf || 4000),
          },
        },
      });
      toast({ title: t('phase6.admin.pricing_saved', { defaultValue: 'Coin fees and ad rates saved' }) });
      await loadOverview();
    } catch (err) {
      toast({
        title: t('phase6.admin.pricing_save_failed', { defaultValue: 'Failed to save pricing' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleSeedDemo = async () => {
    setBusyKey('seed-demo');
    try {
      await adminSeedPhase6DemoShowcase();
      toast({ title: t('phase6.admin.demo_seeded', { defaultValue: 'English showcase demo pages and campaigns seeded' }) });
      await loadOverview();
    } catch (err) {
      toast({
        title: t('phase6.admin.demo_seed_failed', { defaultValue: 'Failed to seed demo data' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveOverride = async (e) => {
    e.preventDefault();
    if (!selectedOverrideUser?.id) {
      toast({
        title: t('phase7.user_lookup.select_user_required', { defaultValue: 'Please search and select a creator by Name or Profile #ID' }),
        variant: 'destructive',
      });
      return;
    }
    setBusyKey('save-override');
    try {
      await adminSetCreatorMonetizationOverride(selectedOverrideUser.id, {
        forceTier1,
        forceTier2,
        forceTier3,
        note: overrideNote.trim() || null,
      });
      toast({ title: t('phase6.admin.override_saved', { defaultValue: 'Creator monetization override saved' }) });
      setSelectedOverrideUser(null);
      setOverrideNote('');
      await loadOverview();
    } catch (err) {
      toast({
        title: t('phase6.admin.override_failed', { defaultValue: 'Failed to save override' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleRemoveOverride = async (ov) => {
    setBusyKey(`remove-ov-${ov.user_id}`);
    try {
      await adminSetCreatorMonetizationOverride(ov.user_id, {
        forceTier1: null,
        forceTier2: null,
        forceTier3: null,
      });
      toast({ title: t('phase7.admin.override_removed', { defaultValue: 'Monetization override removed' }) });
      await loadOverview();
    } catch (err) {
      toast({
        title: t('phase6.admin.override_failed', { defaultValue: 'Failed to remove override' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const formatExpiryLabel = (verified, verifiedUntil) => {
    if (!verified) return null;
    if (!verifiedUntil) return isAr ? 'دائم' : 'Permanent';
    return `${isAr ? 'حتى' : 'Until'} ${new Date(verifiedUntil).toLocaleDateString()}`;
  };

  const pendingKycCount = overview.kyc_requests.filter((r) => r.status === 'pending').length;
  const pendingAdsCount = overview.ad_campaigns.filter((r) => r.status === 'pending').length;

  return (
    <div className="p-2 md:p-4 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-indigo-600" />
            {t('phase6.admin.ads_verif_title', { defaultValue: 'Ads & Verification Hub' })}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {t('phase6.admin.ads_verif_subtitle', {
              defaultValue: 'Manage live-camera KYC reviews, manual verification badges, self-serve ad campaigns, Google AdSense, pricing, and creator monetization overrides.',
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={handleSeedDemo}
            disabled={busyKey === 'seed-demo'}
            className="gap-2 border-amber-300 text-amber-800 hover:bg-amber-50"
          >
            {busyKey === 'seed-demo' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {t('phase6.admin.seed_demo_btn', { defaultValue: 'Seed English Demo Showcase' })}
          </Button>
          <Button variant="outline" onClick={loadOverview} disabled={loading} className="gap-2">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {t('phase6.admin.refresh', { defaultValue: 'Refresh' })}
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="flex flex-wrap h-auto gap-1 bg-slate-100 p-1 rounded-xl">
          <TabsTrigger value="kyc" className="gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            {t('phase6.admin.tab_kyc', {
              defaultValue: `KYC & Verification (${pendingKycCount} pending)`,
              count: pendingKycCount,
            })}
          </TabsTrigger>
          <TabsTrigger value="ads" className="gap-1.5">
            <Megaphone className="w-4 h-4" />
            {t('phase6.admin.tab_ads', {
              defaultValue: `Ads & AdSense (${pendingAdsCount} pending)`,
              count: pendingAdsCount,
            })}
          </TabsTrigger>
          <TabsTrigger value="pricing" className="gap-1.5">
            <DollarSign className="w-4 h-4" />
            {t('phase6.admin.tab_pricing', { defaultValue: 'Pricing & Monetization' })}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: KYC QUEUE + MANUAL VERIFICATION BADGE MANAGEMENT */}
        <TabsContent value="kyc" className="space-y-6 mt-4">
          {/* Manual Verification Badge Grant/Revoke */}
          <Card className="border-sky-200 bg-sky-50/40">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <BadgeCheck className="w-5 h-5 text-sky-600" />
                {t('phase6.admin.badge_control_title', { defaultValue: 'Official Verification Badge Control (Users & Business Pages)' })}
              </CardTitle>
              <CardDescription className="text-xs">
                {t('phase6.admin.badge_control_desc', {
                  defaultValue: 'Grant time-limited or permanent verified badges manually, or revoke them by searching user accounts or filtering business pages.',
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">{t('phase6.admin.badge_grant_duration', { defaultValue: 'Grant Duration (Applied on Grant)' })}</Label>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {GRANT_DURATIONS.map((dur) => (
                      <button
                        key={dur.months}
                        type="button"
                        onClick={() => setBadgeDurationMonths(dur.months)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border transition ${
                          badgeDurationMonths === dur.months
                            ? 'border-sky-500 bg-sky-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {isAr ? dur.labelAr : dur.labelEn}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label className="text-xs">{t('phase6.admin.badge_audit_note', { defaultValue: 'Optional Audit Note (Sent to Owner on Revoke)' })}</Label>
                  <Input
                    value={badgeNote}
                    onChange={(e) => setBadgeNote(e.target.value)}
                    placeholder={t('phase6.admin.badge_note_placeholder', { defaultValue: 'Optional reason or note...' })}
                    className="bg-white mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* User Verification Search */}
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-indigo-600" />
                    {t('phase6.admin.verify_users_heading', { defaultValue: 'User Accounts Verification' })}
                  </div>
                  <form onSubmit={handleSearchBadgeUsers} className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                      <Input
                        value={badgeUserQuery}
                        onChange={(e) => setBadgeUserQuery(e.target.value)}
                        placeholder={t('phase6.admin.search_user_placeholder', { defaultValue: 'Name or Profile #ID...' })}
                        className="ps-8 h-9 text-xs"
                      />
                    </div>
                    <Button type="submit" size="sm" disabled={searchingUsers}>
                      {searchingUsers ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : t('phase6.admin.search', { defaultValue: 'Search' })}
                    </Button>
                  </form>

                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {badgeUserResults.length === 0 ? (
                      <p className="text-[11px] text-slate-400 py-3 text-center">
                        {t('phase6.admin.search_user_hint', { defaultValue: 'Enter a name or numeric Profile ID to grant or revoke a user badge.' })}
                      </p>
                    ) : (
                      badgeUserResults.map((u) => {
                        const expLabel = formatExpiryLabel(u.verified, u.verified_until);
                        return (
                          <div key={u.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              {u.avatar_url ? (
                                <img src={u.avatar_url} alt={u.name} className="w-8 h-8 rounded-full object-cover border shrink-0" />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-slate-100 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 flex items-center gap-1 truncate">
                                  <span className="truncate">{u.name || 'User'}</span>
                                  <VerifiedCheckBadge verified={u.verified} size="sm" tone="light" />
                                </div>
                                <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                                  <span>#{u.profile_id || '—'}</span>
                                  {expLabel && (
                                    <span className="text-sky-600 font-medium">• {expLabel}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant={u.verified ? 'destructive' : 'default'}
                              disabled={busyKey === `badge-user-${u.id}`}
                              onClick={() => handleToggleBadge('user', u.id, !u.verified)}
                              className="shrink-0 text-xs h-8"
                            >
                              {u.verified
                                ? t('phase6.admin.revoke_badge', { defaultValue: 'Revoke' })
                                : t('phase6.admin.grant_badge', { defaultValue: 'Grant Badge' })}
                            </Button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Business Pages Verification Control */}
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-amber-600" />
                    {t('phase6.admin.verify_pages_heading', { defaultValue: 'Business Pages Verification' })}
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={badgePageFilter}
                      onChange={(e) => setBadgePageFilter(e.target.value)}
                      placeholder={t('phase6.admin.filter_pages_placeholder', { defaultValue: 'Filter business pages by name or owner ID...' })}
                      className="ps-8 h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {filteredBadgePages.length === 0 ? (
                      <p className="text-[11px] text-slate-400 py-3 text-center">
                        {t('phase6.admin.no_business_pages', { defaultValue: 'No business pages found.' })}
                      </p>
                    ) : (
                      filteredBadgePages.map((bp) => {
                        const expLabel = formatExpiryLabel(bp.is_verified, bp.verified_until);
                        return (
                          <div key={bp.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-xs">
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                <span className="truncate">{bp.name}</span>
                                <VerifiedCheckBadge verified={bp.is_verified} size="sm" tone="light" />
                                <BusinessCategoryChip category={bp.category} compact />
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                                <span>{bp.owner?.name || 'Owner'} (#{bp.owner?.profile_id || '—'})</span>
                                {expLabel && <span className="text-sky-600 font-medium">• {expLabel}</span>}
                              </div>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant={bp.is_verified ? 'destructive' : 'default'}
                              disabled={busyKey === `badge-business_page-${bp.id}`}
                              onClick={() => handleToggleBadge('business_page', bp.id, !bp.is_verified)}
                              className="shrink-0 text-xs h-8"
                            >
                              {bp.is_verified
                                ? t('phase6.admin.revoke_badge', { defaultValue: 'Revoke' })
                                : t('phase6.admin.grant_badge', { defaultValue: 'Grant Badge' })}
                            </Button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Verified Accounts & Pages Directory */}
          <Card className="border-emerald-200/80 bg-white">
            <CardHeader className="pb-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <BadgeCheck className="w-5 h-5 text-emerald-600" />
                    {t('phase6.admin.verified_dir_title', {
                      defaultValue: 'Verified Accounts & Business Pages Directory',
                    })}
                    <Badge variant="secondary" className="text-xs">
                      {verifiedDirectoryEntries.length}
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs mt-1">
                    {t('phase6.admin.verified_dir_desc', {
                      defaultValue:
                        'Inspect all verified user accounts and business pages with grant dates, subscription duration, exact expiration dates, and quick extend/revoke actions.',
                    })}
                  </CardDescription>
                </div>

                <div className="relative w-full md:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={dirSearchQuery}
                    onChange={(e) => setDirSearchQuery(e.target.value)}
                    placeholder={t('phase6.admin.verified_dir_search', {
                      defaultValue: 'Filter by name, #profile ID, or @slug...',
                    })}
                    className="ps-8 h-9 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-2">
                {[
                  {
                    id: 'all',
                    label: t('phase6.admin.verified_dir_tab_all', { defaultValue: 'All' }),
                    count: verifiedDirectoryEntries.length,
                  },
                  {
                    id: 'pages',
                    label: t('phase6.admin.verified_dir_tab_pages', { defaultValue: 'Business Pages' }),
                    count: verifiedDirectoryEntries.filter((e) => e.targetType === 'business_page').length,
                  },
                  {
                    id: 'users',
                    label: t('phase6.admin.verified_dir_tab_users', { defaultValue: 'User Accounts' }),
                    count: verifiedDirectoryEntries.filter((e) => e.targetType === 'user').length,
                  },
                  {
                    id: 'expiring',
                    label: t('phase6.admin.verified_dir_tab_expiring', { defaultValue: 'Expiring / Expired' }),
                    count: verifiedDirectoryEntries.filter(
                      (e) => e.validityStatus === 'expiring_soon' || e.validityStatus === 'expired'
                    ).length,
                  },
                ].map((tabItem) => (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setDirFilterTab(tabItem.id)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
                      dirFilterTab === tabItem.id
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {tabItem.label} ({tabItem.count})
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              {filteredDirectoryEntries.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  {t('phase6.admin.verified_dir_empty', {
                    defaultValue: 'No verified accounts or business pages match your current filter.',
                  })}
                </div>
              ) : (
                <div className="space-y-2 max-h-[520px] overflow-y-auto pe-1">
                  {filteredDirectoryEntries.map((item) => {
                    const durText = item.isPermanent || item.durationMonths === 0
                      ? t('phase6.admin.dur_permanent', { defaultValue: 'Permanent' })
                      : item.durationMonths === 1
                        ? t('phase6.admin.dur_1m', { defaultValue: '1 Month' })
                        : item.durationMonths === 12
                          ? t('phase6.admin.dur_1y', { defaultValue: '1 Year (12 mo)' })
                          : item.durationMonths === 24
                            ? t('phase6.admin.dur_2y', { defaultValue: '2 Years (24 mo)' })
                            : item.durationMonths === 36
                              ? t('phase6.admin.dur_3y', { defaultValue: '3 Years (36 mo)' })
                              : `${item.durationMonths} ${t('phase6.admin.months_short', { defaultValue: 'mo' })}`;

                    const activeLocale = i18n.resolvedLanguage || i18n.language || 'en';
                    const grantedDate = item.grantedAt
                      ? new Date(item.grantedAt).toLocaleDateString(activeLocale)
                      : '—';
                    const expiryDate = item.isPermanent
                      ? t('phase6.admin.dur_permanent', { defaultValue: 'Permanent' })
                      : item.verifiedUntil
                        ? new Date(item.verifiedUntil).toLocaleDateString(activeLocale)
                        : '—';

                    const statusCls =
                      item.validityStatus === 'permanent'
                        ? 'border-sky-200 bg-sky-50 text-sky-700'
                        : item.validityStatus === 'active'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : item.validityStatus === 'expiring_soon'
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-rose-200 bg-rose-50 text-rose-700';

                    const statusText =
                      item.validityStatus === 'permanent'
                        ? t('phase6.admin.verified_dir_status_permanent', { defaultValue: 'Permanent' })
                        : item.validityStatus === 'expired'
                          ? t('phase6.admin.verified_dir_status_expired', { defaultValue: 'Expired' })
                          : t('phase6.admin.verified_dir_days_left', {
                              defaultValue: `${Math.max(0, Number(item.daysRemaining || 0))}d left`,
                              days: Math.max(0, Number(item.daysRemaining || 0)),
                            });

                    return (
                      <div
                        key={item.key}
                        className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {item.avatar ? (
                            <img
                              src={item.avatar}
                              alt={item.name}
                              className={`w-10 h-10 object-cover border shrink-0 ${
                                item.targetType === 'business_page' ? 'rounded-xl' : 'rounded-full'
                              }`}
                            />
                          ) : (
                            <div
                              className={`w-10 h-10 bg-slate-200 shrink-0 ${
                                item.targetType === 'business_page' ? 'rounded-xl' : 'rounded-full'
                              }`}
                            />
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900 truncate">{item.name}</span>
                              <VerifiedCheckBadge verified={item.isActive} size="sm" tone="light" />
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                {item.targetType === 'business_page'
                                  ? t('phase6.admin.verified_dir_type_page', { defaultValue: 'Business Page' })
                                  : t('phase6.admin.verified_dir_type_user', { defaultValue: 'User' })}
                              </Badge>
                              {item.category && <BusinessCategoryChip category={item.category} compact />}
                              <Badge variant="outline" className={`text-[10px] py-0 px-1.5 ${statusCls}`}>
                                {statusText}
                              </Badge>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                              <span className="font-medium text-slate-500">{item.subtitle}</span>
                              <span>
                                <strong>{t('phase6.admin.verified_dir_granted_at', { defaultValue: 'Granted' })}:</strong>{' '}
                                {grantedDate}
                              </span>
                              <span>
                                <strong>{t('phase6.admin.verified_dir_duration', { defaultValue: 'Duration' })}:</strong>{' '}
                                {durText}
                              </span>
                              <span>
                                <strong>{t('phase6.admin.verified_dir_valid_until', { defaultValue: 'Expires' })}:</strong>{' '}
                                {expiryDate}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {item.href && (
                            <Button asChild size="sm" variant="outline" className="h-7 text-[11px] px-2.5 gap-1">
                              <Link to={item.href} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="w-3 h-3" />
                                {t('phase6.admin.verified_dir_open', { defaultValue: 'Open' })}
                              </Link>
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyKey === `badge-${item.targetType}-${item.id}`}
                            onClick={() => handleToggleBadge(item.targetType, item.id, true)}
                            className="h-7 text-[11px] px-2.5 border-sky-300 text-sky-700 hover:bg-sky-50"
                          >
                            {badgeDurationMonths === 0
                              ? t('phase6.admin.verified_dir_set_permanent', { defaultValue: 'Set Permanent' })
                              : t('phase6.admin.verified_dir_set_months', {
                                  defaultValue: `Set ${badgeDurationMonths}mo`,
                                  months: badgeDurationMonths,
                                })}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={busyKey === `badge-${item.targetType}-${item.id}`}
                            onClick={() => handleToggleBadge(item.targetType, item.id, false)}
                            className="h-7 text-[11px] px-2.5"
                          >
                            {t('phase6.admin.revoke_badge', { defaultValue: 'Revoke' })}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Live-Camera KYC Requests Queue */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-800">
              {t('phase6.admin.kyc_queue_title', { defaultValue: 'Live-Camera KYC Verification Requests' })}
            </h2>
            {overview.kyc_requests.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-slate-500 text-sm">
                  {t('phase6.admin.kyc_empty', { defaultValue: 'No KYC verification requests yet.' })}
                </CardContent>
              </Card>
            ) : (
              overview.kyc_requests.map((req) => {
                const urls = signedUrlsByKycId[req.id];
                return (
                  <Card key={req.id} className="border-slate-200">
                    <CardContent className="p-4 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900">{req.full_legal_name}</span>
                            <Badge variant="outline" className={STATUS_BADGE[req.status] || ''}>
                              {req.status}
                            </Badge>
                            <Badge variant="secondary">
                              {req.target_type === 'business_page'
                                ? t('phase6.admin.kyc_type_business', { defaultValue: 'Business Page KYC' })
                                : t('phase6.admin.kyc_type_personal', { defaultValue: 'Personal Account KYC' })}
                            </Badge>
                            {req.duration_months && (
                              <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-700 gap-1">
                                <Clock className="w-3 h-3" />
                                {req.plan_id || `${req.duration_months}m`} ({req.duration_months}{' '}
                                {t('phase6.admin.months_short', { defaultValue: 'mo' })})
                              </Badge>
                            )}
                            <span className="text-xs text-amber-700 font-semibold">
                              {t('phase6.admin.escrow_label', { defaultValue: 'Escrow' })}: {Number(req.fee_coins || 0).toLocaleString()} Coins ({req.escrow_status})
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            {t('phase6.admin.applicant', { defaultValue: 'Applicant' })}: {req.requester?.name || '—'} (#{req.requester?.profile_id || '—'}) •{' '}
                            {t('phase6.admin.doc', { defaultValue: 'Document' })}: {req.document_type} • {t('phase6.admin.country', { defaultValue: 'Country' })}: {req.document_country || '—'}
                            {req.business_page?.name ? ` • Page: ${req.business_page.name}` : ''}
                          </p>
                          {(req.capture_metadata?.captured_via === 'famo_live_camera' || req.capture_metadata?.captured_via_live_camera) && (
                            <p className="text-xs text-emerald-700 font-medium">
                              ✔ {t('phase6.admin.live_camera_verified_meta', { defaultValue: 'Selfie with ID captured via live Famo camera' })}
                            </p>
                          )}
                        </div>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleLoadKycProofs(req)}
                          disabled={busyKey === `kyc-view-${req.id}`}
                          className="gap-1.5"
                        >
                          {busyKey === `kyc-view-${req.id}` ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                          {t('phase6.admin.view_kyc_docs', { defaultValue: 'View ID + Live Selfie' })}
                        </Button>
                      </div>

                      {urls && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 border border-slate-200">
                          {urls.frontUrl && (
                            <a href={urls.frontUrl} target="_blank" rel="noopener noreferrer" className="space-y-1 block">
                              <span className="text-xs font-semibold text-slate-700">{t('phase6.admin.id_front', { defaultValue: 'Document Front' })}</span>
                              <img src={urls.frontUrl} alt="ID Front" className="w-full h-44 object-cover rounded-lg border" />
                            </a>
                          )}
                          {urls.backUrl && (
                            <a href={urls.backUrl} target="_blank" rel="noopener noreferrer" className="space-y-1 block">
                              <span className="text-xs font-semibold text-slate-700">{t('phase6.admin.id_back', { defaultValue: 'Document Back' })}</span>
                              <img src={urls.backUrl} alt="ID Back" className="w-full h-44 object-cover rounded-lg border" />
                            </a>
                          )}
                          {urls.selfieUrl && (
                            <a href={urls.selfieUrl} target="_blank" rel="noopener noreferrer" className="space-y-1 block">
                              <span className="text-xs font-semibold text-emerald-700">{t('phase6.admin.live_selfie', { defaultValue: 'Live Camera Selfie with ID' })}</span>
                              <img src={urls.selfieUrl} alt="Live Selfie" className="w-full h-44 object-cover rounded-lg border-2 border-emerald-400" />
                            </a>
                          )}
                        </div>
                      )}

                      {req.status === 'pending' && (
                        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t">
                          <Input
                            placeholder={t('phase6.admin.admin_note_placeholder', { defaultValue: 'Admin note or rejection reason (required on reject)...' })}
                            value={notesById[req.id] || ''}
                            onChange={(e) => setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))}
                            className="flex-1"
                          />
                          <Button
                            onClick={() => handleReviewKyc(req, 'approved')}
                            disabled={Boolean(busyKey)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {t('phase6.admin.approve_verify', { defaultValue: 'Approve & Verify' })}
                          </Button>
                          <Button
                            variant="destructive"
                            onClick={() => handleReviewKyc(req, 'rejected')}
                            disabled={Boolean(busyKey)}
                            className="gap-1.5"
                          >
                            <XCircle className="w-4 h-4" />
                            {t('phase6.admin.reject_refund', { defaultValue: 'Reject & 100% Refund' })}
                          </Button>
                        </div>
                      )}
                      {req.admin_note && (
                        <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-1.5">
                          {t('phase6.admin.reviewer_note', { defaultValue: 'Reviewer note' })}: {req.admin_note}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        </TabsContent>

        {/* TAB 2: ADS MODERATION & ADSENSE */}
        <TabsContent value="ads" className="space-y-6 mt-4">
          <Card className="border-indigo-200 bg-indigo-50/40">
            <CardHeader>
              <CardTitle className="text-lg">{t('phase6.admin.adsense_title', { defaultValue: 'Google AdSense Integration Settings' })}</CardTitle>
              <CardDescription>
                {t('phase6.admin.adsense_desc', {
                  defaultValue: 'Disabled until your AdSense account is active. Serves native timeline feed units without obstructing video playback.',
                })}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveAdsense} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
                <div className="space-y-1">
                  <Label>{t('phase6.admin.status', { defaultValue: 'Status' })}</Label>
                  <Button
                    type="button"
                    variant={adsenseDraft.enabled ? 'default' : 'outline'}
                    className="w-full"
                    onClick={() => setAdsenseDraft((p) => ({ ...p, enabled: !p.enabled }))}
                  >
                    {adsenseDraft.enabled
                      ? `✔ ${t('phase6.admin.enabled', { defaultValue: 'Enabled' })}`
                      : t('phase6.admin.paused_now', { defaultValue: 'Paused / Off' })}
                  </Button>
                </div>
                <div className="space-y-1">
                  <Label>Publisher ID</Label>
                  <Input
                    value={adsenseDraft.publisher_id}
                    onChange={(e) => setAdsenseDraft((p) => ({ ...p, publisher_id: e.target.value }))}
                    dir="ltr"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Feed Slot ID</Label>
                  <Input
                    placeholder={t('phase6.admin.optional_later', { defaultValue: 'Optional slot ID' })}
                    value={adsenseDraft.feed_slot_id}
                    onChange={(e) => setAdsenseDraft((p) => ({ ...p, feed_slot_id: e.target.value }))}
                    dir="ltr"
                  />
                </div>
                <div className="space-y-1">
                  <Label>{t('phase6.admin.feed_interval_label', { defaultValue: 'Cadence (Every N posts)' })}</Label>
                  <Input
                    type="number"
                    min={4}
                    max={30}
                    value={adsenseDraft.feed_interval}
                    onChange={(e) => setAdsenseDraft((p) => ({ ...p, feed_interval: Number(e.target.value || 9) }))}
                  />
                </div>
                <Button type="submit" disabled={busyKey === 'save-adsense'}>
                  {busyKey === 'save-adsense' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    t('phase6.admin.save_adsense', { defaultValue: 'Save AdSense' })
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {overview.ad_campaigns.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-slate-500 text-sm">
                  {t('phase6.admin.ads_empty', { defaultValue: 'No ad campaigns submitted yet.' })}
                </CardContent>
              </Card>
            ) : (
              overview.ad_campaigns.map((camp) => {
                const fmtMeta = AD_FORMATS.find((f) => f.id === camp.format);
                const geoMeta = GEO_SCOPES.find((g) => g.id === camp.geo_scope);
                const hasDelegationInfo = Boolean(camp.delegated_agency || camp.promo_card_code);
                return (
                  <Card key={camp.id} className="border-slate-200 dark:border-slate-800 dark:bg-slate-900">
                    <CardContent className="p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-slate-100">{camp.title}</span>
                            <Badge variant="outline" className={STATUS_BADGE[camp.status] || ''}>
                              {camp.status}
                            </Badge>
                            <Badge variant="secondary">
                              {(isAr ? fmtMeta?.labelAr : fmtMeta?.labelEn) || camp.format}
                            </Badge>
                            <Badge variant="outline">
                              {(isAr ? geoMeta?.labelAr : geoMeta?.labelEn) || camp.geo_scope}
                            </Badge>
                            {camp.disclosure_label && (
                              <Badge variant="outline" className="bg-amber-50/70 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800">
                                {camp.disclosure_label}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {t('phase6.admin.advertiser', { defaultValue: 'Advertiser' })}: {camp.advertiser?.name || '—'} (#{camp.advertiser?.profile_id || '—'}) •{' '}
                            {camp.duration_days} {t('phase6.admin.days', { defaultValue: 'days' })} •{' '}
                            {Number(camp.total_cost_coins || 0).toLocaleString()} Coins ({camp.escrow_status}) •{' '}
                            {t('phase6.admin.impressions', { defaultValue: 'Impressions' })}: {camp.impressions_count} •{' '}
                            {t('phase6.admin.clicks', { defaultValue: 'Clicks' })}: {camp.clicks_count}
                          </p>
                          {hasDelegationInfo && (
                            <div className="mt-1.5 rounded-xl border border-violet-200 bg-violet-50/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs dark:border-violet-800/70 dark:bg-violet-950/40">
                              <div className="flex items-center gap-1.5 flex-wrap font-semibold text-violet-900 dark:text-violet-100">
                                <Building2 className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                                {camp.promo_card_code && (
                                  <CreditCard className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                                )}
                                <span>
                                  {camp.delegated_agency && camp.promo_card_code
                                    ? t('s4.dualTrack.admin.delegatedCampaignCallout', {
                                        defaultValue: 'Delegated Agency: {{agency}} · Card #{{code}}',
                                        agency: camp.delegated_agency.name || '—',
                                        code: camp.promo_card_code,
                                      })
                                    : camp.delegated_agency
                                      ? t('s4.dualTrack.admin.delegatedAgencyOnlyCallout', {
                                          defaultValue: 'Delegated Agency: {{agency}}',
                                          agency: camp.delegated_agency.name || '—',
                                        })
                                      : t('s4.dualTrack.admin.delegatedCardOnlyCallout', {
                                          defaultValue: 'Promo Card #{{code}}',
                                          code: camp.promo_card_code,
                                        })}
                                </span>
                              </div>

                              {Number(camp.agency_commission_coins || 0) > 0 ? (
                                <Badge
                                  variant="outline"
                                  className="gap-1 border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  {t('s4.dualTrack.admin.famoCommissionPaidBadge', {
                                    defaultValue: 'FAMO Commission Paid: +{{coins}} Coins',
                                    coins: Number(camp.agency_commission_coins).toLocaleString(),
                                  })}
                                </Badge>
                              ) : (
                                Number(camp.estimated_commission_coins || 0) > 0 && (
                                  <Badge
                                    variant="outline"
                                    className="gap-1 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
                                  >
                                    <Coins className="w-3 h-3" />
                                    {t('s4.dualTrack.admin.famoCommissionEstimatedBadge', {
                                      defaultValue: 'Estimated FAMO Commission on Approval: +{{coins}} Coins',
                                      coins: Number(camp.estimated_commission_coins).toLocaleString(),
                                    })}
                                  </Badge>
                                )
                              )}
                            </div>
                          )}
                          {camp.cta_target && (
                            <div className="text-xs flex items-center gap-1.5 pt-0.5">
                              <span className="text-slate-500 font-medium">{camp.cta_label || 'CTA'}:</span>
                              {/^https?:\/\//i.test(camp.cta_target) ? (
                                <a
                                  href={camp.cta_target}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-medium"
                                  dir="ltr"
                                >
                                  {camp.cta_target}
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                <Link to={camp.cta_target} className="text-indigo-600 hover:underline font-medium" dir="ltr">
                                  {camp.cta_target}
                                </Link>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {camp.banner_image_url && (
                        <img
                          src={camp.banner_image_url}
                          alt={camp.title}
                          className="w-full max-w-md h-36 object-cover rounded-xl border"
                        />
                      )}

                      {Array.isArray(camp.cards) && camp.cards.length > 0 && (
                        <div className="flex gap-2 overflow-x-auto pb-1">
                          {camp.cards.map((cd) => (
                            <div key={cd.id} className="w-36 shrink-0 rounded-xl border p-2 bg-slate-50 text-xs">
                              <img src={cd.image_url} alt={cd.title} className="w-full h-20 object-cover rounded-lg mb-1" />
                              <div className="font-semibold truncate">{cd.title}</div>
                              <div className="text-slate-500 truncate">{cd.cta_label}</div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t">
                        {camp.status === 'pending' && (
                          <>
                            <Input
                              placeholder={t('phase6.admin.ad_note_placeholder', { defaultValue: 'Reviewer note or rejection reason...' })}
                              value={notesById[camp.id] || ''}
                              onChange={(e) => setNotesById((prev) => ({ ...prev, [camp.id]: e.target.value }))}
                              className="flex-1"
                            />
                            <Button
                              onClick={() => handleReviewAd(camp, 'active')}
                              disabled={Boolean(busyKey)}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              {t('phase6.admin.approve_launch', { defaultValue: 'Approve & Launch' })}
                            </Button>
                            <Button
                              variant="destructive"
                              onClick={() => handleReviewAd(camp, 'rejected')}
                              disabled={Boolean(busyKey)}
                              className="gap-1.5"
                            >
                              <XCircle className="w-4 h-4" />
                              {t('phase6.admin.reject_refund', { defaultValue: 'Reject & 100% Refund' })}
                            </Button>
                          </>
                        )}
                        {camp.status === 'active' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleReviewAd(camp, 'paused')}
                            disabled={Boolean(busyKey)}
                            className="gap-1.5 ms-auto"
                          >
                            <PauseCircle className="w-4 h-4" />
                            {t('phase6.admin.pause_campaign', { defaultValue: 'Pause Campaign' })}
                          </Button>
                        )}
                        {camp.status === 'paused' && (
                          <Button
                            size="sm"
                            onClick={() => handleReviewAd(camp, 'active')}
                            disabled={Boolean(busyKey)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 ms-auto"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {t('phase6.admin.resume_campaign', { defaultValue: 'Resume Campaign' })}
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        </TabsContent>

        {/* TAB 3: PRICING & CREATOR MONETIZATION OVERRIDES */}
        <TabsContent value="pricing" className="space-y-6 mt-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('phase6.admin.pricing_title', { defaultValue: 'Verification Subscriptions & Ad Campaign Rates (Coins)' })}</CardTitle>
              <CardDescription>
                {t('phase6.admin.pricing_desc', {
                  defaultValue: 'Calibrated to 1,000 Coins = $1.00 USD with 100% automatic refunds when a request or campaign is rejected.',
                })}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSavePricing} className="space-y-5">
                <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <BadgeCheck className="w-4 h-4 text-sky-600" />
                    {t('phase6.admin.kyc_plans_heading', {
                      defaultValue: 'Time-Limited Verification Subscription Pricing & Multi-Year Discounts',
                    })}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                    <div className="space-y-1">
                      <Label>{t('phase6.admin.personal_monthly_coins', { defaultValue: 'Personal Base / Month' })}</Label>
                      <Input
                        type="number"
                        min={0}
                        value={kycPlansDraft.personal_monthly_coins}
                        onChange={(e) => setKycPlansDraft((p) => ({ ...p, personal_monthly_coins: Number(e.target.value || 0) }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>{t('phase6.admin.business_monthly_coins', { defaultValue: 'Business Base / Month' })}</Label>
                      <Input
                        type="number"
                        min={0}
                        value={kycPlansDraft.business_monthly_coins}
                        onChange={(e) => setKycPlansDraft((p) => ({ ...p, business_monthly_coins: Number(e.target.value || 0) }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>{t('phase6.admin.discount_1y_pct', { defaultValue: '1-Year Discount %' })}</Label>
                      <Input
                        type="number"
                        min={0}
                        max={90}
                        value={kycPlansDraft.d1y}
                        onChange={(e) => setKycPlansDraft((p) => ({ ...p, d1y: Number(e.target.value || 0) }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>{t('phase6.admin.discount_2y_pct', { defaultValue: '2-Year Discount %' })}</Label>
                      <Input
                        type="number"
                        min={0}
                        max={90}
                        value={kycPlansDraft.d2y}
                        onChange={(e) => setKycPlansDraft((p) => ({ ...p, d2y: Number(e.target.value || 0) }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>{t('phase6.admin.discount_3y_pct', { defaultValue: '3-Year Discount %' })}</Label>
                      <Input
                        type="number"
                        min={0}
                        max={90}
                        value={kycPlansDraft.d3y}
                        onChange={(e) => setKycPlansDraft((p) => ({ ...p, d3y: Number(e.target.value || 0) }))}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-700 pt-1">
                    <div className="rounded-lg bg-white border p-2">
                      <strong>{isAr ? 'معاينة اشتراك الأفراد:' : 'Personal Plans Preview:'}</strong>{' '}
                      1m: {planPreviewQuote(kycPlansDraft.personal_monthly_coins, 1, 0).toLocaleString()} •{' '}
                      1y: {planPreviewQuote(kycPlansDraft.personal_monthly_coins, 12, kycPlansDraft.d1y).toLocaleString()} •{' '}
                      2y: {planPreviewQuote(kycPlansDraft.personal_monthly_coins, 24, kycPlansDraft.d2y).toLocaleString()} •{' '}
                      3y: {planPreviewQuote(kycPlansDraft.personal_monthly_coins, 36, kycPlansDraft.d3y).toLocaleString()} Coins
                    </div>
                    <div className="rounded-lg bg-white border p-2">
                      <strong>{isAr ? 'معاينة اشتراك الأعمال:' : 'Business Plans Preview:'}</strong>{' '}
                      1m: {planPreviewQuote(kycPlansDraft.business_monthly_coins, 1, 0).toLocaleString()} •{' '}
                      1y: {planPreviewQuote(kycPlansDraft.business_monthly_coins, 12, kycPlansDraft.d1y).toLocaleString()} •{' '}
                      2y: {planPreviewQuote(kycPlansDraft.business_monthly_coins, 24, kycPlansDraft.d2y).toLocaleString()} •{' '}
                      3y: {planPreviewQuote(kycPlansDraft.business_monthly_coins, 36, kycPlansDraft.d3y).toLocaleString()} Coins
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <Label>{t('phase6.admin.fee_family_creation', { defaultValue: 'Family Creation Fee (Coins)' })}</Label>
                    <Input
                      type="number"
                      value={feesDraft.family_creation_coins}
                      onChange={(e) => setFeesDraft((p) => ({ ...p, family_creation_coins: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('phase6.admin.fee_personal_kyc', { defaultValue: 'Legacy Personal Reference (Coins)' })}</Label>
                    <Input
                      type="number"
                      value={feesDraft.personal_coins}
                      onChange={(e) => setFeesDraft((p) => ({ ...p, personal_coins: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('phase6.admin.fee_business_kyc', { defaultValue: 'Legacy Business Reference (Coins)' })}</Label>
                    <Input
                      type="number"
                      value={feesDraft.business_page_coins}
                      onChange={(e) => setFeesDraft((p) => ({ ...p, business_page_coins: Number(e.target.value) }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <Label>{t('phase6.admin.rate_promoted_post', { defaultValue: 'Promoted Post / Day (Coins)' })}</Label>
                    <Input
                      type="number"
                      value={adRatesDraft.promoted_post}
                      onChange={(e) => setAdRatesDraft((p) => ({ ...p, promoted_post: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('phase6.admin.rate_room_live', { defaultValue: 'Promoted Room / Live / Day' })}</Label>
                    <Input
                      type="number"
                      value={adRatesDraft.promoted_room_live}
                      onChange={(e) => setAdRatesDraft((p) => ({ ...p, promoted_room_live: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('phase6.admin.rate_banner', { defaultValue: 'Feed Banner / Day' })}</Label>
                    <Input
                      type="number"
                      value={adRatesDraft.banner}
                      onChange={(e) => setAdRatesDraft((p) => ({ ...p, banner: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('phase6.admin.rate_carousel', { defaultValue: 'Card Carousel / Day' })}</Label>
                    <Input
                      type="number"
                      value={adRatesDraft.carousel_shelf}
                      onChange={(e) => setAdRatesDraft((p) => ({ ...p, carousel_shelf: Number(e.target.value) }))}
                    />
                  </div>
                </div>

                <Button type="submit" disabled={busyKey === 'save-pricing'}>
                  {busyKey === 'save-pricing' ? <Loader2 className="w-4 h-4 animate-spin me-2" /> : null}
                  {t('phase6.admin.save_pricing_btn', { defaultValue: 'Save Pricing' })}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="w-5 h-5 text-fuchsia-600" />
                {t('phase6.admin.overrides_title', { defaultValue: 'Manual Creator Monetization Tier Overrides' })}
              </CardTitle>
              <CardDescription>
                {t('phase6.admin.overrides_desc', {
                  defaultValue: 'Manually unlock Tier 1 (Post Gifts), Tier 2 (Video View Rewards), or Tier 3 (Profile Gift Box) for specific creators.',
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleSaveOverride} className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                <AdminUserLookupField
                  label={t('phase7.admin.override_user_label', { defaultValue: 'Creator Account (Name or Profile #ID)' })}
                  valueUser={selectedOverrideUser}
                  onSelect={(u) => setSelectedOverrideUser(u)}
                />
                <div className="space-y-1">
                  <Label>{t('phase6.admin.override_note', { defaultValue: 'Admin Reason / Note' })}</Label>
                  <Textarea
                    rows={1}
                    placeholder={t('phase6.admin.override_note_placeholder', { defaultValue: 'Creator partnership...' })}
                    value={overrideNote}
                    onChange={(e) => setOverrideNote(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 md:col-span-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={forceTier1} onChange={(e) => setForceTier1(e.target.checked)} />
                    {t('phase6.admin.override_t1', { defaultValue: 'Unlock Tier 1 (Post Gifts)' })}
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={forceTier2} onChange={(e) => setForceTier2(e.target.checked)} />
                    {t('phase6.admin.override_t2', { defaultValue: 'Unlock Tier 2 (View Rewards)' })}
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={forceTier3} onChange={(e) => setForceTier3(e.target.checked)} />
                    {t('phase6.admin.override_t3', { defaultValue: 'Unlock Tier 3 (Profile Gifts)' })}
                  </label>
                  <Button type="submit" disabled={busyKey === 'save-override' || !selectedOverrideUser?.id} className="ms-auto">
                    {t('phase6.admin.save_override_btn', { defaultValue: 'Save Override' })}
                  </Button>
                </div>
              </form>

              {overview.monetization_overrides.length > 0 && (
                <div className="space-y-2 pt-3 border-t">
                  <p className="text-xs font-semibold text-slate-500">
                    {t('phase6.admin.active_overrides', { defaultValue: 'Active Overrides:' })}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {overview.monetization_overrides.map((ov) => (
                      <div key={ov.user_id} className="rounded-xl border p-3 text-xs flex items-center justify-between gap-2 bg-slate-50/60">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">
                            {ov.user?.name || `User #${ov.user?.profile_id || '—'}`} (#{ov.user?.profile_id || '—'})
                          </div>
                          <div className="text-slate-500">
                            T1: {ov.force_tier1 ? '✔' : '—'} • T2: {ov.force_tier2 ? '✔' : '—'} • T3: {ov.force_tier3 ? '✔' : '—'}
                          </div>
                          {ov.note && <div className="text-slate-600 mt-0.5">{ov.note}</div>}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelectedOverrideUser({
                                id: ov.user_id,
                                profile_id: ov.user?.profile_id || '',
                                name: ov.user?.name || `User #${ov.user?.profile_id || ''}`,
                                avatar_url: ov.user?.avatar_url || '',
                              });
                              setForceTier1(Boolean(ov.force_tier1));
                              setForceTier2(Boolean(ov.force_tier2));
                              setForceTier3(Boolean(ov.force_tier3));
                              setOverrideNote(ov.note || '');
                            }}
                          >
                            {t('phase7.common.edit', { defaultValue: 'Edit' })}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busyKey === `remove-ov-${ov.user_id}`}
                            onClick={() => handleRemoveOverride(ov)}
                            className="text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                          >
                            {t('phase7.common.remove', { defaultValue: 'Remove' })}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
