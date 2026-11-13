import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { ArrowLeft, Camera, Film, Mic, Sparkles, Video } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import PostUploader from '@/components/PostUploader';
import './creator-studio.css';

export default function NewPostPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  const paramType = searchParams.get('type');
  const defaultType = ['photo', 'video', 'text'].includes(paramType)
    ? paramType
    : searchParams.get('camera') === '1' || searchParams.get('ai') === '1'
      ? 'video'
      : 'video';

  const [uploaderKey, setUploaderKey] = useState(0);
  const [launchMode, setLaunchMode] = useState({
    initialType: defaultType,
    openCamera: searchParams.get('camera') === '1',
    openAi: searchParams.get('ai') === '1',
  });

  const triggerQuickMode = (next) => {
    setLaunchMode(next);
    setUploaderKey((k) => k + 1);
  };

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

      {/* Quick Studio Entry Bar */}
      {user && (
        <div className="mb-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => triggerQuickMode({ initialType: 'video', openCamera: false, openAi: false })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <Video size={15} className="text-purple-600" aria-hidden="true" />
            {t('studio_ai.new_post.quick_long_video')}
          </button>
          <button
            type="button"
            onClick={() => triggerQuickMode({ initialType: 'video', openCamera: true, openAi: false })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3 py-2 text-xs font-semibold text-purple-800 shadow-sm transition hover:bg-purple-100"
          >
            <Camera size={15} aria-hidden="true" />
            {t('studio_ai.new_post.quick_record_camera')}
          </button>
          <button
            type="button"
            onClick={() => triggerQuickMode({ initialType: 'video', openCamera: false, openAi: true })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-95"
          >
            <Sparkles size={15} aria-hidden="true" />
            {t('studio_ai.new_post.quick_ai_video')}
          </button>
        </div>
      )}

      <p className="mb-4 flex items-center gap-2 text-sm text-gray-500">
        <Mic size={16} aria-hidden="true" />
        <span>{t('studio_ai.new_post.quick_voice')}</span>
        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs">
          {t('studio_ai.new_post.coming_soon')}
        </span>
      </p>

      {loading ? (
        <p role="status">{t('studio_ai.new_post.account_loading')}</p>
      ) : user ? (
        <PostUploader
          key={uploaderKey}
          initialType={launchMode.initialType}
          defaultOpenCamera={launchMode.openCamera}
          defaultOpenAiModal={launchMode.openAi}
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
