import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  Globe,
  Megaphone,
  Palette,
  Printer,
  ShieldCheck,
  Sparkles,
  Store,
  Users,
  Video,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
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

export default function PartnerPresentationPage() {
  const { slug } = useParams();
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

  const isValidSlug = PRESENTATION_LIST.includes(slug);
  const safeSlug = isValidSlug ? slug : PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER;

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

  const spec = useMemo(
    () => getPresentationSpec(safeSlug, { locale: lang, liveConfig, payoutTiers }),
    [safeSlug, lang, liveConfig, payoutTiers]
  );

  useEffect(() => {
    document.title = `${spec.title} — FAMO`;
  }, [spec.title]);

  const shareUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://getfamo.com';
    return `${origin}/presentations/${safeSlug}?lang=${lang}`;
  }, [safeSlug, lang]);

  const toggleLang = () => {
    const next = lang === 'ar' ? 'en' : 'ar';
    setLang(next);
    setSearchParams({ lang: next }, { replace: true });
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast({
        title: ar ? 'تم نسخ رابط العرض' : 'Presentation link copied',
        description: shareUrl,
      });
    } catch {
      toast({ title: ar ? 'انسخ الرابط يدوياً' : 'Copy link manually', description: shareUrl });
    }
  };

  const handleDownloadFile = () => {
    const html = buildStandalonePresentationHtml(spec, { locale: lang, shareUrl });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `FAMO-${safeSlug}-${lang}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    toast({
      title: ar ? 'تم تحميل العرض كملف مستقل (.html)' : 'Presentation downloaded (.html)',
      description: ar
        ? 'يعمل على الهاتف والكمبيوتر بدون إنترنت، ويمكن طباعته كـ PDF أو مشاركته عبر واتساب وتيليجرام.'
        : 'Works offline on phones & desktops; shareable via WhatsApp/Telegram or printable as PDF.',
    });
  };

  const jumpTo = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const Icon = SLUG_ICONS[safeSlug] || Sparkles;

  const sectionsNav = ar
    ? [
        { id: 'deck-overview', label: 'نظرة عامة' },
        { id: 'deck-why', label: 'المزايا' },
        { id: 'deck-earnings', label: 'برامج الربح' },
        { id: 'deck-rates', label: 'النسب والأسعار' },
        { id: 'deck-tools', label: 'الأدوات' },
        { id: 'deck-steps', label: 'خطوات البدء' },
        { id: 'deck-terms', label: 'الشروط' },
      ]
    : [
        { id: 'deck-overview', label: 'Overview' },
        { id: 'deck-why', label: 'Why FAMO' },
        { id: 'deck-earnings', label: 'Earnings' },
        { id: 'deck-rates', label: 'Rates' },
        { id: 'deck-tools', label: 'Tools' },
        { id: 'deck-steps', label: 'Steps' },
        { id: 'deck-terms', label: 'Terms' },
      ];

  return (
    <div dir={dir} className="min-h-screen w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 pb-16 print:bg-white print:pb-0">
      {/* Sticky Top Action Bar */}
      <header className="print:hidden sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto max-w-4xl px-2.5 sm:px-5 h-14 flex items-center justify-between gap-2">
          <Link
            to={`/presentations?lang=${lang}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-indigo-600 dark:text-slate-200 min-w-0"
          >
            <ArrowLeft className={`w-4 h-4 shrink-0 ${ar ? 'rotate-180' : ''}`} />
            <span className="truncate">{ar ? 'جميع العروض' : 'All Decks'}</span>
          </Link>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button type="button" variant="outline" size="sm" onClick={toggleLang} className="h-8 px-2.5 text-xs font-bold">
              {ar ? 'EN' : 'عربي'}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleCopyLink} className="h-8 px-2.5 text-xs font-bold gap-1">
              <Copy className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{ar ? 'نسخ الرابط' : 'Copy'}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleDownloadFile}
              className="h-8 px-2.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{ar ? 'تحميل الملف' : 'Download'}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="hidden sm:inline-flex h-8 px-2.5 text-xs font-bold gap-1"
              title={ar ? 'طباعة أو حفظ PDF' : 'Print / Save PDF'}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>PDF</span>
            </Button>
          </div>
        </div>
        {/* Horizontal Mobile-Friendly Jump Pills */}
        <div className="border-t border-slate-100 dark:border-slate-800/70">
          <div className="mx-auto max-w-4xl px-2.5 sm:px-5 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {sectionsNav.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => jumpTo(item.id)}
                className="shrink-0 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 px-3 py-1 text-[11px] font-bold text-slate-700 transition"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-2.5 sm:px-5 pt-4 sm:pt-7 space-y-4 sm:space-y-6">
        {/* Slide 1: Hero Cover */}
        <section
          id="deck-overview"
          className={`scroll-mt-28 rounded-3xl bg-gradient-to-br ${spec.theme.twHero} text-white p-5 sm:p-9 shadow-xl space-y-5 print:shadow-none print:rounded-2xl`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <img
                src="/branding/famo-mark-approved-transparent.png"
                alt="FAMO"
                className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 p-1.5 object-contain"
              />
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/90">
                {spec.categoryTag}
              </div>
            </div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 border border-white/25">
              <Icon className="w-5 h-5" />
            </span>
          </div>

          <div className="space-y-2.5">
            <h1 className="text-2xl sm:text-4xl font-black leading-tight break-words">
              {spec.title}
            </h1>
            <p className="text-sm sm:text-base text-white/90 leading-relaxed max-w-3xl break-words">
              {spec.subtitle}
            </p>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-[11px] font-bold text-white/95">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{spec.heroTagline}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
            {spec.heroStats.map((st, idx) => (
              <div
                key={idx}
                className="min-w-0 rounded-2xl bg-white/12 border border-white/20 p-3 sm:p-3.5 backdrop-blur-xs"
              >
                <div className="text-lg sm:text-2xl font-black leading-tight break-words" dir="ltr">
                  <bdi>{st.value}</bdi>
                </div>
                <div className="text-[11px] text-white/85 mt-1 leading-snug break-words">
                  {st.label}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Slide 2: Value Pillars */}
        <section
          id="deck-why"
          className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4 sm:p-7 shadow-sm space-y-4 break-inside-avoid"
        >
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
            {ar ? 'لماذا الشراكة مع فامو؟' : 'Why Partner With FAMO?'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {spec.valuePillars.map((pillar, idx) => (
              <div
                key={idx}
                className={`min-w-0 rounded-2xl border p-4 space-y-1.5 ${spec.theme.twAccentBg} ${spec.theme.twAccentBorder}`}
              >
                <div className={`text-[11px] font-black tracking-widest ${spec.theme.twAccentText}`}>
                  0{idx + 1}
                </div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white break-words">
                  {pillar.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed break-words">
                  {pillar.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Slide 3: Earning Programs */}
        <section
          id="deck-earnings"
          className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4 sm:p-7 shadow-sm space-y-4 break-inside-avoid"
        >
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
            {ar ? 'برامج ومصادر الأرباح' : 'Earning Programs & Revenue Streams'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {spec.earningPrograms.map((prog, idx) => (
              <div
                key={idx}
                className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {prog.tag}
                  </span>
                  <span className={`text-sm sm:text-base font-black ${spec.theme.twAccentText}`}>
                    <bdi>{prog.rate}</bdi>
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white break-words">
                  {prog.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                  {prog.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Slide 4: Rate Tables (Mobile Cards + Desktop Table) */}
        <section id="deck-rates" className="scroll-mt-28 space-y-4">
          {spec.rateTables.map((tbl, ti) => (
            <div
              key={ti}
              className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4 sm:p-7 shadow-sm space-y-3 break-inside-avoid"
            >
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white break-words">
                {tbl.title}
              </h2>

              {/* Mobile Stacked Cards */}
              <div className="sm:hidden print:hidden space-y-2.5">
                {tbl.rows.map((row, ri) => (
                  <div
                    key={ri}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60 p-3 space-y-1.5"
                  >
                    {row.map((cell, ci) => (
                      <div key={ci} className="flex items-start justify-between gap-3 text-xs min-w-0">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold shrink-0 max-w-[46%] break-words">
                          {tbl.columns[ci]}
                        </span>
                        <span className="text-slate-900 dark:text-white font-bold text-end min-w-0 break-words">
                          <bdi>{cell}</bdi>
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              {/* Desktop / Print Table */}
              <div className="hidden sm:block print:block w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-sm">
                  <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200">
                    <tr>
                      {tbl.columns.map((col, ci) => (
                        <th key={ci} className="px-4 py-2.5 text-start font-bold border-b border-slate-200 dark:border-slate-700">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {tbl.rows.map((row, ri) => (
                      <tr key={ri} className="odd:bg-white even:bg-slate-50/60 dark:odd:bg-slate-900 dark:even:bg-slate-950/40">
                        {row.map((cell, ci) => (
                          <td key={ci} className="px-4 py-2.5 font-semibold text-slate-800 dark:text-slate-200 break-words">
                            <bdi>{cell}</bdi>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>

        {/* Slide 5: Built-In Platform Tools */}
        <section
          id="deck-tools"
          className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4 sm:p-7 shadow-sm space-y-4 break-inside-avoid"
        >
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
            {ar ? 'الأدوات والمزايا الجاهزة داخل فامو' : 'Built-In Platform Tools & Features'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {spec.platformTools.map((tool, idx) => (
              <div
                key={idx}
                className="min-w-0 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/50 p-3 text-xs sm:text-sm text-slate-800 dark:text-slate-200"
              >
                <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${spec.theme.twAccentText}`} />
                <span className="leading-relaxed break-words">{tool}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Slide 6: 4-Step Journey */}
        <section
          id="deck-steps"
          className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4 sm:p-7 shadow-sm space-y-4 break-inside-avoid"
        >
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
            {ar ? 'خطوات البدء والتفعيل' : 'How to Get Started'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {spec.onboardingSteps.map((st, idx) => (
              <div
                key={idx}
                className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50 p-4 space-y-2"
              >
                <span
                  className="inline-flex items-center justify-center rounded-lg px-2.5 py-0.5 text-xs font-black text-white"
                  style={{ backgroundColor: spec.theme.accentHex }}
                >
                  {st.step}
                </span>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white break-words">
                  {st.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                  {st.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Slide 7: Key Terms & Safeguards */}
        <section
          id="deck-terms"
          className="scroll-mt-28 grid grid-cols-1 md:grid-cols-2 gap-4 break-inside-avoid"
        >
          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-3">
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <FileCheck2 className={`w-5 h-5 shrink-0 ${spec.theme.twAccentText}`} />
              <span>{ar ? 'أهم الشروط والسياسات' : 'Key Terms & Policies'}</span>
            </h2>
            <ul className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 list-disc ps-5">
              {spec.termsHighlights.map((item, idx) => (
                <li key={idx} className="leading-relaxed break-words">
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 dark:border-emerald-800/70 dark:bg-emerald-950/30 p-4 sm:p-6 shadow-sm space-y-3">
            <h2 className="text-base sm:text-lg font-black text-emerald-950 dark:text-emerald-100 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{ar ? 'الضمانات والحماية' : 'Safeguards & Protection'}</span>
            </h2>
            <ul className="space-y-2 text-xs sm:text-sm text-emerald-950/90 dark:text-emerald-100/90 list-disc ps-5">
              {spec.safeguards.map((item, idx) => (
                <li key={idx} className="leading-relaxed break-words">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="rounded-3xl bg-slate-900 text-white p-6 sm:p-9 text-center space-y-4 break-inside-avoid">
          <h2 className="text-xl sm:text-2xl font-black">{spec.ctaTitle}</h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl mx-auto leading-relaxed">
            {spec.ctaSubtitle}
          </p>
          <div className="print:hidden flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <Button asChild className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
              <Link to="/auth">{ar ? 'سجّل الدخول / أنشئ حسابك' : 'Sign In / Join FAMO'}</Link>
            </Button>
            <Button asChild variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20">
              <Link to="/contact">{ar ? 'تواصل مع الإدارة' : 'Contact FAMO HQ'}</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleDownloadFile}
              className="border-white/30 bg-white/10 text-white hover:bg-white/20 gap-1.5"
            >
              <Download className="w-4 h-4" />
              {ar ? 'تحميل العرض كملف' : 'Download Offline File'}
            </Button>
          </div>
        </section>

        <footer className="text-center text-[11px] text-slate-500 dark:text-slate-400 py-2 space-y-0.5 break-all">
          <div>FAMO DIGITAL TALENT · https://getfamo.com</div>
          <div dir="ltr">{shareUrl}</div>
        </footer>
      </main>
    </div>
  );
}
