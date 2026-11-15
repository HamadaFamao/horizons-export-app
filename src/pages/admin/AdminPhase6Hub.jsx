import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  Eye,
  HeartHandshake,
  Loader2,
  Megaphone,
  RefreshCw,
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
  BUSINESS_CATEGORY_MAP,
  GEO_SCOPES,
  adminGetPhase6Overview,
  adminReviewAdCampaign,
  adminReviewFamilyCreationRequest,
  adminReviewKycRequest,
  adminSeedPhase6DemoShowcase,
  adminSetCreatorMonetizationOverride,
  adminToggleBusinessPage,
  adminUpdatePhase6Config,
  getKycSignedUrl,
} from '@/lib/phase6Service';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';

const STATUS_BADGE = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  paused: 'bg-slate-100 text-slate-700 border-slate-200',
  completed: 'bg-blue-50 text-blue-700 border-blue-200',
};

export default function AdminPhase6Hub() {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'kyc';
  const [activeTab, setActiveTab] = useState(initialTab);

  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState({
    config: {},
    kyc_requests: [],
    family_requests: [],
    business_pages: [],
    ad_campaigns: [],
    monetization_overrides: [],
  });
  const [busyKey, setBusyKey] = useState('');

  // KYC & Family & Ads moderation notes / signed URLs
  const [notesById, setNotesById] = useState({});
  const [signedUrlsByKycId, setSignedUrlsByKycId] = useState({});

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
  const [adRatesDraft, setAdRatesDraft] = useState({
    promoted_post: 1500,
    promoted_room_live: 2500,
    banner: 3000,
    carousel_shelf: 4000,
  });

  // Creator monetization override form
  const [overrideUserId, setOverrideUserId] = useState('');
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
        kyc_requests: Array.isArray(data?.kyc_requests) ? data.kyc_requests : [],
        family_requests: Array.isArray(data?.family_requests) ? data.family_requests : [],
        business_pages: Array.isArray(data?.business_pages) ? data.business_pages : [],
        ad_campaigns: Array.isArray(data?.ad_campaigns) ? data.ad_campaigns : [],
        monetization_overrides: Array.isArray(data?.monetization_overrides) ? data.monetization_overrides : [],
      });
      syncDraftsFromConfig(data?.config);
    } catch (err) {
      toast({
        title: 'تعذر تحميل بيانات الإدارة',
        description: err?.message || 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [syncDraftsFromConfig, toast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab && ['kyc', 'families', 'business', 'ads', 'pricing'].includes(paramTab)) {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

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
      toast({ title: 'خطأ في فتح المرفقات الخاصة', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const handleReviewKyc = async (req, decision) => {
    const note = notesById[req.id] || '';
    if (decision === 'rejected' && !note.trim()) {
      toast({ title: 'يرجى كتابة سبب الرفض', variant: 'destructive' });
      return;
    }
    setBusyKey(`kyc-${req.id}-${decision}`);
    try {
      await adminReviewKycRequest(req.id, decision, note.trim() || null);
      toast({
        title:
          decision === 'approved'
            ? 'تم اعتماد التوثيق وتفعيل الشارة الرسمية'
            : 'تم رفض الطلب واسترداد 100% من العملات تلقائياً للمستخدم',
      });
      await loadOverview();
    } catch (err) {
      toast({ title: 'تعذر تنفيذ المراجعة', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const handleReviewFamily = async (req, decision) => {
    const note = notesById[req.id] || '';
    if (decision === 'rejected' && !note.trim()) {
      toast({ title: 'يرجى كتابة سبب الرفض', variant: 'destructive' });
      return;
    }
    setBusyKey(`fam-${req.id}-${decision}`);
    try {
      await adminReviewFamilyCreationRequest(req.id, decision, note.trim() || null);
      toast({
        title:
          decision === 'approved'
            ? 'تم إنشاء العائلة وتعيين المستخدم قائداً لها'
            : 'تم رفض طلب العائلة واسترداد 100% من العملات للمستخدم',
      });
      await loadOverview();
    } catch (err) {
      toast({ title: 'تعذر مراجعة طلب العائلة', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const handleToggleBusiness = async (page, nextActive, nextVerified) => {
    setBusyKey(`bp-${page.id}`);
    try {
      await adminToggleBusinessPage(page.id, nextActive, nextVerified);
      toast({ title: 'تم تحديث حالة صفحة الأعمال' });
      await loadOverview();
    } catch (err) {
      toast({ title: 'خطأ في تحديث الصفحة', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const handleReviewAd = async (camp, decision) => {
    const note = notesById[camp.id] || '';
    if (decision === 'rejected' && !note.trim()) {
      toast({ title: 'يرجى كتابة سبب رفض الإعلان', variant: 'destructive' });
      return;
    }
    setBusyKey(`ad-${camp.id}-${decision}`);
    try {
      await adminReviewAdCampaign(camp.id, decision, note.trim() || null);
      toast({
        title:
          decision === 'active'
            ? 'تمت الموافقة وتفعيل الحملة الإعلانية على المنصة'
            : decision === 'paused'
              ? 'تم إيقاف الحملة الإعلانية مؤقتاً'
              : 'تم رفض الحملة واسترداد 100% من العملات للمعلن',
      });
      await loadOverview();
    } catch (err) {
      toast({ title: 'تعذر مراجعة الحملة', description: err?.message, variant: 'destructive' });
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
      toast({ title: 'تم حفظ إعدادات Google AdSense' });
      await loadOverview();
    } catch (err) {
      toast({ title: 'تعذر حفظ إعدادات AdSense', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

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
      toast({ title: 'تم حفظ تسعيرة العملات والرسوم بنجاح' });
      await loadOverview();
    } catch (err) {
      toast({ title: 'تعذر حفظ التسعيرة', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const handleSeedDemo = async () => {
    setBusyKey('seed-demo');
    try {
      await adminSeedPhase6DemoShowcase();
      toast({ title: 'تم إنشاء/تحديث بيانات العرض التجريبية لصفحات الأعمال والإعلانات' });
      await loadOverview();
    } catch (err) {
      toast({ title: 'تعذر تعبئة العرض التجريبي', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveOverride = async (e) => {
    e.preventDefault();
    if (!overrideUserId.trim()) {
      toast({ title: 'أدخل UUID المستخدم المستهدف', variant: 'destructive' });
      return;
    }
    setBusyKey('save-override');
    try {
      await adminSetCreatorMonetizationOverride(overrideUserId.trim(), {
        forceTier1,
        forceTier2,
        forceTier3,
        note: overrideNote.trim() || null,
      });
      toast({ title: 'تم حفظ استثناء مراحل الربح للمبدع' });
      setOverrideUserId('');
      setOverrideNote('');
      await loadOverview();
    } catch (err) {
      toast({ title: 'تعذر حفظ الاستثناء', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyKey('');
    }
  };

  const pendingKycCount = overview.kyc_requests.filter((r) => r.status === 'pending').length;
  const pendingFamCount = overview.family_requests.filter((r) => r.status === 'pending').length;
  const pendingAdsCount = overview.ad_campaigns.filter((r) => r.status === 'pending').length;

  return (
    <div dir="rtl" className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-indigo-600" />
            مركز الأعمال والتوثيق والإعلانات والربح
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            مراجعة طلبات توثيق الكاميرا الحية، تأسيس العائلات، إدارة صفحات الأعمال، مركز الإعلانات، Google AdSense، وشروط الربح.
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
            تعبئة بيانات عرض تجريبية
          </Button>
          <Button variant="outline" onClick={loadOverview} disabled={loading} className="gap-2">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="flex flex-wrap h-auto gap-1 bg-slate-100 p-1 rounded-xl">
          <TabsTrigger value="kyc" className="gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            طلبات التوثيق ({pendingKycCount} معلّق)
          </TabsTrigger>
          <TabsTrigger value="families" className="gap-1.5">
            <HeartHandshake className="w-4 h-4" />
            تأسيس العائلات ({pendingFamCount} معلّق)
          </TabsTrigger>
          <TabsTrigger value="business" className="gap-1.5">
            <Building2 className="w-4 h-4" />
            صفحات الأعمال ({overview.business_pages.length})
          </TabsTrigger>
          <TabsTrigger value="ads" className="gap-1.5">
            <Megaphone className="w-4 h-4" />
            الإعلانات و AdSense ({pendingAdsCount} معلّق)
          </TabsTrigger>
          <TabsTrigger value="pricing" className="gap-1.5">
            <DollarSign className="w-4 h-4" />
            التسعير واستثناءات الربح
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: KYC QUEUE */}
        <TabsContent value="kyc" className="space-y-4 mt-4">
          {overview.kyc_requests.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-slate-500">لا توجد طلبات توثيق حالياً.</CardContent>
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
                            {req.target_type === 'business_page' ? 'توثيق صفحة أعمال' : 'توثيق حساب شخصي'}
                          </Badge>
                          <span className="text-xs text-amber-700 font-semibold">
                            محجوز: {Number(req.fee_coins || 0).toLocaleString()} عملة ({req.escrow_status})
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          مقدم الطلب: {req.requester?.name || '—'} (#{req.requester?.profile_id || '—'}) • المستند:{' '}
                          {req.document_type} • الدولة: {req.document_country || '—'}
                          {req.business_page?.name ? ` • الصفحة: ${req.business_page.name}` : ''}
                        </p>
                        {req.capture_metadata?.captured_via_live_camera && (
                          <p className="text-xs text-emerald-700 font-medium">
                            ✔ تم التقاط صورة السيلفي والهوية من كاميرا فامو الحية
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
                        عرض الهوية + السيلفي (روابط مؤقتة)
                      </Button>
                    </div>

                    {urls && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 border border-slate-200">
                        {urls.frontUrl && (
                          <a href={urls.frontUrl} target="_blank" rel="noopener noreferrer" className="space-y-1 block">
                            <span className="text-xs font-semibold text-slate-700">وجه الهوية / المستند</span>
                            <img src={urls.frontUrl} alt="ID Front" className="w-full h-44 object-cover rounded-lg border" />
                          </a>
                        )}
                        {urls.backUrl && (
                          <a href={urls.backUrl} target="_blank" rel="noopener noreferrer" className="space-y-1 block">
                            <span className="text-xs font-semibold text-slate-700">ظهر الهوية</span>
                            <img src={urls.backUrl} alt="ID Back" className="w-full h-44 object-cover rounded-lg border" />
                          </a>
                        )}
                        {urls.selfieUrl && (
                          <a href={urls.selfieUrl} target="_blank" rel="noopener noreferrer" className="space-y-1 block">
                            <span className="text-xs font-semibold text-emerald-700">سيلفي الكاميرا الحية مع الهوية</span>
                            <img src={urls.selfieUrl} alt="Live Selfie" className="w-full h-44 object-cover rounded-lg border-2 border-emerald-400" />
                          </a>
                        )}
                      </div>
                    )}

                    {req.status === 'pending' && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t">
                        <Input
                          placeholder="ملاحظة الإدارة أو سبب الرفض (مطلوب عند الرفض)..."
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
                          موافقة وتوثيق
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() => handleReviewKyc(req, 'rejected')}
                          disabled={Boolean(busyKey)}
                          className="gap-1.5"
                        >
                          <XCircle className="w-4 h-4" />
                          رفض واسترداد 100%
                        </Button>
                      </div>
                    )}
                    {req.admin_note && (
                      <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-1.5">
                        ملاحظة المراجع: {req.admin_note}
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })
          )}
        </TabsContent>

        {/* TAB 2: FAMILY CREATION QUEUE */}
        <TabsContent value="families" className="space-y-4 mt-4">
          {overview.family_requests.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-slate-500">لا توجد طلبات إنشاء عائلات جديدة.</CardContent>
            </Card>
          ) : (
            overview.family_requests.map((req) => (
              <Card key={req.id} className="border-slate-200">
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900">{req.proposed_name}</span>
                        <Badge variant="outline" className={STATUS_BADGE[req.status] || ''}>
                          {req.status}
                        </Badge>
                        {req.requester?.verified && <VerifiedCheckBadge verified size="sm" />}
                        <span className="text-xs text-amber-700 font-semibold">
                          رسوم الضمان: {Number(req.fee_coins || 0).toLocaleString()} عملة ({req.escrow_status})
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        مقدم الطلب: {req.requester?.name || '—'} (#{req.requester?.profile_id || '—'}) • الدولة:{' '}
                        {req.country_code || '—'}
                      </p>
                      {req.description && <p className="text-sm text-slate-700">{req.description}</p>}
                    </div>
                  </div>

                  {req.status === 'pending' && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t">
                      <Input
                        placeholder="ملاحظة أو سبب الرفض..."
                        value={notesById[req.id] || ''}
                        onChange={(e) => setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))}
                        className="flex-1"
                      />
                      <Button
                        onClick={() => handleReviewFamily(req, 'approved')}
                        disabled={Boolean(busyKey)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        موافقة وتأسيس العائلة
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => handleReviewFamily(req, 'rejected')}
                        disabled={Boolean(busyKey)}
                        className="gap-1.5"
                      >
                        <XCircle className="w-4 h-4" />
                        رفض واسترداد 100%
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* TAB 3: BUSINESS PAGES */}
        <TabsContent value="business" className="space-y-3 mt-4">
          {overview.business_pages.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-slate-500">
                لا توجد صفحات أعمال بعد. يمكنك الضغط على "تعبئة بيانات عرض تجريبية" لتجربة الواجهة.
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {overview.business_pages.map((bp) => (
                <Card key={bp.id} className="border-slate-200">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {bp.logo_url ? (
                          <img src={bp.logo_url} alt={bp.name} className="w-12 h-12 rounded-xl object-cover border" />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-amber-100 flex items-center justify-center font-bold text-amber-700">
                            {bp.name?.slice(0, 2)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-900 truncate">{bp.name}</span>
                            <VerifiedCheckBadge verified={bp.is_verified} size="sm" />
                            <BusinessCategoryChip category={bp.category} compact />
                          </div>
                          <p className="text-xs text-slate-500">
                            المالك: {bp.owner?.name || '—'} (#{bp.owner?.profile_id || '—'}) • متابعون:{' '}
                            {bp.followers_count} • مشاهدات: {bp.views_count}
                          </p>
                        </div>
                      </div>
                      <Link
                        to={`/business/${bp.slug || bp.id}`}
                        className="text-xs text-indigo-600 hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        فتح <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t">
                      <Button
                        size="sm"
                        variant={bp.is_active ? 'outline' : 'default'}
                        disabled={busyKey === `bp-${bp.id}`}
                        onClick={() => handleToggleBusiness(bp, !bp.is_active, bp.is_verified)}
                      >
                        {bp.is_active ? 'تعطيل الصفحة' : 'تفعيل الصفحة'}
                      </Button>
                      <Button
                        size="sm"
                        variant={bp.is_verified ? 'secondary' : 'outline'}
                        disabled={busyKey === `bp-${bp.id}`}
                        onClick={() => handleToggleBusiness(bp, bp.is_active, !bp.is_verified)}
                      >
                        {bp.is_verified ? 'إزالة شارة التوثيق' : 'منح شارة التوثيق'}
                      </Button>
                      {!BUSINESS_CATEGORY_MAP[bp.category] && (
                        <Badge variant="outline">{bp.category}</Badge>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 4: ADS MODERATION & ADSENSE */}
        <TabsContent value="ads" className="space-y-6 mt-4">
          <Card className="border-indigo-200 bg-indigo-50/40">
            <CardHeader>
              <CardTitle className="text-lg">إعدادات Google AdSense (جاهزية مؤجلة للربط المباشر)</CardTitle>
              <CardDescription>
                معطّل افتراضياً حتى يتم تنشيط الحساب، ويعمل بمعرف الناشر المعتمد بين منشورات التايم لاين فقط دون حجب الفيديو.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveAdsense} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
                <div className="space-y-1">
                  <Label>الحالة</Label>
                  <Button
                    type="button"
                    variant={adsenseDraft.enabled ? 'default' : 'outline'}
                    className="w-full"
                    onClick={() => setAdsenseDraft((p) => ({ ...p, enabled: !p.enabled }))}
                  >
                    {adsenseDraft.enabled ? '✔ مفعّل' : 'متوقف حالياً'}
                  </Button>
                </div>
                <div className="space-y-1">
                  <Label>Publisher ID</Label>
                  <Input
                    value={adsenseDraft.publisher_id}
                    onChange={(e) => setAdsenseDraft((p) => ({ ...p, publisher_id: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Feed Slot ID</Label>
                  <Input
                    placeholder="اختياري لاحقاً"
                    value={adsenseDraft.feed_slot_id}
                    onChange={(e) => setAdsenseDraft((p) => ({ ...p, feed_slot_id: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label>تكرار العرض (كل N منشور)</Label>
                  <Input
                    type="number"
                    min={4}
                    max={30}
                    value={adsenseDraft.feed_interval}
                    onChange={(e) => setAdsenseDraft((p) => ({ ...p, feed_interval: Number(e.target.value || 9) }))}
                  />
                </div>
                <Button type="submit" disabled={busyKey === 'save-adsense'}>
                  {busyKey === 'save-adsense' ? <Loader2 className="w-4 h-4 animate-spin" /> : 'حفظ إعدادات AdSense'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {overview.ad_campaigns.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-slate-500">لا توجد حملات إعلانية بعد.</CardContent>
              </Card>
            ) : (
              overview.ad_campaigns.map((camp) => (
                <Card key={camp.id} className="border-slate-200">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900">{camp.title}</span>
                          <Badge variant="outline" className={STATUS_BADGE[camp.status] || ''}>
                            {camp.status}
                          </Badge>
                          <Badge variant="secondary">
                            {AD_FORMATS.find((f) => f.id === camp.format)?.labelAr || camp.format}
                          </Badge>
                          <Badge variant="outline">
                            {GEO_SCOPES.find((g) => g.id === camp.geo_scope)?.labelAr || camp.geo_scope}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          المعلن: {camp.advertiser?.name || '—'} (#{camp.advertiser?.profile_id || '—'}) • المدة:{' '}
                          {camp.duration_days} يوم • التكلفة: {Number(camp.total_cost_coins || 0).toLocaleString()} عملة (
                          {camp.escrow_status}) • مرات الظهور: {camp.impressions_count} • النقرات: {camp.clicks_count}
                        </p>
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

                    {camp.status === 'pending' && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t">
                        <Input
                          placeholder="ملاحظة المراجع أو سبب رفض الحملة..."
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
                          موافقة وتشغيل
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() => handleReviewAd(camp, 'rejected')}
                          disabled={Boolean(busyKey)}
                          className="gap-1.5"
                        >
                          <XCircle className="w-4 h-4" />
                          رفض واسترداد 100%
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </TabsContent>

        {/* TAB 5: PRICING & CREATOR MONETIZATION OVERRIDES */}
        <TabsContent value="pricing" className="space-y-6 mt-4">
          <Card>
            <CardHeader>
              <CardTitle>رسوم التوثيق وأسعار الإعلانات بالعملات</CardTitle>
              <CardDescription>
                متوازن تلقائياً على قاعدة 1,000 عملة = $1.00 وتسترد الرسوم 100% عند الرفض.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSavePricing} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <Label>رسوم التوثيق الشخصي (عملة)</Label>
                    <Input
                      type="number"
                      value={feesDraft.personal_coins}
                      onChange={(e) => setFeesDraft((p) => ({ ...p, personal_coins: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>رسوم توثيق صفحة الأعمال (عملة)</Label>
                    <Input
                      type="number"
                      value={feesDraft.business_page_coins}
                      onChange={(e) => setFeesDraft((p) => ({ ...p, business_page_coins: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>رسوم تأسيس عائلة موثقة (عملة)</Label>
                    <Input
                      type="number"
                      value={feesDraft.family_creation_coins}
                      onChange={(e) => setFeesDraft((p) => ({ ...p, family_creation_coins: Number(e.target.value) }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <Label>منشور مروّج / يوم (عملة)</Label>
                    <Input
                      type="number"
                      value={adRatesDraft.promoted_post}
                      onChange={(e) => setAdRatesDraft((p) => ({ ...p, promoted_post: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>غرفة أو بث مروّج / يوم</Label>
                    <Input
                      type="number"
                      value={adRatesDraft.promoted_room_live}
                      onChange={(e) => setAdRatesDraft((p) => ({ ...p, promoted_room_live: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>بانر إعلاني / يوم</Label>
                    <Input
                      type="number"
                      value={adRatesDraft.banner}
                      onChange={(e) => setAdRatesDraft((p) => ({ ...p, banner: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>شريط كروت تفاعلي / يوم</Label>
                    <Input
                      type="number"
                      value={adRatesDraft.carousel_shelf}
                      onChange={(e) => setAdRatesDraft((p) => ({ ...p, carousel_shelf: Number(e.target.value) }))}
                    />
                  </div>
                </div>

                <Button type="submit" disabled={busyKey === 'save-pricing'}>
                  {busyKey === 'save-pricing' ? <Loader2 className="w-4 h-4 animate-spin me-2" /> : null}
                  حفظ الأسعار
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="w-5 h-5 text-fuchsia-600" />
                استثناءات وتفعيل مراحل الربح يدوياً لمبدع محدد
              </CardTitle>
              <CardDescription>
                فتح المرحلة 1 (هدايا المنشورات)، المرحلة 2 (مكافآت مشاهدات الفيديو)، أو المرحلة 3 (صندوق هدايا البروفايل) يدوياً.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleSaveOverride} className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                <div className="space-y-1">
                  <Label>UUID حساب المبدع (User ID)</Label>
                  <Input
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    value={overrideUserId}
                    onChange={(e) => setOverrideUserId(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>سبب أو ملاحظة إدارية</Label>
                  <Textarea
                    rows={1}
                    placeholder="شراكة صانع محتوى..."
                    value={overrideNote}
                    onChange={(e) => setOverrideNote(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3 md:col-span-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={forceTier1} onChange={(e) => setForceTier1(e.target.checked)} />
                    تفعيل المرحلة 1 (هدايا المنشورات)
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={forceTier2} onChange={(e) => setForceTier2(e.target.checked)} />
                    تفعيل المرحلة 2 (أرباح المشاهدات)
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={forceTier3} onChange={(e) => setForceTier3(e.target.checked)} />
                    تفعيل المرحلة 3 (هدايا البروفايل)
                  </label>
                  <Button type="submit" disabled={busyKey === 'save-override'} className="ms-auto">
                    حفظ الاستثناء
                  </Button>
                </div>
              </form>

              {overview.monetization_overrides.length > 0 && (
                <div className="space-y-2 pt-3 border-t">
                  <p className="text-xs font-semibold text-slate-500">الاستثناءات النشطة:</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {overview.monetization_overrides.map((ov) => (
                      <div key={ov.user_id} className="rounded-xl border p-3 text-xs flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900">
                            {ov.user?.name || ov.user_id} (#{ov.user?.profile_id || '—'})
                          </div>
                          <div className="text-slate-500">
                            T1: {ov.force_tier1 ? '✔' : '—'} • T2: {ov.force_tier2 ? '✔' : '—'} • T3:{' '}
                            {ov.force_tier3 ? '✔' : '—'}
                          </div>
                          {ov.note && <div className="text-slate-600 mt-0.5">{ov.note}</div>}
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
