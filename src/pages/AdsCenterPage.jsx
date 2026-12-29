import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Building2,
  CheckCircle2,
  Coins,
  Eye,
  Globe,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Megaphone,
  MousePointerClick,
  Plus,
  Radio,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { supabase } from '@/lib/supabaseClient';
import { getAllCountries } from '@/lib/countries';
import {
  AD_FORMATS,
  GEO_SCOPES,
  calculateAdCampaignQuote,
  createAdCampaign,
  listBusinessPages,
  listMyAdCampaigns,
  uploadBusinessAsset,
} from '@/lib/phase6Service';
import {
  advertiserCancelVoiceRoomMission,
  advertiserCreateVoiceRoomMission,
  getMyClientDelegations,
  listMyVoiceRoomMissions,
} from '@/lib/dualTrackAgency';
import ClientDelegationsPanel from '@/components/business/ClientDelegationsPanel';
import DelegationInviteModal from '@/components/business/DelegationInviteModal';
import CreatorSponsorshipsPanel from '@/components/family/CreatorSponsorshipsPanel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';

const EMPTY_CARD = () => ({
  id: crypto.randomUUID(),
  image_url: '',
  title: '',
  description: '',
  price_label: '',
  cta_type: 'url',
  cta_label: 'Learn More',
  cta_target: '',
});

const VALID_AD_FORMATS = new Set(['promoted_post', 'promoted_room_live', 'banner', 'carousel_shelf']);
const VALID_TABS = new Set(['create', 'campaigns', 'delegations', 'sponsorships', 'missions']);

export default function AdsCenterPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { balance, fetchWalletData } = useCoins();
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const initialFormatParam = searchParams.get('format');
  const initialPostParam = searchParams.get('post') || '';
  const initialRoomParam = searchParams.get('room') || '';
  const initialBroadcastParam = searchParams.get('broadcast') || '';
  const initialTabParam = searchParams.get('tab');
  const initialDelegateParam = searchParams.get('delegate') || '';

  const resolvedInitialFormat = VALID_AD_FORMATS.has(initialFormatParam)
    ? initialFormatParam
    : initialPostParam
      ? 'promoted_post'
      : initialRoomParam || initialBroadcastParam
        ? 'promoted_room_live'
        : 'carousel_shelf';

  const resolvedInitialTab = initialDelegateParam
    ? 'delegations'
    : VALID_TABS.has(initialTabParam)
      ? initialTabParam
      : 'create';

  const [tab, setTab] = useState(resolvedInitialTab); // 'create' | 'campaigns' | 'delegations'
  const [inviteModalOpen, setInviteModalOpen] = useState(Boolean(initialDelegateParam));
  const [inviteToken, setInviteToken] = useState(initialDelegateParam);
  const [pendingDelegationsCount, setPendingDelegationsCount] = useState(0);
  const [delegationsRefreshKey, setDelegationsRefreshKey] = useState(0);

  const [liveCoins, setLiveCoins] = useState(balance || 0);
  const [myPages, setMyPages] = useState([]);
  const [myPosts, setMyPosts] = useState([]);
  const [myRooms, setMyRooms] = useState([]);
  const [myLives, setMyLives] = useState([]);
  const [myCampaigns, setMyCampaigns] = useState([]);
  const [countries, setCountries] = useState([]);
  const [countrySearch, setCountrySearch] = useState('');

  // Builder state
  const [format, setFormat] = useState(resolvedInitialFormat);
  const [businessPageId, setBusinessPageId] = useState(searchParams.get('page') || '');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [disclosureLabel, setDisclosureLabel] = useState('Partner Spotlight');
  const [durationDays, setDurationDays] = useState(7);
  const [geoScope, setGeoScope] = useState('single_country');
  const [selectedCountries, setSelectedCountries] = useState(['SA']);

  const [targetPostId, setTargetPostId] = useState(initialPostParam);
  const [promotedPostUrl, setPromotedPostUrl] = useState('');
  const [promotedPostCtaLabel, setPromotedPostCtaLabel] = useState('');
  const [targetRoomId, setTargetRoomId] = useState(initialRoomParam);
  const [targetBroadcastId, setTargetBroadcastId] = useState(initialBroadcastParam);
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [ctaType] = useState('url');
  const [ctaLabel, setCtaLabel] = useState('Visit Website');
  const [ctaTarget, setCtaTarget] = useState('');

  useEffect(() => {
    const fParam = searchParams.get('format');
    const pParam = searchParams.get('post');
    const rParam = searchParams.get('room');
    const bParam = searchParams.get('broadcast');
    const pageParam = searchParams.get('page');
    const tParam = searchParams.get('tab');
    const dParam = searchParams.get('delegate');

    if (pageParam) setBusinessPageId(pageParam);
    if (dParam) {
      setTab('delegations');
      setInviteToken(dParam);
      setInviteModalOpen(true);
    } else if (VALID_TABS.has(tParam)) {
      setTab(tParam);
    }

    if (pParam) {
      setFormat('promoted_post');
      setTargetPostId(pParam);
    } else if (rParam || bParam) {
      setFormat('promoted_room_live');
      if (rParam) setTargetRoomId(rParam);
      if (bParam) setTargetBroadcastId(bParam);
    } else if (VALID_AD_FORMATS.has(fParam)) {
      setFormat(fParam);
    }
  }, [searchParams]);

  const handleSelectTab = useCallback(
    (nextTab) => {
      if (!VALID_TABS.has(nextTab)) return;
      setTab(nextTab);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('tab', nextTab);
      if (nextTab !== 'delegations') {
        nextParams.delete('delegate');
      }
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const handleCloseInviteModal = useCallback(() => {
    setInviteModalOpen(false);
    if (searchParams.get('delegate')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('delegate');
      if (!nextParams.get('tab')) nextParams.set('tab', 'delegations');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [cards, setCards] = useState([EMPTY_CARD(), EMPTY_CARD()]);
  const [uploadingKey, setUploadingKey] = useState('');
  const [quote, setQuote] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Voice-Room Promotional Missions state
  const [activeRoomsList, setActiveRoomsList] = useState([]);
  const [myVoiceMissions, setMyVoiceMissions] = useState([]);
  const [missionTitle, setMissionTitle] = useState('');
  const [missionDescription, setMissionDescription] = useState('');
  const [missionType, setMissionType] = useState('room_watch_60s');
  const [missionRewardCoins, setMissionRewardCoins] = useState('25');
  const [missionHostBonusCoins, setMissionHostBonusCoins] = useState('5');
  const [missionMaxClaims, setMissionMaxClaims] = useState('50');
  const [missionPageId, setMissionPageId] = useState('');
  const [missionRoomId, setMissionRoomId] = useState('');
  const [missionTargetUrl, setMissionTargetUrl] = useState('');
  const [missionDurationDays, setMissionDurationDays] = useState(7);
  const [missionLaunching, setMissionLaunching] = useState(false);
  const [cancellingMissionId, setCancellingMissionId] = useState('');

  const loadData = useCallback(async () => {
    if (!user?.id) return;
    const [wal, pages, postsRes, roomsRes, allRoomsRes, livesRes, camps, cts, delRes, missionsRes] = await Promise.all([
      supabase.from('wallets').select('coins').eq('user_id', user.id).maybeSingle(),
      listBusinessPages({ ownerId: user.id, limit: 30 }).catch(() => []),
      supabase
        .from('posts')
        .select('id, caption, type, content_kind, created_at')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('live_rooms')
        .select('id, title, is_active')
        .eq('owner_user_id', user.id)
        .eq('is_active', true)
        .limit(15),
      supabase
        .from('live_rooms')
        .select('id, title')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .rpc('list_my_active_broadcasts')
        .then((res) => ({ data: Array.isArray(res?.data) ? res.data : [] }))
        .catch(() => ({ data: [] })),
      listMyAdCampaigns().catch(() => []),
      getAllCountries().catch(() => []),
      getMyClientDelegations().catch(() => null),
      listMyVoiceRoomMissions().catch(() => ({ missions: [] })),
    ]);
    if (wal?.data?.coins != null) setLiveCoins(Number(wal.data.coins));
    setMyPages((pages || []).filter((p) => p.is_active !== false));
    setMyPosts(postsRes?.data || []);
    setMyRooms(roomsRes?.data || []);
    setActiveRoomsList(allRoomsRes?.data || []);
    setMyLives(livesRes?.data || []);
    setMyCampaigns(camps || []);
    setCountries(cts || []);
    if (Array.isArray(delRes?.delegations)) {
      setPendingDelegationsCount(delRes.delegations.filter((d) => d.status === 'pending').length);
    }
    setMyVoiceMissions(Array.isArray(missionsRes?.missions) ? missionsRes.missions : []);
  }, [user?.id]);

  useEffect(() => {
    setLiveCoins(balance || 0);
    loadData();
  }, [balance, loadData]);

  useEffect(() => {
    calculateAdCampaignQuote(format, durationDays, geoScope)
      .then((q) => setQuote(q))
      .catch(() => {});
  }, [format, durationDays, geoScope]);

  const handleInviteResponded = useCallback(async () => {
    setDelegationsRefreshKey((k) => k + 1);
    await Promise.all([fetchWalletData?.(), loadData()]);
  }, [fetchWalletData, loadData]);

  const handleCoinsChanged = useCallback(async () => {
    await Promise.all([fetchWalletData?.(), loadData()]);
  }, [fetchWalletData, loadData]);

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) => c.name.toLowerCase().includes(q) || c.nameAr.toLowerCase().includes(q) || c.code.toLowerCase().startsWith(q)
    );
  }, [countries, countrySearch]);

  const toggleCountry = (code) => {
    if (geoScope === 'single_country') {
      setSelectedCountries([code]);
      return;
    }
    setSelectedCountries((prev) =>
      prev.includes(code) ? (prev.length > 1 ? prev.filter((c) => c !== code) : prev) : [...prev, code]
    );
  };

  const handleUploadImage = async (targetKey, file, cardIdx = null) => {
    if (!file || !user?.id) return;
    setUploadingKey(targetKey);
    try {
      const { publicUrl } = await uploadBusinessAsset(user.id, file, 'ad-creatives');
      if (cardIdx !== null) {
        setCards((prev) => prev.map((c, idx) => (idx === cardIdx ? { ...c, image_url: publicUrl } : c)));
      } else {
        setBannerImageUrl(publicUrl);
      }
    } catch (err) {
      toast({ title: isAr ? 'تعذر رفع الصورة' : 'Upload failed', description: err?.message, variant: 'destructive' });
    } finally {
      setUploadingKey('');
    }
  };

  const handleCreateCampaign = async (e) => {
    e.preventDefault();
    if (!user?.id) return;
    if (title.trim().length < 2) {
      toast({ title: isAr ? 'يرجى كتابة عنوان الحملة' : 'Campaign title required', variant: 'destructive' });
      return;
    }
    if (format === 'carousel_shelf') {
      if (cards.length < 2 || cards.length > 6 || cards.some((c) => !c.image_url || c.title.trim().length < 2)) {
        toast({
          title: isAr ? 'شريط الكروت يتطلب من 2 إلى 6 كروت مكتملة' : 'Carousel requires 2-6 complete cards with image & title',
          variant: 'destructive',
        });
        return;
      }
    }

    setSubmitting(true);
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
            : businessPageId
            ? 'business_page'
            : 'post'
          : businessPageId && ctaType === 'business_page'
          ? 'business_page'
          : ctaType;
      const resolvedCtaLabel =
        format === 'promoted_post'
          ? normalizedPostUrl
            ? promotedPostCtaLabel.trim() || 'Visit Website'
            : null
          : ctaLabel;
      const resolvedCtaTarget =
        format === 'promoted_post'
          ? normalizedPostUrl || null
          : businessPageId && !ctaTarget
          ? `/business/${businessPageId}`
          : ctaTarget;

      const payload = {
        format,
        business_page_id: businessPageId || null,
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
        duration_days: Number(durationDays),
        cards: format === 'carousel_shelf' ? cards : [],
      };
      const res = await createAdCampaign(payload);
      toast({
        title: isAr ? 'تم إرسال الحملة الإعلانية للمراجعة' : 'Ad Campaign Submitted',
        description: isAr
          ? `تم حجز ${Number(res.total_cost_coins || 0).toLocaleString()} عملة. إذا رُفضت الحملة تسترد العملات 100% تلقائياً.`
          : `${res.total_cost_coins} Coins escrowed and 100% auto-refunded if rejected.`,
      });
      await Promise.all([fetchWalletData?.(), loadData()]);
      handleSelectTab('campaigns');
    } catch (err) {
      const msg =
        err?.code === 'insufficient_coins'
          ? isAr ? `رصيد العملات غير كافٍ: المطلوب ${err.requiredCoins} عملة` : `Need ${err.requiredCoins} Coins`
          : err?.message || 'Campaign submission failed';
      toast({ title: isAr ? 'تعذر إنشاء الحملة' : 'Campaign Failed', description: msg, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const scrollOnFocus = (e) => {
    try {
      e.target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      /* ignore */
    }
  };

  const missionRewardNum = Math.max(0, Math.round(Number(missionRewardCoins || 0)));
  const missionHostNum = Math.max(0, Math.round(Number(missionHostBonusCoins || 0)));
  const missionMaxNum = Math.max(0, Math.round(Number(missionMaxClaims || 0)));
  const missionBudgetCoins = (missionRewardNum + missionHostNum) * missionMaxNum;

  const handleLaunchVoiceMission = async (e) => {
    e.preventDefault();
    if (missionLaunching) return;
    if (missionTitle.trim().length < 3 || missionTitle.trim().length > 100) {
      toast({
        title: t('phase21.missions.errInvalidTitle', {
          defaultValue: 'Mission title must be between 3 and 100 characters.',
        }),
        variant: 'destructive',
      });
      return;
    }
    if (missionRewardNum < 5 || missionRewardNum > 500) {
      toast({
        title: t('phase21.missions.errInvalidReward', {
          defaultValue: 'Reward per user must be between 5 and 500 Coins.',
        }),
        variant: 'destructive',
      });
      return;
    }
    if (missionHostNum < 0 || missionHostNum > 200) {
      toast({
        title: t('phase21.missions.errInvalidHostBonus', {
          defaultValue: 'Host bonus must be between 0 and 200 Coins.',
        }),
        variant: 'destructive',
      });
      return;
    }
    if (missionMaxNum < 10 || missionMaxNum > 10000) {
      toast({
        title: t('phase21.missions.errInvalidMaxClaims', {
          defaultValue: 'Max claims must be between 10 and 10,000.',
        }),
        variant: 'destructive',
      });
      return;
    }

    setMissionLaunching(true);
    try {
      const res = await advertiserCreateVoiceRoomMission({
        title: missionTitle.trim(),
        description: missionDescription.trim() || null,
        missionType,
        rewardPerUserCoins: missionRewardNum,
        hostBonusCoins: missionHostNum,
        maxClaims: missionMaxNum,
        businessPageId: missionPageId || null,
        roomId: missionRoomId || null,
        targetUrl: missionTargetUrl.trim() || null,
        durationDays: Math.min(30, Math.max(1, Math.round(Number(missionDurationDays || 7)))),
      });
      toast({
        title: t('phase21.missions.launchedToastTitle', {
          defaultValue: 'Voice-Room Promotional Mission Launched',
        }),
        description: t('phase21.missions.launchedToastDesc', {
          code: res?.mission_code || '',
          budget: Number(res?.total_budget_coins ?? missionBudgetCoins).toLocaleString(),
          defaultValue:
            'Mission #{{code}} funded with {{budget}} Coins. Unspent Coins refund 100% if cancelled.',
        }),
      });
      setMissionTitle('');
      setMissionDescription('');
      setMissionTargetUrl('');
      await handleCoinsChanged();
    } catch (err) {
      toast({
        title: t('phase21.missions.launchFailed', {
          defaultValue: 'Could not launch Voice-Room Mission',
        }),
        description:
          err?.code === 'insufficient_coins'
            ? t('phase21.missions.errInsufficientCoins', {
                required: Number(err?.requiredCoins ?? missionBudgetCoins).toLocaleString(),
                defaultValue: 'Need {{required}} Coins to fund this mission pool.',
              })
            : err?.message,
        variant: 'destructive',
      });
    } finally {
      setMissionLaunching(false);
    }
  };

  const handleCancelVoiceMission = async (missionId) => {
    if (!missionId || cancellingMissionId) return;
    setCancellingMissionId(missionId);
    try {
      const res = await advertiserCancelVoiceRoomMission(missionId);
      toast({
        title: t('phase21.missions.cancelledToastTitle', {
          defaultValue: 'Mission Cancelled & Unspent Coins Refunded',
        }),
        description: t('phase21.missions.cancelledToastDesc', {
          coins: Number(res?.refunded_coins || 0).toLocaleString(),
          defaultValue: 'Refunded {{coins}} unspent Coins back to your wallet.',
        }),
      });
      await handleCoinsChanged();
    } catch (err) {
      toast({
        title: t('phase21.missions.cancelFailed', {
          defaultValue: 'Could not cancel mission',
        }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setCancellingMissionId('');
    }
  };

  const costCoins = Number(quote?.total_cost_coins || 0);

  return (
    <div dir={dir} className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 pb-24">
      <Helmet>
        <title>{isAr ? 'مركز الإعلانات والترويج | فامو' : 'Famo Ads Center'}</title>
      </Helmet>

      {/* Header */}
      <div className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-200 transition shrink-0"
            >
              <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold truncate flex items-center gap-2 text-slate-900 dark:text-slate-100">
                <Megaphone className="w-5 h-5 text-amber-500 dark:text-amber-400 shrink-0" />
                {isAr ? 'مركز الإعلانات والترويج الذاتي' : 'Self-Serve Ads & Promotion Center'}
              </h1>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                {isAr
                  ? 'روّج بالعملات مع ضمان استرداد 100% تلقائي عند الرفض وبتسعير واضح حسب الدولة والمدة.'
                  : 'Coin-funded promotions across 4 native formats with 100% auto-refund if rejected.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-300 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-500/10 px-3 py-1.5 text-xs flex items-center gap-1.5 shrink-0">
            <Coins className="w-4 h-4 text-amber-600 dark:text-amber-300" />
            <span className="font-bold text-amber-800 dark:text-amber-200">{liveCoins.toLocaleString()}</span>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 pt-4 space-y-5">
        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSelectTab('create')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
              tab === 'create'
                ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            {isAr ? 'إنشاء حملة جديدة' : 'Create Campaign'}
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('campaigns')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
              tab === 'campaigns'
                ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            {isAr ? `حملاتي (${myCampaigns.length})` : `My Campaigns (${myCampaigns.length})`}
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('delegations')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
              tab === 'delegations'
                ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              {t('s4.dualTrack.tabAgenciesAndCards', {
                defaultValue: 'Agencies & Promo Cards',
              })}
            </span>
            {pendingDelegationsCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold shadow-sm animate-pulse">
                {pendingDelegationsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('sponsorships')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
              tab === 'sponsorships'
                ? 'border-purple-500 bg-purple-500/15 text-purple-900 dark:border-purple-400 dark:bg-purple-500/20 dark:text-purple-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <span>
              {t('phase21.adsCenter.tabSponsorships', {
                defaultValue: 'Influencer Sponsorships',
              })}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('missions')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
              tab === 'missions'
                ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Radio className="w-3.5 h-3.5 shrink-0" />
            <span>
              {t('phase21.adsCenter.tabVoiceMissions', {
                count: myVoiceMissions.length,
                defaultValue: 'Voice-Room Missions ({{count}})',
              })}
            </span>
          </button>
        </div>

        {tab === 'sponsorships' ? (
          <CreatorSponsorshipsPanel
            myPages={myPages}
            onCoinsChanged={handleCoinsChanged}
          />
        ) : tab === 'missions' ? (
          <div className="space-y-6">
            <form onSubmit={handleLaunchVoiceMission} className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 text-xs shadow-sm">
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Radio className="w-4 h-4 text-amber-500" />
                    {t('phase21.missions.builderTitle', {
                      defaultValue: 'Launch Advertiser-Funded Voice-Room Mission',
                    })}
                  </h2>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {t('phase21.missions.builderSubtitle', {
                      defaultValue:
                        'Drive real listeners and Business Page visits with Coin rewards funded strictly from your ad budget (zero coin inflation, 100% unspent refund).',
                    })}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                      {t('phase21.missions.fieldTitle', { defaultValue: 'Mission Title *' })}
                    </label>
                    <Input
                      value={missionTitle}
                      onChange={(e) => setMissionTitle(e.target.value.slice(0, 100))}
                      onFocus={scrollOnFocus}
                      placeholder={t('phase21.missions.fieldTitlePlaceholder', {
                        defaultValue: 'e.g. Listen 30s & Visit Summer Store',
                      })}
                      className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                      {t('phase21.missions.fieldType', { defaultValue: 'Mission Type *' })}
                    </label>
                    <select
                      value={missionType}
                      onChange={(e) => setMissionType(e.target.value)}
                      className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="room_watch_60s">
                        {t('phase21.missions.typeWatch', {
                          defaultValue: 'Active Room Listening (30s+)',
                        })}
                      </option>
                      <option value="business_visit">
                        {t('phase21.missions.typeBusinessVisit', {
                          defaultValue: 'Visit Business Page / Store',
                        })}
                      </option>
                      <option value="room_engagement">
                        {t('phase21.missions.typeEngagement', {
                          defaultValue: 'Room Engagement & Presence (30s+)',
                        })}
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                    {t('phase21.missions.fieldDescription', {
                      defaultValue: 'Description & Call-to-Action (Optional)',
                    })}
                  </label>
                  <Textarea
                    rows={2}
                    value={missionDescription}
                    onChange={(e) => setMissionDescription(e.target.value)}
                    onFocus={scrollOnFocus}
                    placeholder={t('phase21.missions.fieldDescriptionPlaceholder', {
                      defaultValue: 'Explain what viewers will discover and earn...',
                    })}
                    className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                      {t('phase21.missions.fieldRewardPerUser', {
                        defaultValue: 'User Reward (5–500 Coins) *',
                      })}
                    </label>
                    <Input
                      type="number"
                      min="5"
                      max="500"
                      value={missionRewardCoins}
                      onChange={(e) => setMissionRewardCoins(e.target.value)}
                      className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                      {t('phase21.missions.fieldHostBonus', {
                        defaultValue: 'Host Bonus (0–200 Coins)',
                      })}
                    </label>
                    <Input
                      type="number"
                      min="0"
                      max="200"
                      value={missionHostBonusCoins}
                      onChange={(e) => setMissionHostBonusCoins(e.target.value)}
                      className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                      {t('phase21.missions.fieldMaxClaims', {
                        defaultValue: 'Max Claims (10–10,000) *',
                      })}
                    </label>
                    <Input
                      type="number"
                      min="10"
                      max="10000"
                      value={missionMaxClaims}
                      onChange={(e) => setMissionMaxClaims(e.target.value)}
                      className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                      {t('phase21.missions.fieldBusinessPage', {
                        defaultValue: 'Business Page (Optional)',
                      })}
                    </label>
                    <select
                      value={missionPageId}
                      onChange={(e) => setMissionPageId(e.target.value)}
                      className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="">
                        {t('phase21.missions.noBusinessPage', { defaultValue: 'None' })}
                      </option>
                      {myPages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                      {t('phase21.missions.fieldRoom', {
                        defaultValue: 'Target Voice Room (Optional)',
                      })}
                    </label>
                    <select
                      value={missionRoomId}
                      onChange={(e) => setMissionRoomId(e.target.value)}
                      className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="">
                        {t('phase21.missions.allActiveRooms', {
                          defaultValue: 'All Active Voice Rooms',
                        })}
                      </option>
                      {activeRoomsList.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                      {t('phase21.missions.fieldTargetUrl', {
                        defaultValue: 'Visit / Offer URL (Optional)',
                      })}
                    </label>
                    <Input
                      type="url"
                      value={missionTargetUrl}
                      onChange={(e) => setMissionTargetUrl(e.target.value)}
                      placeholder="https://..."
                      dir="ltr"
                      className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1.5">
                    {t('phase21.missions.fieldDuration', {
                      days: missionDurationDays,
                      defaultValue: 'Duration: {{days}} Days (1–30)',
                    })}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {[1, 3, 7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setMissionDurationDays(d)}
                        className={`rounded-xl px-3 py-1.5 font-semibold border ${
                          Number(missionDurationDays) === d
                            ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-200'
                            : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300'
                        }`}
                      >
                        {t('phase21.missions.daysLabel', {
                          days: d,
                          defaultValue: '{{days}}d',
                        })}
                      </button>
                    ))}
                    <Input
                      type="number"
                      min="1"
                      max="30"
                      value={missionDurationDays}
                      onChange={(e) =>
                        setMissionDurationDays(Math.min(30, Math.max(1, Number(e.target.value) || 1)))
                      }
                      className="w-20 h-8 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-3xl border border-amber-300 dark:border-amber-400/25 bg-gradient-to-b from-amber-50 to-white dark:from-amber-500/10 dark:to-slate-900 p-5 space-y-4 sticky top-20 text-xs shadow-sm">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Coins className="w-4 h-4 text-amber-600 dark:text-amber-300" />
                    {t('phase21.missions.budgetSummaryTitle', {
                      defaultValue: 'Upfront Mission Pool',
                    })}
                  </h3>

                  <div className="space-y-2 border-y border-slate-200 dark:border-slate-800 py-3">
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">
                        {t('phase21.missions.summaryRewardPerClaim', {
                          defaultValue: 'Per Claim (User + Host):',
                        })}
                      </span>
                      <span>
                        {(missionRewardNum + missionHostNum).toLocaleString()}{' '}
                        {t('phase21.missions.coinsUnit', { defaultValue: 'Coins' })}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">
                        {t('phase21.missions.summaryMaxClaims', { defaultValue: 'Max Claims:' })}
                      </span>
                      <span>{missionMaxNum.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-base font-bold text-amber-700 dark:text-amber-300 pt-1">
                      <span>
                        {t('phase21.missions.summaryTotalBudget', { defaultValue: 'Total Pool:' })}
                      </span>
                      <span>
                        {missionBudgetCoins.toLocaleString()}{' '}
                        {t('phase21.missions.coinsUnit', { defaultValue: 'Coins' })}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-400/20 dark:text-emerald-100 p-2.5 text-[11px]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300 shrink-0 mt-0.5" />
                    <span>
                      {t('phase21.missions.refundGuarantee', {
                        defaultValue:
                          'Cancel anytime to immediately refund 100% of unspent Coins back to your wallet.',
                      })}
                    </span>
                  </div>

                  <Button
                    type="submit"
                    disabled={missionLaunching || missionBudgetCoins <= 0 || liveCoins < missionBudgetCoins}
                    className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 text-slate-950 font-bold h-11"
                  >
                    {missionLaunching ? <Loader2 className="w-4 h-4 animate-spin me-2" /> : null}
                    {liveCoins < missionBudgetCoins
                      ? t('phase21.missions.insufficientCoinsBtn', {
                          have: liveCoins.toLocaleString(),
                          need: missionBudgetCoins.toLocaleString(),
                          defaultValue: 'Insufficient Coins ({{have}}/{{need}})',
                        })
                      : t('phase21.missions.launchMissionBtn', {
                          coins: missionBudgetCoins.toLocaleString(),
                          defaultValue: 'Fund & Launch ({{coins}} Coins)',
                        })}
                  </Button>
                </div>
              </div>
            </form>

            {/* My Voice Room Missions List */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t('phase21.missions.myMissionsHeading', {
                  count: myVoiceMissions.length,
                  defaultValue: 'My Voice-Room Missions ({{count}})',
                })}
              </h3>

              {myVoiceMissions.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-600 dark:text-slate-400">
                  {t('phase21.missions.emptyMissions', {
                    defaultValue: 'No Voice-Room Missions created yet.',
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  {myVoiceMissions.map((m) => {
                    const totalBudget = Number(m.total_budget_coins || 0);
                    const spent = Number(m.spent_coins || 0);
                    const refunded = Number(m.refunded_coins || 0);
                    const unspent = Math.max(0, totalBudget - spent - refunded);
                    const claimPct =
                      Number(m.max_claims || 0) > 0
                        ? Math.min(100, Math.round((Number(m.claims_count || 0) / Number(m.max_claims)) * 100))
                        : 0;
                    const canCancel = m.status === 'active' || m.status === 'paused';

                    return (
                      <div
                        key={m.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs shadow-sm"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[11px] font-bold rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                                #{m.mission_code}
                              </span>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                  m.status === 'active'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                    : m.status === 'cancelled'
                                    ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                                }`}
                              >
                                {m.status}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {m.mission_type}
                              </span>
                            </div>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {m.title}
                            </h4>
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                              <span>
                                {t('phase21.missions.rewardPerUserBadge', {
                                  coins: Number(m.reward_per_user_coins || 0).toLocaleString(),
                                  defaultValue: '+{{coins}} / user',
                                })}
                                {Number(m.host_bonus_coins || 0) > 0
                                  ? ` ${t('phase21.missions.hostBonusBadge', {
                                      bonus: Number(m.host_bonus_coins).toLocaleString(),
                                      defaultValue: '(+{{bonus}} host)',
                                    })}`
                                  : ''}
                              </span>
                              {m.business_page?.name ? <span>{m.business_page.name}</span> : null}
                              <span>
                                {m.room_title ||
                                  t('phase21.missions.allActiveRooms', {
                                    defaultValue: 'All Active Voice Rooms',
                                  })}
                              </span>
                            </div>
                          </div>

                          {canCancel && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={cancellingMissionId === m.id}
                              onClick={() => handleCancelVoiceMission(m.id)}
                              className="shrink-0 border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
                            >
                              {cancellingMissionId === m.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 me-1.5" />
                              )}
                              {t('phase21.missions.cancelAndRefundBtn', {
                                coins: unspent.toLocaleString(),
                                defaultValue: 'Cancel & Refund ({{coins}} Coins)',
                              })}
                            </Button>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-500"
                              style={{ width: `${claimPct}%` }}
                            />
                          </div>
                          <div className="flex flex-wrap justify-between text-[11px] text-slate-600 dark:text-slate-400">
                            <span>
                              {t('phase21.missions.claimsProgress', {
                                claimed: Number(m.claims_count || 0).toLocaleString(),
                                max: Number(m.max_claims || 0).toLocaleString(),
                                defaultValue: '{{claimed}} / {{max}} claims',
                              })}
                            </span>
                            <span>
                              {t('phase21.missions.budgetSpentLabel', {
                                spent: spent.toLocaleString(),
                                total: totalBudget.toLocaleString(),
                                refunded: refunded.toLocaleString(),
                                defaultValue:
                                  'Spent {{spent}} / {{total}} Coins · Refunded {{refunded}}',
                              })}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : tab === 'delegations' ? (
          <ClientDelegationsPanel
            myPages={myPages}
            liveCoins={liveCoins}
            initialPageId={businessPageId}
            initialContext={{
              pageId: businessPageId,
              postId: initialPostParam,
              roomId: initialRoomParam,
              broadcastId: initialBroadcastParam,
              agencyId: searchParams.get('agency') || '',
            }}
            refreshTrigger={delegationsRefreshKey}
            onPendingCountChange={setPendingDelegationsCount}
            onCoinsChanged={handleCoinsChanged}
          />
        ) : tab === 'create' ? (
          <form onSubmit={handleCreateCampaign} className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Left 2 cols: Configurator */}
            <div className="lg:col-span-2 space-y-4">
              {/* Format Grid */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                  {isAr ? '1. اختر نوع الإعلان' : '1. Choose Ad Format'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {AD_FORMATS.map((f) => {
                    const active = format === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFormat(f.id)}
                        className={`text-start rounded-2xl border p-3 transition space-y-1 ${
                          active
                            ? 'border-amber-500 bg-amber-50 dark:border-amber-400 dark:bg-amber-500/15'
                            : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{isAr ? f.labelAr : f.labelEn}</span>
                          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 shrink-0">
                            {f.defaultDailyCoins.toLocaleString()}/{isAr ? 'يوم' : 'day'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">{isAr ? f.descAr : f.descEn}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Campaign Details */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs shadow-sm">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-fuchsia-500 dark:text-fuchsia-400" />
                  {isAr ? '2. تفاصيل الحملة والمحتوى المستهدف' : '2. Campaign Content & Creative'}
                </h2>

                {myPages.length > 0 && (
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                      {isAr ? 'ربط الحملة بصفحة أعمال (اختياري)' : 'Link Business Page (Optional)'}
                    </label>
                    <select
                      value={businessPageId}
                      onChange={(e) => setBusinessPageId(e.target.value)}
                      className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="">{isAr ? 'حملة شخصية بدون صفحة أعمال' : 'Personal Account Campaign'}</option>
                      {myPages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">{isAr ? 'عنوان الحملة *' : 'Campaign Title *'}</label>
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      onFocus={scrollOnFocus}
                      placeholder={isAr ? 'مثال: عروض نهاية الأسبوع' : 'Campaign title'}
                      className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">{isAr ? 'شارة التوضيح للمشاهدين' : 'Subtle Disclosure Label'}</label>
                    <select
                      value={disclosureLabel}
                      onChange={(e) => setDisclosureLabel(e.target.value)}
                      className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="Partner Spotlight">{isAr ? 'إضاءة شريك' : 'Partner Spotlight'}</option>
                      <option value="Featured Pick">{isAr ? 'اختيار مميز' : 'Featured Pick'}</option>
                      <option value="Sponsored">{isAr ? 'ممول' : 'Sponsored'}</option>
                    </select>
                  </div>
                </div>

                {/* Format Specific Fields */}
                {format === 'promoted_post' && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">{isAr ? 'اختر المنشور أو اللحظة المراد ترويجها *' : 'Select Post / Moment *'}</label>
                      <select
                        value={targetPostId}
                        onChange={(e) => setTargetPostId(e.target.value)}
                        className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                        required
                      >
                        <option value="">{isAr ? '-- اختر منشوراً --' : '-- Choose Post --'}</option>
                        {myPosts.map((p) => (
                          <option key={p.id} value={p.id}>
                            #{p.id} ({p.content_kind || p.type}) - {(p.caption || (isAr ? 'بدون نص' : 'Untitled')).slice(0, 45)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                          {isAr ? 'رابط خارجي للموقع أو المتجر (اختياري)' : 'External Website / Store URL (Optional)'}
                        </label>
                        <Input
                          type="url"
                          value={promotedPostUrl}
                          onChange={(e) => setPromotedPostUrl(e.target.value)}
                          onFocus={scrollOnFocus}
                          placeholder="https://example.com"
                          dir="ltr"
                          className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">
                          {isAr ? 'نص زر الرابط (اختياري)' : 'CTA Button Label (Optional)'}
                        </label>
                        <Input
                          value={promotedPostCtaLabel}
                          onChange={(e) => setPromotedPostCtaLabel(e.target.value)}
                          onFocus={scrollOnFocus}
                          placeholder={isAr ? 'زيارة الموقع / تسوق الآن' : 'Visit Website / Shop Now'}
                          className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {format === 'promoted_room_live' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">{isAr ? 'ترويج غرفة صوتية' : 'Voice Room'}</label>
                      <select
                        value={targetRoomId}
                        onChange={(e) => setTargetRoomId(e.target.value)}
                        className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="">{isAr ? '-- بدون غرفة --' : '-- None --'}</option>
                        {myRooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1">{isAr ? 'أو ترويج بث مباشر نشط' : 'Or Active Live Broadcast'}</label>
                      <select
                        value={targetBroadcastId}
                        onChange={(e) => setTargetBroadcastId(e.target.value)}
                        className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="">{isAr ? '-- بدون بث مباشر --' : '-- None --'}</option>
                        {myLives.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {format === 'banner' && (
                  <div className="space-y-2.5">
                    <label className="cursor-pointer rounded-xl border border-dashed border-amber-400/60 dark:border-amber-400/40 bg-amber-50/40 dark:bg-slate-950/60 p-4 flex items-center justify-center gap-3 hover:bg-amber-50 dark:hover:bg-slate-800/70">
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadImage('banner', e.target.files?.[0])} />
                      {uploadingKey === 'banner' ? (
                        <Loader2 className="w-5 h-5 animate-spin text-amber-500 dark:text-amber-300" />
                      ) : (
                        <ImagePlus className="w-5 h-5 text-amber-600 dark:text-amber-300" />
                      )}
                      <span>{bannerImageUrl ? (isAr ? 'تغيير صورة البانر' : 'Replace Banner Image') : (isAr ? 'رفع صورة البانر الإعلاني *' : 'Upload Banner Image *')}</span>
                    </label>
                    {bannerImageUrl && (
                      <img src={bannerImageUrl} alt="Banner preview" className="w-full max-h-44 object-cover rounded-xl border border-slate-200 dark:border-slate-800" />
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <Input
                        value={subtitle}
                        onChange={(e) => setSubtitle(e.target.value)}
                        onFocus={scrollOnFocus}
                        placeholder={isAr ? 'وصف قصير للبانر...' : 'Banner subtitle'}
                        className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                      <Input
                        value={ctaLabel}
                        onChange={(e) => setCtaLabel(e.target.value)}
                        onFocus={scrollOnFocus}
                        placeholder={isAr ? 'نص الزر' : 'CTA label'}
                        className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                      <Input
                        value={ctaTarget}
                        onChange={(e) => setCtaTarget(e.target.value)}
                        onFocus={scrollOnFocus}
                        placeholder="/business or https://..."
                        dir="ltr"
                        className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                )}

                {format === 'carousel_shelf' && (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-amber-800 dark:text-amber-200">
                        {isAr ? `كروت الشريط التفاعلي (${cards.length} / 6 كروت)` : `Carousel Cards (${cards.length}/6)`}
                      </span>
                      {cards.length < 6 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setCards((p) => [...p, EMPTY_CARD()])}
                          className="border-amber-400/50 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-500/25 h-8 text-xs font-medium"
                        >
                          <Plus className="w-3.5 h-3.5 me-1" />
                          {isAr ? 'إضافة كارت' : 'Add Card'}
                        </Button>
                      )}
                    </div>
                    <div className="space-y-2.5">
                      {cards.map((card, idx) => (
                        <div key={card.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-700 dark:text-slate-300">#{idx + 1}</span>
                            {cards.length > 2 && (
                              <button
                                type="button"
                                onClick={() => setCards((p) => p.filter((_, i) => i !== idx))}
                                className="text-rose-500 hover:text-rose-600 dark:text-rose-400 dark:hover:text-rose-300"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <label className="cursor-pointer rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-2 flex items-center justify-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800/70">
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleUploadImage(`card-${idx}`, e.target.files?.[0], idx)}
                              />
                              {card.image_url ? (
                                <img src={card.image_url} alt="Card" className="h-10 w-14 object-cover rounded" />
                              ) : uploadingKey === `card-${idx}` ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <>
                                  <ImagePlus className="w-4 h-4 text-amber-600 dark:text-amber-300" />
                                  <span>{isAr ? 'صورة الكارت *' : 'Card Image *'}</span>
                                </>
                              )}
                            </label>
                            <Input
                              value={card.title}
                              onChange={(e) => setCards((p) => p.map((c, i) => (i === idx ? { ...c, title: e.target.value } : c)))}
                              onFocus={scrollOnFocus}
                              placeholder={isAr ? 'عنوان العرض أو المنتج *' : 'Card title *'}
                              className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                            />
                            <Input
                              value={card.price_label}
                              onChange={(e) => setCards((p) => p.map((c, i) => (i === idx ? { ...c, price_label: e.target.value } : c)))}
                              onFocus={scrollOnFocus}
                              placeholder={isAr ? 'السعر أو الخصم (اختياري)' : 'Price / Tag'}
                              className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <Input
                              value={card.cta_label}
                              onChange={(e) => setCards((p) => p.map((c, i) => (i === idx ? { ...c, cta_label: e.target.value } : c)))}
                              onFocus={scrollOnFocus}
                              placeholder={isAr ? 'نص الزر (مثال: اطلب الآن)' : 'CTA label'}
                              className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                            />
                            <Input
                              value={card.cta_target}
                              onChange={(e) => setCards((p) => p.map((c, i) => (i === idx ? { ...c, cta_target: e.target.value } : c)))}
                              onFocus={scrollOnFocus}
                              placeholder="/business or https://..."
                              dir="ltr"
                              className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Geo & Duration */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs shadow-sm">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                  {isAr ? '3. الاستهداف الجغرافي ومدة التشغيل' : '3. Geo Targeting & Duration'}
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {GEO_SCOPES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGeoScope(g.id)}
                      className={`rounded-xl border p-2.5 text-center font-medium transition ${
                        geoScope === g.id
                          ? 'border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-400 dark:bg-sky-500/20 dark:text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300'
                      }`}
                    >
                      {isAr ? g.labelAr : g.labelEn}
                    </button>
                  ))}
                </div>

                {geoScope !== 'global' && (
                  <div className="space-y-2">
                    <Input
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      onFocus={scrollOnFocus}
                      placeholder={isAr ? 'ابحث باسم الدولة لتحديد الاستهداف...' : 'Search country...'}
                      className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 h-8 text-xs"
                    />
                    <div className="max-h-32 overflow-y-auto flex flex-wrap gap-1.5 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                      {filteredCountries.map((c) => {
                        const active = selectedCountries.includes(c.code);
                        return (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => toggleCountry(c.code)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] border transition ${
                              active
                                ? 'border-sky-500 bg-sky-100 text-sky-900 dark:border-sky-400 dark:bg-sky-500/25 dark:text-white'
                                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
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
                            ) : (
                              <span>{c.flagEmoji}</span>
                            )}
                            <span>{isAr && c.nameAr ? c.nameAr : c.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-medium block mb-1.5">
                    {isAr ? `مدة الحملة: ${durationDays} أيام` : `Duration: ${durationDays} Days`}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[1, 3, 7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDurationDays(d)}
                        className={`rounded-xl px-3 py-1.5 font-semibold border ${
                          durationDays === d
                            ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-200'
                            : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300'
                        }`}
                      >
                        {d} {isAr ? 'أيام' : 'days'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Col: Pricing & Submit */}
            <div className="space-y-4">
              <div className="rounded-3xl border border-amber-300 dark:border-amber-400/25 bg-gradient-to-b from-amber-50 to-white dark:from-amber-500/10 dark:to-slate-900 p-5 space-y-4 sticky top-20 text-xs shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-600 dark:text-amber-300" />
                  {isAr ? 'ملخص التسعير بالعملات' : 'Coin Pricing Summary'}
                </h3>

                <div className="space-y-2 border-y border-slate-200 dark:border-slate-800 py-3">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">{isAr ? 'التكلفة اليومية الأساسية:' : 'Daily Base Rate:'}</span>
                    <span>{Number(quote?.daily_rate_coins || 0).toLocaleString()} {isAr ? 'عملة' : 'Coins'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">{isAr ? 'معامل النطاق الجغرافي:' : 'Geo Multiplier:'}</span>
                    <span>{quote?.geo_multiplier || 1}x</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">{isAr ? 'المدة:' : 'Duration:'}</span>
                    <span>{durationDays} {isAr ? 'أيام' : 'Days'}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-amber-700 dark:text-amber-300 pt-1">
                    <span>{isAr ? 'الإجمالي المطلوب:' : 'Total Escrow:'}</span>
                    <span>{costCoins.toLocaleString()} {isAr ? 'عملة' : 'Coins'}</span>
                  </div>
                  {quote?.usd_equivalent != null && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 text-end">
                      ≈ ${Number(quote.usd_equivalent).toFixed(2)} USD
                    </div>
                  )}
                </div>

                <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 dark:bg-emerald-500/10 dark:border-emerald-400/20 dark:text-emerald-100 p-2.5 text-[11px]">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300 shrink-0 mt-0.5" />
                  <span>
                    {isAr
                      ? 'يتم حجز العملات مؤقتاً لمراجعة المحتوى. في حالة الرفض تُسترد 100% تلقائياً لمحفظتك.'
                      : '100% automatic Coin refund to your wallet if an admin declines the campaign.'}
                  </span>
                </div>

                <Button
                  type="submit"
                  disabled={submitting || liveCoins < costCoins}
                  className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 text-slate-950 font-bold h-11"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin me-2" /> : null}
                  {liveCoins < costCoins
                    ? isAr
                      ? `رصيد غير كافٍ (${liveCoins.toLocaleString()} / ${costCoins.toLocaleString()})`
                      : `Insufficient Coins (${liveCoins}/${costCoins})`
                    : isAr
                    ? `إرسال الحملة وحجز ${costCoins.toLocaleString()} عملة`
                    : `Launch Campaign (${costCoins.toLocaleString()} Coins)`}
                </Button>
              </div>
            </div>
          </form>
        ) : (
          /* CAMPAIGNS DASHBOARD */
          <div className="space-y-3">
            {myCampaigns.length === 0 ? (
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-600 dark:text-slate-400">
                {isAr ? 'لا توجد حملات إعلانية بعد. أنشئ حملتك الأولى الآن.' : 'No ad campaigns yet.'}
              </div>
            ) : (
              myCampaigns.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{c.title}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          c.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : c.status === 'rejected'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                        }`}
                      >
                        {c.status}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">{c.format}</span>
                    </div>

                    {(c.launched_by_agency || c.delegated_agency_name) && (
                      <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 dark:border-sky-500/30 bg-sky-50 dark:bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-medium text-sky-800 dark:text-sky-200">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {c.promo_card_code
                            ? t('s4.dualTrack.launchedByAgencyViaCard', {
                                agency: c.delegated_agency_name || '',
                                card: c.promo_card_code,
                                defaultValue: 'Launched by {{agency}} via #{{card}}',
                              })
                            : t('s4.dualTrack.launchedByAgency', {
                                agency: c.delegated_agency_name || '',
                                defaultValue: 'Launched by {{agency}}',
                              })}
                        </span>
                      </div>
                    )}

                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      {Number(c.total_cost_coins || 0).toLocaleString()} {isAr ? 'عملة' : 'Coins'} • {c.duration_days} {isAr ? 'أيام' : 'days'} • {c.geo_scope}
                    </div>
                    {c.admin_note && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-200/80">{c.admin_note}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-4 text-xs">
                    <div className="flex items-center gap-1 text-slate-700 dark:text-slate-200">
                      <Eye className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                      <strong>{Number(c.impressions_count || 0).toLocaleString()}</strong>
                    </div>
                    <div className="flex items-center gap-1 text-slate-700 dark:text-slate-200">
                      <MousePointerClick className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                      <strong>{Number(c.clicks_count || 0).toLocaleString()}</strong>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* External Delegation Invite Link Modal (?delegate=<token>) */}
      <DelegationInviteModal
        open={inviteModalOpen}
        inviteToken={inviteToken}
        myPages={myPages}
        onClose={handleCloseInviteModal}
        onResponded={handleInviteResponded}
      />
    </div>
  );
}
