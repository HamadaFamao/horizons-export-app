import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  BarChart3,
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
  Sparkles,
  Trash2,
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
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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

export default function AdsCenterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { balance, fetchWalletData } = useCoins();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const initialFormatParam = searchParams.get('format');
  const initialPostParam = searchParams.get('post') || '';
  const initialRoomParam = searchParams.get('room') || '';
  const initialBroadcastParam = searchParams.get('broadcast') || '';
  const resolvedInitialFormat = VALID_AD_FORMATS.has(initialFormatParam)
    ? initialFormatParam
    : initialPostParam
      ? 'promoted_post'
      : initialRoomParam || initialBroadcastParam
        ? 'promoted_room_live'
        : 'carousel_shelf';

  const [tab, setTab] = useState('create'); // 'create' | 'campaigns'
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
  const [ctaType, setCtaType] = useState('url');
  const [ctaLabel, setCtaLabel] = useState('Visit Website');
  const [ctaTarget, setCtaTarget] = useState('');

  useEffect(() => {
    const fParam = searchParams.get('format');
    const pParam = searchParams.get('post');
    const rParam = searchParams.get('room');
    const bParam = searchParams.get('broadcast');
    const pageParam = searchParams.get('page');
    if (pageParam) setBusinessPageId(pageParam);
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

  const [cards, setCards] = useState([EMPTY_CARD(), EMPTY_CARD()]);
  const [uploadingKey, setUploadingKey] = useState('');
  const [quote, setQuote] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!user?.id) return;
    const [wal, pages, postsRes, roomsRes, livesRes, camps, cts] = await Promise.all([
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
        .from('broadcasts')
        .select('id, title, state')
        .eq('host_user_id', user.id)
        .neq('state', 'ended')
        .limit(10),
      listMyAdCampaigns().catch(() => []),
      getAllCountries().catch(() => []),
    ]);
    if (wal?.data?.coins != null) setLiveCoins(Number(wal.data.coins));
    setMyPages((pages || []).filter((p) => p.is_active !== false));
    setMyPosts(postsRes?.data || []);
    setMyRooms(roomsRes?.data || []);
    setMyLives(livesRes?.data || []);
    setMyCampaigns(camps || []);
    setCountries(cts || []);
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
      setTab('campaigns');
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

  const costCoins = Number(quote?.total_cost_coins || 0);

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="min-h-screen bg-[#08090f] text-white pb-24">
      <Helmet>
        <title>{isAr ? 'مركز الإعلانات والترويج | فامو' : 'Famo Ads Center'}</title>
      </Helmet>

      {/* Header */}
      <div className="sticky top-0 z-30 border-b border-white/10 bg-[#08090f]/90 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="p-2 rounded-full bg-white/5 hover:bg-white/10 transition shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold truncate flex items-center gap-2">
                <Megaphone className="w-5 h-5 text-amber-400 shrink-0" />
                {isAr ? 'مركز الإعلانات والترويج الذاتي' : 'Self-Serve Ads & Promotion Center'}
              </h1>
              <p className="text-[11px] text-white/60 truncate">
                {isAr
                  ? 'روّج بالعملات مع ضمان استرداد 100% تلقائي عند الرفض وبتسعير واضح حسب الدولة والمدة.'
                  : 'Coin-funded promotions across 4 native formats with 100% auto-refund if rejected.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs flex items-center gap-1.5 shrink-0">
            <Coins className="w-4 h-4 text-amber-300" />
            <span className="font-bold text-amber-200">{liveCoins.toLocaleString()}</span>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 pt-4 space-y-5">
        {/* Tabs */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('create')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold border transition ${
              tab === 'create' ? 'border-amber-400 bg-amber-500/20 text-amber-100' : 'border-white/10 bg-white/5 text-white/70'
            }`}
          >
            <Plus className="w-3.5 h-3.5 inline me-1" />
            {isAr ? 'إنشاء حملة جديدة' : 'Create Campaign'}
          </button>
          <button
            type="button"
            onClick={() => setTab('campaigns')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold border transition ${
              tab === 'campaigns' ? 'border-amber-400 bg-amber-500/20 text-amber-100' : 'border-white/10 bg-white/5 text-white/70'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 inline me-1" />
            {isAr ? `حملاتي (${myCampaigns.length})` : `My Campaigns (${myCampaigns.length})`}
          </button>
        </div>

        {tab === 'create' ? (
          <form onSubmit={handleCreateCampaign} className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Left 2 cols: Configurator */}
            <div className="lg:col-span-2 space-y-4">
              {/* Format Grid */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-amber-400" />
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
                          active ? 'border-amber-400 bg-amber-500/15' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">{isAr ? f.labelAr : f.labelEn}</span>
                          <span className="text-[11px] font-bold text-amber-300 shrink-0">
                            {f.defaultDailyCoins.toLocaleString()}/{isAr ? 'يوم' : 'day'}
                          </span>
                        </div>
                        <p className="text-[11px] text-white/65 leading-snug">{isAr ? f.descAr : f.descEn}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Campaign Details */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3 text-xs">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-fuchsia-400" />
                  {isAr ? '2. تفاصيل الحملة والمحتوى المستهدف' : '2. Campaign Content & Creative'}
                </h2>

                {myPages.length > 0 && (
                  <div>
                    <label className="text-white/80 font-medium block mb-1">
                      {isAr ? 'ربط الحملة بصفحة أعمال (اختياري)' : 'Link Business Page (Optional)'}
                    </label>
                    <select
                      value={businessPageId}
                      onChange={(e) => setBusinessPageId(e.target.value)}
                      className="w-full h-10 rounded-md border border-white/15 bg-[#171a26] px-3 text-xs text-white"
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
                    <label className="text-white/80 font-medium block mb-1">{isAr ? 'عنوان الحملة *' : 'Campaign Title *'}</label>
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      onFocus={scrollOnFocus}
                      placeholder={isAr ? 'مثال: عروض نهاية الأسبوع' : 'Campaign title'}
                      className="bg-white/5 border-white/15 text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-white/80 font-medium block mb-1">{isAr ? 'شارة التوضيح للمشاهدين' : 'Subtle Disclosure Label'}</label>
                    <select
                      value={disclosureLabel}
                      onChange={(e) => setDisclosureLabel(e.target.value)}
                      className="w-full h-10 rounded-md border border-white/15 bg-[#171a26] px-3 text-xs text-white"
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
                      <label className="text-white/80 font-medium block mb-1">{isAr ? 'اختر المنشور أو اللحظة المراد ترويجها *' : 'Select Post / Moment *'}</label>
                      <select
                        value={targetPostId}
                        onChange={(e) => setTargetPostId(e.target.value)}
                        className="w-full h-10 rounded-md border border-white/15 bg-[#171a26] px-3 text-xs text-white"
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
                        <label className="text-white/80 font-medium block mb-1">
                          {isAr ? 'رابط خارجي للموقع أو المتجر (اختياري)' : 'External Website / Store URL (Optional)'}
                        </label>
                        <Input
                          type="url"
                          value={promotedPostUrl}
                          onChange={(e) => setPromotedPostUrl(e.target.value)}
                          onFocus={scrollOnFocus}
                          placeholder="https://example.com"
                          dir="ltr"
                          className="bg-white/5 border-white/15 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-white/80 font-medium block mb-1">
                          {isAr ? 'نص زر الرابط (اختياري)' : 'CTA Button Label (Optional)'}
                        </label>
                        <Input
                          value={promotedPostCtaLabel}
                          onChange={(e) => setPromotedPostCtaLabel(e.target.value)}
                          onFocus={scrollOnFocus}
                          placeholder={isAr ? 'زيارة الموقع / تسوق الآن' : 'Visit Website / Shop Now'}
                          className="bg-white/5 border-white/15 text-white"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {format === 'promoted_room_live' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-white/80 font-medium block mb-1">{isAr ? 'ترويج غرفة صوتية' : 'Voice Room'}</label>
                      <select
                        value={targetRoomId}
                        onChange={(e) => setTargetRoomId(e.target.value)}
                        className="w-full h-10 rounded-md border border-white/15 bg-[#171a26] px-3 text-xs text-white"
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
                      <label className="text-white/80 font-medium block mb-1">{isAr ? 'أو ترويج بث مباشر نشط' : 'Or Active Live Broadcast'}</label>
                      <select
                        value={targetBroadcastId}
                        onChange={(e) => setTargetBroadcastId(e.target.value)}
                        className="w-full h-10 rounded-md border border-white/15 bg-[#171a26] px-3 text-xs text-white"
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
                    <label className="cursor-pointer rounded-xl border border-dashed border-amber-400/40 bg-white/[0.03] p-4 flex items-center justify-center gap-3 hover:bg-white/[0.06]">
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadImage('banner', e.target.files?.[0])} />
                      {uploadingKey === 'banner' ? (
                        <Loader2 className="w-5 h-5 animate-spin text-amber-300" />
                      ) : (
                        <ImagePlus className="w-5 h-5 text-amber-300" />
                      )}
                      <span>{bannerImageUrl ? (isAr ? 'تغيير صورة البانر' : 'Replace Banner Image') : (isAr ? 'رفع صورة البانر الإعلاني *' : 'Upload Banner Image *')}</span>
                    </label>
                    {bannerImageUrl && (
                      <img src={bannerImageUrl} alt="Banner preview" className="w-full max-h-44 object-cover rounded-xl border border-white/10" />
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <Input
                        value={subtitle}
                        onChange={(e) => setSubtitle(e.target.value)}
                        onFocus={scrollOnFocus}
                        placeholder={isAr ? 'وصف قصير للبانر...' : 'Banner subtitle'}
                        className="bg-white/5 border-white/15 text-white"
                      />
                      <Input
                        value={ctaLabel}
                        onChange={(e) => setCtaLabel(e.target.value)}
                        onFocus={scrollOnFocus}
                        placeholder={isAr ? 'نص الزر' : 'CTA label'}
                        className="bg-white/5 border-white/15 text-white"
                      />
                      <Input
                        value={ctaTarget}
                        onChange={(e) => setCtaTarget(e.target.value)}
                        onFocus={scrollOnFocus}
                        placeholder="/business or https://..."
                        dir="ltr"
                        className="bg-white/5 border-white/15 text-white"
                      />
                    </div>
                  </div>
                )}

                {format === 'carousel_shelf' && (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-amber-200">
                        {isAr ? `كروت الشريط التفاعلي (${cards.length} / 6 كروت)` : `Carousel Cards (${cards.length}/6)`}
                      </span>
                      {cards.length < 6 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setCards((p) => [...p, EMPTY_CARD()])}
                          className="border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 hover:text-amber-100 h-8 text-xs font-medium"
                        >
                          <Plus className="w-3.5 h-3.5 me-1" />
                          {isAr ? 'إضافة كارت' : 'Add Card'}
                        </Button>
                      )}
                    </div>
                    <div className="space-y-2.5">
                      {cards.map((card, idx) => (
                        <div key={card.id} className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-white/80">#{idx + 1}</span>
                            {cards.length > 2 && (
                              <button
                                type="button"
                                onClick={() => setCards((p) => p.filter((_, i) => i !== idx))}
                                className="text-rose-400 hover:text-rose-300"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <label className="cursor-pointer rounded-lg border border-dashed border-white/20 p-2 flex items-center justify-center gap-2 hover:bg-white/5">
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
                                  <ImagePlus className="w-4 h-4 text-amber-300" />
                                  <span>{isAr ? 'صورة الكارت *' : 'Card Image *'}</span>
                                </>
                              )}
                            </label>
                            <Input
                              value={card.title}
                              onChange={(e) => setCards((p) => p.map((c, i) => (i === idx ? { ...c, title: e.target.value } : c)))}
                              onFocus={scrollOnFocus}
                              placeholder={isAr ? 'عنوان العرض أو المنتج *' : 'Card title *'}
                              className="bg-white/5 border-white/15 text-white"
                            />
                            <Input
                              value={card.price_label}
                              onChange={(e) => setCards((p) => p.map((c, i) => (i === idx ? { ...c, price_label: e.target.value } : c)))}
                              onFocus={scrollOnFocus}
                              placeholder={isAr ? 'السعر أو الخصم (اختياري)' : 'Price / Tag'}
                              className="bg-white/5 border-white/15 text-white"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <Input
                              value={card.cta_label}
                              onChange={(e) => setCards((p) => p.map((c, i) => (i === idx ? { ...c, cta_label: e.target.value } : c)))}
                              onFocus={scrollOnFocus}
                              placeholder={isAr ? 'نص الزر (مثال: اطلب الآن)' : 'CTA label'}
                              className="bg-white/5 border-white/15 text-white"
                            />
                            <Input
                              value={card.cta_target}
                              onChange={(e) => setCards((p) => p.map((c, i) => (i === idx ? { ...c, cta_target: e.target.value } : c)))}
                              onFocus={scrollOnFocus}
                              placeholder="/business or https://..."
                              dir="ltr"
                              className="bg-white/5 border-white/15 text-white"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Geo & Duration */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3 text-xs">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-sky-400" />
                  {isAr ? '3. الاستهداف الجغرافي ومدة التشغيل' : '3. Geo Targeting & Duration'}
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {GEO_SCOPES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGeoScope(g.id)}
                      className={`rounded-xl border p-2.5 text-center font-medium transition ${
                        geoScope === g.id ? 'border-sky-400 bg-sky-500/20 text-white' : 'border-white/10 bg-white/5 text-white/70'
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
                      className="bg-white/5 border-white/15 text-white h-8 text-xs"
                    />
                    <div className="max-h-32 overflow-y-auto flex flex-wrap gap-1.5 p-2 rounded-xl border border-white/10 bg-black/25">
                      {filteredCountries.map((c) => {
                        const active = selectedCountries.includes(c.code);
                        return (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => toggleCountry(c.code)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] border transition ${
                              active ? 'border-sky-400 bg-sky-500/25 text-white' : 'border-white/10 bg-white/5 text-white/70'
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
                  <label className="text-white/80 font-medium block mb-1.5">
                    {isAr ? `مدة الحملة: ${durationDays} أيام` : `Duration: ${durationDays} Days`}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[1, 3, 7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDurationDays(d)}
                        className={`rounded-xl px-3 py-1.5 font-semibold border ${
                          durationDays === d ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-white/10 bg-white/5 text-white/70'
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
              <div className="rounded-3xl border border-amber-400/25 bg-gradient-to-b from-amber-500/10 to-white/[0.03] p-5 space-y-4 sticky top-20 text-xs">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-300" />
                  {isAr ? 'ملخص التسعير بالعملات' : 'Coin Pricing Summary'}
                </h3>

                <div className="space-y-2 border-y border-white/10 py-3">
                  <div className="flex justify-between">
                    <span className="text-white/65">{isAr ? 'التكلفة اليومية الأساسية:' : 'Daily Base Rate:'}</span>
                    <span>{Number(quote?.daily_rate_coins || 0).toLocaleString()} {isAr ? 'عملة' : 'Coins'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/65">{isAr ? 'معامل النطاق الجغرافي:' : 'Geo Multiplier:'}</span>
                    <span>{quote?.geo_multiplier || 1}x</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/65">{isAr ? 'المدة:' : 'Duration:'}</span>
                    <span>{durationDays} {isAr ? 'أيام' : 'Days'}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-amber-300 pt-1">
                    <span>{isAr ? 'الإجمالي المطلوب:' : 'Total Escrow:'}</span>
                    <span>{costCoins.toLocaleString()} {isAr ? 'عملة' : 'Coins'}</span>
                  </div>
                  {quote?.usd_equivalent != null && (
                    <div className="text-[11px] text-white/50 text-end">
                      ≈ ${Number(quote.usd_equivalent).toFixed(2)} USD
                    </div>
                  )}
                </div>

                <div className="flex items-start gap-2 rounded-xl bg-emerald-500/10 border border-emerald-400/20 p-2.5 text-[11px] text-emerald-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                  <span>
                    {isAr
                      ? 'يتم حجز العملات مؤقتاً لمراجعة المحتوى. في حالة الرفض تُسترد 100% تلقائياً لمحفظتك.'
                      : '100% automatic Coin refund to your wallet if an admin declines the campaign.'}
                  </span>
                </div>

                <Button
                  type="submit"
                  disabled={submitting || liveCoins < costCoins}
                  className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 text-black font-bold h-11"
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
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-8 text-center text-xs text-white/60">
                {isAr ? 'لا توجد حملات إعلانية بعد. أنشئ حملتك الأولى الآن.' : 'No ad campaigns yet.'}
              </div>
            ) : (
              myCampaigns.map((c) => (
                <div key={c.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-white">{c.title}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          c.status === 'active'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : c.status === 'rejected'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {c.status}
                      </span>
                      <span className="text-[11px] text-white/55">{c.format}</span>
                    </div>
                    <div className="text-xs text-white/60">
                      {Number(c.total_cost_coins || 0).toLocaleString()} {isAr ? 'عملة' : 'Coins'} • {c.duration_days} {isAr ? 'أيام' : 'days'} • {c.geo_scope}
                    </div>
                    {c.admin_note && (
                      <div className="text-[11px] text-amber-200/80">{c.admin_note}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-4 text-xs">
                    <div className="flex items-center gap-1 text-white/80">
                      <Eye className="w-4 h-4 text-sky-400" />
                      <strong>{Number(c.impressions_count || 0).toLocaleString()}</strong>
                    </div>
                    <div className="flex items-center gap-1 text-white/80">
                      <MousePointerClick className="w-4 h-4 text-amber-400" />
                      <strong>{Number(c.clicks_count || 0).toLocaleString()}</strong>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
