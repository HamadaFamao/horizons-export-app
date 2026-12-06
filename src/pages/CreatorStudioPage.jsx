import { studioReleasePolicy } from '@/lib/audioStudio/releasePolicy.mjs';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Compass,
  Film,
  Gamepad2,
  Mic,
  MonitorUp,
  Music,
  Plus,
  Radio,
  ShieldCheck,
  Sparkles,
  Store,
  Wallet,
  Wand2,
} from 'lucide-react';
import ManagedCreatorHero from '@/components/visual/ManagedCreatorHero';
import PostUploader from '@/components/PostUploader';
import CreatorEnrollment from '@/components/collaboration/CreatorEnrollment';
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
import './creator-studio.css';

const studioIcons = {
  create: Film,
  podcast: Mic,
  gaming: Gamepad2,
  music: Music,
  live: Radio,
  earnings: Coins,
};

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
    // Ignore storage read failure
  }
  return { stageMode: 'cinema', grade: 'warm' };
}

export default function CreatorStudioPage() {
  const studioRelease = studioReleasePolicy(import.meta.env);
  const compactReview = studioRelease.review;
  const momentToolsVisible = import.meta.env?.VITE_STUDIO_RELEASE !== '0';
  const PublisherShell = compactReview ? 'details' : React.Fragment;

  const { t, i18n } = useTranslation();
  const isRtl =
    typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const isArProp = String(i18n.language || '').toLowerCase().startsWith('ar');

  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const rawStudioParam = params.get('studio');
  const selected = studioById(rawStudioParam);
  const [selectedCategory, setSelectedCategory] = useState(() =>
    resolveLegacyStudioCategory(rawStudioParam)
  );
  const [visited, setVisited] = useState(() => [selected.id]);
  const [shared, setShared] = useState(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [studioAiMedia, setStudioAiMedia] = useState({});
  const [podcastPrefs, setPodcastPrefs] = useState(() => readPodcastStagePrefs());

  const workspaceRoot = useRef(null);
  const tabsRef = useRef(null);

  useEffect(() => {
    setVisited((previous) => (previous.includes(selected.id) ? previous : [...previous, selected.id]));
  }, [selected.id]);

  useEffect(() => {
    if (rawStudioParam) {
      const maybeCat = resolveLegacyStudioCategory(rawStudioParam);
      if (CONTENT_CATEGORIES.some((c) => c.id === String(rawStudioParam).toLowerCase())) {
        setSelectedCategory(maybeCat);
      }
    }
  }, [rawStudioParam]);

  useEffect(() => {
    workspaceRoot.current?.querySelectorAll('[hidden] video').forEach((video) => video.pause());
  }, [selected.id]);

  useEffect(() => {
    const tabs = tabsRef.current;
    const active = tabs?.querySelector('[aria-current="page"]');
    if (!active) return;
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
        // Ignore storage write failure
      }
      return next;
    });
  };

  const activeStudios = creatorStudios.filter((s) => visited.includes(s.id) || s.id === selected.id);
  const activeCategoryDef =
    CONTENT_CATEGORIES.find((c) => c.id === selectedCategory) || CONTENT_CATEGORIES[0];

  const scrollStudios = (direction) =>
    tabsRef.current?.scrollBy({
      left: direction * (isRtl ? -1 : 1) * tabsRef.current.clientWidth * 0.7,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });

  const startWriting = (id) => {
    const desk = workspaceRoot.current?.querySelector(`#workspace-${id}`);
    desk?.scrollIntoView({
      block: 'start',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
    (desk?.querySelector('textarea, a') || desk)?.focus({ preventScroll: true });
  };

  return (
    <main ref={workspaceRoot} className="creator-entry creator-entry--studio" dir={isRtl ? 'rtl' : 'ltr'}>
      <Helmet>
        <title>{t('studio_ai.creator_studio.page_title')}</title>
      </Helmet>

      <header className="creator-top">
        <Link to="/" className="creator-back">
          <ArrowLeft size={18} />
          {t('studio_ai.creator_studio.back_home')}
        </Link>
        <Link to="/" aria-label={t('studio_ai.creator_studio.home_aria')}>
          <img src="/branding/famo-mark-approved-transparent.png" alt="Famo" width="64" height="64" />
        </Link>
        <Link className="creator-quick" to="/new-post">
          <Plus size={17} />
          {t('studio_ai.creator_studio.new_post_btn')}
        </Link>
      </header>

      <div className="creator-heading">
        <span>{t('studio_ai.creator_studio.eyebrow')}</span>
        <h1>{t('studio_ai.creator_studio.heading')}</h1>
        <p>{t('studio_ai.creator_studio.subheading')}</p>
      </div>

      <div className="creator-switcher-label">
        <span>{t('studio_ai.creator_studio.choose_studio_label')}</span>
        <div>
          <button
            type="button"
            onClick={() => scrollStudios(-1)}
            aria-label={t('studio_ai.creator_studio.prev_studios_aria')}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            onClick={() => scrollStudios(1)}
            aria-label={t('studio_ai.creator_studio.next_studios_aria')}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <nav ref={tabsRef} className="creator-tabs" aria-label={t('studio_ai.creator_studio.studios_nav_aria')}>
        {creatorStudios.map((s) => {
          const Icon = studioIcons[s.id] || Film;
          return (
            <Link
              key={s.id}
              to={`/creator?studio=${s.id}`}
              data-studio-tab={s.id}
              aria-current={s.id === selected.id ? 'page' : undefined}
              style={{ '--studio-accent': s.color }}
            >
              <Icon size={17} aria-hidden="true" />
              {s.label}
            </Link>
          );
        })}
      </nav>

      {user && (
        <CreatorEnrollment userId={user.id} showPodcast={selected.id === 'podcast'} ar={isArProp} />
      )}

      {/* Quick Action Row */}
      <div className="my-3 flex flex-wrap items-center gap-2">
        {momentToolsVisible && (
          <>
            <Link className="creator-quick inline-flex items-center gap-1.5" to="/create-moment">
              <Film size={15} aria-hidden="true" />
              {t('studio_ai.creator_studio.create_moment_btn')}
            </Link>
            <Link className="creator-quick inline-flex items-center gap-1.5" to="/create-moment?mode=story">
              <Sparkles size={15} aria-hidden="true" />
              {t('studio_ai.creator_studio.create_story_btn')}
            </Link>
          </>
        )}
        {user && (
          <button
            type="button"
            onClick={() => setAiModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95"
          >
            <Wand2 size={15} aria-hidden="true" />
            <span>{t('studio_ai.creator_studio.ai_video_studio_btn')}</span>
            <VipDiamondAiBadge compact />
          </button>
        )}
      </div>

      <PublisherShell>
        {compactReview && <summary>{t('studio_ai.creator_studio.other_tools_summary')}</summary>}
        {activeStudios.map((s) => {
          const Icon = studioIcons[s.id] || Film;
          const aiForStudio = studioAiMedia[s.id];

          return (
            <section
              key={s.id}
              hidden={s.id !== selected.id}
              className="creator-workspace"
              aria-label={s.label}
              style={{ '--studio-accent': s.color }}
            >
              <ManagedCreatorHero
                studio={s}
                active={s.id === selected.id}
                arabic={isArProp}
                Icon={Icon}
                onStart={startWriting}
              />

              <div className="creator-desk" id={`workspace-${s.id}`} tabIndex={-1}>
                <header>
                  <span className="creator-desk-label">
                    {t('studio_ai.creator_studio.workspace_eyebrow')}
                  </span>
                  <h2>{s.label}</h2>
                  <p>{s.headline}</p>
                </header>

                {/* 1. CREATE & REELS TAB */}
                {s.id === 'create' && (
                  <div className="mb-4" data-testid="create-category-chips">
                    <div className="text-xs font-bold text-slate-600 mb-2">
                      {isArProp ? 'اختر تصنيف المحتوى السريع:' : 'Quick Content Category:'}
                    </div>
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
                                ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-violet-300'
                            }`}
                          >
                            {isArProp ? cat.labelAr : cat.labelEn}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 2. PODCAST STUDIO TAB */}
                {s.id === 'podcast' && (
                  <div
                    data-testid="podcast-studio-launchpad"
                    className="mb-5 rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-orange-50 to-slate-50 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-amber-950 m-0">
                          {isArProp
                            ? '🎙️ استوديو البودكاست الموحّد (مضيف + ضيف)'
                            : '🎙️ Unified Pro Podcast Studio'}
                        </h3>
                        <p className="text-xs text-amber-900/80 mt-1">
                          {isArProp
                            ? 'يجمع المذيع والضيف داخل استوديو واحد مع توحيد تلقائي للألوان والإضاءة بدون قصّ للوجه، أو باستخدام شاشة خضراء.'
                            : 'Places host & guest side-by-side with unified studio lighting and optional Chroma Key.'}
                        </p>
                      </div>
                      <Link
                        to="/live?create=1"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm"
                      >
                        <Mic size={14} />
                        <span>{isArProp ? 'بدء بث بودكاست مباشر' : 'Start Live Podcast'}</span>
                      </Link>
                    </div>

                    <div className="flex flex-wrap gap-3 text-xs">
                      <div className="space-y-1">
                        <span className="block font-bold text-amber-950">
                          {isArProp ? 'وضع الاستوديو:' : 'Stage Mode:'}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { id: 'cinema', label: isArProp ? 'استوديو موحّد (موصى به)' : 'Unified Cinema' },
                            { id: 'chroma', label: isArProp ? 'شاشة خضراء (Chroma)' : 'Green Screen' },
                            { id: 'ai', label: isArProp ? 'عزل ذكي (GPU)' : 'Smart AI' },
                          ].map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => updatePodcastPrefs({ stageMode: m.id })}
                              className={`rounded-full px-2.5 py-1 font-bold border transition ${
                                podcastPrefs.stageMode === m.id
                                  ? 'bg-amber-700 text-white border-amber-700'
                                  : 'bg-white text-amber-950 border-amber-200'
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="block font-bold text-amber-950">
                          {isArProp ? 'توحيد الإضاءة واللون:' : 'Unified Color Grade:'}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { id: 'warm', label: isArProp ? 'دافئ' : 'Warm' },
                            { id: 'midnight', label: isArProp ? 'ليلي' : 'Midnight' },
                            { id: 'broadcast', label: isArProp ? 'إذاعي' : 'Studio' },
                            { id: 'natural', label: isArProp ? 'طبيعي' : 'Natural' },
                          ].map((g) => (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => updatePodcastPrefs({ grade: g.id })}
                              className={`rounded-full px-2.5 py-1 font-semibold border transition ${
                                podcastPrefs.grade === g.id
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-800 border-amber-200'
                              }`}
                            >
                              {g.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. GAMING & SCREEN SHARE TAB */}
                {s.id === 'gaming' && (
                  <div
                    data-testid="gaming-studio-launchpad"
                    className="mb-5 rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 via-indigo-50 to-slate-50 p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-blue-950 m-0">
                          {isArProp
                            ? '🎮 بث الألعاب ومشاركة الشاشة مباشرة'
                            : '🎮 Live Gaming & Screen Share Studio'}
                        </h3>
                        <p className="text-xs text-blue-900/80 mt-1">
                          {isArProp
                            ? 'ابدأ بث الألعاب واستخدم زر «مشاركة الشاشة» في شريط الاستوديو لعرض لعبتك للمشاهدين مباشرة، أو ارفع ملخصات اللعب بالأسفل.'
                            : 'Start a gaming stream and toggle Screen Share right inside the live media controls, or upload gameplay highlights below.'}
                        </p>
                      </div>
                      <Link
                        to="/live?create=1"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm"
                      >
                        <MonitorUp size={14} />
                        <span>{isArProp ? 'بدء بث ألعاب ومشاركة الشاشة' : 'Start Gaming Screen Stream'}</span>
                      </Link>
                    </div>
                  </div>
                )}

                {/* 4. MUSIC & AUDIO POLICY TAB */}
                {s.id === 'music' && (
                  <div data-testid="music-studio-hub" className="space-y-4">
                    <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 text-xs text-teal-950 flex items-start gap-2.5">
                      <ShieldCheck size={18} className="text-teal-700 shrink-0 mt-0.5" />
                      <div>
                        <strong className="block font-extrabold mb-0.5">
                          {isArProp ? 'سياسة حقوق النشر والأغاني على فامو' : 'Famo Music & Copyright Policy'}
                        </strong>
                        <span>
                          {isArProp
                            ? 'مكتبة فامو الرسمية متاحة بالكامل بدون حد مدة. يمكن رفع مقاطع قصيرة بحد أقصى 60 ثانية للمكتبة الخاصة، وأي طلب نشر للمكتبة العامة يخضع لمراجعة الإدارة أولاً.'
                            : 'Official Famo audio is fully licensed. Personal uploads cap at 60s for short clips and global submissions require Admin approval.'}
                        </span>
                      </div>
                    </div>

                    {user ? (
                      <MusicLibraryManager surface="all" variant="light" />
                    ) : (
                      <div className="creator-signin">
                        <h3>{t('studio_ai.creator_studio.signin_heading')}</h3>
                        <p>{t('studio_ai.creator_studio.signin_desc')}</p>
                        <Link to="/auth">
                          {t('studio_ai.creator_studio.signin_btn')}
                          <ArrowUpRight size={17} />
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                {/* 5. LIVE STUDIO TAB */}
                {s.id === 'live' && (
                  <div
                    data-testid="live-studio-launchpad"
                    className="mb-5 rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 via-pink-50 to-slate-50 p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <h3 className="text-sm font-extrabold text-rose-950 m-0">
                        {isArProp ? '📡 غرفة التحكم للبث المباشر' : '📡 Live Broadcast Control Center'}
                      </h3>
                      <p className="text-xs text-rose-900/80 mt-1">
                        {isArProp
                          ? 'ادخل بثاً مباشراً مع دعم طبقات الصور والفيديو والنص، الاستطلاعات الحرة، وتحديات PK وأهداف الهدايا.'
                          : 'Go live with draggable overlays, custom polls, PK battles, and gift goals.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to="/live?create=1"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm"
                      >
                        <Radio size={14} />
                        <span>{isArProp ? 'ابدأ بثاً مباشراً الآن' : 'Start Live Now'}</span>
                      </Link>
                      <Link
                        to="/live"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-bold text-rose-900 hover:bg-rose-50"
                      >
                        <span>{t('studio_ai.creator_studio.open_live_btn')}</span>
                      </Link>
                    </div>
                  </div>
                )}

                {/* 6. EARNINGS & DIGITAL STORE TAB */}
                {s.id === 'earnings' && (
                  <div data-testid="earnings-studio-hub" className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Link
                        to="/business"
                        className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 flex items-center justify-between hover:bg-amber-100/70 transition"
                      >
                        <div className="flex items-center gap-2.5">
                          <Store className="text-amber-700" size={20} />
                          <div>
                            <div className="text-xs font-extrabold text-amber-950">
                              {isArProp ? 'مساحتك والمتجر الرقمي' : 'Your Space & Digital Store'}
                            </div>
                            <div className="text-[11px] text-amber-900/75">
                              {isArProp ? 'إدارة منتجاتك الرقمية والعمولة المتدرجة' : 'Manage digital products & creator tiers'}
                            </div>
                          </div>
                        </div>
                        <ArrowUpRight size={16} className="text-amber-800" />
                      </Link>

                      <Link
                        to="/wallet"
                        className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-center justify-between hover:bg-emerald-100/70 transition"
                      >
                        <div className="flex items-center gap-2.5">
                          <Wallet className="text-emerald-700" size={20} />
                          <div>
                            <div className="text-xs font-extrabold text-emerald-950">
                              {isArProp ? 'محفظة الجواهر والسحب' : 'Gems Wallet & Withdrawals'}
                            </div>
                            <div className="text-[11px] text-emerald-900/75">
                              {isArProp ? 'مراجعة رصيدك وسحب أرباحك بالدولار' : 'Check balance & request USD payout'}
                            </div>
                          </div>
                        </div>
                        <ArrowUpRight size={16} className="text-emerald-800" />
                      </Link>
                    </div>

                    {user ? (
                      <CreatorMonetizationPanel />
                    ) : (
                      <div className="creator-signin">
                        <h3>{t('studio_ai.creator_studio.signin_heading')}</h3>
                        <p>{t('studio_ai.creator_studio.signin_desc')}</p>
                        <Link to="/auth">
                          {t('studio_ai.creator_studio.signin_btn')}
                          <ArrowUpRight size={17} />
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                {/* PostUploader for publishing content tabs (Create, Podcast episode upload, Gaming clips, Live recaps) */}
                {['create', 'podcast', 'gaming', 'live'].includes(s.id) && (
                  loading ? (
                    <p role="status">{t('studio_ai.creator_studio.account_loading')}</p>
                  ) : user ? (
                    <PostUploader
                      localReview={compactReview}
                      initialType={
                        aiForStudio
                          ? 'video'
                          : s.id === 'create'
                            ? activeCategoryDef.type
                            : s.type
                      }
                      initialFile={aiForStudio?.file || null}
                      initialCaption={
                        aiForStudio?.suggestedCaption ||
                        (s.id === 'create' ? `${activeCategoryDef.tag} ` : '')
                      }
                      onPostCreated={() => setShared(s.id)}
                      onProjectReset={() =>
                        setStudioAiMedia((prev) => ({ ...prev, [s.id]: null }))
                      }
                    />
                  ) : (
                    <div className="creator-signin">
                      <h3>{t('studio_ai.creator_studio.signin_heading')}</h3>
                      <p>{t('studio_ai.creator_studio.signin_desc')}</p>
                      <Link to="/auth">
                        {t('studio_ai.creator_studio.signin_btn')}
                        <ArrowUpRight size={17} />
                      </Link>
                    </div>
                  )
                )}

                {shared === s.id && (
                  <p className="creator-success" role="status">
                    <Check size={17} />
                    {t('studio_ai.creator_studio.post_shared_status')}{' '}
                    <Link to="/">{t('studio_ai.creator_studio.view_home_link')}</Link>
                  </p>
                )}

                {['create', 'podcast', 'gaming', 'live'].includes(s.id) && (
                  <p className="creator-draft-note">
                    {t('studio_ai.creator_studio.draft_persistence_note')}
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </PublisherShell>

      <footer className="creator-inspiration">
        <Compass size={22} />
        <div>
          <strong>{t('studio_ai.creator_studio.inspiration_heading')}</strong>
          <p>{t('studio_ai.creator_studio.inspiration_desc')}</p>
        </div>
        <Link to="/create">
          {t('studio_ai.creator_studio.explore_worlds_btn')}
          <ArrowUpRight size={17} />
        </Link>
      </footer>

      <AiVideoGeneratorModal
        open={aiModalOpen}
        onOpenChange={setAiModalOpen}
        defaultAspectRatio="16:9"
        onGenerated={(gen) => {
          setStudioAiMedia((prev) => ({ ...prev, [selected.id]: gen }));
          startWriting(selected.id);
        }}
      />
    </main>
  );
}
