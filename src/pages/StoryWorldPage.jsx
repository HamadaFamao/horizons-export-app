import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Camera,
  Film,
  Mic,
  Sparkles,
  Wand2,
} from 'lucide-react';
import CreativeWorldArt from '@/components/CreativeWorldArt';
import AiVideoGeneratorModal, { VipDiamondAiBadge } from '@/components/studio/AiVideoGeneratorModal';
import { creativeWorldById } from '@/lib/creativeWorlds';
import {
  buildStoryAiPrompt,
  storyFormats,
  storyIdeas,
  storyJourney,
  storyPath,
} from '@/lib/storyWorld';
import './story-world.css';

const formatIcons = { video: Film, photos: Camera, voice: Mic, series: BookOpen };

export default function StoryWorldPage() {
  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { idea, format, step } = storyJourney(params);
  const heading = useRef(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const back =
    step === 'space'
      ? storyPath('way', idea, format)
      : step === 'way'
        ? storyPath('idea', idea, format)
        : '/create';

  const stepLabels = [
    t('studio_ai.story_world.step_spark'),
    t('studio_ai.story_world.step_way'),
    t('studio_ai.story_world.step_story'),
  ];

  const aiStoryPrompt = buildStoryAiPrompt(idea, format);

  return (
    <div className="story-world" dir={isRtl ? 'rtl' : 'ltr'}>
      <Helmet>
        <title>{t('studio_ai.story_world.page_title')}</title>
      </Helmet>

      <header className="story-top">
        <Link to={back} className="story-back">
          <ArrowLeft size={18} />
          {step === 'idea'
            ? t('studio_ai.story_world.back_worlds')
            : t('studio_ai.story_world.back_btn')}
        </Link>
        <Link to="/create" aria-label={t('studio_ai.story_world.brand_aria')}>
          <img src="/branding/famo-mark-approved-transparent.png" alt="Famo" width="64" height="64" />
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/create-moment?mode=story"
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700"
          >
            <Sparkles size={13} aria-hidden="true" />
            {t('studio_ai.story_world.create_story_cta')}
          </Link>
          <span>
            <BookOpen size={15} />
            {t('studio_ai.story_world.header_badge')}
          </span>
        </div>
      </header>

      <main className="story-main">
        <nav aria-label={t('studio_ai.story_world.journey_aria')} className="story-progress">
          <ol>
            {['idea', 'way', 'space'].map((s, i) => (
              <li key={s} aria-current={step === s ? 'step' : undefined}>
                <span>{i + 1}</span>
                {stepLabels[i]}
              </li>
            ))}
          </ol>
        </nav>

        <section className="story-scene" key={step}>
          <div className="story-intro">
            <span className="story-kicker">
              <Sparkles size={14} />
              {t('studio_ai.story_world.kicker')}
            </span>
            <h1 ref={heading} tabIndex={-1}>
              {step === 'idea'
                ? t('studio_ai.story_world.heading_idea')
                : step === 'way'
                  ? t('studio_ai.story_world.heading_way')
                  : t('studio_ai.story_world.heading_space')}
            </h1>
            <p>
              {step === 'idea'
                ? t('studio_ai.story_world.sub_idea')
                : step === 'way'
                  ? t('studio_ai.story_world.sub_way')
                  : t('studio_ai.story_world.sub_space')}
            </p>
          </div>

          {step === 'idea' && (
            <div className="story-idea-layout">
              <aside className="story-book-art" aria-hidden="true">
                <CreativeWorldArt world={creativeWorldById('story')} />
                <span>
                  {t('studio_ai.story_world.art_line_1')}
                  <br />
                  <em>{t('studio_ai.story_world.art_line_2')}</em>
                </span>
              </aside>
              <div className="story-ideas">
                {storyIdeas.map((item) => (
                  <Link
                    key={item.id}
                    to={storyPath('way', item, format)}
                    className="story-choice"
                    aria-label={item.label}
                  >
                    <span className="story-emotion" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span>
                      <strong>{item.label}</strong>
                      <small>{item.hint}</small>
                    </span>
                    <ArrowRight size={17} />
                  </Link>
                ))}
              </div>
            </div>
          )}

          {step === 'way' && (
            <>
              <p className="story-chosen">
                <span aria-hidden="true">{idea.icon}</span>
                {idea.label}
              </p>
              <div className="story-formats">
                {storyFormats.map((item) => {
                  const Icon = formatIcons[item.id];
                  return (
                    <Link
                      key={item.id}
                      to={storyPath('space', idea, item)}
                      className={`story-format story-format--${item.id}`}
                      aria-label={item.label}
                    >
                      <div className="story-format-art" aria-hidden="true">
                        <span />
                        <Icon size={58} strokeWidth={1.25} />
                      </div>
                      <h2>{item.label}</h2>
                      <p>{item.hint}</p>
                      <ArrowRight size={20} />
                    </Link>
                  );
                })}
              </div>
              <p className="story-note">{t('studio_ai.story_world.way_note')}</p>
            </>
          )}

          {step === 'space' && (
            <div className="story-paper">
              <span className="story-bookmark" aria-hidden="true">
                <BookOpen size={23} />
              </span>
              <span className="story-kicker">{t('studio_ai.story_world.first_page_kicker')}</span>
              <div className="story-chosen">
                <span aria-hidden="true">{idea.icon}</span>
                {idea.label}
                <span aria-hidden="true">·</span>
                {format.label}
              </div>
              <h2>{t('studio_ai.story_world.space_heading')}</h2>
              <p className="story-prompt">{t('studio_ai.story_world.space_prompt')}</p>

              {/* Real Story & AI Video Launchpad */}
              <div className="my-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <Link
                  to={`/create-moment?mode=story&prompt=${encodeURIComponent(aiStoryPrompt)}`}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 py-3 text-sm font-bold text-white shadow-md transition hover:bg-rose-700"
                >
                  <Sparkles size={17} aria-hidden="true" />
                  {t('studio_ai.story_world.launch_story_studio_btn')}
                </Link>

                <button
                  type="button"
                  onClick={() => setAiModalOpen(true)}
                  className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 px-4 py-2.5 text-sm font-bold text-white shadow-md transition hover:opacity-95"
                >
                  <Wand2 size={17} aria-hidden="true" />
                  <span>{t('studio_ai.story_world.generate_ai_story_btn')}</span>
                  <VipDiamondAiBadge compact />
                </button>

                <Link
                  to={`/create-moment?prompt=${encodeURIComponent(aiStoryPrompt)}`}
                  className="flex items-center justify-center gap-2 rounded-2xl border border-purple-200 bg-purple-50 px-4 py-3 text-sm font-bold text-purple-900 transition hover:bg-purple-100"
                >
                  <Film size={17} aria-hidden="true" />
                  {t('studio_ai.story_world.launch_moment_btn')}
                </Link>
              </div>

              <p className="story-honest">{t('studio_ai.story_world.space_ready_note')}</p>
              <Link className="story-return" to={storyPath('way', idea, format)}>
                {t('studio_ai.story_world.try_another_way')}
                <ArrowLeft size={16} />
              </Link>
              <Link className="story-other" to="/create">
                {t('studio_ai.story_world.explore_other_worlds')}
              </Link>
            </div>
          )}
        </section>
      </main>

      <AiVideoGeneratorModal
        open={aiModalOpen}
        onOpenChange={setAiModalOpen}
        defaultAspectRatio="9:16"
        initialPrompt={aiStoryPrompt}
        onGenerated={(gen) => {
          navigate('/create-moment?mode=story', {
            state: {
              aiGeneratedVideo: gen,
              initialAiPrompt: aiStoryPrompt,
            },
          });
        }}
      />
    </div>
  );
}
