import React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { ArrowLeft, Film, Sparkles } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import PostUploader from '@/components/PostUploader';
import './creator-studio.css';

export default function NewPostPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  const paramType = searchParams.get('type');
  const defaultType = ['photo', 'video', 'text'].includes(paramType)
    ? paramType
    : 'video';

  return (
    <main className="creator-entry quick-post" dir={isRtl ? 'rtl' : 'ltr'}>
      <Helmet>
        <title>{t('studio_ai.new_post.page_title')}</title>
      </Helmet>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link className="creator-back" to="/">
          <ArrowLeft size={18} />
          {t('studio_ai.new_post.back_home')}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/create-moment"
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-800 transition hover:bg-purple-100"
          >
            <Film size={14} aria-hidden="true" />
            {t('studio_ai.new_post.create_moment_shortcut')}
          </Link>
          <Link
            to="/create-moment?mode=story"
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
          >
            <Sparkles size={14} aria-hidden="true" />
            {t('studio_ai.new_post.create_story_shortcut')}
          </Link>
        </div>
      </div>

      <div className="creator-heading">
        <span>{t('studio_ai.new_post.eyebrow')}</span>
        <h1>{t('studio_ai.new_post.heading')}</h1>
        <p>{t('studio_ai.new_post.subheading')}</p>
      </div>

      {loading ? (
        <p role="status">{t('studio_ai.new_post.account_loading')}</p>
      ) : user ? (
        <PostUploader
          initialType={defaultType}
          defaultOpenCamera={searchParams.get('camera') === '1'}
          defaultOpenAiModal={searchParams.get('ai') === '1'}
          initialAiPrompt={searchParams.get('prompt') || ''}
          onPostCreated={() => navigate('/')}
        />
      ) : (
        <div className="creator-signin">
          <p>{t('studio_ai.new_post.sign_in_prompt')}</p>
          <Link to="/auth">{t('studio_ai.new_post.sign_in_btn')}</Link>
        </div>
      )}
    </main>
  );
}
