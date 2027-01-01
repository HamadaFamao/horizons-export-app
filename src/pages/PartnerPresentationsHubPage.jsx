import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Copy,
  Download,
  Globe,
  Megaphone,
  Palette,
  Sparkles,
  Store,
  Users,
  Video,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import {
  DEFAULT_PUBLIC_PAYOUT_TIERS,
  PRESENTATION_LIST,
  PRESENTATION_SLUGS,
  buildStandalonePresentationHtml,
  getPresentationSpec,
  isArabicPresentationLocale,
} from '@/lib/partnerPresentationsRegistry';

const SLUG_ICONS = {
  [PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER]: Users,
  [PRESENTATION_SLUGS.CONTENT_CREATORS]: Video,
  [PRESENTATION_SLUGS.ADVERTISING_AGENCY]: Megaphone,
  [PRESENTATION_SLUGS.DIGITAL_CREATOR]: Palette,
  [PRESENTATION_SLUGS.RECHARGE_AGENT]: Store,
  [PRESENTATION_SLUGS.REGIONAL_DIRECTOR]: Globe,
};

export default function PartnerPresentationsHubPage() {
  const { i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();

  const paramLang = searchParams.get('lang');
  const initialLang =
    paramLang === 'ar' || paramLang === 'en'
      ? paramLang
      : isArabicPresentationLocale(i18n.resolvedLanguage || i18n.language)
        ? 'ar'
        : 'en';
  const [lang, setLang] = useState(initialLang);
  const ar = lang === 'ar';
  const dir = ar ? 'rtl' : 'ltr';

  const [liveConfig, setLiveConfig] = useState({});
  const [payoutTiers, setPayoutTiers] = useState(DEFAULT_PUBLIC_PAYOUT_TIERS);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      supabase.from('phase6_platform_config').select('config').limit(1).maybeSingle(),
      supabase.from('agency_payout_tiers').select('min_gems, payout_usd, is_active').eq('is_active', true).order('min_gems', { ascending: true }),
    ]).then(([cfgRes, tierRes]) => {
      if (!active) return;
      if (cfgRes.status === 'fulfilled' && cfgRes.value?.data?.config) {
        setLiveConfig(cfgRes.value.data.config);
      }
      if (tierRes.status === 'fulfilled' && Array.isArray(tierRes.value?.data) && tierRes.value.data.length > 0) {
        setPayoutTiers(tierRes.value.data);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleLang = () => {
    const next = lang === 'ar' ? 'en' : 'ar';
    setLang(next);
    setSearchParams({ lang: next }, { replace: true });
  };

  const getDeckUrl = (slug) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://getfamo.com';
    return `${origin}/presentations/${slug}?lang=${lang}`;
  };

  const handleCopy = async (slug) => {
    const url = getDeckUrl(slug);
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: ar ? 'تم نسخ رابط العرض المباشر' : 'Presentation link copied', description: url });
    } catch {
      toast({ title: ar ? 'انسخ الرابط' : 'Copy link', description: url });
    }
  };

  const handleDownload = (spec) => {
    const html = buildStandalonePresentationHtml(spec, {
      locale: lang,
      shareUrl: getDeckUrl(spec.slug),
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `FAMO-${spec.slug}-${lang}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    toast({
      title: ar ? 'تم تحميل العرض كملف مستقل' : 'Presentation downloaded',
      description: ar
        ? 'يمكن فتح الملف على الهاتف أو الكمبيوتر بدون إنترنت ومشاركته مباشرة.'
        : 'Opens offline on any phone or computer and shares cleanly.',
    });
  };

  return (
    <div dir={dir} className="min-h-screen w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 pb-16">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto max-w-6xl px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <Link to="/" className="flex items-center gap-2 min-w-0">
            <img
              src="/branding/famo-mark-approved-transparent.png"
              alt="FAMO"
              className="w-8 h-8 rounded-lg object-contain bg-indigo-50 dark:bg-indigo-950/60 p-1 shrink-0"
            />
            <span className="font-black text-sm sm:text-base text-slate-900 dark:text-white truncate">
              {ar ? 'عروض الشراكة الرسمية — فامو' : 'FAMO Partner Presentations'}
            </span>
          </Link>
          <div className="flex items-center gap-2 shrink-0">
            <Button type="button" variant="outline" size="sm" onClick={toggleLang} className="h-8 px-3 text-xs font-bold">
              {ar ? 'English' : 'العربية'}
            </Button>
            <Button asChild size="sm" className="hidden sm:inline-flex h-8 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">
              <Link to="/auth">{ar ? 'تسجيل الدخول' : 'Sign In'}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 sm:px-6 pt-5 sm:pt-8 space-y-6 sm:space-y-8">
        {/* Hero */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-900 to-slate-900 text-white p-6 sm:p-10 shadow-xl space-y-4">
          <Badge className="bg-white/15 border border-white/25 text-white hover:bg-white/20 gap-1.5 text-[11px]">
            <Sparkles className="w-3.5 h-3.5" />
            {ar ? 'متاح بدون تسجيل دخول · للهاتف والكمبيوتر' : 'Public Access · Mobile & Desktop Ready'}
          </Badge>
          <h1 className="text-2xl sm:text-4xl font-black leading-tight max-w-3xl">
            {ar
              ? 'العروض التقديمية الرسمية لجميع شركاء ومبدعي فامو'
              : 'Executive Presentations for Every FAMO Partner & Creator'}
          </h1>
          <p className="text-sm sm:text-base text-white/85 max-w-3xl leading-relaxed">
            {ar
              ? '6 عروض تقديمية منفصلة ومصممة بعناية لتصفح المزايا ونسب الأرباح وبرامج الربح والشروط عبر رابط مباشر أو تحميلها كملف مستقل يعمل بدون إنترنت.'
              : 'Six dedicated, mobile-first presentations covering benefits, commission rates, earning programs, tools, and terms—browse via direct link without login or download as an offline standalone file.'}
          </p>
        </section>

        {/* 6 Decks Grid */}
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {PRESENTATION_LIST.map((slug) => {
            const spec = getPresentationSpec(slug, { locale: lang, liveConfig, payoutTiers });
            const Icon = SLUG_ICONS[slug] || Sparkles;
            return (
              <article
                key={slug}
                className="group min-w-0 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-sm hover:shadow-lg transition-all overflow-hidden"
              >
                <div>
                  <div className={`bg-gradient-to-br ${spec.theme.twHero} text-white p-5 space-y-3`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 border border-white/25">
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-white/15 border border-white/25 px-2.5 py-1 rounded-full truncate max-w-[72%]">
                        {spec.categoryTag.split('·')[1]?.trim() || spec.categoryTag}
                      </span>
                    </div>
                    <h2 className="text-lg font-black leading-snug">{spec.title}</h2>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {spec.heroStats.slice(0, 2).map((st, idx) => (
                        <div key={idx} className="rounded-xl bg-white/12 border border-white/20 px-2.5 py-2">
                          <div className="text-base font-black leading-tight">{st.value}</div>
                          <div className="text-[10px] text-white/85 mt-0.5 line-clamp-1">{st.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className="p-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                    {spec.subtitle}
                  </p>
                </div>

                <div className="px-4 pb-4 space-y-2">
                  <Button
                    asChild
                    className="w-full h-10 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 text-white font-bold gap-1.5"
                  >
                    <Link to={`/presentations/${slug}?lang=${lang}`}>
                      <span>{ar ? 'فتح العرض التقديمي' : 'Open Presentation'}</span>
                      <ArrowRight className={`w-4 h-4 ${ar ? 'rotate-180' : ''}`} />
                    </Link>
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopy(slug)}
                      className="h-9 text-xs font-semibold gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {ar ? 'نسخ الرابط' : 'Copy Link'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleDownload(spec)}
                      className="h-9 text-xs font-semibold gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {ar ? 'تحميل ملف' : 'Download'}
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}
