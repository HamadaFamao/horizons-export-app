import React, { useCallback } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import AccountStudioDraft from '@/components/studio/AccountStudioDraft';
import { studioReleasePolicy } from '@/lib/audioStudio/releasePolicy.mjs';
import './create-moment.css';

export default function CreateMomentPage() {
  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  const release = studioReleasePolicy(import.meta.env);
  const isVisible = import.meta.env?.VITE_STUDIO_RELEASE !== '0';
  const canPublish = import.meta.env?.VITE_STUDIO_PUBLISH !== '0' && !release.review;

  const mode = searchParams.get('mode') === 'story' ? 'story' : 'moment';
  const defaultOpenAi = searchParams.get('ai') === '1';
  const initialAiPrompt = searchParams.get('prompt') || location.state?.initialAiPrompt || '';
  const initialAiVideo = location.state?.aiGeneratedVideo || null;

  const handleModeChange = useCallback(
    (nextMode) => {
      const next = new URLSearchParams(searchParams);
      if (nextMode === 'story') {
        next.set('mode', 'story');
      } else {
        next.delete('mode');
      }
      next.delete('ai');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  return (
    <main className="create-moment-page" dir={isRtl ? 'rtl' : 'ltr'}>
      <Helmet>
        <title>
          {mode === 'story'
            ? t('studio_ai.moment_page.title_story')
            : t('studio_ai.moment_page.title_moment')}
        </title>
      </Helmet>
      <header className="moment-page-header">
        <Link to="/profile">{t('studio_ai.moment_page.back_profile')}</Link>
        <Link to="/" aria-label={t('studio_ai.moment_page.home_aria')}>
          <img src="/branding/famo-mark-approved-transparent.png" alt="" />
          <strong>FAMO</strong>
        </Link>
      </header>
      {isVisible ? (
        <AccountStudioDraft
          mode={mode}
          onModeChange={handleModeChange}
          publishEnabled={canPublish}
          initialAiVideo={initialAiVideo}
          initialAiPrompt={initialAiPrompt}
          defaultOpenAi={defaultOpenAi}
        />
      ) : (
        <p>{t('studio_ai.moment_page.unavailable')}</p>
      )}
    </main>
  );
}
