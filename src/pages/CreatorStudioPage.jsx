import { studioReleasePolicy } from '@/lib/audioStudio/releasePolicy.mjs';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Film,
  Gamepad2,
  Mic,
  Music,
  Plane,
  Plus,
  Radio,
  Smile,
  Sparkles,
  Sun,
  Trophy,
  Utensils,
  Wand2,
} from 'lucide-react';
import ManagedCreatorHero from '@/components/visual/ManagedCreatorHero';
import PostUploader from '@/components/PostUploader';
import CreatorEnrollment from '@/components/collaboration/CreatorEnrollment';
import AiVideoGeneratorModal, { VipDiamondAiBadge } from '@/components/studio/AiVideoGeneratorModal';
import CreatorMonetizationPanel from '@/components/monetization/CreatorMonetizationPanel';
import { useAuth } from '@/contexts/AuthContext';
import { creatorStudios, studioById } from '@/lib/creatorStudios';
import './creator-studio.css';

const studioIcons = {
  podcast: Mic,
  story: BookOpen,
  gaming: Gamepad2,
  music: Music,
  live: Radio,
  cooking: Utensils,
  travel: Plane,
  daily: Sun,
  funny: Smile,
  competitions: Trophy,
};

const formatSuggestionKey = {
  text: 'studio_ai.creator_studio.suggested_text',
  photo: 'studio_ai.creator_studio.suggested_photo',
  video: 'studio_ai.creator_studio.suggested_video',
};

export default function CreatorStudioPage() {
  const studioRelease = studioReleasePolicy(import.meta.env);
  const compactReview = studioRelease.review;
  const momentToolsVisible = import.meta.env?.VITE_STUDIO_RELEASE !== '0';
  const PublisherShell = compactReview ? 'details' : React.Fragment;

  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const isArProp = String(i18n.language || '').startsWith('ar');

  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const selected = studioById(params.get('studio'));
  const [visited, setVisited] = useState(() => [selected.id]);
  const [shared, setShared] = useState(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [studioAiMedia, setStudioAiMedia] = useState({});

  const workspaceRoot = useRef(null);
  const tabsRef = useRef(null);

  useEffect(() => {
    setVisited((previous) => (previous.includes(selected.id) ? previous : [...previous, selected.id]));
  }, [selected.id]);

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

  const activeStudios = creatorStudios.filter((s) => visited.includes(s.id) || s.id === selected.id);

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
          const Icon = studioIcons[s.id];
          return (
            <Link
              key={s.id}
              to={`/creator?studio=${s.id}`}
              aria-current={s.id === selected.id ? 'page' : undefined}
              style={{ '--studio-accent': s.color }}
            >
              <Icon size={17} aria-hidden="true" />
              {s.label}
            </Link>
          );
        })}
      </nav>

      {user && <CreatorEnrollment userId={user.id} showPodcast={selected.id === 'podcast'} ar={isArProp} />}

      {/* Quick Action Row: Live, Moment, Story, AI Video Studio */}
      <div className="my-3 flex flex-wrap items-center gap-2">
        {user && selected.id === 'live' && (
          <Link className="creator-quick" to="/live">
            {t('studio_ai.creator_studio.open_live_btn')}
          </Link>
        )}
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

      {user && (
        <div className="mb-4">
          <CreatorMonetizationPanel />
        </div>
      )}

      <PublisherShell>
        {compactReview && <summary>{t('studio_ai.creator_studio.other_tools_summary')}</summary>}
        {activeStudios.map((s) => {
          const Icon = studioIcons[s.id];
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
                  <p>{t('studio_ai.creator_studio.workspace_desc')}</p>
                  <div className="creator-format-hint">
                    <Icon size={15} aria-hidden="true" />
                    <span>
                      {t('studio_ai.creator_studio.suggested_prefix')}{' '}
                      {t(formatSuggestionKey[s.type] || 'studio_ai.creator_studio.suggested_video')}
                    </span>
                    {s.id === 'podcast' && (
                      <span className="creator-coming-soon">
                        {t('studio_ai.creator_studio.voice_coming_soon')}
                      </span>
                    )}
                  </div>
                </header>

                {loading ? (
                  <p role="status">{t('studio_ai.creator_studio.account_loading')}</p>
                ) : user ? (
                  <PostUploader
                    localReview={compactReview}
                    initialType={aiForStudio ? 'video' : s.type}
                    initialFile={aiForStudio?.file || null}
                    initialCaption={aiForStudio?.suggestedCaption || ''}
                    onPostCreated={() => setShared(s.id)}
                    onProjectReset={() => setStudioAiMedia((prev) => ({ ...prev, [s.id]: null }))}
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
                )}

                {shared === s.id && (
                  <p className="creator-success" role="status">
                    <Check size={17} />
                    {t('studio_ai.creator_studio.post_shared_status')}{' '}
                    <Link to="/">{t('studio_ai.creator_studio.view_home_link')}</Link>
                  </p>
                )}

                <p className="creator-draft-note">
                  {t('studio_ai.creator_studio.draft_persistence_note')}
                </p>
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
