import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Briefcase,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  Eye,
  FilePlus2,
  Film,
  Globe,
  ImagePlus,
  Inbox,
  Layers,
  Link2,
  Loader2,
  Megaphone,
  MessageCircle,
  MousePointerClick,
  Plus,
  RefreshCw,
  Rocket,
  Send,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { DEFAULT_AVATAR } from '@/lib/constants';
import { getAllCountries } from '@/lib/countries';
import {
  AD_FORMATS,
  GEO_SCOPES,
  calculateAdCampaignQuote,
  listDigitalSellerRequests,
  reviewDigitalSellerRequest,
  uploadBusinessAsset,
} from '@/lib/phase6Service';
import {
  AGENCY_TRACKS,
  ALL_AD_FORMATS,
  DEFAULT_DUAL_TRACK_CONFIG,
  adAgencyCancelDelegationInvite,
  adAgencyCreateDelegationInvite,
  agencyCreateDelegatedCampaign,
  agencyPublishBusinessPagePost,
  buildAdAgencyApplyUrl,
  buildDelegationShareUrl,
  buildReferralShareUrl,
  computeCommissionCoins,
  computePromoCardAvailable,
  getMyAgencyGrowthHub,
  hasAdAgencyTrack,
  hasCreatorTrack,
  listAdAgencyClientRequests,
  listAdAgencyCreatorApplications,
  normalizeAgencyTrack,
  reviewAdAgencyCreatorApplication,
} from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import AdAgencyOffersBuilder from '@/components/family/AdAgencyOffersBuilder';
import AdAgencyCelebritiesPanel from '@/components/family/AdAgencyCelebritiesPanel';
import AdAgencyClientRequestsPanel from '@/components/family/AdAgencyClientRequestsPanel';

const DEFAULT_SCOPES = {
  manage_campaigns: true,
  publish_posts: true,
  view_analytics: true,
};

const EMPTY_CAROUSEL_CARD = () => ({
  id:
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  image_url: '',
  title: '',
  price_label: '',
  cta_type: 'url',
  cta_label: 'Learn More',
  cta_target: '',
});

const STATUS_BADGE_MAP = {
  active: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  paid: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  pending: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200',
  revoked: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
  rejected: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
  reversed: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
  declined: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  expired: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  exhausted: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  refunded: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300',
  cancelled: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  paused: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200',
};

export default function AdAgencyStudioPanel({
  hubData = null,
  onRefresh = null,
  agencyIdOverride = null,
  initialSubTab = null,
}) {
  const { user, userProfile } = useAuth();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');

  const [localHub, setLocalHub] = useState(hubData);
  const [loading, setLoading] = useState(!hubData);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [subTab, setSubTab] = useState(initialSubTab || 'delegations');

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  // Delegation Invite state
  const [clientProfileId, setClientProfileId] = useState('');
  const [clientPreview, setClientPreview] = useState(null);
  const [clientPreviewLoading, setClientPreviewLoading] = useState(false);
  const [clientPreviewError, setClientPreviewError] = useState('');
  const [cancelingDelegationId, setCancelingDelegationId] = useState('');
  const [inviteNote, setInviteNote] = useState('');
  const [inviteScopes, setInviteScopes] = useState(DEFAULT_SCOPES);
  const [invitingInApp, setInvitingInApp] = useState(false);
  const [generatingLink, setGeneratingLink] = useState(false);
  const [generatedLink, setGeneratedLink] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  // Campaign Launcher state
  const [selectedCardId, setSelectedCardId] = useState('');
  const [campaignPageId, setCampaignPageId] = useState('');
  const [format, setFormat] = useState('promoted_post');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [disclosureLabel, setDisclosureLabel] = useState('Partner Spotlight');
  const [geoScope, setGeoScope] = useState('single_country');
  const [selectedCountries, setSelectedCountries] = useState(['SA']);
  const [countrySearch, setCountrySearch] = useState('');
  const [countries, setCountries] = useState([]);
  const [durationDays, setDurationDays] = useState(7);
  const [targetPostId, setTargetPostId] = useState('');
  const [promotedPostUrl, setPromotedPostUrl] = useState('');
  const [promotedPostCtaLabel, setPromotedPostCtaLabel] = useState('');
  const [targetRoomId, setTargetRoomId] = useState('');
  const [targetBroadcastId, setTargetBroadcastId] = useState('');
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Visit Page');
  const [ctaTarget, setCtaTarget] = useState('');
  const [carouselCards, setCarouselCards] = useState([
    EMPTY_CAROUSEL_CARD(),
    EMPTY_CAROUSEL_CARD(),
  ]);
  const [uploadingKey, setUploadingKey] = useState('');
  const [quote, setQuote] = useState(null);
  const [launchingCampaign, setLaunchingCampaign] = useState(false);

  // Client Business Page Post Publisher state
  const [postDelegationId, setPostDelegationId] = useState('');
  const [postPageId, setPostPageId] = useState('');
  const [postCaption, setPostCaption] = useState('');
  const [postMediaUrl, setPostMediaUrl] = useState('');
  const [postVisibility, setPostVisibility] = useState('public');
  const [publishingPost, setPublishingPost] = useState(false);

  // Digital Creators Store Approval & Join Applications for this Ad Agency
  const [creatorRequests, setCreatorRequests] = useState([]);
  const [creatorApplications, setCreatorApplications] = useState([]);
  const [newClientRequestsCount, setNewClientRequestsCount] = useState(0);
  const [loadingCreators, setLoadingCreators] = useState(false);
  const [busyCreatorPageId, setBusyCreatorPageId] = useState('');
  const [busyApplicationId, setBusyApplicationId] = useState('');

  const activeHub = hubData || localHub;
  const isLeader = Boolean(activeHub?.is_leader);
  const isManager = Boolean(activeHub?.is_manager ?? activeHub?.is_leader);

  const loadHub = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError('');
    try {
      const res = await getMyAgencyGrowthHub(agencyIdOverride || null);
      setLocalHub(res);
    } catch (err) {
      setError(
        err?.message ||
          t('s4.dualTrack.studio.loadFailed', { defaultValue: 'Could not load Ad Agency Client Studio.' })
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t, agencyIdOverride]);

  useEffect(() => {
    if (hubData) {
      setLocalHub(hubData);
      setLoading(false);
      return;
    }
    loadHub();
  }, [hubData, loadHub]);

  useEffect(() => {
    getAllCountries()
      .then((list) => setCountries(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  // Debounced live preview for invited FAMO client by Profile #ID
  useEffect(() => {
    const raw = String(clientProfileId || '').trim();
    const numericId = parseInt(raw, 10);
    if (!raw || Number.isNaN(numericId) || numericId <= 0) {
      setClientPreview(null);
      setClientPreviewError('');
      setClientPreviewLoading(false);
      return undefined;
    }

    let active = true;
    setClientPreviewLoading(true);
    setClientPreviewError('');
    const timer = setTimeout(async () => {
      try {
        const { data, error: previewErr } = await supabase.rpc('get_profile_preview_by_profile_id', {
          p_profile_id: numericId,
        });
        if (!active) return;
        if (previewErr) throw previewErr;
        if (Array.isArray(data) && data.length > 0) {
          setClientPreview(data[0]);
          setClientPreviewError('');
        } else {
          setClientPreview(null);
          setClientPreviewError(
            isAr ? 'لم يتم العثور على مستخدم بهذا المعرّف.' : 'No user found with this Profile ID.'
          );
        }
      } catch {
        if (!active) return;
        setClientPreview(null);
        setClientPreviewError(
          isAr ? 'تعذر البحث عن المستخدم.' : 'Could not search for profile.'
        );
      } finally {
        if (active) setClientPreviewLoading(false);
      }
    }, 450);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [clientProfileId, isAr]);

  const refreshAll = async () => {
    if (onRefresh) {
      setRefreshing(true);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
      }
      return;
    }
    await loadHub({ silent: true });
  };

  const agency = activeHub?.agency || {};
  const normalizedTrack = normalizeAgencyTrack(agency.agency_type);
  const hasAdTrack = hasAdAgencyTrack(agency) || hasAdAgencyTrack(normalizedTrack);

  const loadAgencyCreatorRequests = useCallback(async () => {
    if (!agency?.id || !hasAdTrack || !isManager) {
      setCreatorRequests([]);
      setCreatorApplications([]);
      return;
    }
    setLoadingCreators(true);
    try {
      const [items, appsRes, reqRes] = await Promise.all([
        listDigitalSellerRequests(agency.id).catch(() => []),
        listAdAgencyCreatorApplications(agency.id).catch(() => ({ items: [] })),
        listAdAgencyClientRequests(agency.id).catch(() => ({ items: [] })),
      ]);
      setCreatorRequests(Array.isArray(items) ? items : []);
      setCreatorApplications(Array.isArray(appsRes?.items) ? appsRes.items : []);
      const clientReqs = Array.isArray(reqRes?.items) ? reqRes.items : [];
      setNewClientRequestsCount(clientReqs.filter((r) => r.status === 'new').length);
    } catch {
      setCreatorRequests([]);
      setCreatorApplications([]);
    } finally {
      setLoadingCreators(false);
    }
  }, [agency?.id, hasAdTrack, isManager]);

  useEffect(() => {
    void loadAgencyCreatorRequests();
  }, [loadAgencyCreatorRequests]);

  const handleReviewCreatorApplication = async (applicationId, decision) => {
    if (!applicationId || busyApplicationId) return;
    setBusyApplicationId(applicationId);
    try {
      await reviewAdAgencyCreatorApplication(applicationId, decision);
      toast({
        title:
          decision === 'approved'
            ? isAr
              ? 'تم قبول المبدع وإضافته لفريق الوكالة'
              : 'Creator approved & added to team'
            : isAr
            ? 'تم رفض طلب الانضمام'
            : 'Application declined',
      });
      await loadAgencyCreatorRequests();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنفيذ الإجراء' : 'Action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyApplicationId('');
    }
  };

  const handleReviewCreatorJoin = async (pageId, decision) => {
    if (!pageId || busyCreatorPageId) return;
    setBusyCreatorPageId(pageId);
    try {
      await reviewDigitalSellerRequest(pageId, decision);
      toast({
        title:
          decision === 'approved'
            ? isAr ? 'تم قبول الصانع وتفعيل متجره الرقمي' : 'Creator accepted & Digital Store enabled'
            : decision === 'rejected'
              ? isAr ? 'تم رفض الطلب' : 'Request declined'
              : isAr ? 'تم فك ارتباط الصانع بالوكالة' : 'Creator unlinked',
      });
      await loadAgencyCreatorRequests();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنفيذ الإجراء' : 'Action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyCreatorPageId('');
    }
  };
  const isHybrid =
    normalizedTrack === AGENCY_TRACKS.HYBRID ||
    (hasCreatorTrack(agency) && hasAdAgencyTrack(agency));
  const adCommissionRate = Number(
    agency.effective_ad_commission_pct ?? DEFAULT_DUAL_TRACK_CONFIG.ad_agency_commission_pct
  );

  const delegations = useMemo(
    () => (Array.isArray(activeHub?.delegations) ? activeHub.delegations : []),
    [activeHub?.delegations]
  );
  const promoCards = useMemo(
    () => (Array.isArray(activeHub?.promo_cards) ? activeHub.promo_cards : []),
    [activeHub?.promo_cards]
  );
  const delegatedCampaigns = useMemo(
    () => (Array.isArray(activeHub?.delegated_campaigns) ? activeHub.delegated_campaigns : []),
    [activeHub?.delegated_campaigns]
  );
  const adCommissions = useMemo(
    () => (Array.isArray(activeHub?.ad_commissions) ? activeHub.ad_commissions : []),
    [activeHub?.ad_commissions]
  );

  const delegationById = useMemo(
    () => Object.fromEntries(delegations.map((d) => [d.id, d])),
    [delegations]
  );

  const launchableCards = useMemo(
    () =>
      promoCards.filter((card) => {
        const avail = computePromoCardAvailable(card);
        const del = delegationById[card.delegation_id];
        return (
          card.status === 'active' &&
          avail > 0 &&
          (!del || (del.status === 'active' && del.scopes?.manage_campaigns !== false))
        );
      }),
    [promoCards, delegationById]
  );

  useEffect(() => {
    if (!selectedCardId && launchableCards.length > 0) {
      setSelectedCardId(launchableCards[0].id);
    } else if (
      selectedCardId &&
      launchableCards.length > 0 &&
      !launchableCards.some((c) => c.id === selectedCardId)
    ) {
      setSelectedCardId(launchableCards[0].id);
    }
  }, [launchableCards, selectedCardId]);

  const selectedCard = useMemo(
    () => launchableCards.find((c) => c.id === selectedCardId) || null,
    [launchableCards, selectedCardId]
  );

  const selectedCardDelegation = useMemo(
    () => (selectedCard ? delegationById[selectedCard.delegation_id] || null : null),
    [selectedCard, delegationById]
  );

  const allowedFormatsForCard = useMemo(() => {
    const allowed = Array.isArray(selectedCard?.allowed_formats) && selectedCard.allowed_formats.length > 0
      ? selectedCard.allowed_formats
      : ALL_AD_FORMATS;
    return AD_FORMATS.filter((f) => allowed.includes(f.id));
  }, [selectedCard]);

  useEffect(() => {
    if (allowedFormatsForCard.length > 0 && !allowedFormatsForCard.some((f) => f.id === format)) {
      setFormat(allowedFormatsForCard[0].id);
    }
  }, [allowedFormatsForCard, format]);

  const availablePagesForSelectedCard = useMemo(() => {
    if (!selectedCard) return [];
    const pages = Array.isArray(selectedCardDelegation?.client_pages)
      ? selectedCardDelegation.client_pages
      : [];
    if (selectedCard.business_page_id) {
      const matched = pages.filter((p) => p.id === selectedCard.business_page_id);
      if (matched.length > 0) return matched;
      if (selectedCard.business_page) return [selectedCard.business_page];
    }
    return pages;
  }, [selectedCard, selectedCardDelegation]);

  useEffect(() => {
    if (!selectedCard) {
      setCampaignPageId('');
      return;
    }
    if (selectedCard.business_page_id) {
      setCampaignPageId(selectedCard.business_page_id);
    } else if (availablePagesForSelectedCard.length > 0) {
      setCampaignPageId((prev) =>
        availablePagesForSelectedCard.some((p) => p.id === prev)
          ? prev
          : availablePagesForSelectedCard[0].id
      );
    } else {
      setCampaignPageId('');
    }
    setTargetPostId('');
    setTargetRoomId('');
    setTargetBroadcastId('');
  }, [selectedCard, availablePagesForSelectedCard]);

  useEffect(() => {
    if (subTab !== 'launch' || !selectedCard) return;
    const clampedDays = Math.min(30, Math.max(1, Number(durationDays) || 7));
    calculateAdCampaignQuote(format, clampedDays, geoScope)
      .then((q) => setQuote(q))
      .catch(() => {});
  }, [subTab, selectedCard, format, durationDays, geoScope]);

  const publishableDelegations = useMemo(
    () =>
      delegations.filter((d) => {
        const hasPages =
          Boolean(d.business_page?.id) ||
          (Array.isArray(d.client_pages) && d.client_pages.length > 0);
        return d.status === 'active' && d.scopes?.publish_posts !== false && hasPages;
      }),
    [delegations]
  );

  useEffect(() => {
    if (!postDelegationId && publishableDelegations.length > 0) {
      setPostDelegationId(publishableDelegations[0].id);
    }
  }, [publishableDelegations, postDelegationId]);

  const selectedPostDelegation = useMemo(
    () => publishableDelegations.find((d) => d.id === postDelegationId) || null,
    [publishableDelegations, postDelegationId]
  );

  const publishablePages = useMemo(() => {
    if (!selectedPostDelegation) return [];
    if (selectedPostDelegation.business_page_id) {
      const fromList = (selectedPostDelegation.client_pages || []).filter(
        (p) => p.id === selectedPostDelegation.business_page_id
      );
      if (fromList.length > 0) return fromList;
      return selectedPostDelegation.business_page ? [selectedPostDelegation.business_page] : [];
    }
    return Array.isArray(selectedPostDelegation.client_pages)
      ? selectedPostDelegation.client_pages
      : [];
  }, [selectedPostDelegation]);

  useEffect(() => {
    if (publishablePages.length === 0) {
      setPostPageId('');
      return;
    }
    setPostPageId((prev) =>
      publishablePages.some((p) => p.id === prev) ? prev : publishablePages[0].id
    );
  }, [publishablePages]);

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) =>
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.nameAr || '').toLowerCase().includes(q) ||
        String(c.code || '').toLowerCase().startsWith(q)
    );
  }, [countries, countrySearch]);

  const toggleScope = (key) => {
    setInviteScopes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const copyText = async (text, key = 'main') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast({
        title: t('s4.dualTrack.studio.linkCopied', { defaultValue: 'Link copied' }),
      });
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      toast({
        title: t('s4.dualTrack.referral.copyBlocked', { defaultValue: 'Could not copy automatically. Copy the link manually.' }),
        variant: 'destructive',
      });
    }
  };

  const handleShareDelegationLink = async (url) => {
    if (!url) return;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: agency.name || t('s4.dualTrack.tracks.adAgencyTitle', { defaultValue: 'Advertising Agency' }),
          text: t('s4.dualTrack.studio.shareDelegationText', {
            name: agency.name || 'Famo Ad Agency',
            defaultValue: 'Authorize our agency to manage your campaigns safely via Famo Promo Cards.',
          }),
          url,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    await copyText(url, 'generated');
  };

  const mapStudioError = (err) => {
    const code = err?.code;
    if (code === 'team_member_cannot_be_client') {
      return t('s4.dualTrack.studio.errTeamMemberCannotBeClient', {
        defaultValue: 'Agency team members cannot be invited as external clients.',
      });
    }
    if (code === 'client_not_found') {
      return t('s4.dualTrack.studio.errClientNotFound', {
        defaultValue: 'No FAMO profile was found with that ID.',
      });
    }
    if (code === 'delegation_already_exists') {
      return t('s4.dualTrack.studio.errDelegationExists', {
        defaultValue: 'A pending or active delegation already exists for this client.',
      });
    }
    if (code === 'insufficient_promo_card_balance') {
      return t('s4.dualTrack.studio.errInsufficientPromoCard', {
        required: err.requiredCoins || 0,
        available: err.availableCoins || 0,
        defaultValue: 'Promo Card balance too low (required {{required}}, available {{available}} Coins).',
      });
    }
    if (code === 'scope_manage_campaigns_denied' || code === 'scope_publish_posts_denied') {
      return t('s4.dualTrack.studio.errScopeDenied', {
        defaultValue: 'This client delegation does not include permission for that action.',
      });
    }
    return err?.message || t('s4.dualTrack.common.actionFailed', { defaultValue: 'Action failed' });
  };

  const handleInviteByProfileId = async (e) => {
    e.preventDefault();
    const cleaned = clientProfileId.trim();
    if (!cleaned) {
      toast({
        title: t('s4.dualTrack.studio.profileIdRequired', { defaultValue: 'Enter the client profile ID' }),
        variant: 'destructive',
      });
      return;
    }
    setInvitingInApp(true);
    try {
      await adAgencyCreateDelegationInvite({
        clientProfileId: cleaned,
        scopes: inviteScopes,
        note: inviteNote.trim() || null,
        agencyId: agencyIdOverride || agency?.id || null,
      });
      setClientProfileId('');
      setClientPreview(null);
      setInviteNote('');
      toast({
        title: t('s4.dualTrack.studio.inviteSentTitle', { defaultValue: 'Client Delegation Invite Sent' }),
        description: t('s4.dualTrack.studio.inviteSentDesc', {
          defaultValue: 'The client can accept or adjust permissions directly in their Ads Center.',
        }),
      });
      await refreshAll();
    } catch (err) {
      toast({
        title: t('s4.dualTrack.studio.inviteFailed', { defaultValue: 'Could not send invite' }),
        description: mapStudioError(err),
        variant: 'destructive',
      });
    } finally {
      setInvitingInApp(false);
    }
  };

  const handleGenerateExternalLink = async () => {
    setGeneratingLink(true);
    try {
      const res = await adAgencyCreateDelegationInvite({
        clientProfileId: null,
        scopes: inviteScopes,
        note: inviteNote.trim() || null,
        agencyId: agencyIdOverride || agency?.id || null,
      });
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://getfamo.com';
      const url = buildDelegationShareUrl(
        origin,
        res.invite_token,
        res.referral_code || agency.referral_code || ''
      );
      setGeneratedLink(url);
      toast({
        title: t('s4.dualTrack.studio.externalLinkReady', { defaultValue: 'Client Delegation Link Generated' }),
      });
      await refreshAll();
    } catch (err) {
      toast({
        title: t('s4.dualTrack.studio.linkGenerateFailed', { defaultValue: 'Could not generate delegation link' }),
        description: mapStudioError(err),
        variant: 'destructive',
      });
    } finally {
      setGeneratingLink(false);
    }
  };

  const handleCancelDelegationInvite = async (delegation) => {
    if (!delegation?.id || cancelingDelegationId) return;
    const msg = isAr
      ? 'هل تريد إلغاء دعوة التفويض المعلّقة هذه؟'
      : 'Cancel this pending delegation invite?';
    if (!window.confirm(msg)) return;
    setCancelingDelegationId(delegation.id);
    try {
      await adAgencyCancelDelegationInvite(delegation.id);
      toast({
        title: isAr ? 'تم إلغاء دعوة التفويض' : 'Delegation invite cancelled',
      });
      await refreshAll();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إلغاء الدعوة' : 'Could not cancel invite',
        description: mapStudioError(err),
        variant: 'destructive',
      });
    } finally {
      setCancelingDelegationId('');
    }
  };

  const handleUploadCreative = async (key, file, cardIdx = null) => {
    if (!file || !user?.id) return;
    setUploadingKey(key);
    try {
      const { publicUrl } = await uploadBusinessAsset(user.id, file, 'ad-creatives');
      if (key === 'post_media') {
        setPostMediaUrl(publicUrl);
      } else if (cardIdx !== null) {
        setCarouselCards((prev) =>
          prev.map((card, idx) => (idx === cardIdx ? { ...card, image_url: publicUrl } : card))
        );
      } else {
        setBannerImageUrl(publicUrl);
      }
    } catch (err) {
      toast({
        title: t('s4.dualTrack.studio.uploadFailed', { defaultValue: 'Image upload failed' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setUploadingKey('');
    }
  };

  const toggleCountry = (code) => {
    if (geoScope === 'single_country') {
      setSelectedCountries([code]);
      return;
    }
    setSelectedCountries((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code]
    );
  };

  const handleLaunchCampaign = async (e) => {
    e.preventDefault();
    if (!selectedCard) return;
    if (title.trim().length < 2) {
      toast({
        title: t('s4.dualTrack.studio.campaignTitleRequired', { defaultValue: 'Enter a campaign title (at least 2 characters)' }),
        variant: 'destructive',
      });
      return;
    }
    if (format === 'promoted_post' && !targetPostId) {
      toast({
        title: t('s4.dualTrack.studio.selectClientPost', { defaultValue: 'Select a client post to promote' }),
        variant: 'destructive',
      });
      return;
    }
    if (format === 'promoted_room_live' && !targetRoomId && !targetBroadcastId) {
      toast({
        title: t('s4.dualTrack.studio.selectClientRoomOrLive', { defaultValue: 'Select a client voice room or active live stream' }),
        variant: 'destructive',
      });
      return;
    }
    if (format === 'banner' && !bannerImageUrl) {
      toast({
        title: t('s4.dualTrack.studio.bannerImageRequired', { defaultValue: 'Upload a banner creative image first' }),
        variant: 'destructive',
      });
      return;
    }
    if (
      format === 'carousel_shelf' &&
      (carouselCards.length < 2 ||
        carouselCards.length > 6 ||
        carouselCards.some((c) => !c.image_url || c.title.trim().length < 2))
    ) {
      toast({
        title: t('s4.dualTrack.studio.carouselRequired', { defaultValue: 'Carousel requires 2 to 6 cards, each with an image and title' }),
        variant: 'destructive',
      });
      return;
    }

    const clampedDays = Math.min(30, Math.max(1, Math.round(Number(durationDays) || 7)));
    setLaunchingCampaign(true);
    try {
      const rawPostUrl = promotedPostUrl.trim();
      const normalizedPostUrl = rawPostUrl
        ? /^https?:\/\//i.test(rawPostUrl) || rawPostUrl.startsWith('/')
          ? rawPostUrl
          : `https://${rawPostUrl}`
        : '';
      const resolvedCtaType =
        format === 'promoted_post'
          ? normalizedPostUrl
            ? 'url'
            : campaignPageId || selectedCard.business_page_id
              ? 'business_page'
              : 'post'
          : campaignPageId && !ctaTarget.trim()
            ? 'business_page'
            : 'url';
      const resolvedCtaLabel =
        format === 'promoted_post'
          ? normalizedPostUrl
            ? promotedPostCtaLabel.trim() || (isAr ? 'زيارة الموقع' : 'Visit Website')
            : null
          : ctaLabel.trim() || null;
      const resolvedCtaTarget =
        format === 'promoted_post'
          ? normalizedPostUrl || null
          : ctaTarget.trim() || (campaignPageId ? `/business/${campaignPageId}` : null);

      const payload = {
        format,
        business_page_id: campaignPageId || selectedCard.business_page_id || null,
        title: title.trim(),
        subtitle: subtitle.trim(),
        disclosure_label: disclosureLabel,
        target_post_id: format === 'promoted_post' ? targetPostId : null,
        target_room_id: format === 'promoted_room_live' ? targetRoomId || null : null,
        target_broadcast_id: format === 'promoted_room_live' ? targetBroadcastId || null : null,
        banner_image_url: format === 'banner' ? bannerImageUrl : null,
        cta_type: resolvedCtaType,
        cta_label: resolvedCtaLabel,
        cta_target: resolvedCtaTarget,
        geo_scope: geoScope,
        target_countries: geoScope === 'global' ? [] : selectedCountries,
        duration_days: clampedDays,
        cards: format === 'carousel_shelf' ? carouselCards : [],
      };
      const res = await agencyCreateDelegatedCampaign(selectedCard.id, payload);
      toast({
        title: t('s4.dualTrack.studio.campaignLaunchedTitle', { defaultValue: 'Delegated Campaign Submitted' }),
        description: t('s4.dualTrack.studio.campaignLaunchedDesc', {
          cost: Number(res.total_cost_coins || 0).toLocaleString(locale),
          code: res.promo_card_code || selectedCard.card_code,
          defaultValue: 'Reserved {{cost}} Coins on #{{code}} for admin moderation.',
        }),
      });
      setTitle('');
      setSubtitle('');
      setBannerImageUrl('');
      setTargetPostId('');
      setPromotedPostUrl('');
      setPromotedPostCtaLabel('');
      setTargetRoomId('');
      setTargetBroadcastId('');
      await refreshAll();
      setSubTab('commissions');
    } catch (err) {
      toast({
        title: t('s4.dualTrack.studio.campaignLaunchFailed', { defaultValue: 'Could not launch campaign' }),
        description: mapStudioError(err),
        variant: 'destructive',
      });
    } finally {
      setLaunchingCampaign(false);
    }
  };

  const handlePublishClientPost = async (e) => {
    e.preventDefault();
    if (!postDelegationId || !postPageId || !postCaption.trim()) return;
    setPublishingPost(true);
    try {
      await agencyPublishBusinessPagePost({
        delegationId: postDelegationId,
        businessPageId: postPageId,
        caption: postCaption.trim(),
        visibility: postVisibility,
        mediaUrl: postMediaUrl || null,
      });
      setPostCaption('');
      setPostMediaUrl('');
      toast({
        title: t('s4.dualTrack.studio.clientPostPublished', { defaultValue: 'Post Published to Client Business Page' }),
      });
      await refreshAll();
    } catch (err) {
      toast({
        title: t('s4.dualTrack.studio.clientPostFailed', { defaultValue: 'Could not publish client post' }),
        description: mapStudioError(err),
        variant: 'destructive',
      });
    } finally {
      setPublishingPost(false);
    }
  };

  const renderStatusLabel = (status) => {
    const key = String(status || '').toLowerCase();
    const labels = {
      active: isAr ? 'نشط' : 'Active',
      pending: isAr ? 'قيد الانتظار' : 'Pending',
      revoked: isAr ? 'ملغي' : 'Revoked',
      rejected: isAr ? 'مرفوض' : 'Rejected',
      paid: isAr ? 'مدفوع' : 'Paid',
      reversed: isAr ? 'مسترجع' : 'Reversed',
      exhausted: isAr ? 'مكتمل الاستهلاك' : 'Exhausted',
      refunded: isAr ? 'مسترد' : 'Refunded',
      paused: isAr ? 'متوقف مؤقتاً' : 'Paused',
      declined: isAr ? 'مرفوض من العميل' : 'Declined',
      expired: isAr ? 'منتهي' : 'Expired',
      cancelled: isAr ? 'ملغي' : 'Cancelled',
    };
    return labels[key] || status;
  };

  const renderFormatLabel = (fmtId) => {
    const meta = AD_FORMATS.find((f) => f.id === fmtId);
    if (!meta) return fmtId;
    return isAr ? meta.labelAr : meta.labelEn;
  };

  const scopeLabel = (key) => {
    if (key === 'manage_campaigns') {
      return t('s4.dualTrack.scopes.manageCampaigns', { defaultValue: 'Manage Campaigns' });
    }
    if (key === 'publish_posts') {
      return t('s4.dualTrack.scopes.publishPosts', { defaultValue: 'Publish Business Posts' });
    }
    return t('s4.dualTrack.scopes.viewAnalytics', { defaultValue: 'View Analytics' });
  };

  if (loading) {
    return (
      <div dir={i18n.dir()} className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500 dark:text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{t('s4.dualTrack.studio.loading', { defaultValue: 'Loading Ad Agency Client Studio...' })}</span>
      </div>
    );
  }

  if (error) {
    return (
      <div dir={i18n.dir()} className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 flex items-center justify-between gap-3">
        <span>{error}</span>
        <Button type="button" size="sm" variant="outline" onClick={() => loadHub()}>
          {t('s4.dualTrack.common.retry', { defaultValue: 'Retry' })}
        </Button>
      </div>
    );
  }

  const quoteCost = Number(quote?.total_cost_coins || 0);
  const selectedCardAvail = selectedCard ? computePromoCardAvailable(selectedCard) : 0;
  const estCommissionCoins = computeCommissionCoins(quoteCost, adCommissionRate);
  const clientPosts = Array.isArray(selectedCardDelegation?.client_posts)
    ? selectedCardDelegation.client_posts
    : [];
  const clientRooms = Array.isArray(selectedCardDelegation?.client_rooms)
    ? selectedCardDelegation.client_rooms
    : [];
  const clientBroadcasts = Array.isArray(selectedCardDelegation?.client_broadcasts)
    ? selectedCardDelegation.client_broadcasts
    : [];
  const whatsappHref = generatedLink
    ? `https://wa.me/?text=${encodeURIComponent(
        `${t('s4.dualTrack.studio.shareDelegationText', {
          name: agency.name || 'Famo Ad Agency',
          defaultValue: 'Authorize our agency to manage your campaigns safely via Famo Promo Cards.',
        })} ${generatedLink}`
      )}`
    : '';

  if (!hasAdTrack) {
    return (
      <div
        dir={i18n.dir()}
        className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
      >
        {t('phase21.studio.adCapabilityRequired', {
          defaultValue: 'Ad Agency Client Studio is available for Advertising and Hybrid agencies.',
        })}
      </div>
    );
  }

  return (
    <div dir={i18n.dir()} className="space-y-4">
      {/* Compact KPI Summary Bar (Owner-only commissions hidden from regular team members) */}
      <div className={`grid grid-cols-2 ${isLeader ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-2.5`}>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {isAr ? 'العملاء النشطون' : 'Active Clients'}
          </p>
          <p className="mt-1 text-xl font-black text-sky-700 dark:text-sky-300" dir="ltr">
            {delegations.filter((d) => d.status === 'active').length.toLocaleString('en-US')}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {isAr ? 'رصيد كروت الترويج المتاح' : 'Available Promo Coins'}
          </p>
          <p className="mt-1 text-xl font-black text-amber-700 dark:text-amber-300" dir="ltr">
            {promoCards
              .filter((c) => c.status === 'active')
              .reduce((sum, c) => sum + computePromoCardAvailable(c), 0)
              .toLocaleString('en-US')}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {isAr ? 'الحملات المفوّضة' : 'Delegated Campaigns'}
          </p>
          <p className="mt-1 text-xl font-black text-indigo-700 dark:text-indigo-300" dir="ltr">
            {delegatedCampaigns.length.toLocaleString('en-US')}
          </p>
        </div>
        {isLeader && (
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {isAr ? 'عمولات فامو للوكيل' : 'Owner FAMO Commissions'}
            </p>
            <p className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
              +
              {adCommissions
                .filter((cm) => cm.status === 'paid')
                .reduce((sum, cm) => sum + Number(cm.commission_coins || 0), 0)
                .toLocaleString('en-US')}
            </p>
          </div>
        )}
      </div>

      {/* Separation Notice + Rate Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-500/30 dark:bg-amber-950/25">
        <div className="flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-100">
          <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              {t('s4.dualTrack.studio.separationTitle', {
                defaultValue: 'Clients & Internal Team Members Are Strictly Separate',
              })}
            </p>
            <p className="mt-0.5 text-amber-800/90 dark:text-amber-200/80 leading-relaxed">
              {isHybrid
                ? t('phase21.studio.hybridSeparationBody', {
                    defaultValue:
                      'Your internal creators and agency staff collaborate inside Family HQ (and can accept Influencer Sponsorships), while external brand Clients authorize Promo Cards separately without entering your Family roster or chat.',
                  })
                : t('s4.dualTrack.studio.separationBody', {
                    defaultValue:
                      'Your agency team members (designers & campaign managers) collaborate inside Family HQ, while Clients authorize Promo Cards externally without entering your Family roster or chat.',
                  })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isHybrid ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-300 bg-gradient-to-r from-purple-50 to-amber-50 px-3 py-1 text-xs font-semibold text-purple-900 dark:border-purple-400/40 dark:from-purple-500/20 dark:to-amber-500/20 dark:text-amber-200">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t('phase21.tracks.hybridTitle', { defaultValue: 'Full-Service Agency' })}
            </span>
          ) : null}
          {isLeader && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200">
              <Coins className="h-3.5 w-3.5" />
              {t('s4.dualTrack.studio.commissionRateBadge', {
                rate: adCommissionRate,
                defaultValue: '+{{rate}}% FAMO Commission',
              })}
            </span>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={refreshAll}
            disabled={refreshing}
            className="dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* 4 Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          {
            id: 'delegations',
            icon: Users,
            label: t('s4.dualTrack.studio.tabs.delegations', {
              count: delegations.length,
              defaultValue: 'Clients & Invites ({{count}})',
            }),
          },
          {
            id: 'cards',
            icon: CreditCard,
            label: t('s4.dualTrack.studio.tabs.cards', {
              count: promoCards.length,
              defaultValue: 'Promo Cards ({{count}})',
            }),
          },
          {
            id: 'launch',
            icon: Rocket,
            label: t('s4.dualTrack.studio.tabs.launch', {
              defaultValue: 'Launch & Publish',
            }),
          },
          {
            id: 'commissions',
            icon: BarChart3,
            label: t('s4.dualTrack.studio.tabs.commissions', {
              count: delegatedCampaigns.length,
              defaultValue: 'Campaigns & Payouts ({{count}})',
            }),
          },
          ...(isManager
            ? [
                {
                  id: 'requests',
                  icon: Inbox,
                  label: isAr ? 'طلبات العملاء' : 'Client Requests',
                  pendingBadge: newClientRequestsCount,
                },
                {
                  id: 'offers',
                  icon: Layers,
                  label: isAr ? 'باقاتي وعروضي' : 'Offers & Packages',
                },
                {
                  id: 'celebrities',
                  icon: Crown,
                  label: isAr ? 'المشاهير وإعلانات الفيديو' : 'Celebrity Video Ads',
                },
                {
                  id: 'creators',
                  icon: Sparkles,
                  label: isAr
                    ? 'صناع المحتوى وطلبات الاعتماد'
                    : 'Creators & Approvals',
                  pendingBadge:
                    creatorRequests.filter((r) => r.digital_seller_status === 'pending').length +
                    creatorApplications.filter((a) => a.status === 'pending').length,
                },
              ]
            : []),
        ].map(({ id, icon: TabIcon, label, pendingBadge = 0 }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              subTab === id
                ? 'border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-400/60 dark:bg-amber-500/20 dark:text-amber-100'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <TabIcon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
            {pendingBadge > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold animate-pulse">
                {pendingBadge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: DELEGATIONS & INVITES */}
      {subTab === 'delegations' && (
        <div className="space-y-4">
          {/* Static Agency Referral Link vs Custom Delegation Link Explainer */}
          {agency?.referral_code && (() => {
            const origin = typeof window !== 'undefined' ? window.location.origin : 'https://getfamo.com';
            const staticRefUrl = buildReferralShareUrl(origin, agency.referral_code);
            return (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-700/40 dark:bg-emerald-950/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-bold text-emerald-950 dark:text-emerald-100 flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span>
                      {isAr
                        ? 'رابط الإحالة الثابت للوكالة (خاص بالوكيل)'
                        : 'Static Agency Referral Link (Agency Owner)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-800/90 dark:text-emerald-200/80 leading-relaxed">
                    {isAr
                      ? 'هذا الرابط مسجّل باسم الوكيل/مالك الوكالة؛ عمولات الإحالة وحملات الإعلانات من فامو تُودَع في محفظة الوكيل. أما عائد المصمم أو المبدع فيُحدَّد باتفاق داخلي مع الوكالة أو عبر مبيعات متجره الرقمي.'
                      : 'This link belongs to the Agency Owner—FAMO referral & campaign commissions credit to the owner wallet. Designer/creator fees are agreed inside the agency or earned via their Digital Store.'}
                  </p>
                  <div
                    dir="ltr"
                    className="truncate rounded-lg border border-emerald-200 bg-white px-2.5 py-1 font-mono text-[11px] text-emerald-900 dark:border-emerald-800 dark:bg-slate-950 dark:text-emerald-200"
                  >
                    {staticRefUrl}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => copyText(staticRefUrl, 'static-ref')}
                    className="border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100 dark:bg-slate-900 dark:border-emerald-700 dark:text-emerald-100"
                  >
                    {copiedKey === 'static-ref' ? (
                      <Check className="h-3.5 w-3.5 me-1 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 me-1" />
                    )}
                    {copiedKey === 'static-ref'
                      ? isAr ? 'تم النسخ' : 'Copied'
                      : isAr ? 'نسخ الرابط الثابت' : 'Copy Static Link'}
                  </Button>
                </div>
              </div>
            );
          })()}

          {/* Shareable Creator Join Application Link (Owner & Team Members) */}
          {agency?.agency_code && (() => {
            const origin = typeof window !== 'undefined' ? window.location.origin : 'https://getfamo.com';
            const myProfId = isLeader ? null : userProfile?.profile_id || null;
            const applyUrl = buildAdAgencyApplyUrl(origin, agency.agency_code, myProfId);
            const waApply = `https://wa.me/?text=${encodeURIComponent(
              isAr
                ? `قدّم طلب انضمامك كمبدع أو مصمم إلى وكالة ${agency.name} عبر الرابط التالي: ${applyUrl}`
                : `Apply to join ${agency.name} as a creator or designer here: ${applyUrl}`
            )}`;
            return (
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 dark:border-indigo-700/40 dark:bg-indigo-950/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-bold text-indigo-950 dark:text-indigo-100 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                    <span>
                      {isAr
                        ? 'رابط طلب انضمام مبدع للوكالة (نموذج أسئلة)'
                        : 'Creator Join Application Link (Intake Form)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-indigo-800/90 dark:text-indigo-200/80 leading-relaxed">
                    {isAr
                      ? 'متاح للوكيل وأعضاء الفريق لإرساله لأي مبدع: يملأ استمارة (المساحة الإبداعية، المتجر الرقمي، حالة الاعتماد، المبيعات السابقة) وتصل للإدارة والمشرفين للمراجعة.'
                      : 'Available for the owner & team members to share: creators complete an intake form (space, digital store, approval status, prior sales) sent to managers for review.'}
                  </p>
                  <div
                    dir="ltr"
                    className="truncate rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-mono text-[11px] text-indigo-900 dark:border-indigo-800 dark:bg-slate-950 dark:text-indigo-200"
                  >
                    {applyUrl}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => copyText(applyUrl, 'creator-apply')}
                    className="border-indigo-300 bg-white text-indigo-900 hover:bg-indigo-100 dark:bg-slate-900 dark:border-indigo-700 dark:text-indigo-100"
                  >
                    {copiedKey === 'creator-apply' ? (
                      <Check className="h-3.5 w-3.5 me-1 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 me-1" />
                    )}
                    {copiedKey === 'creator-apply'
                      ? isAr ? 'تم النسخ' : 'Copied'
                      : isAr ? 'نسخ رابط الطلب' : 'Copy Form Link'}
                  </Button>
                  <a
                    href={waApply}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center rounded-md border border-emerald-300 bg-emerald-50 px-2.5 h-8 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5 me-1" />
                    {isAr ? 'واتساب' : 'WhatsApp'}
                  </a>
                </div>
              </div>
            );
          })()}

          {!isManager && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-900 dark:border-sky-800/50 dark:bg-sky-950/30 dark:text-sky-200">
              {isAr
                ? 'أنت عضو في فريق الوكالة: تظهر لك قائمة العملاء النشطين لتنفيذ الحملات، بينما دعوة العملاء الجدد أو إلغاء الدعوات المعلّقة متاحة للوكيل والمشرفين فقط.'
                : 'Team Member view: you see active clients to run campaigns. Inviting new clients or cancelling pending invites is restricted to the Agency Owner & Moderators.'}
            </div>
          )}

          {isManager && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/70 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-amber-500" />
                {t('s4.dualTrack.studio.inviteClientHeading', { defaultValue: 'Onboard a Client & Request Permissions' })}
              </h4>
            </div>

            {/* Scope Checkboxes */}
            <div className="flex flex-wrap gap-3">
              {Object.keys(DEFAULT_SCOPES).map((scopeKey) => (
                <label
                  key={scopeKey}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(inviteScopes[scopeKey])}
                    onChange={() => toggleScope(scopeKey)}
                    className="rounded border-slate-300 text-amber-500 focus:ring-amber-500"
                  />
                  <span>{scopeLabel(scopeKey)}</span>
                </label>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {t('s4.dualTrack.studio.inviteNoteLabel', { defaultValue: 'Optional Message for Client' })}
              </label>
              <Input
                value={inviteNote}
                onChange={(e) => setInviteNote(e.target.value.slice(0, 240))}
                placeholder={t('s4.dualTrack.studio.inviteNotePlaceholder', {
                  defaultValue: 'e.g. Monthly product launch & Business Page promotions',
                })}
                className="bg-white dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Option A: Existing FAMO Client */}
              <form
                onSubmit={handleInviteByProfileId}
                className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Briefcase className="h-3.5 w-3.5 text-sky-500" />
                  {t('s4.dualTrack.studio.inAppInviteTitle', { defaultValue: 'Invite Existing FAMO Client' })}
                </div>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min="1"
                    value={clientProfileId}
                    onChange={(e) => setClientProfileId(e.target.value)}
                    placeholder={t('s4.dualTrack.studio.clientProfileIdPlaceholder', {
                      defaultValue: 'Client Profile ID (e.g. 10420)',
                    })}
                    className="bg-slate-50 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                  />
                  <Button type="submit" size="sm" disabled={invitingInApp || !clientProfileId.trim()}>
                    {invitingInApp ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1" /> : <Send className="h-3.5 w-3.5 me-1" />}
                    {t('s4.dualTrack.studio.sendInviteBtn', { defaultValue: 'Invite' })}
                  </Button>
                </div>
                {clientPreviewLoading && (
                  <p className="text-[11px] text-sky-600 dark:text-sky-400 flex items-center gap-1.5">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>{isAr ? 'جارٍ البحث عن العميل...' : 'Searching client profile...'}</span>
                  </p>
                )}
                {!clientPreviewLoading && clientPreviewError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                    {clientPreviewError}
                  </p>
                )}
                {!clientPreviewLoading && clientPreview && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2 dark:border-emerald-500/30 dark:bg-emerald-950/30">
                    <img
                      src={clientPreview.avatar_url || DEFAULT_AVATAR}
                      alt={clientPreview.name || 'Client'}
                      className="h-9 w-9 rounded-full object-cover border border-white dark:border-slate-700 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {clientPreview.name}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300" dir="ltr">
                        #{clientPreview.profile_id}
                        {clientPreview.country ? ` · ${clientPreview.country}` : ''}
                      </p>
                    </div>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  </div>
                )}
              </form>

              {/* Option B: External Client Delegation Link */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-amber-500" />
                    {t('s4.dualTrack.studio.externalInviteTitle', { defaultValue: 'External Client Delegation Link' })}
                  </span>
                  <Button type="button" size="sm" variant="outline" onClick={handleGenerateExternalLink} disabled={generatingLink} className="dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                    {generatingLink ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1" /> : <Plus className="h-3.5 w-3.5 me-1" />}
                    {t('s4.dualTrack.studio.generateLinkBtn', { defaultValue: 'Generate Link' })}
                  </Button>
                </div>

                {generatedLink ? (
                  <div className="space-y-2">
                    <div
                      dir="ltr"
                      className="truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {generatedLink}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => copyText(generatedLink, 'generated')} className="h-7 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                        {copiedKey === 'generated' ? <Check className="h-3 w-3 me-1 text-emerald-500" /> : <Copy className="h-3 w-3 me-1" />}
                        {copiedKey === 'generated'
                          ? t('s4.dualTrack.common.copied', { defaultValue: 'Copied' })
                          : t('s4.dualTrack.common.copyLink', { defaultValue: 'Copy Link' })}
                      </Button>
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center rounded-md border border-emerald-300 bg-emerald-50 px-2.5 h-7 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
                      >
                        <MessageCircle className="h-3 w-3 me-1" />
                        {t('s4.dualTrack.studio.whatsappBtn', { defaultValue: 'WhatsApp' })}
                      </a>
                      <Button type="button" size="sm" onClick={() => handleShareDelegationLink(generatedLink)} className="h-7 text-xs">
                        <Share2 className="h-3 w-3 me-1" />
                        {t('s4.dualTrack.common.share', { defaultValue: 'Share' })}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('s4.dualTrack.studio.externalInviteHint', {
                      defaultValue: 'Share a single onboarding link with new or off-platform brands to attribute & authorize delegation.',
                    })}
                  </p>
                )}
              </div>
            </div>
          </div>
          )}

          {/* Delegations List */}
          {delegations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {t('s4.dualTrack.studio.emptyDelegations', {
                defaultValue: 'No client delegations yet. Invite a FAMO advertiser or generate an external client link above.',
              })}
            </div>
          ) : (
            <div className="space-y-2.5">
              {delegations.map((d) => {
                const origin = typeof window !== 'undefined' ? window.location.origin : 'https://getfamo.com';
                const delUrl = d.invite_token
                  ? buildDelegationShareUrl(origin, d.invite_token, agency.referral_code || '')
                  : '';
                return (
                  <div
                    key={d.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {d.client?.profile_id ? (
                          <Link
                            to={`/user/${d.client.profile_id}`}
                            className="font-bold text-sm text-slate-900 dark:text-slate-100 hover:underline"
                          >
                            {d.client.name}
                          </Link>
                        ) : (
                          <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                            {d.client?.name ||
                              t('s4.dualTrack.studio.pendingExternalClient', {
                                defaultValue: 'External Client Invite (Unclaimed)',
                              })}
                          </span>
                        )}
                        {d.client?.profile_id ? (
                          <Link
                            to={`/user/${d.client.profile_id}`}
                            className="font-mono text-xs text-slate-500 dark:text-slate-400 hover:underline"
                          >
                            #{d.client.profile_id}
                          </Link>
                        ) : null}
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            STATUS_BADGE_MAP[d.status] || STATUS_BADGE_MAP.pending
                          }`}
                        >
                          {renderStatusLabel(d.status)}
                        </span>
                        {d.business_page?.name ? (
                          <Link
                            to={`/business/${d.business_page.slug || d.business_page.id}`}
                            className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-100 transition dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300"
                          >
                            <span>{d.business_page.name}</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </Link>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(d.scopes || {}).map(([key, enabled]) =>
                          enabled ? (
                            <span
                              key={key}
                              className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {scopeLabel(key)}
                            </span>
                          ) : null
                        )}
                      </div>

                      {d.note ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">{d.note}</p>
                      ) : null}
                    </div>

                    {d.status === 'pending' && isManager ? (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {delUrl ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => copyText(delUrl, d.id)}
                            className="shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          >
                            {copiedKey === d.id ? (
                              <Check className="h-3.5 w-3.5 me-1.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 me-1.5" />
                            )}
                            {copiedKey === d.id
                              ? t('s4.dualTrack.common.copied', { defaultValue: 'Copied' })
                              : t('s4.dualTrack.studio.copyInviteLink', { defaultValue: 'Copy Invite' })}
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={cancelingDelegationId === d.id}
                          onClick={() => handleCancelDelegationInvite(d)}
                          className="shrink-0 border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
                        >
                          {cancelingDelegationId === d.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin me-1" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 me-1" />
                          )}
                          {isAr ? 'إلغاء الدعوة' : 'Cancel Invite'}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CLIENT-FUNDED PROMO CARDS */}
      {subTab === 'cards' && (
        <div className="space-y-3">
          {promoCards.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {t('s4.dualTrack.studio.emptyPromoCards', {
                defaultValue:
                  'No delegated Promo Cards yet. Once an authorized client allocates ad Coins to your agency, their locked Promo Cards appear here.',
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {promoCards.map((card) => {
                const total = Math.max(1, Number(card.total_coins || 0));
                const spent = Number(card.spent_coins || 0);
                const reserved = Number(card.reserved_coins || 0);
                const avail = computePromoCardAvailable(card);
                const usedPct = Math.min(100, Math.round(((spent + reserved) / total) * 100));
                const del = delegationById[card.delegation_id];
                const canLaunch =
                  card.status === 'active' &&
                  avail > 0 &&
                  (!del || (del.status === 'active' && del.scopes?.manage_campaigns !== false));

                return (
                  <div
                    key={card.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                            #{card.card_code}
                          </span>
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              STATUS_BADGE_MAP[card.status] || STATUS_BADGE_MAP.active
                            }`}
                          >
                            {renderStatusLabel(card.status)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                          {card.client?.name || t('s4.dualTrack.common.client', { defaultValue: 'Client' })}
                          {card.client?.profile_id ? (
                            <span className="ms-1.5 font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                              #{card.client.profile_id}
                            </span>
                          ) : null}
                        </p>
                        {card.business_page?.name ? (
                          <p className="text-xs text-sky-600 dark:text-sky-400 font-medium">
                            {card.business_page.name}
                          </p>
                        ) : null}
                      </div>

                      {canLaunch ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setSelectedCardId(card.id);
                            setSubTab('launch');
                          }}
                        >
                          <Rocket className="h-3.5 w-3.5 me-1" />
                          {t('s4.dualTrack.studio.launchBtn', { defaultValue: 'Launch Campaign' })}
                        </Button>
                      ) : null}
                    </div>

                    {/* Progress bar */}
                    <div className="space-y-1.5">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all"
                          style={{ width: `${usedPct}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">
                            {t('s4.dualTrack.cards.spent', { defaultValue: 'Spent' })}
                          </span>
                          <strong className="text-slate-800 dark:text-slate-200">
                            {spent.toLocaleString(locale)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">
                            {t('s4.dualTrack.cards.reserved', { defaultValue: 'Reserved' })}
                          </span>
                          <strong className="text-amber-600 dark:text-amber-300">
                            {reserved.toLocaleString(locale)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">
                            {t('s4.dualTrack.cards.available', { defaultValue: 'Available' })}
                          </span>
                          <strong className="text-emerald-600 dark:text-emerald-300">
                            {avail.toLocaleString(locale)}
                          </strong>
                        </div>
                      </div>
                    </div>

                    {/* Allowed formats */}
                    <div className="flex flex-wrap gap-1.5">
                      {(card.allowed_formats || ALL_AD_FORMATS).map((fmtId) => (
                        <span
                          key={fmtId}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {renderFormatLabel(fmtId)}
                        </span>
                      ))}
                    </div>

                    {card.objective_note ? (
                      <p className="text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 pt-2 dark:border-slate-800">
                        {card.objective_note}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: LAUNCH CAMPAIGN & PUBLISH CLIENT POST */}
      {subTab === 'launch' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Card 1: Launch Campaign from Promo Card */}
          <form
            onSubmit={handleLaunchCampaign}
            className="xl:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 space-y-4 dark:border-slate-800 dark:bg-slate-950"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-amber-500" />
                {t('s4.dualTrack.studio.launchCampaignCardTitle', {
                  defaultValue: 'Launch Campaign from Promo Card',
                })}
              </h4>
            </div>

            {launchableCards.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                {t('s4.dualTrack.studio.noLaunchableCards', {
                  defaultValue:
                    'No active Promo Cards with available Coins yet. Ask your client to fund a Promo Card from their Ads Center.',
                })}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {t('s4.dualTrack.studio.selectPromoCardLabel', { defaultValue: 'Client Promo Card *' })}
                    </label>
                    <select
                      value={selectedCard?.id || ''}
                      onChange={(e) => setSelectedCardId(e.target.value)}
                      className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {launchableCards.map((card) => (
                        <option key={card.id} value={card.id}>
                          #{card.card_code} · {card.client?.name || 'Client'} ({computePromoCardAvailable(card).toLocaleString(locale)} Coins)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {t('s4.dualTrack.studio.clientBusinessPageLabel', { defaultValue: 'Client Business Page' })}
                    </label>
                    <select
                      value={campaignPageId}
                      onChange={(e) => setCampaignPageId(e.target.value)}
                      disabled={Boolean(selectedCard?.business_page_id)}
                      className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 disabled:opacity-70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {!selectedCard?.business_page_id && (
                        <option value="">
                          {t('s4.dualTrack.studio.noSpecificPage', { defaultValue: 'Client Account (Optional Page)' })}
                        </option>
                      )}
                      {availablePagesForSelectedCard.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Ad Formats allowed on this Promo Card */}
                <div className="space-y-1.5 text-xs">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    {t('s4.dualTrack.studio.allowedFormatsLabel', { defaultValue: 'Ad Format *' })}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {allowedFormatsForCard.map((f) => {
                      const active = format === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFormat(f.id)}
                          className={`rounded-xl border p-2.5 text-start transition ${
                            active
                              ? 'border-amber-500 bg-amber-50 dark:border-amber-400 dark:bg-amber-500/15'
                              : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {isAr ? f.labelAr : f.labelEn}
                            </span>
                            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-300 shrink-0">
                              {f.defaultDailyCoins.toLocaleString(locale)}/d
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Title + Disclosure */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {t('s4.dualTrack.studio.campaignTitleLabel', { defaultValue: 'Campaign Title *' })}
                    </label>
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={t('s4.dualTrack.studio.campaignTitlePlaceholder', { defaultValue: 'Campaign title' })}
                      className="dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {t('s4.dualTrack.studio.disclosureLabel', { defaultValue: 'Disclosure Label' })}
                    </label>
                    <select
                      value={disclosureLabel}
                      onChange={(e) => setDisclosureLabel(e.target.value)}
                      className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="Partner Spotlight">{isAr ? 'إضاءة شريك' : 'Partner Spotlight'}</option>
                      <option value="Featured Pick">{isAr ? 'اختيار مميز' : 'Featured Pick'}</option>
                      <option value="Sponsored">{isAr ? 'ممول' : 'Sponsored'}</option>
                    </select>
                  </div>
                </div>

                {/* Format-specific picker */}
                {format === 'promoted_post' && (
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {t('s4.dualTrack.studio.targetClientPostLabel', { defaultValue: 'Client Post / Moment *' })}
                      </label>
                      <select
                        value={targetPostId}
                        onChange={(e) => setTargetPostId(e.target.value)}
                        className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="">
                          {t('s4.dualTrack.studio.choosePostOption', { defaultValue: '-- Select Client Post --' })}
                        </option>
                        {clientPosts.map((p) => (
                          <option key={p.id} value={p.id}>
                            #{p.id} ({p.type}) - {(p.caption || 'Untitled').slice(0, 50)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'رابط موقع خارجي (اختياري)' : 'External Website URL (Optional)'}
                        </label>
                        <Input
                          type="url"
                          value={promotedPostUrl}
                          onChange={(e) => setPromotedPostUrl(e.target.value)}
                          placeholder="https://example.com"
                          dir="ltr"
                          className="dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {isAr ? 'نص زر الرابط (اختياري)' : 'CTA Button Label (Optional)'}
                        </label>
                        <Input
                          value={promotedPostCtaLabel}
                          onChange={(e) => setPromotedPostCtaLabel(e.target.value)}
                          placeholder={isAr ? 'زيارة الموقع / تسوّق الآن' : 'Visit Website / Shop Now'}
                          className="dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {format === 'promoted_room_live' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {t('s4.dualTrack.studio.targetRoomLabel', { defaultValue: 'Client Voice Room' })}
                      </label>
                      <select
                        value={targetRoomId}
                        onChange={(e) => setTargetRoomId(e.target.value)}
                        className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="">{t('s4.dualTrack.studio.noneOption', { defaultValue: '-- None --' })}</option>
                        {clientRooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {t('s4.dualTrack.studio.targetBroadcastLabel', { defaultValue: 'Or Client Live Broadcast' })}
                      </label>
                      <select
                        value={targetBroadcastId}
                        onChange={(e) => setTargetBroadcastId(e.target.value)}
                        className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="">{t('s4.dualTrack.studio.noneOption', { defaultValue: '-- None --' })}</option>
                        {clientBroadcasts.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {format === 'banner' && (
                  <div className="space-y-2.5 text-xs">
                    <label className="cursor-pointer rounded-xl border border-dashed border-amber-400/60 bg-amber-50/40 p-3 flex items-center justify-center gap-2 hover:bg-amber-50 dark:bg-amber-500/10 dark:hover:bg-amber-500/15">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleUploadCreative('banner', e.target.files?.[0])}
                      />
                      {uploadingKey === 'banner' ? (
                        <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
                      ) : (
                        <ImagePlus className="h-4 w-4 text-amber-500" />
                      )}
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {bannerImageUrl
                          ? t('s4.dualTrack.studio.replaceBannerBtn', { defaultValue: 'Replace Banner Image' })
                          : t('s4.dualTrack.studio.uploadBannerBtn', { defaultValue: 'Upload Banner Creative *' })}
                      </span>
                    </label>
                    {bannerImageUrl ? (
                      <img
                        src={bannerImageUrl}
                        alt="Banner preview"
                        className="w-full max-h-40 object-cover rounded-xl border border-slate-200 dark:border-slate-700"
                      />
                    ) : null}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <Input
                        value={subtitle}
                        onChange={(e) => setSubtitle(e.target.value)}
                        placeholder={t('s4.dualTrack.studio.bannerSubtitlePlaceholder', { defaultValue: 'Subtitle' })}
                        className="dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                      />
                      <Input
                        value={ctaLabel}
                        onChange={(e) => setCtaLabel(e.target.value)}
                        placeholder={t('s4.dualTrack.studio.ctaLabelPlaceholder', { defaultValue: 'CTA label' })}
                        className="dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                      />
                      <Input
                        value={ctaTarget}
                        onChange={(e) => setCtaTarget(e.target.value)}
                        placeholder="/business or https://..."
                        dir="ltr"
                        className="dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                      />
                    </div>
                  </div>
                )}

                {format === 'carousel_shelf' && (
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {t('s4.dualTrack.studio.carouselCountLabel', {
                          count: carouselCards.length,
                          defaultValue: 'Carousel Cards ({{count}}/6)',
                        })}
                      </span>
                      {carouselCards.length < 6 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setCarouselCards((p) => [...p, EMPTY_CAROUSEL_CARD()])}
                          className="h-7 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          <Plus className="h-3.5 w-3.5 me-1" />
                          {t('s4.dualTrack.studio.addCarouselCard', { defaultValue: 'Add Card' })}
                        </Button>
                      ) : null}
                    </div>
                    {carouselCards.map((card, idx) => (
                      <div
                        key={card.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-700 dark:text-slate-300">#{idx + 1}</span>
                          {carouselCards.length > 2 ? (
                            <button
                              type="button"
                              onClick={() => setCarouselCards((p) => p.filter((_, i) => i !== idx))}
                              className="text-rose-500 hover:text-rose-600"
                              aria-label={t('s4.dualTrack.studio.removeCardAria', { defaultValue: 'Remove card' })}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <label className="cursor-pointer rounded-lg border border-dashed border-slate-300 bg-white p-2 flex items-center justify-center gap-1.5 dark:border-slate-700 dark:bg-slate-950">
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => handleUploadCreative(`card-${idx}`, e.target.files?.[0], idx)}
                            />
                            {card.image_url ? (
                              <img src={card.image_url} alt="Card" className="h-8 w-12 object-cover rounded" />
                            ) : uploadingKey === `card-${idx}` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <>
                                <ImagePlus className="h-3.5 w-3.5 text-amber-500" />
                                <span>{t('s4.dualTrack.studio.cardImageLabel', { defaultValue: 'Image *' })}</span>
                              </>
                            )}
                          </label>
                          <Input
                            value={card.title}
                            onChange={(e) =>
                              setCarouselCards((p) =>
                                p.map((c, i) => (i === idx ? { ...c, title: e.target.value } : c))
                              )
                            }
                            placeholder={t('s4.dualTrack.studio.cardTitlePlaceholder', { defaultValue: 'Card title *' })}
                            className="dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100"
                          />
                          <Input
                            value={card.price_label}
                            onChange={(e) =>
                              setCarouselCards((p) =>
                                p.map((c, i) => (i === idx ? { ...c, price_label: e.target.value } : c))
                              )
                            }
                            placeholder={t('s4.dualTrack.studio.cardPricePlaceholder', { defaultValue: 'Price / Tag' })}
                            className="dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <Input
                            value={card.cta_label}
                            onChange={(e) =>
                              setCarouselCards((p) =>
                                p.map((c, i) => (i === idx ? { ...c, cta_label: e.target.value } : c))
                              )
                            }
                            placeholder={isAr ? 'نص الزر (مثال: اطلب الآن)' : 'CTA label (e.g. Shop Now)'}
                            className="dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100"
                          />
                          <Input
                            value={card.cta_target}
                            onChange={(e) =>
                              setCarouselCards((p) =>
                                p.map((c, i) => (i === idx ? { ...c, cta_target: e.target.value } : c))
                              )
                            }
                            placeholder="/business or https://..."
                            dir="ltr"
                            className="dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Geo Scope + Duration */}
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                    <Globe className="h-3.5 w-3.5 text-sky-500" />
                    <span>{t('s4.dualTrack.studio.geoAndDurationLabel', { defaultValue: 'Targeting & Duration (1–30 days)' })}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {GEO_SCOPES.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setGeoScope(g.id)}
                        className={`rounded-lg border px-2.5 py-2 font-medium transition ${
                          geoScope === g.id
                            ? 'border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-100'
                            : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {isAr ? g.labelAr : g.labelEn}
                      </button>
                    ))}
                  </div>

                  {geoScope !== 'global' && (
                    <div className="space-y-1.5">
                      <Input
                        value={countrySearch}
                        onChange={(e) => setCountrySearch(e.target.value)}
                        placeholder={t('s4.dualTrack.studio.searchCountriesPlaceholder', {
                          defaultValue: 'Search target country...',
                        })}
                        className="h-8 text-xs dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                      />
                      <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900">
                        {filteredCountries.map((c) => {
                          const active = selectedCountries.includes(c.code);
                          return (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => toggleCountry(c.code)}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition ${
                                active
                                  ? 'border-sky-500 bg-sky-50 text-sky-800 font-semibold dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-100'
                                  : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                              }`}
                            >
                              {c.flagUrl ? (
                                <img
                                  src={c.flagUrl}
                                  alt=""
                                  className="h-3 w-4 rounded-[2px] object-cover shrink-0"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                              ) : null}
                              <span>{isAr && c.nameAr ? c.nameAr : c.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {[1, 3, 7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDurationDays(d)}
                        className={`rounded-lg border px-2.5 py-1 font-semibold transition ${
                          Number(durationDays) === d
                            ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-200'
                            : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {t('s4.dualTrack.studio.daysChip', { days: d, defaultValue: '{{days}}d' })}
                      </button>
                    ))}
                    <Input
                      type="number"
                      min="1"
                      max="30"
                      value={durationDays}
                      onChange={(e) => setDurationDays(Math.min(30, Math.max(1, Number(e.target.value) || 1)))}
                      className="w-20 h-8 text-xs dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                    />
                  </div>
                </div>

                {/* Live Quote + FAMO-Funded Agency Commission Badge */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-300">
                      {t('s4.dualTrack.studio.estimatedCampaignBudget', { defaultValue: 'Promo Card Escrow:' })}
                    </span>
                    <strong className="text-sm text-slate-900 dark:text-slate-100">
                      {quoteCost.toLocaleString(locale)} / {selectedCardAvail.toLocaleString(locale)}{' '}
                      {t('s4.dualTrack.common.coinsUnit', { defaultValue: 'Coins' })}
                    </strong>
                  </div>

                  <div className="flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200">
                    <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      {t('s4.dualTrack.studio.famoCommissionBadge', {
                        coins: estCommissionCoins.toLocaleString(locale),
                        rate: adCommissionRate,
                        defaultValue:
                          'FAMO-Funded Agency Commission: +{{coins}} Coins ({{rate}}%) — 0% extra cost to client',
                      })}
                    </span>
                  </div>

                  <Button
                    type="submit"
                    disabled={launchingCampaign || quoteCost <= 0 || quoteCost > selectedCardAvail}
                    className="w-full"
                  >
                    {launchingCampaign ? <Loader2 className="h-4 w-4 animate-spin me-1.5" /> : <Rocket className="h-4 w-4 me-1.5" />}
                    {quoteCost > selectedCardAvail
                      ? t('s4.dualTrack.studio.insufficientCardBtn', { defaultValue: 'Insufficient Promo Card Balance' })
                      : t('s4.dualTrack.studio.submitDelegatedCampaignBtn', {
                          cost: quoteCost.toLocaleString(locale),
                          defaultValue: 'Submit Campaign ({{cost}} Coins)',
                        })}
                  </Button>
                </div>
              </>
            )}
          </form>

          {/* Card 2: Publish Post on Client Business Page */}
          <form
            onSubmit={handlePublishClientPost}
            className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950 h-fit"
          >
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FilePlus2 className="h-4 w-4 text-sky-500" />
              {t('s4.dualTrack.studio.publishPostCardTitle', {
                defaultValue: 'Publish Post on Client Business Page',
              })}
            </h4>

            {publishableDelegations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('s4.dualTrack.studio.noPublishablePages', {
                  defaultValue: 'No active client delegations with a Business Page and post publishing permission.',
                })}
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('s4.dualTrack.studio.selectClientDelegationLabel', { defaultValue: 'Client *' })}
                  </label>
                  <select
                    value={postDelegationId}
                    onChange={(e) => setPostDelegationId(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {publishableDelegations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.client?.name || 'Client'} {d.client?.profile_id ? `(#${d.client.profile_id})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('s4.dualTrack.studio.selectBusinessPageLabel', { defaultValue: 'Business Page *' })}
                  </label>
                  <select
                    value={postPageId}
                    onChange={(e) => setPostPageId(e.target.value)}
                    disabled={Boolean(selectedPostDelegation?.business_page_id)}
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 disabled:opacity-70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {publishablePages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('s4.dualTrack.studio.postCaptionLabel', { defaultValue: 'Post Caption *' })}
                  </label>
                  <Textarea
                    rows={4}
                    value={postCaption}
                    onChange={(e) => setPostCaption(e.target.value.slice(0, 1950))}
                    placeholder={t('s4.dualTrack.studio.postCaptionPlaceholder', {
                      defaultValue: 'Write an announcement or offer for the client Business Page...',
                    })}
                    className="dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="cursor-pointer rounded-xl border border-dashed border-sky-300 bg-sky-50/50 p-2.5 flex items-center justify-center gap-2 hover:bg-sky-50 dark:border-sky-500/40 dark:bg-sky-500/10">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadCreative('post_media', e.target.files?.[0])}
                    />
                    {uploadingKey === 'post_media' ? (
                      <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
                    ) : (
                      <ImagePlus className="h-4 w-4 text-sky-600" />
                    )}
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {postMediaUrl
                        ? isAr ? 'تغيير الصورة المرفقة' : 'Replace Attached Image'
                        : isAr ? 'إرفاق صورة إعلانية (اختياري)' : 'Attach Creative Image (Optional)'}
                    </span>
                  </label>
                  {postMediaUrl ? (
                    <div className="relative">
                      <img
                        src={postMediaUrl}
                        alt="Post preview"
                        className="w-full max-h-40 object-cover rounded-xl border border-slate-200 dark:border-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => setPostMediaUrl('')}
                        className="absolute top-1.5 end-1.5 rounded-full bg-slate-900/75 text-white p-1 hover:bg-rose-600"
                        aria-label={isAr ? 'إزالة الصورة' : 'Remove image'}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('s4.dualTrack.studio.visibilityLabel', { defaultValue: 'Visibility' })}
                  </label>
                  <select
                    value={postVisibility}
                    onChange={(e) => setPostVisibility(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="public">{t('s4.dualTrack.studio.visPublic', { defaultValue: 'Public' })}</option>
                    <option value="followers">{t('s4.dualTrack.studio.visFollowers', { defaultValue: 'Followers' })}</option>
                    <option value="friends">{t('s4.dualTrack.studio.visFriends', { defaultValue: 'Friends' })}</option>
                  </select>
                </div>

                <Button type="submit" disabled={publishingPost || !postPageId || !postCaption.trim()} className="w-full">
                  {publishingPost ? <Loader2 className="h-4 w-4 animate-spin me-1.5" /> : <Send className="h-4 w-4 me-1.5" />}
                  {t('s4.dualTrack.studio.publishClientPostBtn', { defaultValue: 'Publish to Client Page' })}
                </Button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* TAB 4: CAMPAIGNS & FAMO-FUNDED COMMISSIONS LEDGER */}
      {subTab === 'commissions' && (
        <div className="space-y-4">
          <div className="space-y-2">
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t('s4.dualTrack.studio.delegatedCampaignsHeading', { defaultValue: 'Delegated Client Campaigns' })}
            </h4>
            {delegatedCampaigns.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                {t('s4.dualTrack.studio.emptyDelegatedCampaigns', {
                  defaultValue: 'No delegated campaigns launched yet.',
                })}
              </div>
            ) : (
              <div className="space-y-2">
                {delegatedCampaigns.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{c.title}</span>
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            STATUS_BADGE_MAP[c.status] || STATUS_BADGE_MAP.pending
                          }`}
                        >
                          {renderStatusLabel(c.status)}
                        </span>
                        {c.promo_card_code ? (
                          <span className="font-mono text-[11px] rounded bg-amber-50 px-2 py-0.5 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                            #{c.promo_card_code}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {c.client?.name || 'Client'}
                        {c.business_page?.name ? ` · ${c.business_page.name}` : ''} ·{' '}
                        {Number(c.total_cost_coins || 0).toLocaleString(locale)}{' '}
                        {t('s4.dualTrack.common.coinsUnit', { defaultValue: 'Coins' })}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <Eye className="h-3.5 w-3.5 text-sky-500" />
                        <strong>{Number(c.impressions_count || 0).toLocaleString(locale)}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MousePointerClick className="h-3.5 w-3.5 text-amber-500" />
                        <strong>{Number(c.clicks_count || 0).toLocaleString(locale)}</strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t('s4.dualTrack.studio.commissionsLedgerHeading', {
                defaultValue: 'FAMO-Funded Ad Agency Commissions Ledger',
              })}
            </h4>
            {!isLeader ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900 dark:border-sky-800/50 dark:bg-sky-950/30 dark:text-sky-200">
                {isAr
                  ? 'عمولات منصة فامو (+X%) تُودَع مباشرة في محفظة الوكيل/مالك الوكالة. أما أرباح ومقابل عمل المصمم أو المبدع فيتم الاتفاق عليهما داخل الوكالة أو من خلال مبيعات متجره الرقمي.'
                  : 'Platform commissions from FAMO credit directly to the Agency Owner wallet. Team member and creator payouts are arranged inside the agency or earned via Digital Store sales.'}
              </div>
            ) : adCommissions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                {t('s4.dualTrack.studio.emptyCommissions', {
                  defaultValue: 'Commissions credit automatically when an admin activates your delegated campaign.',
                })}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-start text-xs">
                  <thead className="bg-slate-50 text-slate-600 dark:bg-slate-900 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5 text-start font-semibold">
                        {t('s4.dualTrack.studio.colCampaign', { defaultValue: 'Campaign' })}
                      </th>
                      <th className="px-3 py-2.5 text-start font-semibold">
                        {t('s4.dualTrack.studio.colClient', { defaultValue: 'Client' })}
                      </th>
                      <th className="px-3 py-2.5 text-start font-semibold">
                        {t('s4.dualTrack.studio.colBudget', { defaultValue: 'Budget' })}
                      </th>
                      <th className="px-3 py-2.5 text-start font-semibold">
                        {t('s4.dualTrack.studio.colPayout', { defaultValue: 'FAMO Commission' })}
                      </th>
                      <th className="px-3 py-2.5 text-start font-semibold">
                        {t('s4.dualTrack.common.status', { defaultValue: 'Status' })}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-950">
                    {adCommissions.map((cm) => (
                      <tr key={cm.id}>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {cm.campaign_title || 'Campaign'}
                          </div>
                          {cm.promo_card_code ? (
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              #{cm.promo_card_code}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                          {cm.client?.name || 'Client'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                          {Number(cm.campaign_cost_coins || 0).toLocaleString(locale)}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-emerald-600 dark:text-emerald-300">
                          +{Number(cm.commission_coins || 0).toLocaleString(locale)} ({Number(cm.commission_rate_pct || 0)}%)
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              STATUS_BADGE_MAP[cm.status] || STATUS_BADGE_MAP.paid
                            }`}
                          >
                            {renderStatusLabel(cm.status)}
                          </span>
                          {cm.status === 'reversed' && cm.reverse_reason ? (
                            <div className="mt-0.5 text-[10px] text-rose-500">{cm.reverse_reason}</div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
      {/* TAB 5: DIGITAL STORE APPROVALS & CREATOR JOIN APPLICATIONS (MANAGERS ONLY) */}
      {subTab === 'creators' && isManager && (
        <div className="space-y-4">
          {/* 5A: Creator Join Applications (Intake Form) */}
          <div
            data-testid="agency-creator-applications"
            className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-700/40 dark:bg-indigo-950/20 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Briefcase className="w-4 h-4 text-indigo-600" />
                  <span>
                    {isAr
                      ? 'طلبات انضمام المبدعين للوكالة (استمارة الانضمام)'
                      : 'Creator Join Applications (Intake Form)'}
                  </span>
                  {creatorApplications.filter((a) => a.status === 'pending').length > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold animate-pulse">
                      {creatorApplications.filter((a) => a.status === 'pending').length}
                    </span>
                  )}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isAr
                    ? 'قبول الطلب يضيف المبدع لفريق الوكالة مع بقائه في عائلته الحالية دون أي تغيير.'
                    : 'Approving adds the applicant to your Ad Team without leaving their Creator Family.'}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loadingCreators}
                onClick={() => void loadAgencyCreatorRequests()}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingCreators ? 'animate-spin' : ''}`} />
              </Button>
            </div>

            {creatorApplications.length === 0 ? (
              <div className="rounded-xl border border-dashed border-indigo-200 bg-white/80 p-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-400">
                {isAr
                  ? 'لا توجد طلبات انضمام مرسلة عبر رابط الاستمارة حتى الآن.'
                  : 'No creator applications submitted via the intake form yet.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {creatorApplications.map((app) => {
                  const st = app.status;
                  const roleMap = {
                    designer: isAr ? 'مصمم إعلانات' : 'Ad Designer',
                    campaign_manager: isAr ? 'مدير حملات' : 'Campaign Manager',
                    account_manager: isAr ? 'مدير حسابات' : 'Account Manager',
                    creator_partner: isAr ? 'شريك مبدع' : 'Creator Partner',
                  };
                  const approvalMap = {
                    admin_approved: isAr ? 'معتمدة من الإدارة' : 'Admin Approved',
                    other_agency_approved: isAr
                      ? `وكالة أخرى${app.other_agency_name ? `: ${app.other_agency_name}` : ''}`
                      : `Other Agency${app.other_agency_name ? `: ${app.other_agency_name}` : ''}`,
                    not_approved: isAr ? 'غير معتمدة بعد' : 'Not Approved Yet',
                  };
                  return (
                    <div
                      key={app.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs dark:border-slate-800 dark:bg-slate-950/70"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                            {app.applicant?.name || 'Creator'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            #{app.applicant?.profile_id || '—'} · {roleMap[app.desired_role] || app.desired_role}
                          </div>
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            st === 'approved'
                              ? STATUS_BADGE_MAP.active
                              : st === 'rejected'
                              ? STATUS_BADGE_MAP.rejected
                              : STATUS_BADGE_MAP.pending
                          }`}
                        >
                          {st === 'approved'
                            ? isAr ? 'مقبول ✓' : 'Approved ✓'
                            : st === 'rejected'
                            ? isAr ? 'مرفوض' : 'Declined'
                            : isAr ? 'قيد المراجعة' : 'Pending'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 dark:bg-slate-900 dark:border-slate-800">
                          <span className="text-slate-500 block">{isAr ? 'مساحة إبداعية:' : 'Creative Space:'}</span>
                          <strong className="text-slate-800 dark:text-slate-200">
                            {app.has_creative_space
                              ? app.creative_space_name || (isAr ? 'نعم' : 'Yes')
                              : isAr ? 'لا' : 'No'}
                          </strong>
                        </div>
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 dark:bg-slate-900 dark:border-slate-800">
                          <span className="text-slate-500 block">{isAr ? 'متجر رقمي:' : 'Digital Store:'}</span>
                          <strong className="text-slate-800 dark:text-slate-200">
                            {app.has_digital_store ? (isAr ? 'نعم' : 'Yes') : isAr ? 'لا' : 'No'}
                          </strong>
                        </div>
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 dark:bg-slate-900 dark:border-slate-800">
                          <span className="text-slate-500 block">{isAr ? 'حالة الاعتماد:' : 'Approval:'}</span>
                          <strong className="text-slate-800 dark:text-slate-200">
                            {approvalMap[app.space_approval_status] || approvalMap.not_approved}
                          </strong>
                        </div>
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 dark:bg-slate-900 dark:border-slate-800">
                          <span className="text-slate-500 block">{isAr ? 'مبيعات سابقة:' : 'Prior Sales:'}</span>
                          <strong className="text-slate-800 dark:text-slate-200">
                            {app.has_previous_sales ? (isAr ? 'نعم' : 'Yes') : isAr ? 'لا' : 'No'}
                          </strong>
                        </div>
                      </div>

                      {app.previous_sales_summary && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          <strong>{isAr ? 'تفاصيل المبيعات:' : 'Sales:'}</strong> {app.previous_sales_summary}
                        </p>
                      )}
                      {app.portfolio_note && (
                        <p className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-slate-700 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300">
                          {app.portfolio_note}
                        </p>
                      )}
                      {app.referred_by?.name && (
                        <p className="text-[10px] text-indigo-700 dark:text-indigo-300 font-semibold">
                          {isAr ? `مُرسَل عبر: ${app.referred_by.name}` : `Referred by: ${app.referred_by.name}`}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {app.business_page?.slug || app.business_page?.id ? (
                          <a
                            href={`/business/${app.business_page.slug || app.business_page.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{isAr ? 'فتح المساحة' : 'Open Space'}</span>
                          </a>
                        ) : (
                          <span />
                        )}
                        {st === 'pending' && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              disabled={busyApplicationId === app.id}
                              onClick={() => void handleReviewCreatorApplication(app.id, 'approved')}
                              className="h-7 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                            >
                              <CheckCircle2 className="w-3 h-3 me-1" />
                              <span>{isAr ? 'قبول وإضافة للفريق' : 'Accept'}</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyApplicationId === app.id}
                              onClick={() => void handleReviewCreatorApplication(app.id, 'rejected')}
                              className="h-7 border-rose-300 text-rose-700 hover:bg-rose-50 text-[11px]"
                            >
                              <XCircle className="w-3 h-3 me-1" />
                              <span>{isAr ? 'رفض' : 'Decline'}</span>
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 5B: Digital Store Activation Approval Requests */}
          <div
            data-testid="agency-digital-creator-requests"
            className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/70 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-fuchsia-500" />
                  <span>
                    {isAr
                      ? 'طلبات اعتماد تفعيل المتجر الرقمي'
                      : 'Digital Store Activation Requests'}
                  </span>
                  {creatorRequests.filter((r) => r.digital_seller_status === 'pending').length > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold animate-pulse">
                      {creatorRequests.filter((r) => r.digital_seller_status === 'pending').length}
                    </span>
                  )}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isAr
                    ? 'اعتماد معرض أعمال المساحة يفعّل المتجر الرقمي ويربط شارة وكالتك بالصفحة.'
                    : 'Approving the space portfolio activates the Digital Store and links your Agency badge.'}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loadingCreators}
                onClick={() => void loadAgencyCreatorRequests()}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingCreators ? 'animate-spin' : ''}`} />
              </Button>
            </div>

          {loadingCreators ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
            </div>
          ) : creatorRequests.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-400">
              {isAr
                ? 'لا توجد طلبات انضمام من صناع المحتوى الرقمي لوكالتك حتى الآن.'
                : 'No digital creator join requests for your agency yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {creatorRequests.map((req) => {
                const samples = Array.isArray(req.creator_portfolio) ? req.creator_portfolio : [];
                const st = req.digital_seller_status;
                return (
                  <div
                    key={req.id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/70"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                          {req.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {req.owner?.name || 'Creator'} (#{req.owner?.profile_id || '—'})
                        </div>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          STATUS_BADGE_MAP[st] || STATUS_BADGE_MAP.pending
                        }`}
                      >
                        {st === 'approved'
                          ? isAr ? 'معتمد ومرتبط ✓' : 'Approved ✓'
                          : st === 'rejected'
                            ? isAr ? 'مرفوض' : 'Declined'
                            : isAr ? 'قيد الانتظار' : 'Pending'}
                      </span>
                    </div>

                    {req.digital_seller_note && (
                      <p className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-slate-700 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300">
                        {req.digital_seller_note}
                      </p>
                    )}

                    {samples.length > 0 && (
                      <div className="grid grid-cols-3 gap-1.5">
                        {samples.slice(0, 6).map((s, idx) => (
                          <a
                            key={s.id || idx}
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="aspect-[4/3] overflow-hidden rounded-lg border border-slate-200 bg-slate-900 dark:border-slate-800"
                          >
                            {s.media_type === 'video' ? (
                              <div className="h-full w-full flex items-center justify-center text-amber-300">
                                <Film className="w-4 h-4" />
                              </div>
                            ) : (
                              <img src={s.url} alt={s.title || ''} className="h-full w-full object-cover" />
                            )}
                          </a>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <a
                        href={`/business/${req.slug || req.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>{isAr ? 'معاينة الصفحة' : 'Open Space'}</span>
                      </a>

                      <div className="flex items-center gap-1.5">
                        {st !== 'approved' && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyCreatorPageId === req.id}
                            onClick={() => void handleReviewCreatorJoin(req.id, 'approved')}
                            className="h-7 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                          >
                            <CheckCircle2 className="w-3 h-3 me-1" />
                            <span>{isAr ? 'قبول وتفعيل البيع' : 'Accept & Enable'}</span>
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyCreatorPageId === req.id}
                          onClick={() =>
                            void handleReviewCreatorJoin(req.id, st === 'approved' ? 'revoked' : 'rejected')
                          }
                          className="h-7 border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 text-[11px]"
                        >
                          <XCircle className="w-3 h-3 me-1" />
                          <span>
                            {st === 'approved'
                              ? isAr ? 'فك الارتباط' : 'Unlink'
                              : isAr ? 'رفض' : 'Decline'}
                          </span>
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </div>
      )}
      {/* TAB 6: AGENCY CLIENT REQUESTS */}
      {subTab === 'requests' && agency?.id && (
        <AdAgencyClientRequestsPanel
          agencyId={agency.id}
          isManager={isManager}
          onCountChange={setNewClientRequestsCount}
        />
      )}

      {/* TAB 7: AGENCY OFFERS & PACKAGES BUILDER */}
      {subTab === 'offers' && isManager && agency?.id && (
        <AdAgencyOffersBuilder agencyId={agency.id} agencyCode={agency.agency_code} />
      )}

      {/* TAB 7: CELEBRITY VIDEO-AD COLLABORATIONS */}
      {subTab === 'celebrities' && isManager && agency?.id && (
        <AdAgencyCelebritiesPanel agencyId={agency.id} />
      )}
    </div>
  );
}
