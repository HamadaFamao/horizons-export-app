import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Coins,
  Film,
  Gamepad2,
  Mic,
  MonitorUp,
  Music,
  PenSquare,
  Radio,
  ShieldCheck,
  Sparkles,
  Store,
  Wallet,
  Wand2,
} from 'lucide-react';
import AiVideoGeneratorModal, { VipDiamondAiBadge } from '@/components/studio/AiVideoGeneratorModal';
import CreatorMonetizationPanel from '@/components/monetization/CreatorMonetizationPanel';
import MusicLibraryManager from '@/components/audio/MusicLibraryManager';
import { useAuth } from '@/contexts/AuthContext';
import {
  CONTENT_CATEGORIES,
  creatorStudios,
  resolveLegacyStudioCategory,
  studioById,
} from '@/lib/creatorStudios';

const studioIcons = {
  live: Radio,
  podcast: Mic,
  gaming: Gamepad2,
  music: Music,
  create: Film,
  earnings: Coins,
};

const STUDIO_TAB_ORDER = ['live', 'podcast', 'gaming', 'music', 'create', 'earnings'];
const PODCAST_STAGE_STORAGE_KEY = 'famo_podcast_stage_cfg';

function readPodcastStagePrefs() {
  try {
    const raw = localStorage.getItem(PODCAST_STAGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        stageMode: ['cinema', 'chroma', 'ai'].includes(parsed?.stageMode) ? parsed.stageMode : 'cinema',
        grade: ['warm', 'midnight', 'broadcast', 'natural'].includes(parsed?.grade) ? parsed.grade : 'warm',
      };
    }
  } catch {
    // Ignore storage read error
  }
  return { stageMode: 'cinema', grade: 'warm' };
}

export default function CreatorStudioPage() {
  const { t, i18n } = useTranslation();
  const isRtl =
    typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const isAr = String(i18n.language || '').toLowerCase().startsWith('ar');

  const { user } = useAuth();
  const [params] = useSearchParams();
  const rawStudioParam = params.get('studio');
  const resolved = studioById(rawStudioParam);
  const selected = rawStudioParam ? resolved : creatorStudios.find((s) => s.id === 'live') || resolved;

  const [selectedCategory, setSelectedCategory] = useState(() =>
    resolveLegacyStudioCategory(rawStudioParam)
  );
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [podcastPrefs, setPodcastPrefs] = useState(() => readPodcastStagePrefs());
  const tabsRef = useRef(null);

  const orderedStudios = STUDIO_TAB_ORDER.map((id) => creatorStudios.find((s) => s.id === id)).filter(Boolean);

  useEffect(() => {
    if (rawStudioParam) {
      const lower = String(rawStudioParam).toLowerCase();
      if (CONTENT_CATEGORIES.some((c) => c.id === lower)) {
        setSelectedCategory(resolveLegacyStudioCategory(lower));
      }
    }
  }, [rawStudioParam]);

  useEffect(() => {
    const tabs = tabsRef.current;
    const active = tabs?.querySelector('[aria-current="page"]');
    if (!active || !tabs) return;
    const row = tabs.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    tabs.scrollBy({
      left: item.left - row.left - (row.width - item.width) / 2,
      behavior: 'instant',
    });
  }, [selected.id]);

  const updatePodcastPrefs = (patch) => {
    setPodcastPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PODCAST_STAGE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage write error
      }
      return next;
    });
  };

  const scrollStudios = (direction) =>
    tabsRef.current?.scrollBy({
      left: direction * (isRtl ? -1 : 1) * tabsRef.current.clientWidth * 0.7,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });

  const activeCategoryDef =
    CONTENT_CATEGORIES.find((c) => c.id === selectedCategory) || CONTENT_CATEGORIES[0];

  const SelectedIcon = studioIcons[selected.id] || Radio;

  return (
    <main
      data-testid="live-studios-hub"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-screen bg-slate-950 text-white pb-20"
    >
      <Helmet>
        <title>{isAr ? 'البث والاستوديوهات — Famo' : 'Live & Studios — Famo'}</title>
      </Helmet>

      <div className="mx-auto max-w-4xl px-3.5 sm:px-6 pt-4 space-y-5">
        {/* Clean Single-Row Studio Header */}
        <header className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/80 px-3.5 py-2.5 backdrop-blur">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10"
          >
            <ArrowLeft size={16} />
            <span>{isAr ? 'الرئيسية' : 'Home'}</span>
          </Link>

          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/branding/famo-mark-approved-transparent.png"
              alt="Famo"
              width="32"
              height="32"
              className="rounded-lg shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                FAMO STUDIO
              </div>
              <h1 className="text-sm sm:text-base font-extrabold text-white truncate m-0">
                {isAr ? 'البث والاستوديوهات' : 'Live & Studios'}
              </h1>
            </div>
          </div>

          <Link
            to="/live?create=1"
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm shrink-0"
          >
            <Radio size={14} />
            <span>{isAr ? 'بدء البث' : 'Go Live'}</span>
          </Link>
        </header>

        {/* Clean 6-Studio Tab Switcher */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-slate-400">
              {isAr ? 'اختر الاستوديو المناسب:' : 'Select your studio workspace:'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollStudios(-1)}
                aria-label={t('studio_ai.creator_studio.prev_studios_aria')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-300 hover:bg-white/15"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                onClick={() => scrollStudios(1)}
                aria-label={t('studio_ai.creator_studio.next_studios_aria')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-300 hover:bg-white/15"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          <nav
            ref={tabsRef}
            className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
            aria-label={t('studio_ai.creator_studio.studios_nav_aria')}
          >
            {orderedStudios.map((s) => {
              const Icon = studioIcons[s.id] || Radio;
              const active = s.id === selected.id;
              return (
                <Link
                  key={s.id}
                  to={`/creator?studio=${s.id}`}
                  data-studio-tab={s.id}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold border transition ${
                    active
                      ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white border-sky-400/60 shadow-lg shadow-sky-950/40'
                      : 'bg-slate-900/90 text-slate-300 border-white/10 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{s.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Focused Active Studio Card */}
        <section
          aria-label={selected.label}
          className="rounded-3xl border border-white/10 bg-slate-900/85 p-4 sm:p-6 shadow-2xl space-y-5"
        >
          <div className="flex items-start gap-3 border-b border-white/10 pb-4">
            <span
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-md"
              style={{ background: selected.color }}
            >
              <SelectedIcon size={22} />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold text-white m-0">{selected.label}</h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 mb-0">{selected.headline}</p>
            </div>
          </div>

          {/* 1. LIVE BROADCAST TAB */}
          {selected.id === 'live' && (
            <div data-testid="live-studio-launchpad" className="space-y-4">
              <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-br from-rose-950/60 via-slate-900 to-slate-900 p-4 sm:p-5 space-y-3">
                <p className="text-xs sm:text-sm text-rose-100/90 m-0 leading-relaxed">
                  {isAr
                    ? 'افتح شاشة تجهيز البث المباشر للتحكم في الكاميرا والخلفيات، وتفعيل استوديو البودكاست أو الألعاب أو أهداف الهدايا وطبقات الشاشة.'
                    : 'Launch the Go-Live studio with camera backgrounds, Podcast or Gaming modes, Gift Goals, Polls, and Screen Overlays.'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Link
                    to="/live?create=1&studio=live"
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-lg shadow-rose-950/50"
                  >
                    <Radio size={16} />
                    <span>{isAr ? 'فتح استوديو البث المباشر' : 'Open Live Studio'}</span>
                  </Link>
                  <Link
                    to="/live"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-xs font-bold text-slate-200"
                  >
                    <span>{isAr ? 'تصفح البثوث الحالية' : 'Browse Live Streams'}</span>
                    <ArrowUpRight size={15} />
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* 2. PRO PODCAST STUDIO TAB */}
          {selected.id === 'podcast' && (
            <div data-testid="podcast-studio-launchpad" className="space-y-4">
              <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-950/50 via-slate-900 to-slate-900 p-4 sm:p-5 space-y-4">
                <p className="text-xs sm:text-sm text-amber-100/90 m-0 leading-relaxed">
                  {isAr
                    ? 'تجربة بودكاست موحدة تجمع المذيع والضيوف في استوديو واحد بتوحيد الألوان والإضاءة بدون قص للوجه، أو عبر الشاشة الخضراء.'
                    : 'Unified podcast studio combining host & guests with matched lighting & color grading, or Chroma Key green screen.'}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
                    <span className="block font-bold text-amber-300">
                      {isAr ? 'وضع الاستوديو:' : 'Stage Mode:'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'cinema', label: isAr ? 'استوديو موحّد (موصى به)' : 'Unified Cinema' },
                        { id: 'chroma', label: isAr ? 'شاشة خضراء (Chroma)' : 'Green Screen' },
                        { id: 'ai', label: isAr ? 'عزل ذكي (CPU)' : 'Smart Cutout' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updatePodcastPrefs({ stageMode: m.id })}
                          className={`rounded-full px-3 py-1 font-bold border transition cursor-pointer ${
                            podcastPrefs.stageMode === m.id
                              ? 'bg-amber-500 text-slate-950 border-amber-400'
                              : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
                    <span className="block font-bold text-sky-300">
                      {isAr ? 'توحيد الإضاءة واللون:' : 'Unified Color Grade:'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'warm', label: isAr ? 'دافئ' : 'Warm' },
                        { id: 'midnight', label: isAr ? 'ليلي' : 'Midnight' },
                        { id: 'broadcast', label: isAr ? 'إذاعي' : 'Studio' },
                        { id: 'natural', label: isAr ? 'طبيعي' : 'Natural' },
                      ].map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => updatePodcastPrefs({ grade: g.id })}
                          className={`rounded-full px-3 py-1 font-semibold border transition cursor-pointer ${
                            podcastPrefs.grade === g.id
                              ? 'bg-sky-500 text-slate-950 border-sky-400'
                              : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <Link
                    to="/live?create=1&studio=podcast"
                    data-testid="podcast-primary-cta"
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-950/40"
                  >
                    <Mic size={16} />
                    <span>{isAr ? 'ابدأ استوديو البودكاست' : 'Start Podcast Studio'}</span>
                  </Link>

                  <Link
                    to="/new-post"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white underline-offset-4 hover:underline"
                  >
                    <span>{isAr ? 'رفع حلقة مسجلة' : 'Upload recorded episode'}</span>
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* 3. GAMING STUDIO TAB */}
          {selected.id === 'gaming' && (
            <div data-testid="gaming-studio-launchpad" className="space-y-4">
              <div className="rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-950/60 via-slate-900 to-slate-900 p-4 sm:p-5 space-y-4">
                <p className="text-xs sm:text-sm text-blue-100/90 m-0 leading-relaxed">
                  {isAr
                    ? 'افتح بث الألعاب مباشرة وفعل «مشاركة الشاشة» من أدوات البث لعرض شاشة اللعب والتعليق المباشر مع متابعيك.'
                    : 'Start a Gaming live stream and use Screen Share inside the broadcast toolbar to stream gameplay live.'}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Link
                    to="/live?create=1&studio=gaming"
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-lg shadow-blue-950/50"
                  >
                    <MonitorUp size={16} />
                    <span>{isAr ? 'ابدأ بث ألعاب ومشاركة الشاشة' : 'Start Gaming Screen Stream'}</span>
                  </Link>

                  <Link
                    to="/new-post"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white underline-offset-4 hover:underline"
                  >
                    <span>{isAr ? 'رفع مقطع لعب مسجل' : 'Upload gaming clip'}</span>
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* 4. AUDIO & MUSIC COPYRIGHT POLICY TAB */}
          {selected.id === 'music' && (
            <div data-testid="music-studio-hub" className="space-y-4">
              <div className="rounded-2xl border border-teal-500/35 bg-teal-950/40 p-3.5 text-xs text-teal-100 flex items-start gap-2.5">
                <ShieldCheck size={18} className="text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-extrabold mb-0.5">
                    {isAr ? 'سياسة الأغاني وحقوق النشر على فامو' : 'Famo Music & Copyright Policy'}
                  </strong>
                  <span>
                    {isAr
                      ? 'مكتبة فامو الرسمية متاحة بالكامل بدون حد مدة. المقاطع المرفوعة من المستخدمين تُحفظ في المكتبة الخاصة بحد أقصى 60 ثانية للمقطع، وطلبات النشر العام تخضع لمراجعة الإدارة.'
                      : 'Official Famo audio is licensed with no duration limit. User uploads stay private (max 60s), and global submissions require Admin review.'}
                  </span>
                </div>
              </div>

              {user ? (
                <MusicLibraryManager surface="all" variant="dark" />
              ) : (
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-center space-y-2">
                  <p className="text-xs text-slate-300 m-0">
                    {isAr ? 'سجّل الدخول لإدارة مكتبتك الصوتية.' : 'Sign in to manage your audio library.'}
                  </p>
                  <Link
                    to="/auth"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-4 py-2 text-xs font-extrabold text-slate-950"
                  >
                    <span>{isAr ? 'تسجيل الدخول' : 'Sign in'}</span>
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* 5. CREATE CONTENT & VIDEO TAB */}
          {selected.id === 'create' && (
            <div data-testid="create-studio-hub" className="space-y-4">
              <div data-testid="create-category-chips" className="space-y-2">
                <span className="block text-xs font-bold text-slate-300">
                  {isAr ? 'اختر تصنيف المحتوى:' : 'Choose Category:'}
                </span>
                <div className="flex flex-wrap gap-2">
                  {CONTENT_CATEGORIES.map((cat) => {
                    const activeCat = selectedCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        data-category-chip={cat.id}
                        aria-pressed={activeCat}
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`rounded-full px-3 py-1.5 text-xs font-bold border transition cursor-pointer ${
                          activeCat
                            ? 'bg-violet-500 text-white border-violet-400'
                            : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
                        }`}
                      >
                        {isAr ? cat.labelAr : cat.labelEn}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Link
                  to={`/new-post?category=${encodeURIComponent(activeCategoryDef.id)}`}
                  className="rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 p-4 flex flex-col justify-between gap-3 transition"
                >
                  <div className="space-y-1.5">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
                      <PenSquare size={18} />
                    </span>
                    <h3 className="text-sm font-extrabold text-white m-0">
                      {isAr ? 'منشور أو فيديو' : 'Post or Video'}
                    </h3>
                    <p className="text-[11.5px] text-slate-300 m-0">
                      {isAr
                        ? `نشر محتوى مصنّف (${activeCategoryDef.labelAr}) مع محرر الصوت والخلفيات.`
                        : `Create a ${activeCategoryDef.labelEn} post with audio & backgrounds.`}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-violet-300">
                    <span>{isAr ? 'فتح المحرر' : 'Open Editor'}</span>
                    <ArrowUpRight size={14} />
                  </span>
                </Link>

                <Link
                  to="/create-moment"
                  className="rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 p-4 flex flex-col justify-between gap-3 transition"
                >
                  <div className="space-y-1.5">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300">
                      <Clapperboard size={18} />
                    </span>
                    <h3 className="text-sm font-extrabold text-white m-0">
                      {isAr ? 'لحظة أو ستوري' : 'Moment or Story'}
                    </h3>
                    <p className="text-[11.5px] text-slate-300 m-0">
                      {isAr
                        ? 'تصوير سريع بالكاميرا مع الفلاتر، الشاشة الخضراء والخلفيات.'
                        : 'Fast camera capture with filters, green screen, and virtual backgrounds.'}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-cyan-300">
                    <span>{isAr ? 'بدء التصوير' : 'Start Capture'}</span>
                    <ArrowUpRight size={14} />
                  </span>
                </Link>

                <button
                  type="button"
                  onClick={() => setAiModalOpen(true)}
                  className="text-start rounded-2xl border border-purple-500/35 bg-gradient-to-br from-purple-950/60 to-indigo-950/60 hover:from-purple-900/60 p-4 flex flex-col justify-between gap-3 transition cursor-pointer"
                >
                  <div className="space-y-1.5">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-fuchsia-500/25 text-fuchsia-300">
                      <Wand2 size={18} />
                    </span>
                    <h3 className="text-sm font-extrabold text-white m-0 flex items-center gap-1.5">
                      <span>{isAr ? 'فيديو بالذكاء الاصطناعي' : 'AI Video Studio'}</span>
                      <VipDiamondAiBadge compact />
                    </h3>
                    <p className="text-[11.5px] text-slate-300 m-0">
                      {isAr
                        ? 'توليد مشاهد فيديو جاهزة للنشر عبر الذكاء الاصطناعي.'
                        : 'Generate ready-to-share AI video clips.'}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-fuchsia-300">
                    <span>{isAr ? 'إنشاء الآن' : 'Generate'}</span>
                    <Sparkles size={14} />
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* 6. EARNINGS & DIGITAL STORE TAB */}
          {selected.id === 'earnings' && (
            <div data-testid="earnings-studio-hub" className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Link
                  to="/business"
                  className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-center justify-between hover:bg-amber-500/20 transition"
                >
                  <div className="flex items-center gap-2.5">
                    <Store className="text-amber-400" size={20} />
                    <div>
                      <div className="text-xs font-extrabold text-amber-100">
                        {isAr ? 'مساحتك والمتجر الرقمي' : 'Your Space & Digital Store'}
                      </div>
                      <div className="text-[11px] text-amber-200/75">
                        {isAr ? 'إدارة منتجاتك الرقمية والعمولة المتدرجة' : 'Manage digital products & creator tiers'}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight size={16} className="text-amber-300" />
                </Link>

                <Link
                  to="/wallet"
                  className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 flex items-center justify-between hover:bg-emerald-500/20 transition"
                >
                  <div className="flex items-center gap-2.5">
                    <Wallet className="text-emerald-400" size={20} />
                    <div>
                      <div className="text-xs font-extrabold text-emerald-100">
                        {isAr ? 'محفظة الجواهر والسحب' : 'Gems Wallet & Withdrawals'}
                      </div>
                      <div className="text-[11px] text-emerald-200/75">
                        {isAr ? 'مراجعة رصيدك وسحب أرباحك بالدولار' : 'Check balance & request USD payout'}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight size={16} className="text-emerald-300" />
                </Link>
              </div>

              {user ? (
                <CreatorMonetizationPanel />
              ) : (
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-center space-y-2">
                  <p className="text-xs text-slate-300 m-0">
                    {isAr ? 'سجّل الدخول لعرض أرباحك.' : 'Sign in to view your monetization stats.'}
                  </p>
                  <Link
                    to="/auth"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950"
                  >
                    <span>{isAr ? 'تسجيل الدخول' : 'Sign in'}</span>
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <AiVideoGeneratorModal
        open={aiModalOpen}
        onOpenChange={setAiModalOpen}
        defaultAspectRatio="9:16"
      />
    </main>
  );
}
