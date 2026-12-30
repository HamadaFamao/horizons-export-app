import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Crown,
  ExternalLink,
  Film,
  Layers,
  Loader2,
  Megaphone,
  Palette,
  Rocket,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import {
  buildAdAgencyOffersUrl,
  getAdAgencyPublicOffers,
  submitAdAgencyClientRequest,
} from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';

export const PACKAGE_CATEGORY_META = {
  campaign_management: {
    icon: Rocket,
    ar: 'إدارة الحملات',
    en: 'Campaign Management',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:border-sky-500/35',
  },
  creative_design: {
    icon: Palette,
    ar: 'تصميم ومحتوى',
    en: 'Creative & Design',
    badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200 dark:bg-fuchsia-500/15 dark:text-fuchsia-200 dark:border-fuchsia-500/35',
  },
  business_space_setup: {
    icon: Store,
    ar: 'تأسيس المساحات والمتاجر',
    en: 'Business Space & Store',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/35',
  },
  influencer_collab: {
    icon: Award,
    ar: 'رعاية المشاهير والمذيعين',
    en: 'Influencer Sponsorship',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/35',
  },
  social_growth: {
    icon: TrendingUp,
    ar: 'نمو وانتشار',
    en: 'Social Growth',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:border-indigo-500/35',
  },
  general: {
    icon: Layers,
    ar: 'خدمات عامة',
    en: 'General Services',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
  },
};

export default function AdAgencyOffersPage() {
  const { agencyCode } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [agency, setAgency] = useState(null);
  const [packages, setPackages] = useState([]);
  const [spaces, setSpaces] = useState([]);
  const [celebrities, setCelebrities] = useState([]);
  const [viewerDelegation, setViewerDelegation] = useState(null);
  const [activeView, setActiveView] = useState('packages'); // 'packages' | 'spaces' | 'celebrities'
  const [activeCategory, setActiveCategory] = useState('all');
  const [copied, setCopied] = useState(false);

  // Full Client Ad Request Dialog
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqType, setReqType] = useState('custom_campaign'); // 'package_offer' | 'celebrity_video_ad' | 'custom_campaign'
  const [selectedPackage, setSelectedPackage] = useState(null);
  const [selectedCelebrity, setSelectedCelebrity] = useState(null);
  const [myPages, setMyPages] = useState([]);
  const [selectedPageId, setSelectedPageId] = useState('');
  const [reqMessage, setReqMessage] = useState('');
  const [budgetCoins, setBudgetCoins] = useState('');
  const [desiredDuration, setDesiredDuration] = useState('');
  const [alsoAuthorize, setAlsoAuthorize] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      if (document.documentElement) document.documentElement.scrollTop = 0;
    }
  }, [agencyCode]);

  const loadOffers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getAdAgencyPublicOffers(agencyCode);
      setAgency(res?.agency || null);
      setPackages(Array.isArray(res?.packages) ? res.packages : []);
      setSpaces(Array.isArray(res?.affiliated_spaces) ? res.affiliated_spaces : []);
      setCelebrities(Array.isArray(res?.celebrity_creators) ? res.celebrity_creators : []);
      setViewerDelegation(res?.viewer_delegation || null);
    } catch (err) {
      setError(
        err?.code === 'ad_agency_not_found'
          ? isAr
            ? 'لم يتم العثور على وكالة إعلان نشطة بهذا الرابط.'
            : 'No active advertising agency was found for this link.'
          : err?.message || (isAr ? 'تعذر تحميل عروض الوكالة.' : 'Could not load agency offers.')
      );
    } finally {
      setLoading(false);
    }
  }, [agencyCode, isAr]);

  useEffect(() => {
    void loadOffers();
  }, [loadOffers]);

  useEffect(() => {
    if (!user?.id) {
      setMyPages([]);
      return;
    }
    supabase
      .from('business_pages')
      .select('id, name, slug')
      .eq('owner_user_id', user.id)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        if (Array.isArray(data)) setMyPages(data);
      })
      .catch(() => {});
  }, [user?.id]);

  const jumpToView = (view) => {
    setActiveView(view);
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        const el = document.getElementById('agency-content-section');
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const categories = useMemo(() => {
    const present = new Set(packages.map((p) => p.category || 'general'));
    return ['all', ...Array.from(present)];
  }, [packages]);

  const filteredPackages = useMemo(() => {
    if (activeCategory === 'all') return packages;
    return packages.filter((p) => (p.category || 'general') === activeCategory);
  }, [packages, activeCategory]);

  const shareUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://getfamo.com';
    return buildAdAgencyOffersUrl(origin, agency?.agency_code || agencyCode);
  }, [agency?.agency_code, agencyCode]);

  const handleCopyShare = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast({
        title: isAr ? 'تم نسخ رابط عروض الوكالة' : 'Agency offers link copied',
      });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        title: isAr ? 'تعذر النسخ التلقائي' : 'Could not copy automatically',
        variant: 'destructive',
      });
    }
  };

  const handleShareNative = async () => {
    if (!shareUrl) return;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: agency?.name || (isAr ? 'عروض وكالة الإعلان' : 'Ad Agency Offers'),
          text:
            agency?.offers_headline ||
            (isAr ? `تعرّف على باقات وعروض وكالة ${agency?.name || ''}` : `Explore packages from ${agency?.name || ''}`),
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    await handleCopyShare();
  };

  const isAlreadyAuthorized = viewerDelegation?.status === 'active';

  const openRequestDialog = ({ type = 'custom_campaign', pkg = null, celebrity = null } = {}) => {
    if (!user?.id) {
      toast({
        title: isAr ? 'سجّل الدخول أولاً لإرسال طلبك للوكالة' : 'Sign in first to send a request',
      });
      navigate('/auth');
      return;
    }
    setReqType(type);
    setSelectedPackage(pkg);
    setSelectedCelebrity(celebrity);
    setSelectedPageId(myPages[0]?.id || '');
    setBudgetCoins(
      pkg?.price_coins != null
        ? String(pkg.price_coins)
        : celebrity?.min_ad_price_coins != null
          ? String(celebrity.min_ad_price_coins)
          : ''
    );
    setDesiredDuration(
      celebrity?.min_ad_duration_seconds != null ? String(celebrity.min_ad_duration_seconds) : ''
    );
    setAlsoAuthorize(!isAlreadyAuthorized && type === 'package_offer');
    setReqMessage(
      type === 'celebrity_video_ad' && celebrity
        ? isAr
          ? `أرغب في طلب إعلان فيديو مع "${celebrity.name}" (#${celebrity.profile_id}). تفاصيل المنتج/الحملة: `
          : `I would like to request a video ad with "${celebrity.name}" (#${celebrity.profile_id}). Campaign details: `
        : type === 'package_offer' && pkg
          ? isAr
            ? `أرغب في الاستفسار والبدء بباقة "${pkg.title}". `
            : `I would like to start with package "${pkg.title}". `
          : isAr
            ? 'أرغب في الاستفسار عن حملة إعلانية مخصّصة. '
            : 'I would like to inquire about a custom campaign. '
    );
    setReqModalOpen(true);
  };

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    if (!agency?.id || submitting) return;
    if (reqMessage.trim().length < 2) {
      toast({
        title: isAr ? 'يرجى كتابة رسالة أو تفاصيل الطلب' : 'Please enter your inquiry message',
        variant: 'destructive',
      });
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitAdAgencyClientRequest(agency.id, {
        request_type: reqType,
        package_id: selectedPackage?.id || null,
        celebrity_user_id: selectedCelebrity?.id || null,
        business_page_id: selectedPageId || null,
        budget_coins: budgetCoins.trim() === '' ? '' : Number(budgetCoins),
        desired_duration_seconds: desiredDuration.trim() === '' ? '' : Number(desiredDuration),
        message: reqMessage.trim(),
        also_authorize: !isAlreadyAuthorized && Boolean(alsoAuthorize),
      });
      toast({
        title: isAr ? 'تم إرسال طلبك للوكالة بنجاح!' : 'Request sent to agency!',
        description: res?.notified_celebrity
          ? isAr
            ? 'وصل طلبك إلى لوحة الوكالة، وتم إشعار المذيع/المشهور باختياره فوراً.'
            : 'Your inquiry reached the agency, and the selected creator has been notified.'
          : isAr
            ? 'سيقوم الوكيل بمراجعة طلبك والتواصل معك مباشرةً.'
            : 'The agency will review your request and follow up shortly.',
      });
      setReqModalOpen(false);
      await loadOffers();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إرسال الطلب' : 'Could not send request',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const formatPrice = (pkg) => {
    if (pkg.price_label && String(pkg.price_label).trim()) return pkg.price_label;
    if (pkg.price_coins != null && Number(pkg.price_coins) > 0) {
      return isAr
        ? `${Number(pkg.price_coins).toLocaleString('en-US')} عملة`
        : `${Number(pkg.price_coins).toLocaleString('en-US')} Coins`;
    }
    return isAr ? 'سعر مخصّص حسب الطلب' : 'Custom Quote';
  };

  if (loading) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-6" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
          <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
          <span className="text-sm font-medium">
            {isAr ? 'جارٍ تحميل عروض وباقات الوكالة...' : 'Loading agency offers & packages...'}
          </span>
        </div>
      </div>
    );
  }

  if (error || !agency) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4" dir={isAr ? 'rtl' : 'ltr'}>
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
          <Megaphone className="h-7 w-7" />
        </div>
        <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
          {error || (isAr ? 'الوكالة غير متاحة' : 'Agency unavailable')}
        </h1>
        <Button asChild variant="outline">
          <Link to="/ads?tab=delegations">
            <ArrowLeft className="h-4 w-4 me-1.5" />
            <span>{isAr ? 'الذهاب إلى مركز الإعلانات' : 'Go to Ads Center'}</span>
          </Link>
        </Button>
      </div>
    );
  }

  const ownerProfileHref = agency.owner?.profile_id ? `/user/${agency.owner.profile_id}` : null;
  const stats = agency.stats || {};
  const packagesTotal = Number(stats.active_packages_count ?? packages.length);
  const spacesTotal = Number(stats.approved_spaces_count ?? spaces.length);
  const celebsTotal = Number(stats.celebrity_creators_count ?? celebrities.length);

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="ad-agency-offers-page"
      className="max-w-5xl mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-5 pb-24"
    >
      {/* Back / Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm" className="text-slate-600 dark:text-slate-300">
          <Link to="/ads?tab=delegations">
            <ArrowLeft className={`h-4 w-4 me-1.5 ${isAr ? 'rotate-180' : ''}`} />
            <span>{isAr ? 'جميع الوكالات ومركز الإعلانات' : 'All Agencies & Ads Center'}</span>
          </Link>
        </Button>
        <div className="flex items-center gap-1.5">
          <Button type="button" size="sm" variant="outline" onClick={handleCopyShare}>
            {copied ? <Check className="h-3.5 w-3.5 me-1 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 me-1" />}
            <span>{copied ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الرابط' : 'Copy Link'}</span>
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={handleShareNative}>
            <Share2 className="h-3.5 w-3.5 me-1" />
            <span>{isAr ? 'مشاركة' : 'Share'}</span>
          </Button>
        </div>
      </div>

      {/* Branded Agency Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-200/80 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white p-5 sm:p-8 shadow-xl dark:border-amber-500/30">
        <div className="pointer-events-none absolute -top-24 -end-24 h-64 w-64 rounded-full bg-amber-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -start-24 h-64 w-64 rounded-full bg-indigo-500/25 blur-3xl" />

        <div className="relative space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-5">
            <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl border-2 border-amber-400/50 bg-white/10 backdrop-blur overflow-hidden flex items-center justify-center shrink-0 shadow-lg">
              {agency.logo_url ? (
                <img src={agency.logo_url} alt={agency.name} className="h-full w-full object-cover" />
              ) : (
                <Megaphone className="h-9 w-9 text-amber-300" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  <span>{isAr ? 'وكالة إعلان معتمدة على فامو' : 'Certified FAMO Ad Agency'}</span>
                </span>
                {agency.agency_code && (
                  <span
                    dir="ltr"
                    className="rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[11px] font-mono text-slate-200"
                  >
                    #{agency.agency_code}
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                {agency.name}
              </h1>

              <p className="text-base sm:text-lg font-bold text-amber-200/95">
                {agency.offers_headline ||
                  agency.tagline ||
                  (isAr
                    ? 'حلول تسويق وإعلان متكاملة لنمو أعمالك على فامو'
                    : 'Complete marketing & advertising solutions to grow on FAMO')}
              </p>

              {(agency.offers_intro || agency.description) && (
                <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed max-w-3xl">
                  {agency.offers_intro || agency.description}
                </p>
              )}

              {ownerProfileHref && (
                <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <Link
                    to={ownerProfileHref}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 px-2.5 py-1 transition"
                  >
                    <Building2 className="h-3.5 w-3.5 text-amber-300" />
                    <span>
                      {isAr ? 'الوكيل المسؤول:' : 'Agency Lead:'} {agency.owner?.name}
                    </span>
                    <ExternalLink className="h-3 w-3 opacity-70" />
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* 3 Separate Hero Navigation Pills + Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-3 border-t border-white/15">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                data-testid="hero-stat-packages-btn"
                onClick={() => jumpToView('packages')}
                className={`rounded-xl border px-3 py-1.5 flex items-center gap-1.5 transition cursor-pointer ${
                  activeView === 'packages'
                    ? 'bg-amber-400/25 border-amber-300/70 text-white shadow-sm'
                    : 'bg-white/10 border-white/15 hover:bg-white/20 text-slate-200'
                }`}
              >
                <Layers className="h-3.5 w-3.5 text-amber-300" />
                <span className="font-black text-white">{packagesTotal}</span>
                <span>{isAr ? 'الباقات' : 'Packages'}</span>
              </button>

              <button
                type="button"
                data-testid="hero-stat-spaces-btn"
                onClick={() => jumpToView('spaces')}
                className={`rounded-xl border px-3 py-1.5 flex items-center gap-1.5 transition cursor-pointer ${
                  activeView === 'spaces'
                    ? 'bg-sky-400/25 border-sky-300/70 text-white shadow-sm'
                    : 'bg-white/10 border-white/15 hover:bg-white/20 text-slate-200'
                }`}
              >
                <Store className="h-3.5 w-3.5 text-sky-300" />
                <span className="font-black text-white">{spacesTotal}</span>
                <span>{isAr ? 'المصممون والمساحات' : 'Creators & Spaces'}</span>
              </button>

              <button
                type="button"
                data-testid="hero-stat-celebrities-btn"
                onClick={() => jumpToView('celebrities')}
                className={`rounded-xl border px-3 py-1.5 flex items-center gap-1.5 transition cursor-pointer font-bold ${
                  activeView === 'celebrities'
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 border-amber-300 text-slate-950 shadow'
                    : 'bg-amber-500/20 border-amber-400/50 hover:bg-amber-500/30 text-amber-100'
                }`}
              >
                <Crown className={`h-3.5 w-3.5 ${activeView === 'celebrities' ? 'text-slate-950' : 'text-amber-300'}`} />
                <span className="font-black">{celebsTotal}</span>
                <span>{isAr ? 'المشاهير' : 'Celebrities'}</span>
              </button>

              <div className="rounded-xl bg-white/10 border border-white/10 px-3 py-1.5 flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-emerald-300" />
                <span className="font-black text-white">{stats.active_clients_count ?? 0}</span>
                <span className="text-slate-300">{isAr ? 'عملاء' : 'Clients'}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={() => openRequestDialog({ type: 'custom_campaign' })}
                className="bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-extrabold"
              >
                <Send className="h-4 w-4 me-1.5" />
                <span>{isAr ? 'إرسال طلب أو استفسار' : 'Send Inquiry'}</span>
              </Button>

              {isAlreadyAuthorized && (
                <Button asChild className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold">
                  <Link to="/ads?tab=delegations">
                    <CheckCircle2 className="h-4 w-4 me-1.5" />
                    <span>{isAr ? 'إدارة كروت الترويج' : 'Manage Cards'}</span>
                  </Link>
                </Button>
              )}

              {ownerProfileHref && (
                <Button
                  asChild
                  variant="outline"
                  className="border-white/25 bg-white/10 text-white hover:bg-white/20"
                >
                  <Link to={ownerProfileHref}>
                    <span>{isAr ? 'مراسلة الوكيل' : 'Contact Agent'}</span>
                  </Link>
                </Button>
              )}

              {agency.agency_code && (
                <Button
                  asChild
                  variant="outline"
                  className="border-indigo-300/40 bg-indigo-500/20 text-indigo-100 hover:bg-indigo-500/30"
                >
                  <Link to={`/ad-agency/apply/${encodeURIComponent(agency.agency_code)}`}>
                    <UserPlus className="h-4 w-4 me-1.5" />
                    <span>{isAr ? 'انضم كمبدع / مصمم' : 'Join as Creator'}</span>
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3-Tab Dedicated Switcher */}
      <div
        id="agency-content-section"
        className="scroll-mt-20 grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-800 dark:bg-slate-950"
      >
        <button
          type="button"
          data-testid="offers-tab-packages"
          onClick={() => setActiveView('packages')}
          className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold transition ${
            activeView === 'packages'
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900'
          }`}
        >
          <Layers className="h-4 w-4 shrink-0" />
          <span>{isAr ? `الباقات المتاحة (${packagesTotal})` : `Available Packages (${packagesTotal})`}</span>
        </button>

        <button
          type="button"
          data-testid="offers-tab-spaces"
          onClick={() => setActiveView('spaces')}
          className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold transition ${
            activeView === 'spaces'
              ? 'bg-gradient-to-r from-indigo-600 to-sky-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900'
          }`}
        >
          <Store className="h-4 w-4 shrink-0" />
          <span>{isAr ? `المصممون والمساحات (${spacesTotal})` : `Creators & Spaces (${spacesTotal})`}</span>
        </button>

        <button
          type="button"
          data-testid="offers-tab-celebrities"
          onClick={() => setActiveView('celebrities')}
          className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold transition ${
            activeView === 'celebrities'
              ? 'bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-amber-300 border border-amber-400/60 shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900'
          }`}
        >
          <Crown className="h-4 w-4 shrink-0" />
          <span>{isAr ? `المشاهير المرشحون (${celebsTotal})` : `Recommended Celebrities (${celebsTotal})`}</span>
        </button>
      </div>

      {/* TAB 1: PACKAGES VIEW */}
      {activeView === 'packages' && (
        <div className="space-y-6">
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                  {isAr ? `باقات وعروض ${agency.name}` : `${agency.name} Service Packages`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'باقات واضحة تشرح كل خدمة بالتفصيل لتختار الأنسب لعلامتك التجارية.'
                    : 'Clear service packages outlining benefits, deliverables, and pricing.'}
                </p>
              </div>

              {categories.length > 2 && (
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((cat) => {
                    const meta = PACKAGE_CATEGORY_META[cat];
                    const label =
                      cat === 'all'
                        ? isAr ? 'الكل' : 'All'
                        : isAr ? meta?.ar || cat : meta?.en || cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setActiveCategory(cat)}
                        className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                          activeCategory === cat
                            ? 'border-amber-500 bg-amber-500 text-slate-950'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {filteredPackages.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2 dark:border-slate-700 dark:bg-slate-950">
                <Layers className="h-9 w-9 mx-auto text-slate-400" />
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  {isAr ? 'لم تضف هذه الوكالة باقات عامة بعد' : 'This agency has not published service packages yet'}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {isAr
                    ? 'يمكنك إرسال طلب مخصّص ومناقشة احتياجك مباشرة مع الوكالة.'
                    : 'Send a custom inquiry to discuss a tailored offer directly with the agency.'}
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openRequestDialog({ type: 'custom_campaign' })}
                  className="mt-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  {isAr ? 'طلب عرض مخصّص' : 'Request Custom Offer'}
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredPackages.map((pkg) => {
                  const meta = PACKAGE_CATEGORY_META[pkg.category] || PACKAGE_CATEGORY_META.general;
                  const CatIcon = meta.icon;
                  const features = Array.isArray(pkg.features) ? pkg.features.filter(Boolean) : [];
                  return (
                    <article
                      key={pkg.id}
                      data-testid="agency-offer-package-card"
                      className={`relative rounded-3xl border p-5 flex flex-col justify-between gap-4 transition shadow-xs hover:shadow-md ${
                        pkg.is_featured
                          ? 'border-amber-400 bg-gradient-to-b from-amber-50/70 via-white to-white dark:border-amber-500/50 dark:from-amber-950/25 dark:via-slate-950 dark:to-slate-950'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}>
                            <CatIcon className="h-3 w-3" />
                            <span>{isAr ? meta.ar : meta.en}</span>
                          </span>
                          {pkg.is_featured && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-black text-slate-950">
                              <Star className="h-3 w-3 fill-slate-950" />
                              <span>{isAr ? 'الأكثر طلباً' : 'Featured'}</span>
                            </span>
                          )}
                        </div>

                        <div className="space-y-1">
                          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                            {pkg.title}
                          </h3>
                          {pkg.tagline && (
                            <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                              {pkg.tagline}
                            </p>
                          )}
                        </div>

                        {pkg.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {pkg.description}
                          </p>
                        )}

                        {features.length > 0 && (
                          <ul className="space-y-1.5 pt-1">
                            {features.map((feat, idx) => (
                              <li key={idx} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200">
                                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                                <span>{feat}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="inline-flex items-center gap-1.5 font-black text-sm text-amber-700 dark:text-amber-300">
                            <Coins className="h-4 w-4 text-amber-500" />
                            <span>{formatPrice(pkg)}</span>
                          </div>
                          {pkg.delivery_time && (
                            <div className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              <Clock className="h-3.5 w-3.5" />
                              <span>{pkg.delivery_time}</span>
                            </div>
                          )}
                        </div>

                        <Button
                          type="button"
                          onClick={() => openRequestDialog({ type: 'package_offer', pkg })}
                          className={`w-full font-extrabold ${
                            pkg.is_featured
                              ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950'
                              : 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-indigo-600 dark:hover:bg-indigo-500'
                          }`}
                        >
                          <Send className="h-4 w-4 me-1.5" />
                          <span>{isAr ? 'طلب هذه الباقة الآن' : 'Request This Package'}</span>
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Compact 3-Step Client Explainer below packages */}
          <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                {isAr ? 'كيف تعمل مع الوكالة في 3 خطوات بسيطة؟' : 'How It Works in 3 Simple Steps'}
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                {
                  step: '1',
                  title: isAr ? 'اختر الباقة أو المشهور وأرسل طلبك' : 'Pick a Package or Creator',
                  desc: isAr
                    ? 'اكتب تفاصيل حملتك وميزانيتك المقترحة دون مشاركة كلمة مرورك أبداً.'
                    : 'Send your campaign brief and optional budget with zero password sharing.',
                  icon: ShieldCheck,
                  tone: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
                },
                {
                  step: '2',
                  title: isAr ? 'موّل حملتك بحماية كاملة' : 'Fund Safely via Promo Card',
                  desc: isAr
                    ? 'تُحجز ميزانية الإعلان في Promo Card مملوك لك أو عقد Escrow للمشاهير ولا تُصرف إلا لغرض الحملة.'
                    : 'Budgets stay locked in your own Promo Card or Escrow deal until delivery.',
                  icon: Coins,
                  tone: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
                },
                {
                  step: '3',
                  title: isAr ? 'تابع النتائج مع تحكّم كامل' : 'Track Results & Stay in Control',
                  desc: isAr
                    ? 'اطّلع على التقارير، استرد أي رصيد غير مستخدم، وألغِ التفويض في أي وقت بضغطة واحدة.'
                    : 'Monitor performance, refund unused balance, and revoke access anytime.',
                  icon: CheckCircle2,
                  tone: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
                },
              ].map(({ step, title, desc, icon: StepIcon, tone }) => (
                <div
                  key={step}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-1.5 dark:border-slate-800 dark:bg-slate-900/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${tone}`}>
                      <StepIcon className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-[11px] font-black text-slate-400">0{step}</span>
                  </div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">{title}</h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{desc}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: DESIGNERS & APPROVED CREATIVE SPACES */}
      {activeView === 'spaces' && (
        <section className="space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Store className="h-5 w-5 text-indigo-500" />
              <span>
                {isAr
                  ? `مساحات الأعمال والمبدعون المعتمدون بالوكالة (${spaces.length})`
                  : `Approved Creative Spaces & Stores (${spaces.length})`}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? 'صناع محتوى ومتاجر رقمية معتمدة تعمل تحت إشراف هذه الوكالة.'
                : 'Verified digital creators and stores affiliated with this agency.'}
            </p>
          </div>

          {spaces.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950">
              {isAr
                ? 'لا توجد مساحات أعمال معتمدة مرتبطة بالوكالة حالياً.'
                : 'No approved creative spaces are affiliated with this agency yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {spaces.map((sp) => (
                <Link
                  key={sp.id}
                  to={`/business/${sp.slug || sp.id}`}
                  className="group rounded-2xl border border-slate-200 bg-white overflow-hidden hover:border-indigo-400 transition dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="h-24 bg-gradient-to-br from-indigo-900/80 to-slate-900 relative overflow-hidden">
                    {sp.cover_url && (
                      <img src={sp.cover_url} alt={sp.name} className="h-full w-full object-cover opacity-80 group-hover:scale-105 transition" />
                    )}
                  </div>
                  <div className="p-3 flex items-center gap-2.5 -mt-6 relative">
                    <div className="h-12 w-12 rounded-xl border-2 border-white bg-white overflow-hidden flex items-center justify-center shadow dark:border-slate-950 dark:bg-slate-900 shrink-0">
                      {sp.logo_url ? (
                        <img src={sp.logo_url} alt={sp.name} className="h-full w-full object-cover" />
                      ) : (
                        <Store className="h-5 w-5 text-indigo-500" />
                      )}
                    </div>
                    <div className="min-w-0 pt-4">
                      <div className="flex items-center gap-1 font-extrabold text-sm text-slate-900 dark:text-white truncate">
                        <span className="truncate">{sp.name}</span>
                        {sp.is_verified && <BadgeCheck className="h-3.5 w-3.5 text-sky-500 shrink-0" />}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {isAr ? 'اضغط لاستعراض الأعمال والمتجر' : 'Open creative space & store'}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: RECOMMENDED CELEBRITIES */}
      {activeView === 'celebrities' && (
        <section className="space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Crown className="h-5 w-5 text-amber-500" />
              <span>
                {isAr
                  ? `المشاهير المرشحون لإعلانات الفيديو (${celebrities.length})`
                  : `Recommended Video-Ad Celebrities (${celebrities.length})`}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? 'صناع محتوى ومشاهير وافقوا اختيارياً على الظهور للعملاء لتلقّي طلبات الإعلانات الفيديو عبر الوكالة.'
                : 'Creators who opted in to receive video-ad requests coordinated by this agency.'}
            </p>
          </div>

          {celebrities.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-amber-300/70 bg-amber-50/40 p-8 text-center text-xs text-amber-900/80 dark:border-amber-500/30 dark:bg-amber-950/15 dark:text-amber-200/80">
              {isAr
                ? 'لم يقم أي من المشاهير بالظهور في قائمة الترشيحات بعد.'
                : 'No celebrity video-ad creators have opted into this agency roster yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {celebrities.map((cr) => (
                <div
                  key={cr.id}
                  className="rounded-2xl border border-amber-300/70 bg-gradient-to-b from-amber-50/60 via-white to-white p-4 flex flex-col justify-between gap-3 dark:border-amber-500/35 dark:from-amber-950/20 dark:via-slate-950 dark:to-slate-950"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Link to={`/user/${cr.profile_id}`} className="shrink-0">
                      <div className="h-14 w-14 rounded-2xl border-2 border-amber-400/60 overflow-hidden bg-slate-900 flex items-center justify-center">
                        {cr.avatar_url ? (
                          <img src={cr.avatar_url} alt={cr.name} className="h-full w-full object-cover" />
                        ) : (
                          <Star className="h-6 w-6 text-amber-400" />
                        )}
                      </div>
                    </Link>
                    <div className="min-w-0 space-y-0.5">
                      <Link
                        to={`/user/${cr.profile_id}`}
                        className="flex items-center gap-1 font-extrabold text-sm text-slate-900 dark:text-white hover:underline truncate"
                      >
                        <span className="truncate">{cr.name}</span>
                        {cr.verified && <BadgeCheck className="h-3.5 w-3.5 text-sky-500 shrink-0" />}
                      </Link>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        #{cr.profile_id} · {Number(cr.followers_count || 0).toLocaleString('en-US')}{' '}
                        {isAr ? 'متابع' : 'followers'}
                      </div>
                    </div>
                  </div>

                  {(cr.min_ad_price_coins != null ||
                    cr.min_ad_duration_seconds != null ||
                    cr.max_ad_duration_seconds != null) && (
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {cr.min_ad_price_coins != null && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 font-bold dark:bg-amber-500/20 dark:text-amber-200">
                          <Coins className="h-3 w-3" />
                          <span>
                            {isAr ? 'ابتداءً من' : 'From'} {Number(cr.min_ad_price_coins).toLocaleString('en-US')}
                          </span>
                        </span>
                      )}
                      {(cr.min_ad_duration_seconds != null || cr.max_ad_duration_seconds != null) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 text-indigo-900 px-2.5 py-0.5 font-bold dark:bg-indigo-500/20 dark:text-indigo-200">
                          <Clock className="h-3 w-3" />
                          <span>
                            {cr.min_ad_duration_seconds || '—'}–{cr.max_ad_duration_seconds || '—'} {isAr ? 'ث' : 's'}
                          </span>
                        </span>
                      )}
                    </div>
                  )}

                  {cr.terms_note && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                      {cr.terms_note}
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <Button asChild size="sm" variant="outline" className="flex-1 h-8 text-[11px]">
                      <Link to={`/user/${cr.profile_id}`}>
                        <span>{isAr ? 'الملف الشخصي' : 'Profile'}</span>
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        openRequestDialog({ type: 'celebrity_video_ad', celebrity: cr })
                      }
                      className="flex-1 h-8 text-[11px] bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold"
                    >
                      <Film className="h-3 w-3 me-1" />
                      <span>{isAr ? 'طلب إعلان' : 'Request Ad'}</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Full Client Ad Request Dialog */}
      <Dialog open={reqModalOpen} onOpenChange={setReqModalOpen}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto" dir={isAr ? 'rtl' : 'ltr'}>
          <DialogHeader>
            <DialogTitle className="font-black text-base flex items-center gap-2">
              <Send className="h-4 w-4 text-amber-500" />
              <span>
                {reqType === 'celebrity_video_ad' && selectedCelebrity
                  ? isAr
                    ? `طلب إعلان فيديو مع ${selectedCelebrity.name}`
                    : `Request Video Ad with ${selectedCelebrity.name}`
                  : reqType === 'package_offer' && selectedPackage
                    ? isAr
                      ? `طلب باقة: ${selectedPackage.title}`
                      : `Request Package: ${selectedPackage.title}`
                    : isAr
                      ? `إرسال طلب أو استفسار لوكالة ${agency.name}`
                      : `Send Request to ${agency.name}`}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {reqType === 'celebrity_video_ad'
                ? isAr
                  ? 'سيصل طلبك مباشرةً إلى قائمة «طلبات العملاء» في لوحة الوكالة، كما سيُشعَر المذيع باختياره فوراً.'
                  : 'Your request goes directly to the agency’s Client Requests tab, and the selected creator is notified immediately.'
                : isAr
                  ? 'اشرح هدفك الإعلاني وسيراجع الوكيل طلبك ويتواصل معك مباشرةً.'
                  : 'Share your campaign brief and the agency lead will review and respond directly.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitRequest} className="space-y-3.5 text-xs">
            {/* Selected Celebrity or Package Preview */}
            {reqType === 'celebrity_video_ad' && selectedCelebrity && (
              <div className="flex items-center gap-3 rounded-2xl border border-amber-300/70 bg-amber-50/70 p-3 dark:border-amber-500/35 dark:bg-amber-950/25">
                <div className="h-12 w-12 rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center shrink-0">
                  {selectedCelebrity.avatar_url ? (
                    <img src={selectedCelebrity.avatar_url} alt={selectedCelebrity.name} className="h-full w-full object-cover" />
                  ) : (
                    <Star className="h-5 w-5 text-amber-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                    {selectedCelebrity.name} (#{selectedCelebrity.profile_id})
                  </div>
                  <div className="text-[11px] text-amber-900 dark:text-amber-200">
                    {selectedCelebrity.min_ad_price_coins != null
                      ? `${isAr ? 'أقل سعر:' : 'Min Price:'} ${Number(selectedCelebrity.min_ad_price_coins).toLocaleString('en-US')} Coins`
                      : isAr ? 'السعر بالتفاوض' : 'Negotiable rate'}
                    {selectedCelebrity.min_ad_duration_seconds != null || selectedCelebrity.max_ad_duration_seconds != null
                      ? ` · ${selectedCelebrity.min_ad_duration_seconds || '—'}–${selectedCelebrity.max_ad_duration_seconds || '—'}s`
                      : ''}
                  </div>
                </div>
              </div>
            )}

            {myPages.length > 0 && (
              <div className="space-y-1">
                <label className="font-bold text-slate-800 dark:text-slate-200 block">
                  {isAr ? 'المساحة أو النشاط المطلوب الإعلان عنه (اختياري)' : 'Business Space to Promote (optional)'}
                </label>
                <select
                  value={selectedPageId}
                  onChange={(e) => setSelectedPageId(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="">{isAr ? '— بدون تحديد مساحة —' : '— No specific page —'}</option>
                  {myPages.map((pg) => (
                    <option key={pg.id} value={pg.id}>
                      {pg.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="font-bold text-slate-800 dark:text-slate-200 block">
                  {isAr ? 'الميزانية المقترحة بالعملات (اختياري)' : 'Proposed Budget in Coins (optional)'}
                </label>
                <Input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={budgetCoins}
                  onChange={(e) => setBudgetCoins(e.target.value)}
                  placeholder="15000"
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold text-slate-800 dark:text-slate-200 block">
                  {isAr ? 'مدة الإعلان المطلوبة بالثواني (اختياري)' : 'Desired Duration in sec (optional)'}
                </label>
                <Input
                  type="number"
                  min={1}
                  dir="ltr"
                  value={desiredDuration}
                  onChange={(e) => setDesiredDuration(e.target.value)}
                  placeholder="30"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-800 dark:text-slate-200 block">
                {isAr ? 'رسالتك وتفاصيل الطلب أو الاستفسار *' : 'Your Message / Campaign Brief *'}
              </label>
              <Textarea
                required
                rows={4}
                value={reqMessage}
                onChange={(e) => setReqMessage(e.target.value.slice(0, 1000))}
                placeholder={
                  isAr
                    ? 'اكتب تفاصيل حملتك، المنتج المراد الترويج له، وأي استفسارات...'
                    : 'Describe your product, campaign goal, timeline, and questions...'
                }
                className="text-xs"
              />
            </div>

            {!isAlreadyAuthorized && (
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 cursor-pointer dark:border-slate-800 dark:bg-slate-900">
                <input
                  type="checkbox"
                  checked={alsoAuthorize}
                  onChange={(e) => setAlsoAuthorize(e.target.checked)}
                  className="mt-0.5 accent-amber-500"
                />
                <span className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  {isAr
                    ? 'تفويض هذه الوكالة أيضاً لإدارة حملاتي بأمان عبر كروت الترويج (يمكنك إلغاء التفويض لاحقاً في أي وقت).'
                    : 'Also authorize this agency to run Promo Card campaigns safely (revocable anytime).'}
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" onClick={() => setReqModalOpen(false)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submitting || reqMessage.trim().length < 2}
                className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-extrabold"
              >
                {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" /> : <Send className="h-3.5 w-3.5 me-1.5" />}
                <span>{isAr ? 'إرسال الطلب الآن' : 'Submit Request'}</span>
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
